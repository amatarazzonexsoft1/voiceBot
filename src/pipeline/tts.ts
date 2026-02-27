import { EventEmitter } from 'node:events';
import WebSocket from 'ws';
import type { ElevenLabsConfig } from '../config.js';
import type pino from 'pino';

export class ElevenLabsTTS extends EventEmitter {
  private readonly config: ElevenLabsConfig;
  private readonly logger: pino.Logger;
  private ws: WebSocket | null = null;
  private connected = false;

  constructor(config: ElevenLabsConfig, logger: pino.Logger) {
    super();
    this.config = config;
    this.logger = logger.child({ component: 'tts' });
  }

  async connect(): Promise<void> {
    const url =
      `wss://api.elevenlabs.io/v1/text-to-speech/${this.config.voiceId}/stream-input` +
      `?model_id=${this.config.model}&output_format=pcm_16000`;

    return new Promise<void>((resolve, reject) => {
      this.ws = new WebSocket(url);

      this.ws.on('open', () => {
        this.connected = true;
        this.logger.info('ElevenLabs TTS WebSocket connected');

        // Send initialization message
        this.ws!.send(
          JSON.stringify({
            text: ' ',
            voice_settings: {
              stability: 0.5,
              similarity_boost: 0.75,
            },
            generation_config: {
              chunk_length_schedule: [50, 120, 200, 260],
            },
            xi_api_key: this.config.apiKey,
          }),
        );

        resolve();
      });

      this.ws.on('message', (data: WebSocket.Data) => {
        try {
          const msg = JSON.parse(data.toString());

          if (msg.audio) {
            // Decode base64 PCM audio (16kHz S16LE)
            const audioBuffer = Buffer.from(msg.audio, 'base64');
            this.emit('audio', audioBuffer);
          }

          if (msg.isFinal) {
            this.emit('done');
          }
        } catch (err) {
          this.logger.error({ err }, 'Error parsing TTS message');
        }
      });

      this.ws.on('error', (err) => {
        this.logger.error({ err }, 'ElevenLabs TTS error');
        if (!this.connected) {
          reject(err);
        }
      });

      this.ws.on('close', () => {
        this.connected = false;
        this.logger.debug('ElevenLabs TTS WebSocket closed');
      });
    });
  }

  sendText(text: string): void {
    if (!this.connected || !this.ws) return;

    this.ws.send(
      JSON.stringify({
        text: text + ' ',
        try_trigger_generation: true,
      }),
    );
  }

  flush(): void {
    if (!this.connected || !this.ws) return;

    this.ws.send(
      JSON.stringify({
        text: ' ',
        flush: true,
      }),
    );
  }

  async abort(): Promise<void> {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
      this.connected = false;
    }
    // Reconnect for next utterance
    await this.connect();
  }

  async close(): Promise<void> {
    if (this.ws) {
      // Send end-of-stream
      if (this.connected) {
        this.ws.send(JSON.stringify({ text: '' }));
      }
      this.ws.close();
      this.ws = null;
      this.connected = false;
    }
  }

  get isConnected(): boolean {
    return this.connected;
  }
}
