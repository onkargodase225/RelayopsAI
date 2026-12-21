const SENSITIVE_KEY_PATTERN =
  /^(authorization|proxy-authorization|cookie|set-cookie|x-api-key|api[-_]?key|secret|signing[-_]?secret|password|passphrase|token|access[-_]?token|refresh[-_]?token|client[-_]?secret|x-relayops-signature|credit[-_]?card|card[-_]?number|cvv|ssn)$/i;

const TOKEN_VALUE_PATTERNS = [
  /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi,
  /whsec_[A-Za-z0-9]+/gi,
  /sk_(?:live|test)_[A-Za-z0-9]+/gi,
  /AIza[0-9A-Za-z\-_]{35}/g,
];

export function redactString(input) {
  if (typeof input !== 'string') return input;
  let result = input;
  for (const pattern of TOKEN_VALUE_PATTERNS) {
    result = result.replace(pattern, '[REDACTED]');
  }
  return result;
}

export function redactObject(value, depth = 0) {
  if (depth > 8) return '[MAX_DEPTH]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return redactString(value);
  if (typeof value !== 'object') return value;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map((item) => redactObject(item, depth + 1));

  const output = {};
  for (const [key, val] of Object.entries(value)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      output[key] = '[REDACTED]';
    } else {
      output[key] = redactObject(val, depth + 1);
    }
  }
  return output;
}

export function truncateText(text, maxLength = 4000) {
  if (text === null || text === undefined) return '';
  const str = typeof text === 'string' ? text : JSON.stringify(text);
  if (str.length <= maxLength) return str;
  return `${str.slice(0, maxLength)}... [truncated ${str.length - maxLength} chars]`;
}

