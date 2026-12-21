/**
 * RelayOps AI — Local Mock Destination Receiver (Demo Helper)
 *
 * Lets you simulate destination outages during live demonstrations:
 *   - Start:             npm run mock-receiver
 *   - Force HTTP 500:    curl -X POST http://127.0.0.1:4001/control?status=500
 *   - Force HTTP 429:    curl -X POST http://127.0.0.1:4001/control?status=429
 *   - Force HTTP 400:    curl -X POST http://127.0.0.1:4001/control?status=400
 *   - Restore HTTP 200:  curl -X POST http://127.0.0.1:4001/control?status=200
 */
import http from 'node:http';

const PORT = Number(process.env.MOCK_PORT || 4001);
let responseStatus = 200;
const retryAfterSeconds = 3;
const received = [];

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);

  if (url.pathname === '/control' && req.method === 'POST') {
    const next = Number(url.searchParams.get('status'));
    if (Number.isInteger(next) && next >= 200 && next <= 599) {
      responseStatus = next;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ mode: responseStatus, receivedCount: received.length }));
    console.log(`[mock-receiver] Switched response mode -> HTTP ${responseStatus}`);
    return;
  }

  if (url.pathname === '/status') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ mode: responseStatus, received: received.slice(-20) }));
    return;
  }

  const chunks = [];
  req.on('data', (chunk) => chunks.push(chunk));
  req.on('end', () => {
    const raw = Buffer.concat(chunks).toString('utf8');
    const entry = {
      at: new Date().toISOString(),
      path: url.pathname,
      method: req.method,
      eventId: req.headers['x-relayops-event-id'],
      attempt: req.headers['x-relayops-attempt'],
      returnedStatus: responseStatus,
    };
    received.push(entry);
    console.log('[mock-receiver] Received webhook:', entry);

    const headers = { 'Content-Type': 'application/json' };
    if (responseStatus === 429) {
      headers['Retry-After'] = String(retryAfterSeconds);
    }

    res.writeHead(responseStatus, headers);
    if (responseStatus >= 200 && responseStatus < 300) {
      res.end(JSON.stringify({ received: true, path: url.pathname, eventId: entry.eventId }));
    } else if (responseStatus === 429) {
      res.end(JSON.stringify({ error: 'Rate limit exceeded', retryAfter: retryAfterSeconds }));
    } else if (responseStatus === 400) {
      res.end(JSON.stringify({ error: 'Invalid payload schema' }));
    } else {
      res.end(JSON.stringify({ error: 'Simulated downstream failure', bodyLength: raw.length }));
    }
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`RelayOps Mock Receiver listening on http://127.0.0.1:${PORT}`);
  console.log(`Current mode: HTTP ${responseStatus}`);
  console.log(`Switch mode:  POST http://127.0.0.1:${PORT}/control?status=500|429|400|200`);
});

