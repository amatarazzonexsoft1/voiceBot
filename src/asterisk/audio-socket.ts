import { EventEmitter } from 'node:events';
import net from 'node:net';
import type pino from 'pino';

// AudioSocket TLV message types
const MSG_HANGUP = 0x00;
const MSG_UUID = 0x01;
const MSG_DTMF = 0x03;
const MSG_AUDIO = 0x10;
const MSG_ERROR = 0xff;

const TLV_HEADER_SIZE = 3; // 1 byte type + 2 bytes length (big-endian)

export class AudioSocketConnection extends EventEmitter {
  uuid: string = '';
  private socket: net.Socket;
  private buffer: Buffer = Buffer.alloc(0);
  private logger: pino.Logger;
  private closed = false;

  constructor(socket: net.Socket, logger: pino.Logger) {
    super();
    this.socket = socket;
    this.logger = logger;

    socket.setNoDelay(true);

    socket.on('data', (data) => this.onData(data));
    socket.on('close', () => this.onClose());
    socket.on('error', (err) => {
      this.logger.error({ err }, 'AudioSocket connection error');
      this.emit('error', err);
    });
  }

  private onData(data: Buffer): void {
    this.buffer = Buffer.concat([this.buffer, data]);
    this.parseMessages();
  }

  private parseMessages(): void {
    while (this.buffer.length >= TLV_HEADER_SIZE) {
      const type = this.buffer[0];
      const length = this.buffer.readUInt16BE(1);

      // Wait for full payload
      if (this.buffer.length < TLV_HEADER_SIZE + length) {
        break;
      }

      const payload = this.buffer.subarray(TLV_HEADER_SIZE, TLV_HEADER_SIZE + length);
      this.buffer = this.buffer.subarray(TLV_HEADER_SIZE + length);

      this.handleMessage(type, payload);
    }
  }

  private handleMessage(type: number, payload: Buffer): void {
    switch (type) {
      case MSG_UUID:
        this.uuid = payload.toString('utf-8').replace(/\0/g, '');
        this.logger.info({ uuid: this.uuid }, 'AudioSocket UUID received');
        this.emit('uuid', this.uuid);
        break;

      case MSG_AUDIO:
        this.emit('audio', Buffer.from(payload));
        break;

      case MSG_DTMF:
        const digit = payload.toString('utf-8').charAt(0);
        this.logger.debug({ digit }, 'DTMF received');
        this.emit('dtmf', digit);
        break;

      case MSG_HANGUP:
        this.logger.info({ uuid: this.uuid }, 'AudioSocket hangup');
        this.emit('hangup');
        break;

      case MSG_ERROR:
        this.logger.error({ uuid: this.uuid, payload: payload.toString() }, 'AudioSocket error message');
        this.emit('error', new Error(`AudioSocket error: ${payload.toString()}`));
        break;

      default:
        this.logger.warn({ type, uuid: this.uuid }, 'Unknown AudioSocket message type');
    }
  }

  sendAudio(pcmBuffer: Buffer): void {
    if (this.closed) return;

    const header = Buffer.alloc(TLV_HEADER_SIZE);
    header[0] = MSG_AUDIO;
    header.writeUInt16BE(pcmBuffer.length, 1);

    this.socket.write(Buffer.concat([header, pcmBuffer]));
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;

    // Send hangup message
    const hangup = Buffer.alloc(TLV_HEADER_SIZE);
    hangup[0] = MSG_HANGUP;
    hangup.writeUInt16BE(0, 1);

    try {
      this.socket.write(hangup);
      this.socket.end();
    } catch {
      // Socket may already be closed
    }
  }

  private onClose(): void {
    this.closed = true;
    this.emit('close');
  }

  get isConnected(): boolean {
    return !this.closed;
  }
}

export class AudioSocketServer extends EventEmitter {
  private server: net.Server | null = null;
  private readonly host: string;
  private readonly port: number;
  private readonly logger: pino.Logger;

  constructor(config: { host: string; port: number }, logger: pino.Logger) {
    super();
    this.host = config.host;
    this.port = config.port;
    this.logger = logger.child({ component: 'audiosocket' });
  }

  start(): void {
    this.server = net.createServer((socket) => {
      const connLogger = this.logger.child({ remote: `${socket.remoteAddress}:${socket.remotePort}` });
      connLogger.info('New AudioSocket connection');

      const connection = new AudioSocketConnection(socket, connLogger);
      this.emit('connection', connection);
    });

    this.server.listen(this.port, this.host, () => {
      this.logger.info({ host: this.host, port: this.port }, 'AudioSocket server listening');
    });

    this.server.on('error', (err) => {
      this.logger.error({ err }, 'AudioSocket server error');
    });
  }

  stop(): void {
    if (this.server) {
      this.server.close();
      this.server = null;
      this.logger.info('AudioSocket server stopped');
    }
  }
}
