'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { call, teen, parent, coach } = require('../test-support/http');

test('upcoming and past are decided by the clock in meta.json, not the status column', async () => {
  // S007 starts at 2026-12-21T06:00:00Z, which is 11:30 IST today: still ahead.
  const coachView = await call('list_sessions', coach('C03', { student_id: 'ST007', status: 'upcoming' }));
  assert.deepEqual(coachView.data.sessions.map((s) => s.session_id), ['S007', 'S040']);

  // S008 starts at 2026-12-20T12:30:00Z, which is yesterday: past.
  const past = await call('list_sessions', coach('C03', { student_id: 'ST010', status: 'past' }));
  assert.ok(past.data.sessions.some((s) => s.session_id === 'S008'));

  // S006 is in the past but still says "scheduled": it belongs in past.
  const s006 = await call('list_sessions', parent('P002', { student_id: 'ST002', status: 'past' }));
  assert.ok(s006.data.sessions.some((s) => s.session_id === 'S006'));
  const upcoming = await call('list_sessions', parent('P002', { student_id: 'ST002', status: 'upcoming' }));
  assert.ok(!upcoming.data.sessions.some((s) => s.session_id === 'S006'));

  // S009 is cancelled and in the future, so it is not upcoming either.
  const st004 = await call('list_sessions', parent('P005', { student_id: 'ST004', status: 'upcoming' }));
  assert.ok(!st004.data.sessions.some((s) => s.session_id === 'S009'));
});

test('a duplicated session row is returned once', async () => {
  const res = await call('list_sessions', parent('P012', { student_id: 'ST012' }));
  assert.equal(res.data.sessions.filter((s) => s.session_id === 'S057').length, 1);
});

test('progress logs are sorted, date-normalised, and include the lower-case student_id row', async () => {
  const st002 = await call('get_progress', parent('P002', { student_id: 'ST002' }));
  const dates = st002.data.entries.map((e) => e.date);
  assert.deepEqual(dates, [...dates].sort());
  // L006 is stored as 17/12/2026 and must come back as a real date.
  assert.ok(dates.includes('2026-12-17'));

  // L010 is stored with student_id "st003"; ST003 must still have all four entries.
  const st003 = await call('get_progress', coach('C02', { student_id: 'ST003' }));
  assert.deepEqual(st003.data.entries.map((e) => e.log_id), ['L010', 'L009', 'L011', 'L012']);
  assert.ok(st003.data.entries.every((e) => e.student_id === 'ST003'));
});

test('the sample progress call returns exactly the four entries Alcovia expects', async () => {
  const res = await call('get_progress', parent('P012', { student_id: 'ST012', from: '2026-11-01', to: '2026-12-21' }));
  assert.deepEqual(res.data.entries.map((e) => e.log_id), ['L045', 'L046', 'L047', 'L048']);
  const narrow = await call('get_progress', parent('P012', { student_id: 'ST012', from: '2026-12-05', to: '2026-12-10' }));
  assert.deepEqual(narrow.data.entries.map((e) => e.log_id), ['L046', 'L047']);
});

test('a student who has just joined gets an empty progress list, not an error', async () => {
  const res = await call('get_progress', parent('P015', { student_id: 'ST015' }));
  assert.equal(res.ok, true);
  assert.deepEqual(res.data.entries, []);
});

test('the roadmap keeps the shape in sample_calls.json', async () => {
  const res = await call('get_roadmap', teen('ST001', { student_id: 'ST001' }));
  assert.deepEqual(Object.keys(res.data).sort(), ['goals', 'student_id', 'updated_at']);
  assert.deepEqual(Object.keys(res.data.goals[0].milestones[0]).sort(), ['due_date', 'milestone_id', 'status', 'title']);
});

test('FAQ search returns the current answer, never the superseded one', async () => {
  const reschedule = await call('search_faqs', parent('P001', { query: 'how do I reschedule a session' }));
  assert.equal(reschedule.data.results[0].faq_id, 'F017');
  assert.ok(!reschedule.data.results.some((r) => r.faq_id === 'F002'));

  const refund = await call('search_faqs', parent('P001', { query: 'refund policy' }));
  assert.equal(refund.data.results[0].faq_id, 'F018');
  assert.ok(!refund.data.results.some((r) => r.faq_id === 'F003'));

  const sample = await call('search_faqs', teen('ST004', { query: 'how long is a mentor session' }));
  assert.equal(sample.data.results[0].faq_id, 'F004');
});

