import { el, field, notice } from './dom.js';
import { newProjectKey } from './api.js';
import { ORGANIZATION, TYPE_WORDS } from './organisation.js';
import { graphemes } from './profile.js';

// The account's organisation profile in the profile editor (#136). It writes
// Certified's own records, so other Certified apps read the same profile:
// app.certified.actor.organization (the four fields here, keeping every field
// it doesn't show), an app.certified.location for the country, and, only if
// the account has none, an app.certified.actor.profile for its public name.

export const PROFILE = 'app.certified.actor.profile';
export const LOCATION = 'app.certified.location';
const CRS84 = 'http://www.opengis.net/def/crs/OGC/1.3/CRS84';
// Region codes that aren't countries or territories.
const NOT_COUNTRIES = new Set(['EU', 'EZ', 'UN', 'QO', 'ZZ', 'XA', 'XB']);

let countryList = null;
// Every country and territory the browser can name, by name.
export function countries() {
  if (countryList) return countryList;
  let names;
  try { names = new Intl.DisplayNames(['en-GB'], { type: 'region', fallback: 'none' }); } catch { return []; }
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const found = [];
  for (const a of letters) {
    for (const b of letters) {
      const code = a + b;
      const name = !NOT_COUNTRIES.has(code) && names.of(code);
      if (name && name !== code) found.push({ code, name });
    }
  }
  countryList = found.sort((x, y) => x.name.localeCompare(y.name, 'en-GB'));
  return countryList;
}

// The country code a location record holds, or ''.
export function countryOf(location) {
  if (location?.locationType !== 'country-code') return '';
  const value = typeof location.location === 'string' ? location.location : location.location?.string;
  return typeof value === 'string' && /^[A-Za-z]{2}$/.test(value.trim()) ? value.trim().toUpperCase() : '';
}

export class OrganisationFieldError extends Error {
  constructor(field, message) {
    super(message);
    this.field = field;
  }
}

// The form's values from the records already in the account.
export function organisationFields(record, country = '') {
  const year = /^\d{4}/.exec(typeof record?.foundedDate === 'string' ? record.foundedDate : '')?.[0] || '';
  const types = Array.isArray(record?.organizationType) ? record.organizationType : [];
  return { legalName: typeof record?.legalName === 'string' ? record.legalName : '', type: typeof types[0] === 'string' ? types[0] : '', founded: year, country };
}

// The organisation record to save: the four fields from the form, every other
// field as it was. A new country comes in as a strong reference to its record.
export function makeOrganisationRecord(values, previous, { location, now = new Date().toISOString() } = {}) {
  const legalName = values.legalName.trim();
  if (!legalName) throw new OrganisationFieldError('legalName', 'Give the legal name to save an organisation profile.');
  if (graphemes(legalName) > 256) throw new OrganisationFieldError('legalName', 'Keep the legal name to 256 characters.');
  const founded = values.founded.trim();
  if (founded && !/^\d{4}$/.test(founded)) throw new OrganisationFieldError('founded', 'Give the year with four digits, such as 2019.');
  const record = { ...previous, $type: ORGANIZATION, legalName, createdAt: previous?.createdAt || now };
  const rest = (Array.isArray(previous?.organizationType) ? previous.organizationType : []).slice(1);
  const types = [values.type, ...rest].filter((type) => typeof type === 'string' && type.trim()).slice(0, 10);
  if (types.length) record.organizationType = types;
  else delete record.organizationType;
  if (!founded) delete record.foundedDate;
  else if (!String(previous?.foundedDate || '').startsWith(founded)) record.foundedDate = `${founded}-01-01T00:00:00.000Z`;
  if (location === null) delete record.location;
  else if (location) record.location = location;
  return record;
}

export function makeLocationRecord(code, now = new Date().toISOString()) {
  const name = countries().find((entry) => entry.code === code)?.name;
  if (!name) throw new OrganisationFieldError('country', 'Choose a country from the list.');
  return { $type: LOCATION, lpVersion: '1.0', srs: CRS84, locationType: 'country-code', location: { $type: `${LOCATION}#string`, string: code }, name, createdAt: now };
}

