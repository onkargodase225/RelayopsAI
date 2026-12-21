import crypto from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;

/**
 * Derives a consistent 32-byte key buffer from either a 64-char hex string
 * or an arbitrary passphrase/string using SHA-256.
 */
export function deriveEncryptionKey(rawKey) {
  if (!rawKey || typeof rawKey !== 'string') {
    throw new Error('ENCRYPTION_KEY must be a non-empty string');
  }
  if (/^[0-9a-fA-F]{64}$/.test(rawKey)) {
    return Buffer.from(rawKey, 'hex');
  }
  return crypto.createHash('sha256').update(rawKey, 'utf8').digest();
}

export function encryptSecret(plaintext, rawKey) {
  const key = deriveEncryptionKey(rawKey);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(payload, rawKey) {
  if (!payload || typeof payload !== 'string') {
    throw new Error('Invalid encrypted secret payload');
  }
  const parts = payload.split(':');
  if (parts.length !== 3) {
    throw new Error('Malformed encrypted secret payload');
  }
  const [ivHex, authTagHex, dataHex] = parts;
  const key = deriveEncryptionKey(rawKey);
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(authTagHex, 'hex');
  const encrypted = Buffer.from(dataHex, 'hex');
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString('utf8');
}

export function generateSigningSecret() {
  return `whsec_${crypto.randomBytes(24).toString('hex')}`;
}

export function computeHmacSignature(rawBody, secret, timestamp) {
  const bodyStr = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody);
  const message = timestamp ? `${timestamp}.${bodyStr}` : bodyStr;
  return crypto.createHmac('sha256', secret).update(message, 'utf8').digest('hex');
}

export function buildSignatureHeader(rawBody, secret, timestamp = Math.floor(Date.now() / 1000)) {
  const sig = computeHmacSignature(rawBody, secret, timestamp);
  return `t=${timestamp},v1=${sig}`;
}

/**
 * Supports two header formats:
 *   1. Timestamped: "t=<unix_seconds>,v1=<hex>"
 *   2. Plain: "sha256=<hex>" or "<hex>"
 * Uses constant-time comparison to prevent timing side-channels.
 */
export function verifyWebhookSignature({
  rawBody,
  secret,
  signatureHeader,
  toleranceSeconds = 300,
  nowSeconds = Math.floor(Date.now() / 1000),
}) {
  if (!signatureHeader || typeof signatureHeader !== 'string') {
    return { valid: false, reason: 'Missing signature header' };
  }

  const trimmed = signatureHeader.trim();

  // Format 1: t=<ts>,v1=<hex>
  if (trimmed.includes('t=') && trimmed.includes('v1=')) {
    const parts = Object.fromEntries(
      trimmed.split(',').map((segment) => {
        const idx = segment.indexOf('=');
        return idx > -1 ? [segment.slice(0, idx).trim(), segment.slice(idx + 1).trim()] : ['', ''];
      }),
    );
    const ts = Number(parts.t);
    const provided = parts.v1;
    if (!Number.isFinite(ts) || !provided) {
      return { valid: false, reason: 'Malformed timestamped signature header' };
    }
    if (toleranceSeconds > 0 && Math.abs(nowSeconds - ts) > toleranceSeconds) {
      return { valid: false, reason: 'Signature timestamp outside allowed tolerance window' };
    }
    const expected = computeHmacSignature(rawBody, secret, ts);
    return safeHexEqual(provided, expected)
      ? { valid: true }
      : { valid: false, reason: 'Signature mismatch' };
  }

  // Format 2: sha256=<hex> or raw <hex>
  const provided = trimmed.startsWith('sha256=') ? trimmed.slice(7).trim() : trimmed;
  const expected = computeHmacSignature(rawBody, secret, null);
  return safeHexEqual(provided, expected)
    ? { valid: true }
    : { valid: false, reason: 'Signature mismatch' };
}

function safeHexEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  try {
    const bufA = Buffer.from(a, 'hex');
    const bufB = Buffer.from(b, 'hex');
    if (bufA.length !== bufB.length || bufA.length === 0) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(String(token), 'utf8').digest('hex');
}

