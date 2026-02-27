import { loadConfig } from './config.js';
import { createLogger } from './utils/logger.js';
import { AriManager } from './asterisk/ari-client.js';
import { AudioSocketServer, type AudioSocketConnection } from './asterisk/audio-socket.js';
import { createLLMProvider } from './pipeline/llm.js';
import { CallSession } from './session/call-session.js';

const config = loadConfig();
const logger = createLogger(config.logLevel);

logger.info('Cavallo VoiceBot starting...');
logger.info({ provider: config.llm.provider, model: config.llm.model }, 'LLM configured');

const sessions = new Map<string, CallSession>();

async function main(): Promise<void> {
  const llm = createLLMProvider(config.llm);

  // Start AudioSocket TCP server
  const audioServer = new AudioSocketServer(config.audioSocket, logger);
  audioServer.start();

  // Handle new AudioSocket connections
  audioServer.on('connection', (conn: AudioSocketConnection) => {
    conn.on('uuid', (uuid: string) => {
      logger.info({ uuid }, 'AudioSocket connection matched');

      const session = new CallSession(conn, llm, config, logger);
      sessions.set(uuid, session);

      session.on('end', () => {
        sessions.delete(uuid);
        logger.info({ uuid, activeSessions: sessions.size }, 'Session ended');
      });

      session.start().catch((err) => {
        logger.error({ err, uuid }, 'Failed to start session');
        sessions.delete(uuid);
      });
    });

    conn.on('hangup', () => {
      logger.debug('AudioSocket connection hangup');
    });
  });

  // Connect to Asterisk ARI
  const ari = new AriManager(config.ari, config.audioSocket, logger);

  const connectAri = async (): Promise<void> => {
    let retryDelay = 1000;
    const maxDelay = 30000;

    while (true) {
      try {
        await ari.connect();
        logger.info('ARI connected successfully');
        return;
      } catch (err) {
        logger.warn({ err, retryMs: retryDelay }, 'ARI connection failed, retrying...');
        await new Promise((resolve) => setTimeout(resolve, retryDelay));
        retryDelay = Math.min(retryDelay * 2, maxDelay);
      }
    }
  };

  await connectAri();

  logger.info('Cavallo VoiceBot ready — waiting for calls');

  // Graceful shutdown
  const shutdown = async (signal: string): Promise<void> => {
    logger.info({ signal }, 'Shutting down...');

    // Stop all active sessions
    const stopPromises = Array.from(sessions.values()).map((s) => s.stop());
    await Promise.allSettled(stopPromises);

    audioServer.stop();
    await ari.disconnect();

    logger.info('Shutdown complete');
    process.exit(0);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  logger.fatal(err, 'Fatal error');
  process.exit(1);
});
