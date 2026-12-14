import { Lexicons } from '@atproto/lexicon';
import group from '../lexicons/org.itfti.group.json' with { type: 'json' };
import supports from '../lexicons/org.itfti.supports.json' with { type: 'json' };
import project from '../lexicons/org.itfti.project.json' with { type: 'json' };
import definitions from '../lexicons/org.itfti.defs.json' with { type: 'json' };
import strongRef from '../lexicons/com.atproto.repo.strongRef.json' with { type: 'json' };
import { evidenceUrl, httpsUrl, validDid } from './profile.js';
import { addressActor, normaliseHandle } from './addresses.js';
import { PROJECT, recordRef } from './projects.js';

// A guild held by an ordinary account (itfti-website#162): its org.itfti.group
// record at key "self", and org.itfti.supports records naming the projects it
// supports. Supports are one-sided: the project hasn't agreed to anything.
// This module holds no DOM, so the share function can use it.

export const GROUP = group.id;
export const SUPPORTS = supports.id;
export const GROUP_KEY = 'self';
const lexicons = new Lexicons([group, supports, project, definitions, strongRef]);

// Bound untrusted records before a schema validator walks them. The group's
// fields add up to about 45,000 characters at their limits.
export const MAX_GROUP_CHARS = 64000;
export const MAX_SUPPORTS_CHARS = 16000;

export class InvalidGuildRecord extends Error {}

function validate(collection, record, limit) {
  if (record?.$type !== collection) throw new InvalidGuildRecord('The record has the wrong type.');
  let size;
  try { size = JSON.stringify(record).length; } catch { throw new InvalidGuildRecord('The record is unreadable.'); }
  if (size > limit) throw new InvalidGuildRecord('The record is too large.');
  const checked = lexicons.validate(collection, record);
  if (!checked.success) throw new InvalidGuildRecord(checked.error.message);
}

export function validateGroupRecord(record) {
  validate(GROUP, record, MAX_GROUP_CHARS);
  try {
    // The same checks as a project page's links, reports and support link.
    if (record.supportProfile) httpsUrl(record.supportProfile, 'The support link');
    for (const entry of record.links || []) httpsUrl(entry.url, 'Guild link');
    for (const report of record.reports || []) {
      evidenceUrl(report.url, 'Report link');
      if (report.statusUrl) httpsUrl(report.statusUrl, 'Report status link');
    }
  } catch (error) {
    throw new InvalidGuildRecord(error.message);
  }
  return record;
}

export function validateSupportsRecord(record) {
  validate(SUPPORTS, record, MAX_SUPPORTS_CHARS);
  if (!record.project.name.trim()) throw new InvalidGuildRecord('The project needs a name.');
  return record;
}

// The guild's own name, or '' when it gives none.
export const guildName = (record) => (typeof record?.name === 'string' ? record.name.trim() : '');

// The project page a supports record names: { did, key, uri }, or null when
// its uri isn't an org.itfti.project record held by a DID, or names another
// account than its did.
export function supportedPage(record) {
  const { uri, did } = record?.project || {};
  const ref = recordRef(uri, PROJECT);
  if (!ref || !validDid(ref.actor) || (did !== undefined && did !== ref.actor)) return null;
  return { did: ref.actor, key: ref.key, uri };
}

// Ended when it says so, or when its period is over.
export function supportEnded(record, now = Date.now()) {
  if (record.status === 'ended') return true;
  const end = Date.parse(record.periodEnd || '');
  return !Number.isNaN(end) && end < now;
}

// Ongoing first, then ended; within each, the newest statement first.
export function sortSupports(entries, now = Date.now()) {
  const created = (entry) => Date.parse(entry.record.createdAt) || 0;
  return [...entries].sort((a, b) => Number(supportEnded(a.record, now)) - Number(supportEnded(b.record, now)) ||
    created(b) - created(a) || String(b.key).localeCompare(String(a.key)));
}

const months = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const month = (value) => {
  const time = Date.parse(value || '');
  return Number.isNaN(time) ? '' : months.format(new Date(time));
};

// "Since March 2026" or "March 2026 to June 2026"; '' without a start.
export function supportPeriod(record) {
  const from = month(record.periodStart);
  const until = month(record.periodEnd);
  if (!from) return '';
  return until ? `${from} to ${until}` : `Since ${from}`;
}

// The first non-empty line of a summary.
export function firstLine(text) {
  return typeof text === 'string' ? text.split('\n').map((line) => line.trim()).find(Boolean) || '' : '';
}

export const GUILD_PREFIX = '/guild/';

// The handle form when the account's handle is known (#163), else the DID form.
export function guildPath(actor) {
  if (!validDid(actor) && !normaliseHandle(actor)) throw new Error('Use a valid ATProto DID or handle.');
  return `${GUILD_PREFIX}${encodeURIComponent(addressActor(actor))}`;
}

// Always the DID form: it keeps working if the handle changes.
export function permanentGuildPath(did) {
  if (!validDid(did)) throw new Error('Use a valid ATProto DID.');
  return `${GUILD_PREFIX}${encodeURIComponent(did)}`;
}

// { did } or { handle } from a guild address, or null when it is incomplete.
export function parseGuildPath(path) {
  if (typeof path !== 'string' || !path.startsWith(GUILD_PREFIX)) return null;
  let actor;
  try { actor = decodeURIComponent(path.slice(GUILD_PREFIX.length)); } catch { return null; }
  if (validDid(actor)) return { did: actor };
  const handle = normaliseHandle(actor);
  return handle ? { handle } : null;
}

export const guildRecordUri = (did) => `at://${did}/${GROUP}/${GROUP_KEY}`;
