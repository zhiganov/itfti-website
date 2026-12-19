import { button, el, field, supportLinkField } from './dom.js';
import { areasField } from './area-view.js';
import { contributorPicker } from './contributor-picker.js';
import { collectReports, reportEditor, reportFieldValues } from './report-fields.js';
import { PROJECT, setPageFields, validateProjectRecord } from './projects.js';

// Your projects: the account's project pages, and its guild (#162).
export const PROJECTS_PATH = '/projects/edit';

const statuses = ['', 'active', 'paused', 'ended'];
const lines = (text) => text.split('\n').map((value) => value.trim()).filter(Boolean);

export function fieldsFromProject(record = {}) {
  return {
    name: record.name || '',
    summary: record.summary || '',
    status: record.status || '',
    unclaimed: record.unclaimed === true,
    areas: (record.areas || []).map((area) => area.replaceAll('\n', ' ')).join('\n'),
    contributors: (record.contributors || []).join('\n'),
    links: structuredClone(record.links || []),
    reports: structuredClone(record.reports || []).map(reportFieldValues),
    supportProfile: record.supportProfile || '',
  };
}

export function collectProjectFields(form, fields) {
  const data = new FormData(form);
  return {
    name: data.get('name'), summary: data.get('summary'), areas: data.get('areas'),
    status: data.get('status'), contributors: data.get('contributors'), supportProfile: data.get('supportProfile'),
    unclaimed: data.has('unclaimed'),
    links: fields.links.map((entry, index) => ({
      ...entry, label: data.get(`links.${index}.label`), url: data.get(`links.${index}.url`),
    })),
    reports: collectReports(data, fields.reports),
  };
}

export async function makeProjectRecord(fields, previous, resolveDid, now = new Date().toISOString()) {
  const inputs = [...new Set(lines(fields.contributors))];
  if (inputs.length > 50) throw new Error('Name up to 50 contributors.');
  // Keep the exact stored DID when somebody edits a project without changing its contributors.
  const stored = new Set(previous?.contributors);
  const responses = await Promise.allSettled(inputs.map((input) => stored.has(input) ? input : resolveDid(input)));
  const unknown = inputs.filter((_, index) => responses[index].status === 'rejected');
  if (unknown.length) throw new Error(unknown.map((input) => `Could not resolve contributor ${input}.`).join('\n'));
  const contributors = [...new Set(responses.map(({ value }) => value))];
  const record = {
    ...previous,
    $type: PROJECT,
    name: fields.name.trim(),
    createdAt: previous?.createdAt || now,
    ...(previous && { updatedAt: now }),
  };
  if (fields.unclaimed) record.unclaimed = true;
  else if (previous?.unclaimed === true) delete record.unclaimed;
  if (fields.status) record.status = fields.status;
  else delete record.status;
  if (contributors.length) record.contributors = contributors;
  else delete record.contributors;
  setPageFields(record, fields);
  return validateProjectRecord(PROJECT, record);
}

// The page's links, each a label and an address, up to 8.
export function linksSection(fields, changeRows, { title = 'Project links', addLabel = 'Add a project link' } = {}) {
  return el('section', { className: 'editor-section' },
    el('h2', {}, title),
    fields.links.map((entry, index) => el('fieldset', { className: 'report-editor' },
      el('legend', {}, `Link ${index + 1}`),
      field('Link label', `links.${index}.label`, entry.label, { required: true, maxlength: '600' }),
      field('Link URL', `links.${index}.url`, entry.url, { type: 'url', required: true, maxlength: '2048' }),
      button(`Remove link ${index + 1}`, { kind: 'quiet', size: 'sm', onClick: () => changeRows('links', index) }),
    )),
    fields.links.length < 8 && button(addLabel, { kind: 'secondary', size: 'sm', onClick: () => changeRows('links') }),
  );
}

