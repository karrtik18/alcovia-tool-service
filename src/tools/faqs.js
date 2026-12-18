'use strict';

// Small vocabulary for the programme's common paraphrases. Avoid fuzzy ID or
// substring matches (for example, "app" inside "applications").
const IGNORE = new Set((
  'a an the and or of to in on for is are was were be been being do does did how what when where who why which ' +
  'can could should would will shall may might must i my me you your we our us they them their it its this that these those ' +
  'at by with from as if about up am there any get please tell need want know many much s policy policies required needed'
).split(' '));

const aliases = {
  duration: 'long', length: 'long', last: 'long', lasts: 'long', minutes: 'long',
  rescheduled: 'reschedule', rescheduling: 'reschedule', move: 'reschedule', moving: 'reschedule',
  missed: 'miss', misses: 'miss', missing: 'miss', program: 'programme',
  paused: 'pause', pausing: 'pause', freeze: 'pause', switch: 'change', changing: 'change',
  pays: 'payment', pay: 'payment', refunding: 'refund', refunds: 'refund', refunded: 'refund',
  privacy: 'protected', protection: 'protected', safe: 'protected', reach: 'contact',
  timing: 'hour', timings: 'hour', track: 'tracked', tracking: 'tracked',
  frequency: 'often', limit: 'often', times: 'often', monthly: 'month',
  schedule: 'held', scheduled: 'held',
};

function tokens(text) {
  const words = text.toLowerCase()
    .replace(/\bhow many times\b/g, 'how often')
    .match(/[a-z0-9]+/g) || [];
  return new Set(words.filter((word) => !IGNORE.has(word)).map((word) =>
    Object.hasOwn(aliases, word) ? aliases[word] : word.replace(/([^s])s$/, '$1')));
}

function searchFaqs(db, caller, { query }) {
  const latest = new Map();
  for (const faq of db.faqs) {
    if (faq.audience !== 'all' && !(faq.audience === 'internal' && caller.role === 'coach')) continue;
    const key = faq.question.toLowerCase().trim();
    if (!latest.has(key) || faq.updated_at > latest.get(key).updated_at) latest.set(key, faq);
  }

  const terms = [...tokens(query)];
  if (!terms.length) return { results: [] };
  const matches = [];
  for (const { faq_id, question, answer, updated_at } of latest.values()) {
    const title = tokens(question);
    const body = tokens(answer);
    if (terms.length === title.size && terms.every((term) => title.has(term))) {
      return { results: [{ faq_id, question, answer, updated_at }] };
    }
    // Require coverage, so "retention discount" cannot turn into "sibling discount".
    if (title.has('reschedule')) body.add('often');
    if (terms.some((t) => !title.has(t) && !body.has(t))) continue;
    const score = terms.filter((term) => title.has(term)).length;
    matches.push({ score, entry: { faq_id, question, answer, updated_at } });
  }
  matches.sort((a, b) => b.score - a.score || b.entry.updated_at.localeCompare(a.entry.updated_at));
  return { results: matches.slice(0, 5).map((match) => match.entry) };
}

module.exports = { searchFaqs };
