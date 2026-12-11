import { hasFundingScope, newProjectKey } from './api.js';
import { el, field, notice } from './dom.js';
import { FUNDING, fundingForProject, sortFunding, validateProjectRecord } from './projects.js';
import { fundingItem } from './project-view.js';

const outcomes = ['awarded', 'pending', 'rejected', 'withdrawn'];
const outcomeNames = { awarded: 'Awarded', pending: 'Waiting for a decision', rejected: 'Not funded', withdrawn: 'Withdrawn' };
const kinds = ['', 'grant', 'in-kind', 'prize', 'contract'];
const button = (label, onClick, secondary = false) => el('button', {
  type: 'button', className: secondary ? 'button secondary small' : 'button small', onClick,
}, label);

function fieldsFrom(record = {}) {
  return {
    funderName: record.funder?.name || '', website: record.funder?.website || '', orgId: record.funder?.orgId || '',
    outcome: record.outcome || 'awarded', programme: record.programme || '', year: record.year ? String(record.year) : '',
    kind: record.kind || '', amount: record.amount ? String(record.amount.value) : '', currency: record.amount?.currency || '',
    evidence: record.evidence || '',
  };
}

const wholeNumber = (text, label) => {
  const clean = text.replace(/[\s,]/g, '');
  if (!/^\d+$/.test(clean)) throw new Error(`${label} must be a whole number.`);
  return Number(clean);
};

// Builds the record from the form. Fields the form doesn't show, such as the
// funder file, are kept from the previous version.
export function makeFundingRecord(values, projectUri, previous, now = new Date().toISOString()) {
  const text = (name) => values[name].trim();
  const record = {
    $type: FUNDING,
    project: projectUri,
    funder: {
      ...(previous?.funder.funderFile && { funderFile: previous.funder.funderFile }),
      name: text('funderName'), website: text('website'), ...(text('orgId') && { orgId: text('orgId') }),
    },
    outcome: values.outcome,
    createdAt: previous?.createdAt || now,
    ...(previous && { updatedAt: now }),
  };
  if (text('programme')) record.programme = text('programme');
  if (text('year')) record.year = wholeNumber(text('year'), 'The year');
  if (values.kind) record.kind = values.kind;
  if (text('amount') || text('currency')) {
    if (!text('amount') || !text('currency')) throw new Error('Give the amount and its currency together, or neither.');
    record.amount = { value: wholeNumber(text('amount'), 'The amount'), currency: text('currency').toUpperCase() };
  }
  if (text('evidence')) record.evidence = text('evidence');
  return validateProjectRecord(FUNDING, record);
}

