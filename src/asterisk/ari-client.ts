import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { AriClient } from '@ipcom/asterisk-ari';
import type { AriConfig, AudioSocketConfig } from '../config.js';
import type pino from 'pino';

export interface NewCallEvent {
  channelId: string;
  callerId: string;
  audioSocketUuid: string;
}

export class AriManager extends EventEmitter {
  private client: AriClient | null = null;
  private readonly config: AriConfig;
  private readonly audioSocketConfig: AudioSocketConfig;
  private readonly logger: pino.Logger;

  constructor(config: AriConfig, audioSocketConfig: AudioSocketConfig, logger: pino.Logger) {
    super();
    this.config = config;
    this.audioSocketConfig = audioSocketConfig;
    this.logger = logger.child({ component: 'ari' });
  }

  async connect(): Promise<void> {
    this.client = new AriClient({
      host: this.config.host,
      port: this.config.port,
      username: this.config.username,
      password: this.config.password,
      secure: false,
    });

    await this.client.connectWebSocket([this.config.app]);
    this.logger.info('ARI WebSocket connected');

    this.client.on('StasisStart', async (event: any) => {
      const channel = event.channel;
      const channelId = channel?.id;

      if (!channelId) {
        this.logger.warn('StasisStart event with no channel ID');
        return;
      }

      // Skip AudioSocket channels we originated ourselves
      const channelName: string = channel?.name || '';
      if (channelName.startsWith('AudioSocket/')) {
        this.logger.debug({ channelId }, 'Skipping AudioSocket channel StasisStart');
        return;
      }

      const callerId = channel?.caller?.number || 'unknown';
      this.logger.info({ channelId, callerId }, 'Incoming call');

      try {
        await this.handleIncomingCall(channelId, callerId);
      } catch (err) {
        this.logger.error({ err, channelId }, 'Error handling incoming call');
      }
    });

    this.client.on('StasisEnd', (event: any) => {
      const channelId = event.channel?.id;
      if (channelId) {
        this.logger.info({ channelId }, 'Call ended');
        this.emit('callEnd', { channelId });
      }
    });
  }

  private async handleIncomingCall(channelId: string, callerId: string): Promise<void> {
    if (!this.client) throw new Error('ARI client not connected');

    const uuid = randomUUID();
    const audioSocketHost = this.audioSocketConfig.host === '0.0.0.0'
      ? 'voicebot'  // Use Docker service name
      : this.audioSocketConfig.host;
    const audioSocketEndpoint = `AudioSocket/${audioSocketHost}:${this.audioSocketConfig.port}/${uuid}`;

    // Answer the incoming channel
    await this.client.channels.answerChannel(channelId);

    // Create a mixing bridge
    const bridge = await this.client.bridges.createBridge({
      type: 'mixing',
      name: `bridge-${uuid}`,
    });

    // Add incoming channel to bridge
    await this.client.bridges.addChannels(bridge.id, { channel: channelId });

    // Originate an AudioSocket channel into the Stasis app
    const audioChannel = await this.client.channels.originate({
      endpoint: audioSocketEndpoint,
      app: this.config.app,
    });

    // Add AudioSocket channel to bridge
    await this.client.bridges.addChannels(bridge.id, { channel: audioChannel.id });

    this.logger.info({ channelId, uuid, audioSocketEndpoint }, 'Call bridged to AudioSocket');

    this.emit('newCall', {
      channelId,
      callerId,
      audioSocketUuid: uuid,
    } satisfies NewCallEvent);
  }

  async disconnect(): Promise<void> {
    if (this.client) {
      await this.client.closeWebSocket();
      this.client = null;
      this.logger.info('ARI disconnected');
    }
  }
}
