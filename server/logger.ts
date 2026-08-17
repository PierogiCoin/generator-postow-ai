import winston from 'winston';

const levels = {
  error: 0,
  warn: 1,
  info: 2,
  http: 3,
  debug: 4,
};

const colors = {
  error: 'red',
  warn: 'yellow',
  info: 'green',
  http: 'magenta',
  debug: 'blue',
};

winston.addColors(colors);

const level = () => {
  const env = process.env.NODE_ENV || 'development';
  return env === 'development' ? 'debug' : 'info';
};

const devFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.colorize({ all: true }),
  winston.format.printf((info) => `${info.timestamp} [${info.level}]: ${info.message}`)
);

const prodFormat = winston.format.combine(
  winston.format.timestamp(),
  winston.format.errors({ stack: true }),
  winston.format.json()
);

const logFormat = process.env.NODE_ENV === 'production' ? prodFormat : devFormat;

const transports: winston.transport[] = [
  new winston.transports.Console({
    format: process.env.NODE_ENV === 'production' ? prodFormat : devFormat,
  }),
];

const logger = winston.createLogger({
  level: level(),
  levels,
  format: logFormat,
  transports,
});

export const morganStream = {
  write: (message: string) => {
    logger.http(message.trim());
  },
};

export const logRequest = (
  req: { method: string; url: string; ip?: string; header: (name: string) => string | undefined },
  statusCode: number,
  duration: number
) => {
  logger.http('Request completed', {
    method: req.method,
    url: req.url,
    statusCode,
    duration: `${duration}ms`,
    ip: req.ip,
    userId: req.header('x-user-id') || 'anonymous',
  });
};

export const logAPICall = (provider: string, endpoint: string, duration: number, success: boolean) => {
  logger.info('API call', {
    provider,
    endpoint,
    duration: `${duration}ms`,
    success,
    timestamp: new Date().toISOString(),
  });
};

export const logCost = (userId: string, operation: string, cost: number, provider: string) => {
  logger.info('Cost tracking', {
    userId,
    operation,
    cost: `$${cost.toFixed(4)}`,
    provider,
    timestamp: new Date().toISOString(),
  });
};

export const logValidationError = (endpoint: string, errors: unknown[], ip: string) => {
  logger.warn('Validation failed', {
    endpoint,
    errors,
    ip,
    timestamp: new Date().toISOString(),
  });
};

export const logRateLimit = (endpoint: string, ip: string, userId?: string) => {
  logger.warn('Rate limit exceeded', {
    endpoint,
    ip,
    userId: userId || 'anonymous',
    timestamp: new Date().toISOString(),
  });
};

export default logger;
