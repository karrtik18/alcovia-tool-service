'use strict';
// Each test talks to a real HTTP listener. Keep resets away from a running service.
const { before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const tempDir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'alcovia-'));
process.env.ALCOVIA_LOG_PATH = path.join(tempDir, 'actions_log.jsonl');
// Render also sets this during builds. Exercise the full local contract here.
delete process.env.RENDER;
const server = require('../server');
const store = require('../src/store');

let base;

before(async () => {
  server.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.close();
  fs.rmSync(store.LOG_PATH, { force: true });
  fs.rmdirSync(tempDir);
});

beforeEach(async () => {
  const res = await fetch(`${base}/reset`, { method: 'POST' });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).data.reset, true);
});

async function call(tool, body) {
  const res = await fetch(`${base}/tools/${tool}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  assert.equal(res.status, 200);
  return res.json();
}

const parent = (id, args) => ({ caller_id: id, role: 'parent', args });
const teen = (id, args) => ({ caller_id: id, role: 'teen', args });
const coach = (id, args) => ({ caller_id: id, role: 'coach', args });

const log = () => fs.readFileSync(store.LOG_PATH, 'utf8').split('\n').filter(Boolean).map(JSON.parse);
const move = (parentId, session_id, new_datetime) =>
  call('reschedule_session', parent(parentId, { session_id, new_datetime }));

const request = (route, options) => fetch(base + route, options);
module.exports = { call, request, teen, parent, coach, move, log };
