import pino from 'pino';

export function createLogger(level: string = 'info'): pino.Logger {
  return pino({
    level,
    transport: {
      target: 'pino/file',
      options: { destination: 1 }, // stdout
    },
  });
}
