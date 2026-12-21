import dns from 'node:dns/promises';
import net from 'node:net';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata',
]);

export function isPrivateOrReservedIp(ip) {
  if (!ip || typeof ip !== 'string') return true;
  // Normalize IPv4-mapped IPv6 addresses (e.g., ::ffff:127.0.0.1)
  const normalized = ip.startsWith('::ffff:') ? ip.slice(7) : ip;

  const ipVersion = net.isIP(normalized);
  if (ipVersion === 4) {
    const octets = normalized.split('.').map(Number);
    if (octets.length !== 4 || octets.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = octets;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
    if (a === 127) return true; // Loopback 127.0.0.0/8
    if (a === 169 && b === 254) return true; // Link-local / Cloud metadata 169.254.0.0/16
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }

  if (ipVersion === 6) {
    const lower = normalized.toLowerCase();
    if (lower === '::' || lower === '::1') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // Unique local
    if (lower.startsWith('fe80:')) return true; // Link-local
    if (lower.startsWith('ff')) return true; // Multicast
    return false;
  }

  return true;
}

export function validateDestinationUrlSyntax(urlString, { allowPrivate = false } = {}) {
  let parsed;
  try {
    parsed = new URL(urlString);
  } catch {
    return { valid: false, reason: 'Invalid URL format' };
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return { valid: false, reason: 'Only http and https protocols are allowed' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, reason: 'Credentials in destination URL are not allowed' };
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');

  if (!allowPrivate) {
    if (BLOCKED_HOSTNAMES.has(hostname) || hostname.endsWith('.localhost') || hostname.endsWith('.local')) {
      return { valid: false, reason: 'Destination hostname is not permitted' };
    }
    if (net.isIP(hostname) && isPrivateOrReservedIp(hostname)) {
      return { valid: false, reason: 'Destination IP address is in a private or reserved range' };
    }
  }

  return { valid: true, url: parsed };
}

/**
 * Validates URL syntax AND resolves DNS records to defend against SSRF / DNS rebinding.
 */
export async function validateDestinationUrl(urlString, { allowPrivate = false } = {}) {
  const syntaxCheck = validateDestinationUrlSyntax(urlString, { allowPrivate });
  if (!syntaxCheck.valid) return syntaxCheck;

  if (allowPrivate) return syntaxCheck;

  const hostname = syntaxCheck.url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(hostname)) {
    return isPrivateOrReservedIp(hostname)
      ? { valid: false, reason: 'Destination IP address is blocked' }
      : syntaxCheck;
  }

  try {
    const records = await dns.lookup(hostname, { all: true, verbatim: true });
    if (!records.length) {
      return { valid: false, reason: 'Destination hostname could not be resolved' };
    }
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        return { valid: false, reason: 'Destination resolves to a blocked private/reserved IP' };
      }
    }
    return syntaxCheck;
  } catch {
    return { valid: false, reason: 'DNS resolution failed for destination hostname' };
  }
}

