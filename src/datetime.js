'use strict';
const { invalid, needsClarification } = require('./errors');

function parseDateBound(value, field) {
  if (value === undefined) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw invalid(field + ' must be YYYY-MM-DD.');
  const date = new Date(value + 'T00:00:00Z');
  if (isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw invalid(field + ' must be a real calendar date.');
  }
  return value;
}

function normaliseLogDate(value) {
  // L006 (17/12/2026) establishes day-first order for slash dates.
  return parseDateBound(value.replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, '$3-$2-$1'), 'log date');
}

function parseInstant(value) {
  const parts = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?)?$/i.exec(value);
  if (!parts) throw invalid('Use an ISO timestamp such as 2026-12-28T17:30:00+05:30.');
  const [, date, hour, minute, second, offset] = parts;
  parseDateBound(date, 'new_datetime');
  if (+hour > 23 || +minute > 59 || +second > 59) throw invalid('Invalid time of day.');
  if (!offset) throw needsClarification('Please specify both the time and UTC offset, e.g. 17:30:00+05:30.');
  const instant = Date.parse(value);
  if (!Number.isFinite(instant) || (offset.length > 1 && offset.slice(1) > '14:00')) {
    throw invalid('Invalid UTC offset.');
  }
  return instant;
}

// The programme calendar in meta.json uses Asia/Kolkata even for UTC inputs.
const calendar = new Intl.DateTimeFormat('sv-SE', {
  timeZone: require('../data/meta.json').timezone, year: 'numeric', month: '2-digit', day: '2-digit',
});
const localDate = (instant) => calendar.format(instant);

module.exports = { parseInstant, parseDateBound, normaliseLogDate, localDate };
