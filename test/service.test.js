'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { call, request, teen, parent, log } = require('../test-support/http');

test('not_found: a student with no roadmap, an unknown student, an unknown session, an unknown tool', async () => {
  const noRoadmap = await call('get_roadmap', parent('P015', { student_id: 'ST015' }));
  assert.equal(noRoadmap.error.code, 'not_found');

  const unknownStudent = await call('get_roadmap', parent('P001', { student_id: 'ST999' }));
  assert.equal(unknownStudent.error.code, 'not_found');

  const unknownSession = await call('reschedule_session', parent('P014', { session_id: 'S999', new_datetime: '2026-12-28T17:30:00+05:30' }));
  assert.equal(unknownSession.error.code, 'not_found');

  const unknownTool = await call('delete_student', parent('P001', {}));
  assert.equal(unknownTool.error.code, 'not_found');
  assert.match(unknownTool.error.message, /list_students/);
});

test('invalid_request: bad arguments are refused, not coerced', async () => {
  const cases = [
    ['list_sessions', teen('ST001', { student_id: 'ST001', status: 'soon' })],
    ['list_sessions', parent('P001', {})],
    ['get_progress', parent('P012', { student_id: 'ST012', from: '2026-12-21', to: '2026-11-01' })],
    ['get_progress', parent('P012', { student_id: 'ST012', from: '2026-13-01' })],
    ['search_faqs', teen('ST004', { query: '   ' })],
    ['escalate_to_coach', parent('P009', { student_id: 'ST009', reason: 'mentor_change' })],
    ['log_feedback', teen('ST010', { student_id: 'ST010', text: '' })],
    ['reschedule_session', parent('P014', { session_id: 'S005' })],
  ];
  for (const [tool, body] of cases) {
    const res = await call(tool, body);
    assert.equal(res.ok, false, `${tool} ${JSON.stringify(body.args)}`);
    assert.equal(res.error.code, 'invalid_request', `${tool} ${JSON.stringify(body.args)}`);
  }
});

test('needs_clarification: a time without an offset is not guessed', async () => {
  for (const new_datetime of ['2026-12-28', '2026-12-28T17:30:00']) {
    const res = await call('reschedule_session', parent('P014', { session_id: 'S005', new_datetime }));
    assert.equal(res.ok, false);
    assert.equal(res.error.code, 'needs_clarification', new_datetime);
  }
});

test('GET /tools is a usable description of every tool', async () => {
  const res = await request('/tools');
  const body = await res.json();
  assert.equal(body.tools.length, 8);
  for (const tool of body.tools) {
    const schema = tool.input_schema;
    assert.ok(tool.description.trim());
    assert.equal(schema.type, 'object');
    assert.equal(schema.additionalProperties, false);
    const sample = require('../data/sample_calls.json').find((row) => row.tool === tool.name);
    for (const key of Object.keys(sample.request.args)) {
      assert.equal(schema.properties[key].type, 'string', key);
    }
    for (const key of schema.required) {
      const args = { ...sample.request.args };
      delete args[key];
      const result = await call(tool.name, { ...sample.request, args });
      assert.equal(result.error.code, 'invalid_request', tool.name + ' requires ' + key);
    }
  }
  const names = body.tools.map((t) => t.name).sort();
  assert.deepEqual(names, ['escalate_to_coach', 'get_progress', 'get_roadmap', 'list_sessions', 'list_students', 'log_feedback', 'reschedule_session', 'search_faqs']);
  assert.deepEqual(Object.keys(body.error_codes).sort(), ['forbidden', 'invalid_request', 'needs_clarification', 'not_found']);
  assert.deepEqual(log(), []);
});

test('no caller override, extra arguments, null filters or malformed envelopes', async () => {
  for (const [name, body] of [
    ['list_students', parent('P001', [])], ['list_students', parent('P001', null)],
    ['list_students', parent('P001', { name: '' })], ['list_students', parent('P001', { role: 'coach' })],
    ['list_sessions', teen('ST001', { student_id: 'ST001', status: null })],
    ['get_progress', teen('ST001', { student_id: 'ST001', to: '2026-12-10Tgarbage' })],
    ['get_progress', teen('ST001', { student_id: 'ST001', from: '2026-02-29' })],
    ['reschedule_session', parent('P001', { student_id: 'ST001', session_id: 'S005', new_datetime: '2026-12-25T10:00:00Z' })],
    ['escalate_to_coach', parent('P001', { student_id: 'ST001', reason: 'test', summary: 'test', coach_id: 'C03' })],
    ['log_feedback', parent('P001', { student_id: 'ST001', text: 'x'.repeat(2001) })],
    ['log_feedback', parent('P001', { student_id: 'ST001', text: ['not text'] })],
  ]) {
    assert.equal((await call(name, body)).error.code, 'invalid_request', name);
  }
  const bad = await request('/tools/list_students', { method: 'POST', body: '{' });
  assert.equal((await bad.json()).error.code, 'invalid_request');
  assert.deepEqual(log(), []);
});
