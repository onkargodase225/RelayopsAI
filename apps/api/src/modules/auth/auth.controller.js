import { env } from '../../config/env.js';
import { sendSuccess } from '../../utils/ApiResponse.js';
import {
  registerUser,
  loginUser,
  refreshSession,
  logoutUser,
  getCurrentProfile,
} from './auth.service.js';

const REFRESH_COOKIE_NAME = 'relayops_refresh';

function getRefreshCookieOptions() {
  return {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: env.isProduction ? 'none' : 'lax',
    path: '/',
  };
}

function setRefreshCookie(res, token) {
  res.cookie(REFRESH_COOKIE_NAME, token, {
    ...getRefreshCookieOptions(),
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE_NAME, getRefreshCookieOptions());
}

export async function register(req, res) {
  const result = await registerUser({
    ...req.validatedBody,
    ipAddress: req.ip,
  });
  setRefreshCookie(res, result.refreshToken);
  return sendSuccess(res, {
    statusCode: 201,
    message: 'Account and organization created successfully',
    data: {
      user: result.user,
      organization: result.organization,
      role: result.role,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
    },
  });
}

export async function login(req, res) {
  const result = await loginUser(req.validatedBody);
  setRefreshCookie(res, result.refreshToken);
  return sendSuccess(res, {
    message: 'Signed in successfully',
    data: {
      user: result.user,
      organization: result.organization,
      role: result.role,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
    },
  });
}

export async function refresh(req, res) {
  const token = req.cookies?.[REFRESH_COOKIE_NAME] || req.validatedBody?.refreshToken;
  const result = await refreshSession(token);
  setRefreshCookie(res, result.refreshToken);
  return sendSuccess(res, {
    message: 'Session refreshed',
    data: {
      user: result.user,
      organization: result.organization,
      role: result.role,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
    },
  });
}

export async function logout(req, res) {
  const token = req.cookies?.[REFRESH_COOKIE_NAME] || req.body?.refreshToken;
  await logoutUser(token);
  clearRefreshCookie(res);
  return sendSuccess(res, { message: 'Signed out successfully' });
}

export async function me(req, res) {
  const profile = await getCurrentProfile(req.auth);
  return sendSuccess(res, { message: 'Profile fetched', data: profile });
}

