import { hasFundingScope, newProjectKey } from './api.js';
import { badge, button as uiButton, collapse, el, field, link, notice } from './dom.js';
import { FUNDING, fundingForProject, projectPageHolder, sortFunding, validateProjectRecord } from './projects.js';
import { fundingAttribution, fundingItem, fundingLabel } from './project-view.js';
import { EVIDENCE_HINT, NOT_FOUND, previewRecords, recordLine, toEvidence } from './evidence.js';

const outcomes = ['', 'awarded', 'pending', 'rejected', 'withdrawn'];
const outcomeNames = { '': 'Choose an outcome', awarded: 'Awarded', pending: 'Waiting for a decision', rejected: 'Not funded', withdrawn: 'Withdrawn' };
const kinds = ['', 'grant', 'in-kind', 'prize', 'contract', 'equity', 'recoverable-grant', 'donation', 'incubation'];
const kindNames = { '': 'Not stated', grant: 'Grant', 'in-kind': 'In kind', prize: 'Prize', contract: 'Contract', equity: 'Equity', 'recoverable-grant': 'Recoverable grant', donation: 'Donation', incubation: 'Incubation' };
const button = (label, onClick, { secondary = false, text = false, approval = false, className } = {}) => uiButton(label, {
  kind: text ? 'quiet' : secondary ? 'secondary' : 'primary', size: 'sm', onClick, className,
  ...(approval && { 'data-approval': '' }),
});

// A waiting draft entry, said as the project page would say it, so two
// entries from one funder can be told apart. Its links stay off: following
// one would leave the editor.
export function draftRow(draft, actions = null) {
  const record = { ...draft, funder: { name: draft.funder?.name || 'Funding entry', website: '' }, evidence: undefined };
  const item = fundingItem({ record });
  item.classList.add('funding-draft');
  // The public page heads awarded entries "Awarded"; a draft row says it itself.
  if (draft.outcome === 'awarded') item.querySelector('strong').after(el('p', { className: 'hint' }, outcomeNames.awarded));
  // Whether it has evidence, which a page for a project you don't run needs.
  let site = '';
  try { site = new URL(draft.evidence).hostname.replace(/^www\./, ''); } catch { site = draft.evidence ? String(draft.evidence) : ''; }
  item.append(el('p', { className: 'hint' }, site ? `Evidence: ${site}` : 'No evidence link yet.'));
  if (actions) item.append(actions);
  return item;
}

function fieldsFrom(record = {}) {
  return {
    funderName: record.funder?.name || '', website: record.funder?.website || '', orgId: record.funder?.orgId || '',
    outcome: record.outcome || '', programme: record.programme || '', year: record.year ? String(record.year) : '',
    kind: record.kind || '', amount: record.amount ? String(record.amount.value) : '', currency: record.amount?.currency || '',
    evidence: record.evidence || '',
  };
}

class FieldError extends Error {
  constructor(field, message) {
    super(message);
    this.field = field;
  }
}

const wholeNumber = (text, name, label) => {
  const clean = text.replace(/[\s,]/g, '');
  if (!/^\d+$/.test(clean)) throw new FieldError(name, `${label} must be a whole number.`);
  return Number(clean);
};

// Builds the record from the form. Fields the form doesn't show, such as the
// funder file, are kept from the previous version. A page made for a project
// the account doesn't run can state funding only with public evidence.
export function makeFundingRecord(values, projectUri, previous, { now = new Date().toISOString(), unclaimed = false } = {}) {
  const text = (name) => values[name].trim();
  if (!values.outcome) throw new FieldError('outcome', 'Choose an outcome.');
  if (unclaimed && !text('evidence')) {
    throw new FieldError('evidence', 'You don’t run this project, so add a link to public evidence of this funding.');
  }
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
  if (text('year')) record.year = wholeNumber(text('year'), 'year', 'The year');
  if (values.kind) record.kind = values.kind;
  if (text('amount') || text('currency')) {
    if (!text('amount')) throw new FieldError('amount', 'Give the amount and its currency together, or neither.');
    if (!text('currency')) throw new FieldError('currency', 'Give the amount and its currency together, or neither.');
    if (!/^[a-z]{3}$/i.test(text('currency'))) throw new FieldError('currency', 'Write the currency as a three-letter code, such as GBP.');
    record.amount = { value: wholeNumber(text('amount'), 'amount', 'The amount'), currency: text('currency').toUpperCase() };
  }
  if (text('evidence')) record.evidence = text('evidence');
  return validateProjectRecord(FUNDING, record);
}

