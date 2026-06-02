import winston from 'winston';
import path from 'path';
import { fileURLToPath } from 'url';
import DailyRotateFile from 'winston-daily-rotate-file';

const { combine, timestamp, colorize, printf } = winston.format;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const logsDir = path.join(__dirname, '../../logs');

const consoleFormat = combine(
  colorize({ all: true }),
  timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  printf(
    ({ timestamp, level, message }) => `[${timestamp}] ${level}: ${message}`
  )
);

// Helper function to safely stringify objects with circular references
const safeStringify = (obj: unknown): string => {
  const seen = new WeakSet();
  return JSON.stringify(obj, (key, value) => {
    // Skip circular references
    if (typeof value === 'object' && value !== null) {
      if (seen.has(value)) {
        return '[Circular]';
      }
      seen.add(value);
    }
    // Skip functions and undefined
    if (typeof value === 'function') {
      return '[Function]';
    }
    // Skip complex objects that might have circular refs (like Request, Response)
    if (
      value &&
      typeof value === 'object' &&
      (value.constructor?.name === 'IncomingMessage' ||
        value.constructor?.name === 'ServerResponse' ||
        value.constructor?.name === 'ClientRequest' ||
        value.constructor?.name === 'Agent')
    ) {
      return `[${value.constructor?.name}]`;
    }
    return value;
  });
};

const fileFormat = combine(
  timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  printf(({ timestamp, level, message, ...meta }) => {
    try {
      const metaStr = Object.keys(meta).length ? ` ${safeStringify(meta)}` : '';
      return `[${timestamp}] ${level}: ${message}${metaStr}`;
    } catch (error) {
      // Fallback if stringify still fails
      const errorMsg = error instanceof Error ? error.message : String(error);
      return `[${timestamp}] ${level}: ${message} [Meta serialization failed: ${errorMsg}]`;
    }
  })
);

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  transports: [
    new winston.transports.Console({
      format: consoleFormat,
    }),

    // Daily rotating error logs
    new DailyRotateFile({
      filename: path.join(logsDir, 'error-%DATE%.log'),
      datePattern: 'YYYY-MM-DD',
      level: 'error',
      format: fileFormat,
      maxSize: '10m',
      maxFiles: '30d',
      zippedArchive: true,
    }),

    // Daily rotating info logs
    new DailyRotateFile({
      filename: path.join(logsDir, 'info-%DATE%.log'),
      datePattern: 'YYYY-MM-DD',
      level: 'info',
      format: fileFormat,
      maxSize: '10m',
      maxFiles: '7d',
      zippedArchive: true,
    }),
  ],

  exceptionHandlers: [
    new winston.transports.File({
      filename: path.join(logsDir, 'exceptions.log'),
      format: fileFormat,
    }),
  ],
  rejectionHandlers: [
    new winston.transports.File({
      filename: path.join(logsDir, 'rejections.log'),
      format: fileFormat,
    }),
  ],
});

export default logger;
