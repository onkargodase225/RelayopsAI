import request from 'supertest';
import { createApp } from '../src/app.js';

process.env.NODE_ENV = 'test';

describe('RelayOps AI API — Core HTTP & Validation Contract', () => {
  const app = createApp();

  test('GET /health/live returns 200 alive status', async () => {
    const res = await request(app).get('/health/live');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.status).toBe('alive');
    expect(res.headers['x-request-id']).toBeDefined();
  });

  test('GET /api/v1/health/ready returns 503 when MongoDB/Redis are disconnected', async () => {
    const res = await request(app).get('/api/v1/health/ready');
    expect(res.status).toBe(503);
    expect(res.body.ready).toBe(false);
    expect(res.body.checks.mongodb).toBe('down');
    expect(res.body.checks.redis).toBe('down');
  });

  test('Protected endpoints reject unauthenticated requests with 401', async () => {
    const endpoints = [
      ['get', '/api/v1/organizations/current'],
      ['get', '/api/v1/integrations'],
      ['get', '/api/v1/events'],
      ['get', '/api/v1/deliveries'],
      ['get', '/api/v1/analytics/overview'],
      ['get', '/api/v1/audit-logs'],
    ];

    for (const [method, path] of endpoints) {
      const res = await request(app)[method](path);
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    }
  });

  test('POST /api/v1/auth/register rejects invalid payload with 400 and field errors', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      name: 'A',
      email: 'not-an-email',
      password: 'short',
      organizationName: '',
    });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(Array.isArray(res.body.errors)).toBe(true);
    expect(res.body.errors.length).toBeGreaterThan(0);
  });

  test('POST /api/v1/auth/login rejects missing credentials with 400', async () => {
    const res = await request(app).post('/api/v1/auth/login').send({});
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  test('POST /api/v1/webhooks/:integrationId rejects malformed integrationId with 400', async () => {
    const res = await request(app)
      .post('/api/v1/webhooks/not-a-valid-objectid')
      .send({ eventId: 'evt_1', eventType: 'order.created', data: {} });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  test('POST /api/v1/webhooks/:integrationId rejects missing eventId with 400', async () => {
    const res = await request(app)
      .post('/api/v1/webhooks/507f1f77bcf86cd799439011')
      .send({ eventType: 'order.created', data: {} });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  test('Unknown routes return consistent 404 JSON envelope', async () => {
    const res = await request(app).get('/api/v1/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('NOT_FOUND');
  });

  test('Malformed JSON returns 400', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send('{bad-json');
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });
});

