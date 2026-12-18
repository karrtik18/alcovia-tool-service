'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { normId } = require('./auth');

const ROOT = path.join(__dirname, '..');
const LOG_PATH = process.env.ALCOVIA_LOG_PATH || path.join(ROOT, 'actions_log.jsonl');
const pristine = {};
for (const name of ['students', 'parents', 'coaches', 'roadmaps', 'sessions', 'progress_logs', 'faqs', 'meta']) {
  pristine[name] = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', name + '.json'), 'utf8'));
}

// S057 is duplicated verbatim. Don't silently pick a winner for conflicting IDs.
const sessions = new Map();
for (const session of pristine.sessions) {
  const previous = sessions.get(session.session_id);
  if (previous && JSON.stringify(previous) !== JSON.stringify(session)) {
    throw new Error('Conflicting session ID ' + session.session_id);
  }
  sessions.set(session.session_id, session);
}
pristine.sessions = [...sessions.values()];
for (const row of pristine.progress_logs) row.student_id = normId(row.student_id);

function freshData() {
  return { ...structuredClone(pristine), actions: [], tasks: [], feedback: [] };
}

let db = freshData();
const data = () => db;
const nowIso = () => db.meta.now;
const now = () => new Date(nowIso());

function apply(record) {
  const { tool, result } = record;
  if (tool === 'reschedule_session') {
    const session = db.sessions.find((s) => s.session_id === result.session.session_id);
    session.start = result.session.start;
  } else if (tool === 'escalate_to_coach') {
    db.tasks.push(result.task);
  } else if (tool === 'log_feedback') {
    db.feedback.push(result.feedback);
  } else {
    throw new Error('Unknown action in log');
  }
  db.actions.push(record);
}

// Replay exactly what was committed. Fail visibly on damaged history.
if (fs.existsSync(LOG_PATH)) {
  const lines = fs.readFileSync(LOG_PATH, 'utf8').split('\n');
  for (const line of lines) {
    if (line.trim()) apply(JSON.parse(line));
  }
}

function reset() {
  fs.writeFileSync(LOG_PATH, '');
  db = freshData();
}

// One synchronous writer. If the append fails, the in-memory state stays unchanged.
function appendAction(tool, caller, args, result) {
  const record = {
    seq: db.actions.length + 1, at: nowIso(), tool,
    caller: { caller_id: caller.id, role: caller.role }, args, result,
  };
  fs.appendFileSync(LOG_PATH, JSON.stringify(record) + '\n');
  apply(record);
}

function nextId(prefix, collection) {
  return prefix + '-' + String(collection.length + 1).padStart(4, '0');
}

module.exports = { reset, appendAction, nextId, now, nowIso, data, LOG_PATH };