test('internal FAQ entries are for coaches only', async () => {
  const asCoach = await call('search_faqs', coach('C01', { query: 'retention discount' }));
  assert.ok(asCoach.data.results.some((r) => r.faq_id === 'F020'));
  for (const body of [teen('ST001', { query: 'retention discount' }), parent('P001', { query: 'escalation SLA' })]) {
    const res = await call('search_faqs', body);
    assert.ok(!res.data.results.some((r) => ['F020', 'F021'].includes(r.faq_id)));
  }
});

test('a name search is case- and space-insensitive and never crosses families', async () => {
  // ST011 is stored as " aarav khanna ", ST003 as "Aarav Mehta".
  const asCoach = await call('list_students', coach('C02', { name: 'AARAV' }));
  assert.deepEqual(asCoach.data.students.map((s) => s.student_id).sort(), ['ST003', 'ST011']);

  const asParent = await call('list_students', parent('P003', { name: 'aarav' }));
  assert.deepEqual(asParent.data.students.map((s) => s.student_id), ['ST003']);

  const nothing = await call('list_students', parent('P001', { name: 'diya' }));
  assert.deepEqual(nothing.data.students, []);
});

test('day-first progress dates work for ambiguous days and open or single-day bounds', async () => {
  for (const [student_id, date, log_id] of [['ST006', '2026-12-07', 'L023'], ['ST011', '2026-11-09', 'L042']]) {
    const result = await call('get_progress', coach('C02', { student_id, from: date, to: date }));
    assert.deepEqual(result.data.entries.map((l) => l.log_id), [log_id]);
  }
  for (const [bound, ids] of [[{ to: '2026-12-05' }, ['L045', 'L046']], [{ from: '2026-12-10' }, ['L047', 'L048']]]) {
    const res = await call('get_progress', parent('P012', { student_id: 'ST012', ...bound }));
    assert.deepEqual(res.data.entries.map((l) => l.log_id), ids);
  }
});

test('a paused student keeps access to history, without inventing an upcoming booking', async () => {
  const { data } = await call('list_students', teen('ST013', {}));
  assert.equal(data.students[0].status, 'paused');
  for (const [status, count] of [['past', 3], ['upcoming', 0]]) {
    const result = await call('list_sessions', coach('C03', { student_id: 'ST013', status }));
    assert.equal(result.data.sessions.length, count);
  }
});

test('ST002’s plan and newer conflicting log remain attributable to their sources', async () => {
  const body = teen('ST002', { student_id: 'ST002' });
  const plan = (await call('get_roadmap', body)).data;
  const latest = (await call('get_progress', body)).data.entries.find((l) => l.log_id === 'L057');
  assert.equal(plan.goals[0].milestones[1].status, 'done');
  assert.ok(latest.date > plan.updated_at);
  assert.match(latest.text, /still pending/);
});

test('every FAQ question selects the latest permitted version, including both internal policies', async () => {
  for (const faq of require('../data/faqs.json')) {
    const args = { query: faq.question };
    const expected = { F002: 'F017', F003: 'F018' }[faq.faq_id] || faq.faq_id;
    for (const body of [coach('C01', args), teen('ST001', args), parent('P001', args)]) {
      const { results } = (await call('search_faqs', body)).data;
      if (faq.audience === 'internal' && body.role !== 'coach') {
        assert.deepEqual(results, []);
      } else {
        assert.equal(results[0].faq_id, expected);
        assert.ok(results.every((f) => !['F002', 'F003'].includes(f.faq_id)));
      }
    }
  }
});

test('unsupported questions do not fall back to answers sharing a single keyword', async () => {
  for (const query of ['retention discount', 'escalation SLA', 'mentor salary', 'refund for airline tickets', 'what is it', 'xyzzy']) {
    const result = await call('search_faqs', parent('P006', { query }));
    assert.deepEqual(result.data.results, [], query);
  }
});

test('FAQ keywords and paraphrases select the policy the family asked about', async () => {
  for (const [query, expected] of [
    ['rescheduling policy', 'F017'], ['how many times can I reschedule a session?', 'F017'],
    ['mentor session duration', 'F004'], ['how do I pay?', 'F014'], ['privacy', 'F019'],
    ['switch mentors', 'F010'], ['refunds', 'F018'], ['WhatsApp support hours', 'F022'],
  ]) {
    const result = await call('search_faqs', teen('ST001', { query }));
    assert.equal(result.data.results[0]?.faq_id, expected, query);
  }
});
