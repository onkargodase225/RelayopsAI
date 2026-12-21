import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import pinoHttp from 'pino-http';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { requestIdMiddleware } from './middlewares/requestId.middleware.js';
import { createApiRateLimiter } from './middlewares/rateLimit.middleware.js';
import { notFoundHandler, errorHandler } from './middlewares/error.middleware.js';
import { healthRoutes } from './modules/health/health.routes.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { organizationRoutes } from './modules/organizations/organization.routes.js';
import { integrationRoutes } from './modules/integrations/integration.routes.js';
import { webhookRoutes } from './modules/webhooks/webhook.routes.js';
import { eventRoutes } from './modules/events/event.routes.js';
import { deliveryRoutes } from './modules/deliveries/delivery.routes.js';
import { analyticsRoutes } from './modules/analytics/analytics.routes.js';
import { aiRoutes } from './modules/ai/ai.routes.js';
import { auditRoutes } from './modules/audit/audit.routes.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(requestIdMiddleware);
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow requests with no origin (curl, Postman, server-to-server webhooks)
        const normalizedOrigin = origin ? origin.replace(/\/+$/, '') : origin;
        if (
          !normalizedOrigin ||
          env.clientOrigins.includes(normalizedOrigin) ||
          env.clientOrigins.includes('*')
        ) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      credentials: true,
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id', 'X-RelayOps-Signature', 'X-Webhook-Signature'],
    }),
  );

  if (!env.isTest) {
    app.use(
      pinoHttp({
        logger,
        genReqId: (req) => req.id,
        autoLogging: {
          ignore: (req) => req.url.includes('/health/live'),
        },
      }),
    );
  }

  app.use(cookieParser());

  // Preserve exact raw body for HMAC webhook signature verification
  app.use(
    express.json({
      limit: `${env.WEBHOOK_MAX_BODY_BYTES}b`,
      verify: (req, _res, buf) => {
        req.rawBody = buf;
      },
    }),
  );

  // Health endpoints (both versioned and root alias for load balancers/Docker)
  app.use('/health', healthRoutes);
  app.use('/api/v1/health', healthRoutes);

  // Versioned REST API
  const v1 = express.Router();
  v1.use('/webhooks', webhookRoutes);
  v1.use(createApiRateLimiter());
  v1.use('/auth', authRoutes);
  v1.use('/organizations', organizationRoutes);
  v1.use('/integrations', integrationRoutes);
  v1.use('/events', eventRoutes);
  v1.use('/deliveries', deliveryRoutes);
  v1.use('/analytics', analyticsRoutes);
  v1.use('/ai', aiRoutes);
  v1.use('/audit-logs', auditRoutes);

  app.use('/api/v1', v1);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
