import { jest } from '@jest/globals';

process.env.NODE_ENV = 'test';
process.env.GEMINI_API_KEY = 'test-fake-key-do-not-expose';
process.env.GEMINI_MODEL = 'gemini-3.5-flash';

const { classifyGeminiError, callGeminiJson } = await import('../src/modules/ai/ai.service.js');

describe('Gemini AI Service — Error Handling & Security', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  test('classifyGeminiError detects timeout (AbortError)', () => {
    const err = new Error('The operation was aborted');
    err.name = 'AbortError';
    const result = classifyGeminiError({ err });
    expect(result.code).toBe('TIMEOUT');
    expect(result.reason).toContain('60s');
  });

  test('classifyGeminiError detects quota exceeded (HTTP 429 / RESOURCE_EXHAUSTED)', () => {
    const result = classifyGeminiError({
      httpStatus: 429,
      errorStatus: 'RESOURCE_EXHAUSTED',
      errorMessage: 'Quota exceeded for quota metric',
    });
    expect(result.code).toBe('QUOTA_EXCEEDED');
  });

  test('classifyGeminiError detects invalid API key (HTTP 401/403)', () => {
    expect(classifyGeminiError({ httpStatus: 401 }).code).toBe('INVALID_API_KEY');
    expect(
      classifyGeminiError({
        httpStatus: 400,
        errorMessage: 'API_KEY_INVALID: API key not valid',
      }).code,
    ).toBe('INVALID_API_KEY');
  });

  test('callGeminiJson sends key in x-goog-api-key header, never in URL, and validates JSON', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    summary: 'Upstream returned 500.',
                    possibleCauses: ['Database outage'],
                    suggestedActions: ['Check destination logs'],
                    severity: 'HIGH',
                  }),
                },
              ],
            },
          },
        ],
      }),
    });

    const outcome = await callGeminiJson('Analyze failure');
    expect(outcome.error).toBeNull();
    expect(outcome.result.provider).toBe('gemini:gemini-3.5-flash');
    expect(outcome.result.severity).toBe('HIGH');

    const [calledUrl, calledInit] = global.fetch.mock.calls[0];
    expect(calledUrl).not.toContain('key=');
    expect(calledUrl).not.toContain('test-fake-key-do-not-expose');
    expect(calledInit.headers['x-goog-api-key']).toBe('test-fake-key-do-not-expose');
  });

  test('callGeminiJson handles HTTP 429 quota exceeded without exposing API key', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({
        error: { status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded' },
      }),
    });

    const outcome = await callGeminiJson('Analyze failure');
    expect(outcome.result).toBeNull();
    expect(outcome.error.code).toBe('QUOTA_EXCEEDED');
    expect(JSON.stringify(outcome)).not.toContain('test-fake-key-do-not-expose');
  });

  test('callGeminiJson handles HTTP 403 invalid key without exposing API key', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({
        error: { status: 'PERMISSION_DENIED', message: 'Invalid API key' },
      }),
    });

    const outcome = await callGeminiJson('Analyze failure');
    expect(outcome.result).toBeNull();
    expect(outcome.error.code).toBe('INVALID_API_KEY');
    expect(JSON.stringify(outcome)).not.toContain('test-fake-key-do-not-expose');
  });

  test('callGeminiJson handles timeout (AbortError)', async () => {
    global.fetch = jest.fn().mockImplementation(
      (_url, { signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            const abortErr = new Error('The operation was aborted');
            abortErr.name = 'AbortError';
            reject(abortErr);
          });
        }),
    );

    const outcome = await callGeminiJson('Analyze failure', { timeoutMs: 20 });
    expect(outcome.result).toBeNull();
    expect(outcome.error.code).toBe('TIMEOUT');
  });
});
