export class ApiError extends Error {
  constructor(statusCode, message, errors = null, code = null) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.errors = errors;
    this.code = code;
    this.isOperational = true;
    Error.captureStackTrace?.(this, this.constructor);
  }

  static badRequest(message = 'Bad request', errors = null) {
    return new ApiError(400, message, errors, 'BAD_REQUEST');
  }

  static unauthorized(message = 'Authentication required') {
    return new ApiError(401, message, null, 'UNAUTHORIZED');
  }

  static forbidden(message = 'Insufficient permissions') {
    return new ApiError(403, message, null, 'FORBIDDEN');
  }

  static notFound(message = 'Resource not found') {
    return new ApiError(404, message, null, 'NOT_FOUND');
  }

  static conflict(message = 'Resource conflict', code = 'CONFLICT') {
    return new ApiError(409, message, null, code);
  }

  static tooManyRequests(message = 'Too many requests') {
    return new ApiError(429, message, null, 'RATE_LIMITED');
  }

  static serviceUnavailable(message = 'Service temporarily unavailable') {
    return new ApiError(503, message, null, 'SERVICE_UNAVAILABLE');
  }
}