export function createOrganisationEditor({ api, signedIn, identity, loginAgain }) {
  const did = signedIn.sub;
  const element = el('section', { className: 'editor-section organisation-editor', id: 'organisation', tabindex: '-1' });
  let state = null; // { org, profile, country }
  let values = null;
  let status = '';
  let statusError = false;
  let fieldError = null;
  let needsApproval = false;
  let working = false;
  let loadFailed = false;

  async function load() {
    loadFailed = false;
    try {
      // A record of another type at these keys counts as none.
      const [org, profile] = (await Promise.all([api.readRecordAt(did, ORGANIZATION, 'self'), api.readRecordAt(did, PROFILE, 'self')]))
        .map((found, index) => (found?.record?.$type === [ORGANIZATION, PROFILE][index] ? found : null));
      const ref = /^at:\/\/([^/]+)\/([^/]+)\/([^/]+)$/.exec(org?.record?.location?.uri || '');
      const location = ref && ref[2] === LOCATION ? await api.readRecordAt(ref[1], ref[2], ref[3]).catch(() => null) : null;
      state = { org, profile, country: countryOf(location?.record) };
      values = organisationFields(org?.record, state.country);
    } catch {
      loadFailed = true;
    }
    draw();
  }

  async function save(event) {
    event.preventDefault();
    if (working) return;
    const form = new FormData(event.target);
    values = { legalName: String(form.get('legalName') ?? ''), type: String(form.get('type') ?? ''), founded: String(form.get('founded') ?? ''), country: String(form.get('country') ?? '') };
    working = true;
    fieldError = null;
    status = 'Saving your organisation profile…';
    statusError = false;
    draw();
    try {
      const now = new Date().toISOString();
      makeOrganisationRecord(values, state.org?.record, { now }); // Checks the form before anything is written.
      let location;
      if (!values.country) location = null;
      else if (values.country !== state.country) {
        const created = await api.createLocation(signedIn, makeLocationRecord(values.country, now), newProjectKey());
        location = { uri: created.uri, cid: created.cid };
      }
      const record = makeOrganisationRecord(values, state.org?.record, { location, now });
      const saved = await api.putCertified(signedIn, ORGANIZATION, record, state.org?.cid);
      state.org = { record, cid: saved.cid };
      state.country = values.country;
      // Certified keeps the public name in a separate record; make one only if
      // the account has none, and never change one made elsewhere.
      if (!state.profile) {
        const displayName = [...(identity?.displayName?.trim() || record.legalName)].slice(0, 64).join('');
        const profile = { $type: PROFILE, displayName, createdAt: now };
        const made = await api.putCertified(signedIn, PROFILE, profile, null);
        state.profile = { record: profile, cid: made.cid };
      }
      status = 'Organisation profile saved.';
    } catch (error) {
      needsApproval = error.code === 'CertifiedPermissionRequired';
      fieldError = error instanceof OrganisationFieldError ? { field: error.field, message: error.message } : null;
      status = error.message || 'The organisation profile could not be saved.';
      statusError = true;
      if (error.mustReload) {
        working = false;
        await load();
        return;
      }
    } finally {
      working = false;
    }
    draw();
    const target = fieldError ? element.querySelector(`#organisation-${fieldError.field}`) : element.querySelector('.organisation-status .notice');
    target?.focus();
  }

  function control(label, name, props = {}) {
    const wrapper = field(label, `organisation-${name}`, values[name], props);
    const input = wrapper.querySelector('input, select');
    input.name = name;
    if (fieldError?.field === name) {
      input.setAttribute('aria-invalid', 'true');
      const id = `organisation-${name}-error`;
      input.setAttribute('aria-describedby', [input.getAttribute('aria-describedby'), id].filter(Boolean).join(' '));
      wrapper.append(el('p', { className: 'field-error', id }, fieldError.message));
    }
    return wrapper;
  }

  function draw() {
    const heading = [el('h2', {}, 'Organisation'), el('p', { className: 'hint' }, 'Optional. Funders use these to check eligibility.')];
    if (loadFailed) {
      element.replaceChildren(...heading, el('p', { className: 'hint', role: 'status' }, 'Your organisation profile could not be loaded.'),
        el('button', { type: 'button', className: 'button secondary small', onClick: () => { void load(); } }, 'Try again'));
      return;
    }
    if (!state) {
      element.replaceChildren(...heading, el('p', { className: 'hint' }, 'Loading your organisation profile…'));
      return;
    }
    const known = Object.keys(TYPE_WORDS);
    const types = ['', ...known, ...(values.type && !known.includes(values.type) ? [values.type] : [])];
    const statusSlot = el('div', { className: 'organisation-status', 'aria-live': 'polite' }, status && notice(status, statusError));
    element.replaceChildren(...heading, statusSlot,
      needsApproval && el('div', { className: 'actions' }, el('button', { type: 'button', className: 'button', onClick: loginAgain }, 'Sign in again')),
      el('form', { onSubmit: save },
        el('fieldset', { disabled: working },
          el('legend', { className: 'sr-only' }, 'Organisation profile'),
          control('Legal name', 'legalName', { maxlength: '2560' }),
          control('Type of organisation', 'type', { options: types, optionLabel: (value) => (value ? TYPE_WORDS[value] || value : 'Not given') }),
          control('Founded', 'founded', { inputmode: 'numeric', maxlength: '4', placeholder: '2019' }),
          control('Where it’s based', 'country', { options: ['', ...countries().map(({ code }) => code)],
            optionLabel: (code) => (code ? countries().find((entry) => entry.code === code)?.name || code : 'Not given') }),
          el('button', { type: 'submit', className: 'button secondary' }, 'Save organisation profile'))));
  }

  draw();
  void load();
  return { element };
}
