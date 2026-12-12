import { el } from './dom.js';
import { atRecord } from './profile.js';

// An account's organisation profile, as Hypercerts defines it
// (app.certified.actor.organization, one per account), shown on its ItFtI
// pages (#136). Read only; an account without one shows nothing.

export const ORGANIZATION = 'app.certified.actor.organization';
const LOCATION = 'app.certified.location';

const plain = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const countries = (() => {
  try { return new Intl.DisplayNames(['en-GB'], { type: 'region' }); } catch { return null; }
})();

// The parts of the line, from the record and its location, or null when the
// record says nothing worth showing or asks not to be listed.
export async function readOrganisation(api, did) {
  const found = await api.readRecordAt(did, ORGANIZATION, 'self').catch(() => null);
  const record = found?.record;
  if (!record || record.$type !== ORGANIZATION || record.visibility === 'unlisted') return null;
  const legalName = plain(record.legalName, 200);
  // Their own values in plain words: "social-enterprise" reads "social enterprise".
  const types = (Array.isArray(record.organizationType) ? record.organizationType : [])
    .map((type) => plain(type, 100).replaceAll('-', ' ').toLowerCase()).filter(Boolean).slice(0, 3);
  const founded = /^\d{4}/.exec(plain(record.foundedDate, 40))?.[0] || '';
  let place = '';
  const ref = atRecord(record.location?.uri);
  if (ref?.collection === LOCATION) {
    const location = (await api.readRecordAt(ref.did, ref.collection, ref.rkey).catch(() => null))?.record;
    place = plain(location?.name, 120);
    if (!place && location?.locationType === 'country-code' && typeof location.location === 'string') {
      try { place = countries?.of(location.location.trim().toUpperCase()) || ''; } catch { place = ''; }
    }
  }
  const parts = [legalName, types.join(', '), place, founded && `founded ${founded}`].filter(Boolean);
  return parts.length ? parts : null;
}

// "Organisation: [legal name] · [type] · [place] · founded [year]", then its source.
export function organisationView(parts) {
  return el('div', { className: 'organisation' },
    el('p', { className: 'organisation-line' }, `Organisation: ${parts.join(' · ')}`),
    el('p', { className: 'hint' }, 'From its Certified organisation profile'));
}

// Fills slot when the account has a profile; the page never waits on it.
export async function showOrganisation(slot, api, did) {
  const parts = await readOrganisation(api, did).catch(() => null);
  if (parts && slot.isConnected) slot.replaceChildren(organisationView(parts));
  return Boolean(parts);
}
