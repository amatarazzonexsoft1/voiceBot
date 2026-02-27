import { EventEmitter } from 'node:events';
import type { AudioSocketConnection } from '../asterisk/audio-socket.js';
import { EnergyVAD } from '../pipeline/vad.js';
import { DeepgramSTT, type TranscriptEvent } from '../pipeline/stt.js';
import { type LLMProvider, type ChatMessage } from '../pipeline/llm.js';
import { ElevenLabsTTS } from '../pipeline/tts.js';
import { downsample16kTo8k, chunkBuffer } from '../utils/audio.js';
import type { Config } from '../config.js';
import type pino from 'pino';

type SessionState = 'listening' | 'processing' | 'speaking' | 'idle';

const FRAME_SIZE = 320; // 320 bytes = 20ms at 8kHz 16-bit mono
const FRAME_INTERVAL_MS = 20;

export class CallSession extends EventEmitter {
  private readonly audioConn: AudioSocketConnection;
  private readonly config: Config;
  private readonly logger: pino.Logger;

  private vad: EnergyVAD;
  private stt: DeepgramSTT;
  private llm: LLMProvider;
  private tts: ElevenLabsTTS;

  private conversationHistory: ChatMessage[] = [];
  private state: SessionState = 'idle';
  private playbackQueue: Buffer[] = [];
  private playbackTimer: ReturnType<typeof setInterval> | null = null;
  private currentUtteranceText = '';
  private fullAssistantResponse = '';
  private stopped = false;

  constructor(
    audioConn: AudioSocketConnection,
    llm: LLMProvider,
    config: Config,
    logger: pino.Logger,
  ) {
    super();
    this.audioConn = audioConn;
    this.config = config;
    this.llm = llm;
    this.logger = logger.child({ component: 'session', uuid: audioConn.uuid });

    this.vad = new EnergyVAD(config.vad);
    this.stt = new DeepgramSTT(config.deepgram, logger);
    this.tts = new ElevenLabsTTS(config.elevenLabs, logger);
  }

  async start(): Promise<void> {
    this.logger.info('Call session starting');
    this.state = 'listening';

    // Wire audio frames from AudioSocket
    this.audioConn.on('audio', (frame: Buffer) => this.onAudioFrame(frame));
    this.audioConn.on('hangup', () => this.stop());
    this.audioConn.on('close', () => this.stop());

    // Wire STT events
    this.stt.on('transcript', (event: TranscriptEvent) => this.onTranscript(event));

    // Wire TTS events
    this.tts.on('audio', (audioBuffer: Buffer) => this.onTTSAudio(audioBuffer));
    this.tts.on('done', () => this.onTTSDone());

    // Connect STT and TTS
    try {
      await this.stt.connect();
      await this.tts.connect();
      this.logger.info('STT and TTS connected');
    } catch (err) {
      this.logger.error({ err }, 'Failed to connect STT/TTS');
      this.emit('end');
      return;
    }
  }

  private onAudioFrame(frame: Buffer): void {
    if (this.stopped) return;

    const vadEvent = this.vad.processFrame(frame);

    if (vadEvent?.type === 'speech-start') {
      if (this.state === 'speaking') {
        // Barge-in: caller interrupted the bot
        this.logger.info('Barge-in detected');
        this.handleBargeIn();
      }
      this.state = 'listening';
      this.currentUtteranceText = '';
    }

    // Send audio to STT while VAD detects speech
    if (this.vad.isSpeaking() && this.stt.isConnected) {
      this.stt.sendAudio(frame);
    }

    if (vadEvent?.type === 'speech-end') {
      this.logger.info('Speech end detected, waiting for final transcript');
      // STT will emit the final transcript
    }
  }

  private onTranscript(event: TranscriptEvent): void {
    if (this.stopped) return;

    if (event.isFinal && event.text.trim()) {
      this.currentUtteranceText = event.text.trim();
      this.logger.info({ text: this.currentUtteranceText }, 'Final transcript');

      // Only process if we're in listening state and VAD has ended speech
      if (!this.vad.isSpeaking()) {
        this.processUtterance(this.currentUtteranceText);
      }
    }
  }

  private async processUtterance(text: string): Promise<void> {
    this.state = 'processing';
    this.fullAssistantResponse = '';

    // Add user message to history
    this.conversationHistory.push({ role: 'user', content: text });

    this.logger.info({ text }, 'Processing utterance with LLM');

    try {
      const stream = this.llm.streamCompletion(
        this.conversationHistory,
        this.config.llm.systemPrompt,
        { maxTokens: this.config.llm.maxTokens },
      );

      for await (const chunk of stream) {
        if (this.stopped || this.state !== 'processing') break;

        this.fullAssistantResponse += chunk;

        // Stream text to TTS as it arrives
        this.tts.sendText(chunk);

        // Transition to speaking once we start getting TTS audio
        if (this.state === 'processing') {
          this.state = 'speaking';
          this.startPlayback();
        }
      }

      // Flush remaining text to TTS
      this.tts.flush();
    } catch (err) {
      this.logger.error({ err }, 'LLM error');

      // Send a fallback message
      const fallback = 'Mi scusi, sto avendo un problema tecnico. Potrebbe ripetere?';
      this.tts.sendText(fallback);
      this.tts.flush();
      this.fullAssistantResponse = fallback;
      this.state = 'speaking';
      this.startPlayback();
    }
  }

  private onTTSAudio(audioBuffer: Buffer): void {
    if (this.stopped) return;

    // Downsample from 16kHz to 8kHz
    const downsampled = downsample16kTo8k(audioBuffer);

    // Split into 320-byte frames
    const frames = chunkBuffer(downsampled, FRAME_SIZE);

    // Queue for playback
    this.playbackQueue.push(...frames);
  }

  private onTTSDone(): void {
    // TTS finished generating audio
    // Playback timer will handle draining the queue
    this.logger.debug('TTS generation complete');
  }

  private startPlayback(): void {
    if (this.playbackTimer) return;

    this.playbackTimer = setInterval(() => {
      const frame = this.playbackQueue.shift();
      if (frame) {
        this.audioConn.sendAudio(frame);
      } else if (this.state === 'speaking' && this.fullAssistantResponse) {
        // Queue drained and TTS done — go back to listening
        this.stopPlayback();
        this.conversationHistory.push({
          role: 'assistant',
          content: this.fullAssistantResponse,
        });
        this.fullAssistantResponse = '';
        this.state = 'listening';
        this.vad.reset();
        this.logger.info('Playback complete, listening again');
      }
    }, FRAME_INTERVAL_MS);
  }

  private stopPlayback(): void {
    if (this.playbackTimer) {
      clearInterval(this.playbackTimer);
      this.playbackTimer = null;
    }
  }

  private async handleBargeIn(): Promise<void> {
    this.logger.info('Handling barge-in');

    // Stop playback
    this.stopPlayback();
    this.playbackQueue = [];

    // Reset TTS (abort current generation, reconnect)
    try {
      await this.tts.abort();
    } catch (err) {
      this.logger.error({ err }, 'Error aborting TTS');
    }

    // Save partial response if any
    if (this.fullAssistantResponse) {
      this.conversationHistory.push({
        role: 'assistant',
        content: this.fullAssistantResponse,
      });
      this.fullAssistantResponse = '';
    }

    this.vad.reset();
  }

  async stop(): Promise<void> {
    if (this.stopped) return;
    this.stopped = true;

    this.logger.info('Call session stopping');

    this.stopPlayback();

    await Promise.allSettled([this.stt.close(), this.tts.close()]);

    this.audioConn.removeAllListeners();
    this.emit('end');
  }
}
