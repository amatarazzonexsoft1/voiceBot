import { EventEmitter } from 'node:events';
import { createClient, LiveTranscriptionEvents } from '@deepgram/sdk';
import type { DeepgramConfig } from '../config.js';
import type pino from 'pino';

export interface TranscriptEvent {
  text: string;
  isFinal: boolean;
}

export class DeepgramSTT extends EventEmitter {
  private readonly config: DeepgramConfig;
  private readonly logger: pino.Logger;
  private connection: any = null;
  private connected = false;

  constructor(config: DeepgramConfig, logger: pino.Logger) {
    super();
    this.config = config;
    this.logger = logger.child({ component: 'stt' });
  }

  async connect(): Promise<void> {
    const deepgram = createClient(this.config.apiKey);

    this.connection = deepgram.listen.live({
      model: this.config.model,
      language: this.config.language,
      encoding: 'linear16',
      sample_rate: 8000,
      channels: 1,
      punctuate: true,
      interim_results: true,
      endpointing: false, // We handle VAD ourselves
      smart_format: true,
    });

    return new Promise<void>((resolve, reject) => {
      this.connection.on(LiveTranscriptionEvents.Open, () => {
        this.connected = true;
        this.logger.info('Deepgram STT connected');
        resolve();
      });

      this.connection.on(LiveTranscriptionEvents.Transcript, (data: any) => {
        const transcript = data.channel?.alternatives?.[0]?.transcript;
        if (transcript) {
          const isFinal = data.is_final === true;
          this.emit('transcript', { text: transcript, isFinal } satisfies TranscriptEvent);
        }
      });

      this.connection.on(LiveTranscriptionEvents.Error, (err: any) => {
        this.logger.error({ err }, 'Deepgram STT error');
        if (!this.connected) {
          reject(err);
        }
      });

      this.connection.on(LiveTranscriptionEvents.Close, () => {
        this.connected = false;
        this.logger.info('Deepgram STT closed');
        this.emit('close');
      });
    });
  }

  sendAudio(pcmBuffer: Buffer): void {
    if (this.connected && this.connection) {
      this.connection.send(pcmBuffer);
    }
  }

  async close(): Promise<void> {
    if (this.connection) {
      this.connection.requestClose();
      this.connection = null;
      this.connected = false;
    }
  }

  get isConnected(): boolean {
    return this.connected;
  }
}
