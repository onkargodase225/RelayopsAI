import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { ApiError } from '../utils/ApiError.js';

export function notFoundHandler(req, _res, next) {
  next(ApiError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
}

export function errorHandler(err, req, res, _next) {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal server error';
  let errors = err.errors || undefined;

  // Mongoose duplicate key
  if (err.code === 11000) {
    statusCode = 409;
    const fields = Object.keys(err.keyPattern || {});
    message = fields.length ? `Duplicate value for: ${fields.join(', ')}` : 'Resource already exists';
  }

  // Mongoose validation / cast error
  if (err.name === 'ValidationError') {
    statusCode = 400;
    message = 'Validation failed';
    errors = Object.values(err.errors || {}).map((e) => ({ field: e.path, message: e.message }));
  } else if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid identifier for ${err.path}`;
  }

  // Body parser JSON syntax or payload too large
  if (err.type === 'entity.parse.failed') {
    statusCode = 400;
    message = 'Malformed JSON payload';
  } else if (err.type === 'entity.too.large') {
    statusCode = 413;
    message = 'Payload exceeds maximum allowed size';
  }

  if (statusCode >= 500) {
    logger.error({ reqId: req.id, err: err.message, stack: env.isProduction ? undefined : err.stack }, 'Unhandled API error');
    if (env.isProduction) {
      message = 'Internal server error';
    }
  } else {
    logger.warn({ reqId: req.id, statusCode, message, path: req.originalUrl }, 'Handled API error');
  }

  const body = {
    success: false,
    message,
    requestId: req.id,
  };
  if (errors) body.errors = errors;
  if (err.code && typeof err.code === 'string') body.code = err.code;

  return res.status(statusCode).json(body);
}