// The Funding section of the project editor. Each entry is its own record, so
// it is published, changed or removed on its own, never with the project.
export function createFundingEditor({ api, signedIn, project, ownsRoute, loginAgain, setDirty }) {
  const did = signedIn.sub;
  const element = el('section', { className: 'editor-section funding-editor' });
  let entries = null;
  let staged = [];
  let editing = null; // { entry?, draftIndex?, values }
  let removing = null;
  let working = false;
  let needsApproval = false;
  let status = '';
  let statusError = false;

  function setStatus(text = '', error = false) {
    status = text;
    statusError = error;
  }

  async function load() {
    try {
      const listed = fundingForProject(await api.listFunding(did), project().uri);
      if (!ownsRoute()) return;
      entries = sortFunding(listed);
    } catch {
      entries = null;
      setStatus('Funding could not be loaded from your account.', true);
    }
    draw();
  }

  async function run(progress, work) {
    if (working || !ownsRoute()) return;
    working = true;
    setStatus(progress);
    draw();
    try {
      await work();
    } catch (error) {
      if (!ownsRoute()) return;
      needsApproval = error.code === 'ProjectPermissionRequired';
      setStatus(error.message || 'The change could not be completed.', true);
      if (error.mustReload) {
        editing = null;
        entries = sortFunding(fundingForProject(await api.listFunding(did).catch(() => []), project().uri));
      }
    } finally {
      working = false;
      if (ownsRoute()) {
        draw();
        if (statusError) element.querySelector('.notice')?.focus();
      }
    }
  }

  async function open(target) {
    if (!await hasFundingScope(signedIn)) {
      needsApproval = true;
      setStatus('Funding needs a new approval. Sign in again to add or change funding.', true);
    } else {
      editing = target;
      removing = null;
      setStatus();
    }
    draw();
    element.querySelector(editing ? '#funding-funderName' : '.notice')?.focus();
  }

  function collect(form) {
    const data = new FormData(form);
    return Object.fromEntries(Object.keys(fieldsFrom()).map((name) => [name, String(data.get(name) ?? '')]));
  }

  function save(event) {
    event.preventDefault();
    editing.values = collect(event.target);
    const { entry, draftIndex } = editing;
    run('Publishing the funding entry…', async () => {
      const record = makeFundingRecord(editing.values, project().uri, entry?.record);
      if (entry) await api.updateFunding(signedIn, entry.key, record, entry.cid);
      else await api.createFunding(signedIn, record, newProjectKey());
      if (!ownsRoute()) return;
      if (draftIndex !== undefined) staged = staged.filter((_, index) => index !== draftIndex);
      editing = null;
      entries = sortFunding(fundingForProject(await api.listFunding(did), project().uri));
      setStatus(entry ? 'Funding entry updated.' : 'Funding entry published.');
    });
  }

  function remove(entry) {
    run('Deleting the funding entry…', async () => {
      await api.deleteFunding(signedIn, entry.key, entry.cid);
      if (!ownsRoute()) return;
      removing = null;
      entries = entries.filter(({ key }) => key !== entry.key);
      setStatus('Funding entry deleted.');
    });
  }

  function form() {
    const values = editing.values;
    const approve = el('input', { type: 'checkbox', onChange: (event) => { submit.disabled = !event.target.checked; } });
    const submit = el('button', { type: 'submit', className: 'button', disabled: true }, editing.entry ? 'Publish changes' : 'Publish funding');
    const outcomeNote = el('p', { className: 'hint', id: 'funding-outcome-note' });
    const noteFor = (outcome) => outcome === 'awarded'
      ? 'Awarded funding is listed on the project page.'
      : 'This entry will be public on the project page, under other applications.';
    outcomeNote.textContent = noteFor(values.outcome);
    const outcome = field('Outcome', 'outcome', values.outcome, {
      options: outcomes, optionLabel: (value) => outcomeNames[value], 'aria-describedby': 'funding-outcome-note',
      onChange: (event) => { outcomeNote.textContent = noteFor(event.target.value); },
    });
    const control = (label, name, props = {}) => {
      const wrapper = field(label, name, values[name], props);
      const input = wrapper.querySelector('input, select');
      input.id = `funding-${name}`;
      wrapper.querySelector('label').htmlFor = input.id;
      const help = wrapper.querySelector('.hint');
      if (help) {
        help.id = `funding-${name}-help`;
        input.setAttribute('aria-describedby', help.id);
      }
      return wrapper;
    };
    const outcomeSelect = outcome.querySelector('select');
    outcomeSelect.id = 'funding-outcome';
    outcome.querySelector('label').htmlFor = outcomeSelect.id;
    outcome.append(outcomeNote);
    return el('form', { className: 'funding-form', onSubmit: save, onInput: () => setDirty(true) },
      el('h3', {}, editing.entry ? 'Edit funding' : 'Add funding'),
      el('fieldset', {},
        el('legend', { className: 'sr-only' }, editing.entry ? 'Edit funding' : 'Add funding'),
        control('Funder name', 'funderName', { required: true, maxlength: '1200' }),
        control("Funder's website", 'website', { type: 'url', required: true, maxlength: '2048', help: 'The funder’s own site. Entries with the same site belong to the same funder.' }),
        outcome,
        control('Programme or call', 'programme', { maxlength: '1200' }),
        control('Year', 'year', { inputmode: 'numeric', maxlength: '4', help: 'The year of the decision, or of the application if there is no decision yet.' }),
        control('Kind of support', 'kind', { options: kinds, optionLabel: (value) => value ? value.replaceAll('-', ' ') : 'Not given' }),
        control('Amount', 'amount', { inputmode: 'numeric', maxlength: '20', help: 'Optional. A whole number. Leave it out if you’d rather not say.' }),
        control('Currency', 'currency', { maxlength: '3', help: 'A three-letter code, such as GBP or EUR.', autocapitalize: 'characters', spellcheck: 'false' }),
        control('Evidence link', 'evidence', { type: 'url', maxlength: '2048', help: 'Optional. The funder’s announcement or grants database entry.' }),
        control('Organisation ID', 'orgId', { maxlength: '64', help: 'Optional. The funder’s ID in published grants data, such as 360Giving.', spellcheck: 'false' }),
        el('label', { className: 'checkbox-label' }, approve, 'I approve this entry for anyone to read.'),
        el('div', { className: 'actions' }, submit,
          button('Cancel', () => { editing = null; setStatus(); draw(); }, true))));
  }

  function draw() {
    if (!ownsRoute()) return;
    const statusSlot = el('div', { 'aria-live': 'polite' }, status ? notice(status, statusError) : null);
    const disabled = working;
    const unclaimed = project().record.unclaimed === true;
    element.replaceChildren(...[el('h2', {}, 'Funding'),
      el('p', {}, unclaimed
        ? 'Who funded this project, as the account that made this page states it. Each entry is a public record in your account.'
        : 'Who funded this project, as you state it. Each entry is a public record in your account.'),
      statusSlot,
      needsApproval && el('div', {},
        el('p', {}, 'Signing in again closes the draft in this tab.'),
        el('div', { className: 'actions' }, button('Sign in again', loginAgain)))].filter(Boolean));
    if (needsApproval) return;
    if (entries === null && !statusError) {
      element.append(el('p', { className: 'hint' }, 'Loading funding…'));
      return;
    }
    if (editing) {
      element.append(form());
      return;
    }
    if (staged.length) {
      element.append(el('h3', {}, 'From your draft'),
        el('ul', { className: 'plain-links funding-list' }, staged.map((draft, index) => el('li', {},
          el('strong', {}, draft.funder?.name || 'Funding entry'),
          el('div', { className: 'actions' },
            button('Review and publish', () => open({ draftIndex: index, values: fieldsFrom(draft) })),
            button('Discard', () => {
              staged = staged.filter((_, i) => i !== index);
              setStatus('Draft entry discarded.');
              draw();
            }, true))))));
    }
    if (entries) {
      element.append(entries.length
        ? el('ul', { className: 'plain-links funding-list' }, entries.map((entry) => {
          const item = fundingItem(entry);
          item.append(removing === entry
            ? el('div', {}, el('p', {}, 'Delete this entry from your account?'),
              el('div', { className: 'actions' }, button('Delete entry', () => remove(entry)),
                button('Keep entry', () => { removing = null; draw(); }, true)))
            : el('div', { className: 'actions' },
              button('Edit', () => open({ entry, values: fieldsFrom(entry.record) }), true),
              button('Remove', () => { removing = entry; draw(); }, true)));
          return item;
        }))
        : el('p', {}, 'No funding published for this project yet.'));
    }
    element.append(el('div', { className: 'actions' }, button('Add funding', () => open({ values: fieldsFrom() }), true)));
    for (const control of element.querySelectorAll('button')) control.disabled ||= disabled;
  }

  function stage(drafts) {
    staged = [...staged, ...drafts];
    draw();
  }

  draw();
  void load();
  return { element, stage };
}
