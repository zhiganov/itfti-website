import { el, link } from './dom.js';
import { atRecord } from './profile.js';

// An account's organisation profile, as Hypercerts defines it
// (app.certified.actor.organization, one per account), shown on its ItFtI
// pages (#136). Read only; an account without one shows nothing.

export const ORGANIZATION = 'app.certified.actor.organization';
const LOCATION = 'app.certified.location';

const plain = (value, max) => {
  if (typeof value !== 'string') return '';
  const text = value.trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
};
const countries = (() => {
  try { return new Intl.DisplayNames(['en-GB'], { type: 'region' }); } catch { return null; }
})();
// The lexicon's own examples in plain words; anything else as its author wrote
// it, so "non-profit" and "LLC" keep their spelling.
export const TYPE_WORDS = { nonprofit: 'nonprofit', ngo: 'NGO', government: 'government', 'social-enterprise': 'social enterprise', cooperative: 'cooperative' };
const typeWords = (value) => {
  const text = plain(value, 60);
  return TYPE_WORDS[text.toLowerCase()] || text;
};

// The parts of the line, from the record and its location, or null when the
// record says nothing worth showing or asks not to be listed.
export async function readOrganisation(api, did) {
  const found = await api.readRecordAt(did, ORGANIZATION, 'self').catch(() => null);
  const record = found?.record;
  if (!record || record.$type !== ORGANIZATION || record.visibility === 'unlisted') return null;
  // A line without a legal name tells a funder nothing it can act on.
  const legalName = plain(record.legalName, 120);
  if (!legalName) return null;
  // Up to three types, in their own words.
  const types = (Array.isArray(record.organizationType) ? record.organizationType : [])
    .map(typeWords).filter(Boolean).slice(0, 3);
  const founded = /^\d{4}/.exec(plain(record.foundedDate, 40))?.[0] || '';
  let place = '';
  const ref = atRecord(record.location?.uri);
  if (ref?.collection === LOCATION) {
    const location = (await api.readRecordAt(ref.did, ref.collection, ref.rkey).catch(() => null))?.record;
    place = plain(location?.name, 120);
    // A country code can be a plain string or Certified's {string} form.
    const code = typeof location?.location === 'string' ? location.location : location?.location?.string;
    if (!place && location?.locationType === 'country-code' && typeof code === 'string') {
      try { place = countries?.of(code.trim().toUpperCase()) || ''; } catch { place = ''; }
    }
  }
  return [legalName, types.join(', '), place, founded && { founded }].filter(Boolean);
}

// "Organisation: [legal name] · [type] · [place] · founded [year]", then where
// it comes from: ItFtI shows it and doesn't check it.
export function organisationView(parts, did) {
  // The founding year is a record date: a time element, kept on one line.
  const shown = parts.map((part) => (typeof part === 'string' ? part
    : ['founded\u00a0', el('time', { datetime: part.founded }, part.founded)]));
  return el('div', { className: 'organisation' },
    el('p', { className: 'organisation-line' }, 'Organisation: ', shown.map((part, index) => [index > 0 && '\u00a0· ', part])),
    el('p', { className: 'organisation-source' }, 'From its organisation profile on ',
      link(`https://certified.app/${did}`, 'Certified'), '. ItFtI doesn’t check it.'));
}

// Fills slot when the account has a profile. Pass a read already started to
// share it; the page never waits on it.
export async function showOrganisation(slot, api, did, reading = readOrganisation(api, did)) {
  const parts = await Promise.resolve(reading).catch(() => null);
  if (parts && slot.isConnected) slot.replaceChildren(organisationView(parts, did));
  return Boolean(parts);
}

// Waits up to ms for a read, so a quick answer is in the first paint and
// nothing jumps in under the reader; a slow one fills in later.
export async function quickly(reading, ms = 1200) {
  return Promise.race([Promise.resolve(reading).catch(() => null), new Promise((resolve) => { setTimeout(() => resolve(undefined), ms); })]);
}
