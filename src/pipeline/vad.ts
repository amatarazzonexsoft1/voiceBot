import { calculateRMS } from '../utils/audio.js';

export type VadEvent = { type: 'speech-start' } | { type: 'speech-end' };

type VadState = 'idle' | 'speaking' | 'silence-after-speech';

const FRAME_DURATION_MS = 20; // 320 bytes at 8kHz 16-bit = 20ms

export class EnergyVAD {
  private state: VadState = 'idle';
  private silenceThreshold: number;
  private silenceDurationMs: number;
  private speechMinDurationMs: number;
  private silenceAccumulatedMs = 0;
  private speechAccumulatedMs = 0;

  constructor(config: {
    silenceThreshold: number;
    silenceDurationMs: number;
    speechMinDurationMs: number;
  }) {
    this.silenceThreshold = config.silenceThreshold;
    this.silenceDurationMs = config.silenceDurationMs;
    this.speechMinDurationMs = config.speechMinDurationMs;
  }

  processFrame(pcm16Buffer: Buffer): VadEvent | null {
    const rms = calculateRMS(pcm16Buffer);
    const isSpeech = rms > this.silenceThreshold;

    switch (this.state) {
      case 'idle':
        if (isSpeech) {
          this.state = 'speaking';
          this.speechAccumulatedMs = FRAME_DURATION_MS;
          this.silenceAccumulatedMs = 0;
          return { type: 'speech-start' };
        }
        return null;

      case 'speaking':
        if (isSpeech) {
          this.speechAccumulatedMs += FRAME_DURATION_MS;
        } else {
          this.state = 'silence-after-speech';
          this.silenceAccumulatedMs = FRAME_DURATION_MS;
        }
        return null;

      case 'silence-after-speech':
        if (isSpeech) {
          // False alarm — back to speaking
          this.state = 'speaking';
          this.speechAccumulatedMs += FRAME_DURATION_MS;
          this.silenceAccumulatedMs = 0;
          return null;
        }

        this.silenceAccumulatedMs += FRAME_DURATION_MS;

        if (this.silenceAccumulatedMs >= this.silenceDurationMs) {
          // Check minimum speech duration
          if (this.speechAccumulatedMs >= this.speechMinDurationMs) {
            this.state = 'idle';
            this.speechAccumulatedMs = 0;
            this.silenceAccumulatedMs = 0;
            return { type: 'speech-end' };
          }
          // Too short — discard as noise
          this.state = 'idle';
          this.speechAccumulatedMs = 0;
          this.silenceAccumulatedMs = 0;
        }
        return null;
    }
  }

  reset(): void {
    this.state = 'idle';
    this.speechAccumulatedMs = 0;
    this.silenceAccumulatedMs = 0;
  }

  isSpeaking(): boolean {
    return this.state === 'speaking' || this.state === 'silence-after-speech';
  }
}
