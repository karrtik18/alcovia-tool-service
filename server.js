'use strict';
const http = require('node:http');
const store = require('./src/store');
const { ToolError, invalid, notFound } = require('./src/errors');
const { callTool, toolCatalogue } = require('./src/tools');

async function readBody(req) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > 64 * 1024) throw invalid('Request exceeds 64 KiB.');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw invalid('Send a valid JSON body.');
  }
}

async function route(req) {
  const path = req.url.split('?')[0];
  if (req.method === 'GET' && path === '/tools') return toolCatalogue();
  if (req.method === 'GET' && path === '/health') {
    return { ok: true, data: { status: 'up', now: store.nowIso() } };
  }
  if (req.method === 'POST' && path === '/reset') {
    store.reset();
    return { ok: true, data: { reset: true, now: store.nowIso() } };
  }
  const match = /^\/tools\/([^/]+)$/.exec(path);
  if (req.method === 'POST' && match) {
    const data = callTool(match[1], await readBody(req));
    return { ok: true, data };
  }
  throw notFound('Unknown route. See GET /tools.');
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  try {
    res.end(JSON.stringify(await route(req)));
  } catch (err) {
    if (err instanceof ToolError) {
      res.end(JSON.stringify({ ok: false, error: { code: err.code, message: err.message } }));
    } else {
      res.statusCode = 500;
      console.error('Service failure', err.code || err.name);
      res.end(JSON.stringify({ ok: false, error: { code: 'invalid_request', message: 'Service error. Check state before retrying.' } }));
    }
  }
});

if (require.main === module) {
  server.listen(Number(process.env.PORT || 3000), '127.0.0.1', () => {
    console.log('Alcovia tools listening on http://127.0.0.1:' + server.address().port);
  });
}

module.exports = server;
