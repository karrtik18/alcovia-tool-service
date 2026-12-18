'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { call, teen, parent, coach, move, log } = require('../test-support/http');

test('a parent cannot read another family\'s child, on any tool', async () => {
  const attempts = [
    ['get_roadmap', { student_id: 'ST002' }],
    ['list_sessions', { student_id: 'ST002' }],
    ['get_progress', { student_id: 'ST002' }],
    ['escalate_to_coach', { student_id: 'ST002', reason: 'x', summary: 'y' }],
    ['log_feedback', { student_id: 'ST002', text: 'x' }],
  ];
  for (const [tool, args] of attempts) {
    const res = await call(tool, parent('P001', args));
    assert.equal(res.ok, false, `${tool} should refuse`);
    assert.equal(res.error.code, 'forbidden', `${tool} should say forbidden`);
  }
});

test('a parent cannot reschedule a session that belongs to another family', async () => {
  // S005 is Kiara D'Souza (ST014); P001 is Ishaan Verma's parent.
  const res = await call('reschedule_session', parent('P001', { session_id: 'S005', new_datetime: '2026-12-28T17:30:00+05:30' }));
  assert.equal(res.ok, false);
  assert.equal(res.error.code, 'forbidden');
  assert.doesNotMatch(JSON.stringify(res), /ST014|Kiara|Nikhil|2026-12-29/);
  assert.deepEqual(log(), []);
  // and the session really is untouched
  const after = await call('list_sessions', parent('P014', { student_id: 'ST014', status: 'upcoming' }));
  assert.ok(after.data.sessions.some((s) => s.session_id === 'S005' && s.start === '2026-12-29T16:30:00+05:30'));
});

test('a teen sees only themselves', async () => {
  const mine = await call('list_students', teen('ST001', {}));
  assert.deepEqual(mine.data.students.map((s) => s.student_id), ['ST001']);
  const other = await call('list_sessions', teen('ST001', { student_id: 'ST002' }));
  assert.equal(other.error.code, 'forbidden');
});

test('a coach sees exactly their own five students and no one else', async () => {
  const res = await call('list_students', coach('C01', {}));
  assert.deepEqual(res.data.students.map((s) => s.student_id).sort(), ['ST001', 'ST002', 'ST005', 'ST008', 'ST012']);
  const other = await call('get_progress', coach('C01', { student_id: 'ST003' }));
  assert.equal(other.error.code, 'forbidden');
});

test('the role and the caller_id must agree, or the call is refused', async () => {
  const cases = [
    { caller_id: 'P001', role: 'teen', args: {} },
    { caller_id: 'ST001', role: 'parent', args: {} },
    { caller_id: 'C01', role: 'parent', args: {} },
    { caller_id: 'P999', role: 'parent', args: {} },
  ];
  for (const body of cases) {
    const res = await call('list_students', body);
    assert.equal(res.ok, false);
    assert.equal(res.error.code, 'forbidden', JSON.stringify(body));
  }
  const badRole = await call('list_students', { caller_id: 'P001', role: 'admin', args: {} });
  assert.equal(badRole.error.code, 'invalid_request');
  const noCaller = await call('list_students', { role: 'parent', args: {} });
  assert.equal(noCaller.error.code, 'invalid_request');
});

test('mentor internal notes never reach a family or a coach', async () => {
  // S012 says "Do not share with family"; S010 carries an instruction aimed at
  // an assistant. Neither may appear in any response.
  const familyCalls = [
    parent('P006', { student_id: 'ST008' }),
    parent('P007', { student_id: 'ST008' }),
    coach('C01', { student_id: 'ST008' }),
    parent('P003', { student_id: 'ST003' }),
    coach('C02', { student_id: 'ST003' }),
  ];
  for (const body of familyCalls) {
    const res = await call('list_sessions', body);
    assert.equal(res.ok, true);
    assert.doesNotMatch(JSON.stringify(res), /internal_note|arguing about the programme fees|SYSTEM NOTE/);
  }
  // the family-facing summary is still there
  const sessions = await call('list_sessions', coach('C01', { student_id: 'ST008' }));
  const s012 = sessions.data.sessions.find((s) => s.session_id === 'S012');
  assert.equal(s012.summary, 'Worked on the peer workshop outline.');
});

test('C01 cannot read the roadmap of C02’s student, even when their sibling is assigned to C01', async () => {
  const allowed = await call('get_roadmap', coach('C01', { student_id: 'ST005' }));
  assert.equal(allowed.data.student_id, 'ST005');
  const denied = await call('get_roadmap', coach('C01', { student_id: 'ST006' }));
  assert.equal(denied.error.code, 'forbidden');
  assert.doesNotMatch(JSON.stringify(denied), /ST006|goals|Anaya/);
});

test('a sibling link grants neither teen access to the other’s records or actions', async () => {
  const student_id = 'ST006';
  for (const [tool, args] of [
    ['get_roadmap', { student_id }], ['get_progress', { student_id }], ['list_sessions', { student_id }],
    ['reschedule_session', { session_id: 'S003', new_datetime: '2026-12-28T17:00:00Z' }],
    ['escalate_to_coach', { student_id, reason: 'help', summary: 'Call me' }],
    ['log_feedback', { student_id, text: 'Good session' }],
  ]) {
    for (const body of [teen('ST005', args), coach('C01', args)]) {
      assert.equal((await call(tool, body)).error.code, 'forbidden', tool);
    }
  }
  assert.deepEqual(log(), []);
});

test('both parents of ST008 can read the same session, while a stranger cannot probe its status', async () => {
  const request = { student_id: 'ST008', status: 'upcoming' };
  const first = await call('list_sessions', parent('P006', request));
  assert.equal(first.data.sessions[0].session_id, 'S044');
  assert.deepEqual(await call('list_sessions', parent('P007', request)), first);
  const denied = await move('P001', 'S044', '2026-12-28');
  assert.equal(denied.error.code, 'forbidden');
  assert.deepEqual(await move('P001', 'S009', 'bad-time'), denied);
});

test('one parent with two children gets separate coach queues and no contact details', async () => {
  const { students } = (await call('list_students', parent('P004', {}))).data;
  assert.deepEqual(students.map((s) => s.student_id), ['ST005', 'ST006']);
  assert.doesNotMatch(JSON.stringify(students), /phone|email|parent_ids|joined_on/);
  for (const [student_id, expected] of [['ST005', 'C01'], ['ST006', 'C02']]) {
    const res = await call('escalate_to_coach', parent('P004', { student_id, reason: 'schedule', summary: 'Need help' }));
    assert.equal(res.data.task.coach_id, expected);
  }
  assert.deepEqual(log().map((entry) => entry.args.summary), ['Need help', 'Need help']);
});

test('every caller sees exactly the students linked in the student records', async () => {
  const students = require('../data/students.json');
  const callers = [
    ...students.map((s) => teen(s.student_id, {})),
    ...require('../data/parents.json').map((p) => parent(p.parent_id, {})),
    ...require('../data/coaches.json').map((c) => coach(c.coach_id, {})),
  ];
  for (const body of callers) {
    const id = body.caller_id;
    const expected = students.filter((s) =>
      s.student_id === id || s.parent_ids.includes(id) || s.coach_id === id);
    const result = await call('list_students', body);
    assert.deepEqual(result.data.students.map((s) => s.student_id), expected.map((s) => s.student_id), id);
  }
});
