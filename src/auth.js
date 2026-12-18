'use strict';
const { forbidden, invalid, notFound } = require('./errors');

const ROLES = { teen: ['students', 'student_id'], parent: ['parents', 'parent_id'], coach: ['coaches', 'coach_id'] };

// The app supplies the identity. Only target IDs and dirty source rows need case folding.
const normId = (value) => value.trim().toUpperCase();

function resolveCaller(db, callerId, role) {
  if (typeof callerId !== 'string' || !callerId.trim()) throw invalid('caller_id is required.');
  if (typeof role !== 'string' || !Object.hasOwn(ROLES, role)) {
    throw invalid('role must be teen, parent or coach.');
  }
  const [collection, key] = ROLES[role];
  const record = db[collection].find((row) => row[key] === callerId);
  if (!record) throw forbidden('The signed-in identity does not match this role.');
  return { id: callerId, role, record };
}

// Require both relationship records to agree, including for siblings with different coaches.
function canAccess(caller, student) {
  if (caller.role === 'teen') return student.student_id === caller.id;
  if (!caller.record.student_ids.includes(student.student_id)) return false;
  return caller.role === 'parent'
    ? student.parent_ids.includes(caller.id)
    : student.coach_id === caller.id;
}

function assertStudent(db, caller, studentId) {
  const id = normId(studentId);
  const student = db.students.find((s) => s.student_id === id);
  if (!student) throw notFound('Unknown student. Check list_students.');
  // The caller may have supplied only a session ID. Never disclose its owner.
  if (!canAccess(caller, student)) throw forbidden('You do not have access to this record.');
  return student;
}

module.exports = { normId, resolveCaller, canAccess, assertStudent };
