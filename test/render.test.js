'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const samples = require('../data/sample_calls.json');

const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'alcovia-demo-'));
const log = path.join(dir, 'actions_log.jsonl');
process.env.ALCOVIA_LOG_PATH = log;
process.env.RENDER = 'true';
const server = require('../server');
let base;

before(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = 'http://127.0.0.1:' + server.address().port;
});

after(() => {
  server.close();
  fs.rmSync(log, { force: true });
  fs.rmdirSync(dir);
});

async function post(route, body) {
  const response = await fetch(base + route, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  return response.json();
}

test('Render advertises demo limitations and serves all five sample reads', async () => {
  const catalogue = await (await fetch(base + '/')).json();
  assert.match(catalogue.notes[0], /Read-only/);
  assert.deepEqual(await (await fetch(base + '/tools')).json(), catalogue);
  assert.equal((await (await fetch(base + '/health')).json()).data.status, 'up');
  for (const { tool, request, response } of samples.slice(0, 5)) {
    assert.deepEqual(await post('/tools/' + tool, request), response);
  }
});

test('Render refuses all three valid actions and reset without touching the log', async () => {
  for (const { tool, request } of samples.slice(5)) {
    assert.equal((await post('/tools/' + tool, request)).error.code, 'forbidden');
  }
  assert.equal((await post('/reset', {})).error.code, 'forbidden');
  assert.equal(fs.existsSync(log), false);
});
