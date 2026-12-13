import { el, field, notice, badge, button } from './dom.js';
import { NO_HANDLE } from './account-names.js';
import { newProjectKey } from './api.js';
import { ORGANIZATION, TYPE_WORDS, organisationView } from './organisation.js';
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

// The select's own labels; the public line keeps TYPE_WORDS' lowercase.
const TYPE_LABELS = { nonprofit: 'Nonprofit', ngo: 'NGO', government: 'Government', 'social-enterprise': 'Social enterprise', cooperative: 'Cooperative' };
// A stored type that is one of the known ones, in any case, as its key.
const knownType = (value) => Object.keys(TYPE_LABELS).find((key) => key === String(value).trim().toLowerCase()) || value;
const DRAFT_KEY = 'itfti.organisationDraft';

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
  return { legalName: typeof record?.legalName === 'string' ? record.legalName : '', type: typeof types[0] === 'string' ? knownType(types[0]) : '', founded: year, country };
}

// The organisation record to save: the four fields from the form, every other
// field as it was. A new country comes in as a strong reference to its record.
export function makeOrganisationRecord(values, previous, { location, now = new Date().toISOString() } = {}) {
  const legalName = values.legalName.trim();
  if (!legalName) throw new OrganisationFieldError('legalName', 'Give the legal name to save an organisation profile.');
  if (graphemes(legalName) > 256) throw new OrganisationFieldError('legalName', 'Keep the legal name to 256 characters.');
  const founded = values.founded.trim();
  const thisYear = new Date(now).getUTCFullYear();
  if (founded && !/^\d{4}$/.test(founded)) throw new OrganisationFieldError('founded', 'Give the year with four digits, such as 2019.');
  if (founded && (Number(founded) < 1000 || Number(founded) > thisYear)) throw new OrganisationFieldError('founded', `Give a year between 1000 and ${thisYear}.`);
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
  let approved = false;
  let status = '';
  let statusError = false;
  let fieldError = null;
  let needsApproval = false;
  let working = false;
  let loadFailed = false;
  let removing = false;
  let focusAfterDraw = '';

  // Values typed before signing in again come back once (#136).
  function restoreDraft() {
    try {
      const draft = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || 'null');
      sessionStorage.removeItem(DRAFT_KEY);
      if (draft?.did === did && draft.values && typeof draft.values.legalName === 'string') return draft.values;
    } catch { /* No draft on this device. */ }
    return null;
  }

  async function load() {
    loadFailed = false;
    try {
      // A record of another type at these keys counts as none.
      const [org, profile] = (await Promise.all([api.readRecordAt(did, ORGANIZATION, 'self'), api.readRecordAt(did, PROFILE, 'self')]))
        .map((found, index) => (found?.record?.$type === [ORGANIZATION, PROFILE][index] ? found : null));
      const ref = /^at:\/\/([^/]+)\/([^/]+)\/([^/]+)$/.exec(org?.record?.location?.uri || '');
      const location = ref && ref[2] === LOCATION ? await api.readRecordAt(ref[1], ref[2], ref[3]).catch(() => null) : null;
      state = { org, profile, country: countryOf(location?.record) };
      const draft = restoreDraft();
      values = draft || organisationFields(org?.record, state.country);
      if (draft) focusAfterDraw = '#organisation';
    } catch {
      loadFailed = true;
    }
    draw();
  }

  const formValues = (form) => {
    const data = new FormData(form);
    return { legalName: String(data.get('legalName') ?? ''), type: String(data.get('type') ?? ''), founded: String(data.get('founded') ?? ''), country: String(data.get('country') ?? '') };
  };

  function signInAgain() {
    try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ did, values })); } catch { /* The values are lost; the records aren't. */ }
    if (loginAgain() === false) {
      try { sessionStorage.removeItem(DRAFT_KEY); } catch { /* Nothing kept. */ }
    }
  }

  function fail(error) {
    needsApproval = error.code === 'CertifiedPermissionRequired';
    fieldError = error instanceof OrganisationFieldError ? { field: error.field, message: error.message } : null;
    // A field's error shows once, under the field.
    status = fieldError ? '' : (error.message || 'The organisation profile could not be saved.');
    statusError = !fieldError;
    focusAfterDraw = fieldError ? `#organisation-${fieldError.field}` : '.organisation-status .notice';
  }

  async function save(event) {
    event.preventDefault();
    if (working) return;
    values = formValues(event.target);
    approved = event.target.querySelector('[name="approve"]').checked;
    fieldError = null;
    try {
      makeOrganisationRecord(values, state.org?.record); // Checks the form before anything is written.
      if (!approved) throw new OrganisationFieldError('approve', 'Tick the box to approve this organisation profile before saving.');
    } catch (error) {
      fail(error);
      draw();
      return;
    }
    working = true;
    status = 'Publishing your organisation profile…';
    statusError = false;
    draw();
    try {
      const now = new Date().toISOString();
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
      // the account has none (the preview said so), never change one made elsewhere.
      if (!state.profile) {
        const profile = { $type: PROFILE, displayName: publicName(record.legalName), createdAt: now };
        const made = await api.putCertified(signedIn, PROFILE, profile, null);
        state.profile = { record: profile, cid: made.cid };
      }
      approved = false;
      status = 'Organisation profile saved.';
      focusAfterDraw = '.organisation-status .notice';
    } catch (error) {
      fail(error);
      if (error.mustReload) {
        working = false;
        await load();
        return;
      }
    } finally {
      working = false;
    }
    draw();
  }

  async function remove() {
    working = true;
    status = 'Removing your organisation profile…';
    statusError = false;
    draw();
    try {
      await api.deleteCertified(signedIn, ORGANIZATION, state.org.cid);
      state.org = null;
      values = organisationFields(null, '');
      state.country = '';
      removing = false;
      status = 'Organisation profile removed.';
      focusAfterDraw = '.organisation-status .notice';
    } catch (error) {
      fail(error);
      if (error.mustReload) {
        working = false;
        removing = false;
        await load();
        return;
      }
    } finally {
      working = false;
    }
    draw();
  }

  const publicName = (legalName) => [...(identity?.displayName?.trim() || legalName)].slice(0, 64).join('');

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

  // The line as it will read on this account's pages, and what else saving does.
  function preview(current) {
    const legalName = current.legalName.trim();
    if (!legalName) return el('p', { className: 'hint' }, 'Give the legal name to see the line.');
    const country = countries().find((entry) => entry.code === current.country)?.name || '';
    const types = current.type ? [TYPE_WORDS[current.type] || current.type] : [];
    const parts = [legalName, types.join(', '), country, /^\d{4}$/.test(current.founded.trim()) && { founded: current.founded.trim() }].filter(Boolean);
    return organisationView(parts, did);
  }

  function draw() {
    const heading = [el('h2', {}, 'Organisation ', badge('Optional')),
      el('p', { className: 'hint' }, 'Funders use this to check eligibility.')];
    if (loadFailed) {
      element.replaceChildren(...heading, el('p', { className: 'hint', role: 'status' }, 'Couldn’t load. ',
        button('Try again', { kind: 'quiet', size: 'sm', onClick: () => { void load(); } })));
      return;
    }
    if (!state) {
      element.replaceChildren(...heading, el('p', { className: 'hint' }, 'Loading…'));
      return;
    }
    const known = Object.keys(TYPE_LABELS);
    const types = ['', ...known, ...(values.type && !known.includes(values.type) ? [values.type] : [])];
    const statusSlot = el('div', { className: 'organisation-status', 'aria-live': 'polite' }, status ? notice(status, statusError) : '');
    const previewSlot = el('div', { className: 'organisation-preview' }, preview(values));
    const approve = el('input', { type: 'checkbox', name: 'approve', id: 'organisation-approve', checked: approved });
    if (fieldError?.field === 'approve') {
      approve.setAttribute('aria-invalid', 'true');
      approve.setAttribute('aria-describedby', 'organisation-approve-error');
    }
    const form = el('form', { onSubmit: save, onInput: () => {
      values = formValues(form);
      previewSlot.replaceChildren(preview(values));
      const also = form.querySelector('.organisation-also');
      if (also) also.textContent = `Also creates your public name on Certified: ${publicName(values.legalName.trim()) || NO_HANDLE}.`;
    } },
    // Without the approval nothing can be saved, so only Sign in again is live.
    el('fieldset', { disabled: working || needsApproval },
      el('legend', { className: 'sr-only' }, 'Organisation profile'),
      // The badge is for the eye; the field is named without it, and
      // aria-required says the same to screen readers.
      control([el('span', { id: 'organisation-legalName-label' }, 'Legal name'), ' ', badge('Required', { 'aria-hidden': 'true' })], 'legalName', {
        maxlength: '256', 'aria-required': 'true', 'aria-labelledby': 'organisation-legalName-label',
      }),
      control('Type of organisation', 'type', { options: types, optionLabel: (value) => (value ? TYPE_LABELS[value] || value : 'Not given') }),
      control('Founded', 'founded', { inputmode: 'numeric', maxlength: '4' }),
      control('Where it’s based', 'country', { options: ['', ...countries().map(({ code }) => code)],
        optionLabel: (code) => (code ? countries().find((entry) => entry.code === code)?.name || code : 'Not given') }),
      el('h3', { className: 'organisation-preview-label' }, 'This is how it will read on your pages'),
      previewSlot,
      // What saving also does sits under the frame: it isn't public text.
      !state.profile && el('p', { className: 'hint organisation-also' }, `Also creates your public name on Certified: ${publicName(values.legalName.trim()) || NO_HANDLE}.`),
      el('label', { className: 'checkbox-label' }, approve, 'I approve this organisation profile for anyone to read.'),
      fieldError?.field === 'approve' && el('p', { className: 'field-error', id: 'organisation-approve-error' }, fieldError.message),
      el('div', { className: 'actions' }, button('Save organisation profile', { type: 'submit', kind: 'secondary' }))));
    const removal = state.org && !needsApproval && (removing
      ? el('div', { className: 'organisation-remove' },
        el('p', {}, 'Remove your organisation profile from your account? It stops showing on ItFtI and on Certified.'),
        el('div', { className: 'actions' },
          button('Remove organisation profile', { kind: 'danger', className: 'organisation-remove-confirm', disabled: working, onClick: () => { void remove(); } }),
          button('Keep it', { kind: 'secondary', disabled: working, onClick: () => {
            removing = false; focusAfterDraw = '.organisation-remove-start'; draw();
          } })))
      : button('Remove organisation profile', { kind: 'quiet', className: 'organisation-remove-start', disabled: working, onClick: () => {
        removing = true; focusAfterDraw = '.organisation-remove-confirm'; draw();
      } }));
    element.replaceChildren(...[...heading, statusSlot,
      needsApproval && el('div', { className: 'actions organisation-approval' }, button('Sign in again', { onClick: signInAgain })),
      form, removal].filter(Boolean));
    if (focusAfterDraw) {
      const target = focusAfterDraw === '#organisation' ? element : element.querySelector(focusAfterDraw);
      focusAfterDraw = '';
      target?.focus();
    }
  }

  draw();
  void load();
  return { element };
}