// The Funding section of the project editor. Each entry is its own record, so
// it is published, changed or removed on its own, never with the project.
// Waiting draft entries are kept on this device until they are published or
// discarded, so a reload or a new sign-in doesn't lose them.
const draftsKey = (did, projectUri) => `itfti.fundingDrafts.${did}.${projectUri}`;

function readDrafts(key) {
  try {
    const stored = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(stored) ? stored.filter((entry) => entry && typeof entry === 'object') : [];
  } catch {
    return [];
  }
}

export function createFundingEditor({ api, signedIn, project, ownsRoute, loginAgain, setDirty, publicUrl, onStagedChange = () => {} }) {
  const did = signedIn.sub;
  const element = el('section', { className: 'editor-section funding-editor', id: 'funding', tabindex: '-1' });
  const storageKey = draftsKey(did, project().uri);
  let entries = null;
  // Reading the account's funding failed, so offer to read it again.
  let loadFailed = false;
  let staged = readDrafts(storageKey);
  let formDirty = false;
  let kept = true;
  let editing = null; // { entry?, draftIndex?, values }
  let removing = null;
  let working = false;
  let needsApproval = false;
  let status = '';
  let statusError = false;
  let statusLink = false;
  let nextDraft = false; // After publishing one draft, offer the next one waiting.
  let fieldError = null; // { field, message }
  let focusAfterDraw = '';
  let holderName = '';

  const unclaimed = () => project().record.unclaimed === true;
  const keyOf = (entry) => entry.key.replace(/[^a-zA-Z0-9-]/g, '');

  function setStatus(text = '', error = false, withLink = false) {
    status = text;
    statusError = error;
    statusLink = withLink;
    nextDraft = false;
  }

  // Unsaved form changes and waiting drafts both count as work to keep.
  function markDirty(value = formDirty) {
    formDirty = value;
    setDirty(formDirty || staged.length > 0);
  }

  function setStaged(next) {
    staged = next;
    try {
      if (staged.length) localStorage.setItem(storageKey, JSON.stringify(staged));
      else localStorage.removeItem(storageKey);
      kept = true;
    } catch {
      kept = false;
    }
    markDirty();
    onStagedChange(staged.length);
  }

  function finishEditing() {
    editing = null;
    fieldError = null;
    markDirty(false);
  }

  async function refresh() {
    entries = sortFunding(fundingForProject(await api.listFunding(did), project().uri));
  }

  async function load() {
    loadFailed = false;
    if (unclaimed()) holderName = (await projectPageHolder(api, did)).name;
    try {
      const listed = fundingForProject(await api.listFunding(did), project().uri);
      if (!ownsRoute()) return;
      entries = sortFunding(listed);
    } catch {
      entries = null;
      loadFailed = true;
      setStatus('Couldn’t load funding.', true);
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
      fieldError = error instanceof FieldError ? { field: error.field, message: error.message } : null;
      setStatus(error.message || 'The change could not be completed.', true);
      if (error.mustReload) {
        finishEditing();
        await refresh().catch(() => { entries = []; });
      }
      focusAfterDraw = fieldError ? `#funding-${fieldError.field}` : '.funding-status .notice';
    } finally {
      working = false;
      if (ownsRoute()) draw();
    }
  }

  async function open(target) {
    if (!await hasFundingScope(signedIn)) {
      needsApproval = true;
      setStatus('Funding needs a new approval. Sign in again to add or change funding.', true);
      focusAfterDraw = '.funding-status .notice';
    } else {
      editing = target;
      removing = null;
      fieldError = null;
      setStatus();
      focusAfterDraw = '.funding-form h3';
    }
    draw();
  }

  function collect(form) {
    const data = new FormData(form);
    return Object.fromEntries(Object.keys(fieldsFrom()).map((name) => [name, String(data.get(name) ?? '')]));
  }

  function save(event) {
    event.preventDefault();
    const form = event.target;
    editing.values = collect(form);
    if (!form.querySelector('[name="approve"]').checked) {
      fieldError = { field: 'approve', message: 'Tick the box to approve this entry before publishing.' };
      setStatus(fieldError.message, true);
      focusAfterDraw = '#funding-approve';
      draw();
      return;
    }
    const { entry, draftIndex } = editing;
    run('Publishing the funding entry…', async () => {
      try {
        editing.values.evidence = await toEvidence(editing.values.evidence, api, 'The evidence link');
      } catch (error) {
        throw new FieldError('evidence', error.message);
      }
      const record = makeFundingRecord(editing.values, project().uri, entry?.record, { unclaimed: unclaimed() });
      if (entry) await api.updateFunding(signedIn, entry.key, record, entry.cid);
      else await api.createFunding(signedIn, record, newProjectKey());
      if (!ownsRoute()) return;
      if (draftIndex !== undefined) setStaged(staged.filter((_, index) => index !== draftIndex));
      finishEditing();
      await refresh();
      setStatus(entry ? 'Funding entry updated.' : 'Funding entry published.', false, true);
      // Go straight on to the next draft waiting, if there is one.
      nextDraft = draftIndex !== undefined && staged.length > 0;
      focusAfterDraw = nextDraft ? '.funding-next button' : '.funding-status .notice';
    });
  }

  function remove(entry) {
    run('Removing the funding entry…', async () => {
      await api.deleteFunding(signedIn, entry.key, entry.cid);
      if (!ownsRoute()) return;
      removing = null;
      entries = entries.filter(({ key }) => key !== entry.key);
      setStatus('Funding entry removed.');
      focusAfterDraw = '.funding-status .notice';
    });
  }

  // The entry exactly as the project page will show it, attribution included.
  // Pasted links already checked in this form, and the address each is saved as.
  const checked = new Map();

  // A link the field check refused is left out of the preview.
  const refused = () => element.querySelector('#funding-evidence')?.getAttribute('aria-invalid') === 'true';

  function preview(values) {
    try {
      if (refused()) values = { ...values, evidence: '' };
      else if (checked.has(values.evidence.trim())) values = { ...values, evidence: checked.get(values.evidence.trim()) };
      const record = makeFundingRecord(values, project().uri, editing.entry?.record, { unclaimed: unclaimed() });
      if (!record.funder.name || !record.funder.website) throw new Error();
      return el('div', {}, unclaimed() && fundingAttribution(holderName, project().record.name),
        el('ul', { className: 'plain-links funding-list' }, fundingItem({ record })));
    } catch {
      return el('p', { className: 'hint' }, unclaimed()
        ? 'Fill in the funder, its website, the outcome and an evidence link to see the entry.'
        : 'Fill in the funder, its website and the outcome to see the entry.');
    }
  }

  function form() {
    const values = editing.values;
    const errorFor = (name) => fieldError?.field === name ? fieldError.message : '';
    const control = (label, name, props = {}) => {
      const wrapper = field(label, name, values[name], props);
      const input = wrapper.querySelector('input, select');
      input.id = `funding-${name}`;
      wrapper.querySelector('label').htmlFor = input.id;
      const described = [];
      const help = wrapper.querySelector('.hint');
      if (help) {
        help.id = `funding-${name}-help`;
        described.push(help.id);
      }
      if (errorFor(name)) {
        input.setAttribute('aria-invalid', 'true');
        wrapper.append(el('p', { className: 'field-error', id: `funding-${name}-error` }, errorFor(name)));
        described.push(`funding-${name}-error`);
      }
      if (described.length) input.setAttribute('aria-describedby', described.join(' '));
      // Required fields carry a visible mark. Assistive tech hears the
      // required attribute, so the mark itself stays silent.
      if (props.required) {
        const label = wrapper.querySelector('label');
        const row = el('div', { className: 'flex flex-wrap items-center gap-2 mb-2' });
        label.classList.add('mb-0');
        label.replaceWith(row);
        row.append(label, badge('Required', { 'aria-hidden': 'true' }));
      }
      return wrapper;
    };
    const outcomeNote = el('p', { className: 'hint', id: 'funding-outcome-note' });
    const noteFor = (outcome) => outcome === 'awarded' ? 'Listed under Awarded on the project page.'
      : outcome ? 'Still public: listed under Other applications on the project page.' : '';
    outcomeNote.textContent = noteFor(values.outcome);
    const outcome = control('Outcome', 'outcome', {
      options: outcomes, optionLabel: (value) => outcomeNames[value], required: true,
    });
    outcome.append(outcomeNote);
    const outcomeSelect = outcome.querySelector('select');
    outcomeSelect.setAttribute('aria-describedby', [outcomeSelect.getAttribute('aria-describedby'), outcomeNote.id].filter(Boolean).join(' '));
    const evidenceRequired = unclaimed();
    const evidence = control('Evidence link', 'evidence', {
      type: 'text', inputmode: 'url', spellcheck: 'false', autocomplete: 'off', maxlength: '2048', required: evidenceRequired,
      help: `Announcement or grants database link. ${EVIDENCE_HINT}`,
    });
    // Check a link when the field is left, not only at publishing, and say
    // what the record is, as the project page will.
    const evidenceInput = evidence.querySelector('input');
    const evidenceCheck = el('p', { className: 'hint record-field-preview', id: 'funding-evidence-check', 'aria-live': 'polite' });
    evidence.append(evidenceCheck);
    evidenceInput.setAttribute('aria-describedby', [evidenceInput.getAttribute('aria-describedby'), evidenceCheck.id].filter(Boolean).join(' '));
    evidenceInput.addEventListener('change', async () => {
      const value = evidenceInput.value.trim();
      evidenceCheck.replaceChildren();
      evidenceCheck.classList.remove('field-error');
      evidenceInput.removeAttribute('aria-invalid');
      if (!value || /^https:\/\//.test(value) && !value.includes('bsky.app/') && !value.includes('smokesignal.events/')) return;
      try {
        const uri = await toEvidence(value, api, 'The evidence link');
        if (!evidenceInput.isConnected || evidenceInput.value.trim() !== value) return;
        if (uri.startsWith('at://')) {
          checked.set(value, uri);
          evidenceInput.removeAttribute('aria-invalid');
          evidenceCheck.replaceChildren(await recordLine(uri, api));
          previewSlot.replaceChildren(preview(collect(formElement)));
          void previewRecords(previewSlot, api);
        }
      } catch (error) {
        if (!evidenceInput.isConnected || evidenceInput.value.trim() !== value) return;
        checked.delete(value);
        evidenceInput.setAttribute('aria-invalid', 'true');
        evidenceCheck.classList.add('field-error');
        evidenceCheck.textContent = error.message || NOT_FOUND;
        // The preview shows the entry as it can be published: without this link.
        previewSlot.replaceChildren(preview(collect(formElement)));
      }
    });
    const orgId = control('Organisation ID', 'orgId', { maxlength: '64', help: 'Optional. The funder’s ID in published grants data, such as 360Giving.', spellcheck: 'false' });
    const previewSlot = el('div', { className: 'funding-preview' }, preview(values));
    const approve = el('input', { type: 'checkbox', name: 'approve', id: 'funding-approve' });
    if (errorFor('approve')) {
      approve.setAttribute('aria-invalid', 'true');
      approve.setAttribute('aria-describedby', 'funding-approve-error');
    }
    const title = editing.entry ? `Edit funding from ${fundingLabel(editing.entry.record)}`
      : editing.draftIndex !== undefined ? 'Review funding from your draft' : 'Add funding';
    const formElement = el('form', {
      className: 'funding-form', onSubmit: save,
      onInput: (event) => {
        markDirty(true);
        if (event.target.name === 'outcome') outcomeNote.textContent = noteFor(event.target.value);
        previewSlot.replaceChildren(preview(collect(formElement)));
        void previewRecords(previewSlot, api);
      },
      onChange: () => {
        previewSlot.replaceChildren(preview(collect(formElement)));
        void previewRecords(previewSlot, api);
      },
    },
    el('h3', { tabindex: '-1' }, title),
    el('fieldset', {},
      el('legend', { className: 'sr-only' }, title),
      evidenceRequired && el('p', { className: 'hint' }, 'The funder, its website, the outcome and an evidence link are required. Everything else is optional.'),
      control('Funder', 'funderName', { required: true, maxlength: '1200' }),
      control("Funder's website", 'website', { type: 'url', required: true, maxlength: '2048', help: 'Groups entries by funder.' }),
      outcome,
      control('Programme or call', 'programme', { maxlength: '1200' }),
      control('Year', 'year', { inputmode: 'numeric', maxlength: '4', help: 'The year of the decision, or of the application if there is no decision yet.' }),
      control('Kind of support', 'kind', { options: kinds, optionLabel: (value) => kindNames[value] }),
      el('div', { className: 'funding-amount' },
        control('Amount', 'amount', { inputmode: 'numeric', maxlength: '20', help: 'A whole number. Leave it out if you’d rather not say.' }),
        control('Currency', 'currency', { maxlength: '3', help: 'Such as GBP or EUR.', autocapitalize: 'characters', spellcheck: 'false' })),
      evidenceRequired ? evidence : null,
      collapse(evidenceRequired ? 'Funder ID (optional)' : 'Evidence and funder ID (optional)',
        { className: 'funding-more', open: Boolean(values.orgId || (!evidenceRequired && values.evidence)) },
        evidenceRequired ? null : evidence, orgId),
      el('h4', {}, 'This is how it will read on the project page'),
      previewSlot,
      el('label', { className: 'checkbox-label' }, approve, 'I approve this entry for anyone to read.'),
      errorFor('approve') && el('p', { className: 'field-error', id: 'funding-approve-error' }, errorFor('approve')),
      el('div', { className: 'actions' },
        uiButton(editing.entry ? 'Publish changes' : 'Publish funding', { type: 'submit', size: 'sm' }),
        button('Cancel', () => {
          const target = editing.entry ? `#funding-edit-${keyOf(editing.entry)}` : '.funding-add';
          finishEditing();
          setStatus();
          focusAfterDraw = target;
          draw();
        }, { secondary: true }))));
    return formElement;
  }

  function entryRow(entry) {
    const item = fundingItem(entry);
    const label = fundingLabel(entry.record);
    item.append(removing === entry
      ? el('div', {}, el('p', {}, `Remove ${label} from your account?`),
        el('div', { className: 'actions' }, button('Remove entry', () => remove(entry)),
          button('Keep entry', () => {
            removing = null;
            focusAfterDraw = `#funding-edit-${keyOf(entry)}`;
            draw();
          }, { secondary: true })))
      : el('div', { className: 'funding-entry-actions' },
        uiButton(['Edit', el('span', { className: 'sr-only' }, ` ${label}`)], { kind: 'quiet', size: 'sm', id: `funding-edit-${keyOf(entry)}`,
          onClick: () => open({ entry, values: fieldsFrom(entry.record) }) }),
        uiButton(['Remove', el('span', { className: 'sr-only' }, ` ${label}`)], { kind: 'quiet', size: 'sm', onClick: () => {
          removing = entry;
          focusAfterDraw = '.funding-editor .actions .btn';
          draw();
        } })));
    return item;
  }

  function list() {
    if (!entries.length) return el('p', {}, 'No funding yet.');
    const awarded = entries.filter(({ record }) => record.outcome === 'awarded');
    const other = entries.filter(({ record }) => record.outcome !== 'awarded');
    return [
      awarded.length > 0 && [el('h3', { className: 'funding-group' }, 'Awarded'),
        el('ul', { className: 'plain-links funding-list' }, awarded.map(entryRow))],
      other.length > 0 && [el('h3', { className: 'funding-group' }, 'Other applications'),
        el('ul', { className: 'plain-links funding-list' }, other.map(entryRow))],
    ];
  }

  function draw() {
    if (!ownsRoute()) return;
    const next = nextDraft && staged[0];
    // "Funding entry published. Next waiting: [funder] · Review" is one line.
    const message = status ? notice(status, statusError) : null;
    if (message && next) {
      message.classList.add('funding-next');
      message.append(` Next waiting: ${next.funder?.name || 'Funding entry'} · `,
        button('Review', () => open({ draftIndex: 0, values: fieldsFrom(next) }), { text: true }));
    }
    const statusSlot = el('div', { className: 'funding-status', 'aria-live': 'polite' },
      status && statusLink && !statusError && el('p', {}, link(publicUrl(), 'See it on the project page')), message);
    element.replaceChildren(...[el('h2', {}, 'Funding'),
      unclaimed() && el('p', {}, 'Each entry needs public evidence.'),
      el('p', { className: 'hint' }, 'Each entry is public once approved.'),
      statusSlot,
      loadFailed && !working && el('div', { className: 'actions' }, button('Try again', () => {
        setStatus();
        draw();
        element.focus();
        void load();
      }, { secondary: true })),
      needsApproval && el('div', { className: 'funding-approval' },
        el('p', {}, staged.length && kept
          ? `Your waiting ${staged.length === 1 ? 'draft entry is' : 'draft entries are'} kept on this device while you sign in again.`
          : 'Signing in again closes the draft in this tab.'),
        el('div', { className: 'actions' }, button('Sign in again', loginAgain, { approval: true })))].filter(Boolean));
    if (entries === null && !statusError) element.append(el('p', { className: 'hint' }, 'Loading…'));
    else {
      // Waiting draft entries always show, above any open form, and stay in
      // view while the owner signs in again.
      if (staged.length) {
        element.append(el('h3', {}, `Waiting from your draft (${staged.length})`),
          kept ? el('p', {}, badge('On this device'))
            : el('p', { className: 'hint' }, 'This device can’t keep them. Publish or discard each one before you leave this page.'),
          el('ul', { className: 'plain-links funding-list funding-drafts' }, staged.map((draft, index) => draftRow(draft,
            editing?.draftIndex === index ? el('p', { className: 'hint' }, 'Reviewing below.') : el('div', { className: 'funding-entry-actions' },
              button('Review and publish', () => open({ draftIndex: index, values: fieldsFrom(draft) }), { text: true }),
              button('Discard', () => {
                keepTyped();
                // Keep an open review pointing at the same draft.
                if (editing?.draftIndex > index) editing.draftIndex -= 1;
                setStaged(staged.filter((_, i) => i !== index));
                setStatus('Draft entry discarded.');
                focusAfterDraw = '.funding-status .notice';
                draw();
              }, { text: true }))))));
      }
      // The published entries stay in view under an open form, to check for a duplicate.
      if (entries) element.append(...[list()].flat(2).filter(Boolean));
      if (editing && !needsApproval) element.append(form());
      else if (!needsApproval) {
        element.append(el('div', { className: 'actions' },
          button('Add funding', () => open({ values: fieldsFrom() }), { secondary: true, className: 'funding-add' })));
      }
    }
    // While signing in again, everything but that button waits.
    if (needsApproval) for (const control of element.querySelectorAll('button:not([data-approval])')) control.disabled = true;
    for (const control of element.querySelectorAll('button')) control.disabled ||= working;
    if (focusAfterDraw) {
      const target = element.querySelector(focusAfterDraw);
      focusAfterDraw = '';
      target?.focus();
    }
    // Owners see what each cited record is, as visitors do.
    void previewRecords(element, api);
  }

  // draw() rebuilds an open form from editing.values, so take in what was
  // typed first when something else changes the section. Read the controls
  // themselves: FormData skips them while the page has them disabled.
  function keepTyped() {
    const open = editing && element.querySelector('form.funding-form');
    if (!open) return;
    editing.values = Object.fromEntries(Object.keys(fieldsFrom()).map((name) =>
      [name, String(open.elements.namedItem(name)?.value ?? editing.values[name] ?? '')]));
  }

  function stage(drafts) {
    keepTyped();
    // Importing the same draft twice doesn't double its entries.
    const seen = new Set(staged.map((entry) => JSON.stringify(entry)));
    setStaged([...staged, ...drafts.filter((entry) => !seen.has(JSON.stringify(entry)))]);
    draw();
  }

  markDirty();

  draw();
  void load();
  return { element, stage, waiting: () => staged.length };
}
