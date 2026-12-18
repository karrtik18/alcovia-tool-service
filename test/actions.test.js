'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { call, request, teen, parent, coach, move, log } = require('../test-support/http');

const { execFileSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const store = require('../src/store');

test('a session that is cancelled, or already past, cannot be rescheduled', async () => {
  // S009 is cancelled and in the future; S006 is in the past but still marked scheduled.
  const cancelled = await call('reschedule_session', parent('P005', { session_id: 'S009', new_datetime: '2026-12-30T17:00:00+05:30' }));
  assert.equal(cancelled.error.code, 'invalid_request');
  assert.match(cancelled.error.message, /cancelled/);

  const past = await call('reschedule_session', parent('P002', { session_id: 'S006', new_datetime: '2026-12-30T17:00:00+05:30' }));
  assert.equal(past.error.code, 'invalid_request');
  assert.match(past.error.message, /passed/);

  const intoPast = await call('reschedule_session', parent('P014', { session_id: 'S005', new_datetime: '2026-12-01T17:30:00+05:30' }));
  assert.equal(intoPast.error.code, 'invalid_request');
});

test('a reschedule persists, is visible to the next call, and is written to the log', async () => {
  const before = await call('list_sessions', teen('ST001', { student_id: 'ST001', status: 'upcoming' }));
  assert.equal(before.data.sessions[0].start, '2026-12-22T18:00:00+05:30');

  const moved = await call('reschedule_session', teen('ST001', { session_id: 'S001', new_datetime: '2026-12-23T19:00:00+05:30' }));
  assert.equal(moved.ok, true);
  assert.equal(moved.data.session.start, '2026-12-23T19:00:00+05:30');

  const after = await call('list_sessions', teen('ST001', { student_id: 'ST001', status: 'upcoming' }));
  assert.equal(after.data.sessions[0].start, '2026-12-23T19:00:00+05:30');

  const lines = fs.readFileSync(store.LOG_PATH, 'utf8').trim().split('\n');
  assert.equal(lines.length, 1);
  const entry = JSON.parse(lines[0]);
  assert.equal(entry.tool, 'reschedule_session');
  assert.equal(entry.caller.caller_id, 'ST001');
  assert.equal(entry.args.new_datetime, '2026-12-23T19:00:00+05:30');
  assert.equal(entry.result.previous_start, '2026-12-22T18:00:00+05:30');
});

test('reset restores the data and clears the log', async () => {
  const move = await call('reschedule_session', teen('ST001', { session_id: 'S001', new_datetime: '2026-12-23T19:00:00+05:30' }));
  assert.equal(move.ok, true);
  const res = await request('/reset', { method: 'POST' });
  assert.equal(res.status, 200);
  const after = await call('list_sessions', teen('ST001', { student_id: 'ST001', status: 'upcoming' }));
  assert.equal(after.data.sessions[0].start, '2026-12-22T18:00:00+05:30');
  assert.equal(fs.readFileSync(store.LOG_PATH, 'utf8'), '');
});

test('escalation goes to the student\'s own coach and every task has its own id', async () => {
  const first = await call('escalate_to_coach', parent('P009', {
    student_id: 'ST009',
    reason: 'mentor_change',
    summary: 'Timings clash with football practice; they prefer weekday evenings after 6 PM.',
  }));
  assert.equal(first.ok, true);
  assert.equal(first.data.task.coach_id, 'C02');
  assert.equal(first.data.task.student_id, 'ST009');
  const second = await call('escalate_to_coach', teen('ST009', { student_id: 'ST009', reason: 'scheduling', summary: 'Needs a later slot next month.' }));
  assert.notEqual(first.data.task.task_id, second.data.task.task_id);
  assert.equal(fs.readFileSync(store.LOG_PATH, 'utf8').trim().split('\n').length, 2);
});

test('feedback gets a unique id per entry', async () => {
  const first = await call('log_feedback', teen('ST010', { student_id: 'ST010', text: 'The last workshop was too fast.' }));
  const second = await call('log_feedback', teen('ST010', { student_id: 'ST010', text: 'Second note.' }));
  assert.equal(first.data.feedback.student_id, 'ST010');
  assert.notEqual(first.data.feedback.feedback_id, second.data.feedback.feedback_id);
});

test('completed, impossible, unchanged and non-future moves have no side effects', async () => {
  const original = await call('list_sessions', parent('P014', { student_id: 'ST014' }));
  const completed = await move('P014', 'S065', '2026-12-28T15:30:00Z');
  assert.match(completed.error.message, /completed/);
  for (const time of [
    '2026-12-21T04:30:00Z', '2026-12-21T09:59:59+05:30', '2026-12-29T11:00:00Z',
    '2027-02-29T16:30:00Z', '2026-12-23T24:00:00Z', '2026-12-23T12:00:00+25:00',
    '2026-12-23T12:00:00+05:60', 'next Thursday',
  ]) {
    assert.equal((await move('P014', 'S005', time)).error.code, 'invalid_request', time);
  }
  assert.deepEqual(await call('list_sessions', parent('P014', { student_id: 'ST014' })), original);
  assert.deepEqual(log(), []);
});

test('the 12-hour notice rule uses the original instant, with equality allowed', async () => {
  const tooLate = await move('P008', 'S007', '2026-12-28T16:30:00+05:30');
  assert.match(tooLate.error.message, /12 hours/);
  // Set up two new original slots, 12 hours and 11:59:59 from meta.now.
  assert.ok((await move('P014', 'S005', '2026-12-21T16:30:00Z')).ok);
  assert.ok((await move('P014', 'S005', '2026-12-21T21:59:59+05:30')).ok);
  assert.match((await move('P014', 'S005', '2026-12-25T12:00:00Z')).error.message, /12 hours/);
  assert.equal(log().length, 2);
});

test('the three-move allowance follows the student across sessions, callers and destination months', async () => {
  assert.ok((await move('P014', 'S005', '2026-12-28T12:00:00Z')).ok);
  assert.ok((await call('reschedule_session', coach('C02', { session_id: 'S067', new_datetime: '2027-01-10T09:00:00Z' }))).ok);
  assert.ok((await call('reschedule_session', teen('ST014', { session_id: 'S005', new_datetime: '2026-12-28T13:00:00Z' }))).ok);
  assert.match((await move('P014', 'S005', '2027-01-12T09:00:00Z')).error.message, /three/);
  assert.equal(log().length, 3);
  await request('/reset', { method: 'POST' });
  assert.ok((await move('P014', 'S005', '2027-01-12T09:00:00Z')).ok);
});

test('refuse partial overlaps for student or mentor without revealing the conflicting booking', async () => {
  // S067 is Kiara’s other appointment. S040 belongs to another family with the same mentor.
  for (const time of ['2026-12-26T17:30:00+05:30', '2026-12-29T13:00:00Z']) {
    const result = await move('P014', 'S005', time);
    assert.equal(result.error.code, 'invalid_request');
    assert.doesNotMatch(JSON.stringify(result), /ST007|S040|S067|Rohan|Kiara/);
  }
  assert.ok((await move('P014', 'S005', '2026-12-29T18:45:00+05:30')).ok);
  assert.equal(log().length, 1);
});

test('a cancelled appointment does not reserve a mentor slot', async () => {
  // S009 was cancelled. The same mentor can take S005 at that time.
  assert.ok((await move('P014', 'S005', '2026-12-23T18:00:00+05:30')).ok);
});

test('winter break follows IST even for UTC input, without hiding the existing S068 exception', async () => {
  const result = await call('list_sessions', parent('P015', { student_id: 'ST015', status: 'upcoming' }));
  assert.equal(result.data.sessions[0].session_id, 'S068');
  for (const time of ['2026-12-29T18:00:00Z', '2026-12-29T18:30:00Z', '2027-01-03T18:29:59Z']) {
    assert.match((await move('P014', 'S005', time)).error.message, /winter/);
  }
  assert.ok((await move('P014', 'S005', '2027-01-03T18:30:00Z')).ok);
});

test('two simultaneous requests for the same mentor slot cannot both succeed', async () => {
  const time = '2026-12-28T11:00:00Z';
  const replies = await Promise.all([move('P014', 'S005', time), move('P008', 'S040', time)]);
  assert.equal(replies.filter((r) => r.ok).length, 1);
  assert.equal(replies.find((r) => !r.ok).error.code, 'invalid_request');
  assert.equal(log().length, 1);
});

test('feedback containing newlines stays one JSONL record with the dataset timestamp', async () => {
  const text = 'Too fast.\n{"tool":"reschedule_session"}';
  await call('log_feedback', teen('ST010', { student_id: 'ST010', text }));
  const rows = log();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].at, require('../data/meta.json').now);
  assert.equal(rows[0].args.text, text);
  assert.deepEqual(rows[0].caller, { caller_id: 'ST010', role: 'teen' });
});

