'use strict';
const http = require('node:http');
const store = require('./src/store');
const { ToolError, invalid, notFound, forbidden } = require('./src/errors');
const { callTool, toolCatalogue } = require('./src/tools');
const onRender = process.env.RENDER === 'true';
const publicReads = new Set(['list_students', 'get_roadmap', 'list_sessions', 'get_progress', 'search_faqs']);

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
  if (req.method === 'GET' && (path === '/tools' || path === '/')) {
    const catalogue = toolCatalogue();
    if (onRender) catalogue.notes.unshift('Read-only synthetic demo. Run locally to test actions and reset.');
    return catalogue;
  }
  if (req.method === 'GET' && path === '/health') {
    return { ok: true, data: { status: 'up', now: store.nowIso() } };
  }
  const match = /^\/tools\/([^/]+)$/.exec(path);
  // The public demo has no trusted login. Only explicitly listed reads can run.
  if (onRender && req.method === 'POST' && !publicReads.has(match?.[1])) {
    throw forbidden('Read-only demo. Run the service locally to use actions and reset.');
  }
  if (req.method === 'POST' && path === '/reset') {
    store.reset();
    return { ok: true, data: { reset: true, now: store.nowIso() } };
  }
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
  const host = onRender ? '0.0.0.0' : '127.0.0.1';
  server.listen(Number(process.env.PORT || 3000), host, () => {
    console.log('Alcovia tools listening on ' + host + ':' + server.address().port);
  });
}

module.exports = server;
