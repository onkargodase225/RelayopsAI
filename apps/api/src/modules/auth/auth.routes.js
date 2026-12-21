import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { createAuthRateLimiter } from '../../middlewares/rateLimit.middleware.js';
import { asyncHandler } from '../../utils/ApiResponse.js';
import { registerSchema, loginSchema, refreshSchema } from './auth.validation.js';
import * as authController from './auth.controller.js';

export const authRoutes = Router();

const authLimiter = createAuthRateLimiter();

authRoutes.post('/register', authLimiter, validate({ body: registerSchema }), asyncHandler(authController.register));
authRoutes.post('/login', authLimiter, validate({ body: loginSchema }), asyncHandler(authController.login));
authRoutes.post('/refresh', authLimiter, validate({ body: refreshSchema }), asyncHandler(authController.refresh));
authRoutes.post('/logout', asyncHandler(authController.logout));
authRoutes.get('/me', authenticate, asyncHandler(authController.me));

