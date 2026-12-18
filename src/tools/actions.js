'use strict';
const store = require('../store');
const { invalid, notFound } = require('../errors');
const { assertStudent, normId } = require('../auth');
const { parseInstant, localDate } = require('../datetime');
const { sessionForFamily } = require('./read');

const MINUTE = 60_000;
const NOTICE = 12 * 60 * MINUTE;
const MONTHLY_LIMIT = 3;

function winterBreak(time) {
  const day = localDate(time).slice(5);
  return day >= '12-30' || day <= '01-03';
}

function validateMove(db, session, start) {
  const original = Date.parse(session.start);
  const now = store.now().getTime();
  if (session.status !== 'scheduled') throw invalid('Cannot move a ' + session.status + ' session.');
  if (original <= now) throw invalid('This session has already passed.');
  if (start <= now) throw invalid('Choose a time in the future.');
  if (original === start) throw invalid('This session already starts at that time.');
  if (original - now < NOTICE) throw invalid('Rescheduling requires 12 hours of notice before the current start.');

  // F017 applies to the student across all callers, counted when the change is made.
  const month = localDate(now).slice(0, 7);
  const moves = db.actions.filter((entry) => entry.tool === 'reschedule_session'
    && entry.result.session.student_id === session.student_id
    && localDate(Date.parse(entry.at)).startsWith(month));
  if (moves.length >= MONTHLY_LIMIT) throw invalid('This student has used all three moves this month.');

  const end = start + session.duration_min * MINUTE;
  if (winterBreak(start) || winterBreak(end - 1)) throw invalid('No sessions during winter break, Dec 30 through Jan 3 IST.');
  for (const other of db.sessions) {
    if (other === session || other.status !== 'scheduled') continue;
    if (other.student_id !== session.student_id && other.mentor_id !== session.mentor_id) continue;
    const otherStart = Date.parse(other.start);
    // [start, end) permits back-to-back meetings. Never describe the other booking.
    if (start < otherStart + other.duration_min * MINUTE && otherStart < end) {
      throw invalid('This slot is unavailable. Please choose a different time.');
    }
  }
}

function rescheduleSession(db, caller, args) {
  const id = normId(args.session_id);
  const session = db.sessions.find((s) => s.session_id === id);
  if (!session) throw notFound('Unknown session. Check list_sessions.');
  const student = assertStudent(db, caller, session.student_id);
  validateMove(db, session, parseInstant(args.new_datetime));

  const moved = sessionForFamily({ ...session, start: args.new_datetime });
  store.appendAction('reschedule_session', caller,
    { session_id: session.session_id, new_datetime: moved.start },
    { session: moved, student_id: student.student_id, previous_start: session.start });
  return { session: moved };
}

function escalateToCoach(db, caller, args) {
  const student = assertStudent(db, caller, args.student_id);
  const { student_id, coach_id } = student;
  if (!db.coaches.some((c) => c.coach_id === coach_id && c.student_ids.includes(student_id))) {
    throw notFound('No confirmed coach assignment for this student.');
  }
  const task = { task_id: store.nextId('T', db.tasks), student_id, coach_id, reason: args.reason };
  store.appendAction('escalate_to_coach', caller, { ...args, student_id }, { task });
  return { task };
}

function logFeedback(db, caller, args) {
  const { student_id } = assertStudent(db, caller, args.student_id);
  const feedback = { feedback_id: store.nextId('FB', db.feedback), student_id };
  store.appendAction('log_feedback', caller, { ...args, student_id }, { feedback });
  return { feedback };
}

module.exports = { rescheduleSession, escalateToCoach, logFeedback };
