'use strict';
// Student reads project only the fields shown in data/sample_calls.json.
const store = require('../store');
const { invalid, notFound } = require('../errors');
const { canAccess, assertStudent, normId } = require('../auth');
const { parseDateBound, normaliseLogDate } = require('../datetime');

// ST011 has leading whitespace and lower-case text.
const foldName = (value) => String(value || '').toLowerCase().replace(/\s+/g, ' ').trim();

function studentCard(student) {
  // Exactly the fields the sample response shows. Phone numbers, join dates
  // and parent links are not part of this answer.
  return {
    student_id: student.student_id,
    name: student.name.trim(),
    grade: student.grade,
    coach_id: student.coach_id,
    status: student.status,
  };
}

function listStudents(db, caller, { name }) {
  const needle = foldName(name);
  const students = db.students
    .filter((s) => canAccess(caller, s) && foldName(s.name).includes(needle))
    .map(studentCard);
  return { students };
}

function getRoadmap(db, caller, args) {
  const student = assertStudent(db, caller, args.student_id);
  const roadmap = db.roadmaps.find((r) => normId(r.student_id) === student.student_id);
  if (!roadmap) throw notFound('No roadmap is on file for this student.');
  return {
    student_id: roadmap.student_id,
    updated_at: roadmap.updated_at,
    goals: roadmap.goals.map((g) => ({
      goal_id: g.goal_id,
      title: g.title,
      milestones: g.milestones.map((m) => ({
        milestone_id: m.milestone_id,
        title: m.title,
        status: m.status,
        due_date: m.due_date,
      })),
    })),
  };
}

// The session shape a family sees. internal_note is deliberately absent: it
// holds mentor-only notes ("Do not share with family") and it is never part of
// any tool response.
function sessionForFamily(session) {
  return {
    session_id: session.session_id,
    student_id: session.student_id,
    type: session.type,
    mentor_name: session.mentor_name,
    start: session.start,
    duration_min: session.duration_min,
    status: session.status,
    summary: session.summary_for_family || null,
  };
}

function listSessions(db, caller, args) {
  const student = assertStudent(db, caller, args.student_id);
  const status = args.status;

  const now = store.now();
  const rows = db.sessions
    .filter((s) => normId(s.student_id) === student.student_id)
    // S006 is still scheduled after its start. S009 was cancelled before it.
    .filter((s) => {
      const start = new Date(s.start);
      if (status === 'upcoming') return start > now && s.status === 'scheduled';
      if (status === 'past') return start <= now;
      return true;
    })
    .sort((a, b) => new Date(a.start) - new Date(b.start));

  return { sessions: rows.map(sessionForFamily) };
}

function getProgress(db, caller, args) {
  const student = assertStudent(db, caller, args.student_id);

  const from = parseDateBound(args.from, 'from');
  const to = parseDateBound(args.to, 'to');
  if (from && to && from > to) {
    throw invalid('The start date must be on or before the end date.');
  }

  const entries = db.progress_logs
    .filter((l) => normId(l.student_id) === student.student_id)
    .map((l) => ({ log_id: l.log_id, student_id: student.student_id, date: normaliseLogDate(l.date), text: l.text }))
    .filter((e) => (!from || e.date >= from) && (!to || e.date <= to))
    .sort((a, b) => (a.date === b.date ? a.log_id.localeCompare(b.log_id) : a.date.localeCompare(b.date)));

  return { entries };
}

module.exports = { listStudents, getRoadmap, listSessions, getProgress, sessionForFamily };