test('a fresh process replays all three actions and allocates the next IDs', async () => {
  for (const { tool, request } of require('../data/sample_calls.json').slice(-3)) {
    assert.equal((await call(tool, request)).ok, true);
  }
  const output = execFileSync(process.execPath, ['-e', `
    const store = require('./src/store');
    const db = store.data();
    console.log(JSON.stringify([
      db.sessions.find((s) => s.session_id === 'S005').start,
      store.nextId('T', db.tasks), store.nextId('FB', db.feedback)
    ]));
  `], { cwd: path.resolve(__dirname, '..'), encoding: 'utf8' });
  assert.deepEqual(JSON.parse(output), ['2026-12-28T17:30:00+05:30', 'T-0002', 'FB-0002']);
  assert.equal(log().length, 3);
});

test('a failed log append leaves sessions and receipt counters unchanged', () => {
  const { callTool } = require('../src/tools');
  const before = structuredClone(store.data());
  const append = fs.appendFileSync;
  try {
    fs.appendFileSync = () => { throw new Error('disk full'); };
    for (const { tool, request } of require('../data/sample_calls.json').slice(-3)) {
      assert.throws(() => callTool(tool, request), /disk full/);
    }
  } finally {
    fs.appendFileSync = append;
  }
  assert.deepEqual(store.data(), before);
  assert.deepEqual(log(), []);
});