// Report links, up to 10. A link the last check refused is marked at its field.
export function reportsSection(fields, changeRows, reportError = null) {
  return el('section', { className: 'editor-section', id: 'reports', tabindex: '-1' },
    el('h2', {}, 'Reports & learning'),
    el('p', {}, 'Link only reports that are approved for public sharing.'),
    fields.reports.map((report, index) => reportEditor(report, index, () => changeRows('reports', index), { records: true, error: reportError?.index === index ? reportError.message : '' })),
    fields.reports.length < 10 && button('Add a report link', { kind: 'secondary', size: 'sm', onClick: () => changeRows('reports') }),
  );
}

// Adds a link or report row (index undefined) or removes one. Answers the
// selector of the field to focus: the new row's first field.
export function changeFieldRows(fields, kind, index) {
  if (index === undefined) fields[kind].push(kind === 'links' ? { label: '', url: '' } : { provenance: 'self-report', state: 'current' });
  else fields[kind].splice(index, 1);
  return index === undefined ? `#${kind}-${fields[kind].length - 1}-${kind === 'links' ? 'label' : 'title'}` : '';
}

// An editor's title with a quiet Sign out beside it.
export const editorHeading = (title, signOut) => el('div', { className: 'heading-row' },
  el('h1', { tabindex: '-1' }, title),
  button('Sign out', { kind: 'quiet', size: 'sm', onClick: signOut }));

// The approval box under a preview: nothing publishes until it is ticked.
export function publicationConfirmation(publishLabel, onPublish, onBack) {
  const publishButton = button(publishLabel, { onClick: onPublish, disabled: true });
  const approve = el('input', { type: 'checkbox', onChange: (event) => { publishButton.disabled = !event.target.checked; } });
  return el('section', { className: 'publication-confirmation' }, el('h2', {}, 'Ready to make this public?'),
    el('p', {}, 'Other services may keep copies of public records.'),
    el('label', { className: 'checkbox-label' }, approve, 'I approve this content for anyone to read.'),
    el('div', { className: 'actions' }, publishButton, button('Back to editing', { kind: 'secondary', onClick: onBack })));
}

export function projectForm(fields, { api, suggestions, onInput, onSubmit, changeRows, handover = false, reportError = null, suggestedContributors = null }) {
  const options = statuses.includes(fields.status) ? statuses : [...statuses, fields.status];
  const showSupportNote = (event) => {
    if (event.target.name === 'unclaimed') event.currentTarget.querySelector('.support-unclaimed').hidden = !event.target.checked;
  };
  return el('form', { onInput: (event) => { showSupportNote(event); onInput?.(event); }, onSubmit },
    el('fieldset', {},
      el('legend', { className: 'sr-only' }, 'Project details'),
      field('Project name', 'name', fields.name, { required: true, maxlength: '1200', help: 'Up to 120 characters.' }),
      el('div', { className: 'project-ownership' },
        el('label', { className: 'checkbox-label' },
          el('input', { type: 'checkbox', name: 'unclaimed', checked: fields.unclaimed, 'aria-describedby': 'unclaimed-help' }),
          "I don't run this project"),
        el('p', { id: 'unclaimed-help', className: 'hint' }, handover
          // A page usually moves to the project's own account, but can also
          // move between two accounts that don't run it.
          ? 'Tick if you don’t run it either.'
          : 'The page says you made it, and your theory shows as a reconstruction. Funding needs evidence links.')),
      field('Summary', 'summary', fields.summary, { multiline: true, rows: '4', maxlength: '3000', help: 'Up to 300 characters.' }),
      areasField(fields.areas, suggestions),
      field('Project status', 'status', fields.status, { options, optionLabel: (value) => value || 'No status' }),
      contributorPicker(fields.contributors, { api, suggested: suggestedContributors }),
      linksSection(fields, changeRows),
      reportsSection(fields, changeRows, reportError),
      el('section', { className: 'editor-section' },
        el('h2', {}, 'Support'),
        supportLinkField('How people can support this project', fields.supportProfile),
        // Shown or hidden as the ownership box changes.
        el('p', { className: 'hint support-unclaimed', hidden: !fields.unclaimed }, 'Pages for projects you don’t run don’t show a support link.'),
      ),
      button('Review before publishing', { type: 'submit' }),
    ),
  );
}
