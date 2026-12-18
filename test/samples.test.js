'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { call } = require('../test-support/http');

for (const { tool, request, response } of require('../data/sample_calls.json')) {
  test('sample response matches exactly for ' + tool, async () => {
    assert.deepEqual(await call(tool, request), response);
  });
}
