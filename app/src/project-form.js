import { el, field, supportLinkField } from './dom.js';
import { areasField } from './area-view.js';
import { contributorPicker } from './contributor-picker.js';
import { normaliseArea } from './profile.js';
import { collectReports, reportEditor, reportFieldValues } from './report-fields.js';
import { PROJECT, validateProjectRecord } from './projects.js';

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
  const optional = {
    summary: fields.summary.trim(), status: fields.status, supportProfile: fields.supportProfile.trim(),
    areas: [...new Set(fields.areas.split('\n').map(normaliseArea).filter(Boolean))], contributors,
    links: fields.links.map((entry) => ({ ...entry, label: entry.label.trim(), url: entry.url.trim() })),
    reports: fields.reports.map((entry) => Object.fromEntries(Object.entries(entry)
      .map(([name, value]) => [name, typeof value === 'string' ? value.trim() : value])
      .filter(([, value]) => value !== ''))),
  };
  for (const [name, value] of Object.entries(optional)) {
    if (value.length > 0) record[name] = value;
    else delete record[name];
  }
  return validateProjectRecord(PROJECT, record);
}

export function projectForm(fields, { api, suggestions, onInput, onSubmit, changeRows, handover = false, reportError = null }) {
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
          ? 'Leave this unticked if your account runs the project. Tick it if you don’t run it either: the page then stays unclaimed.'
          : 'The public page will say your account made it and the project hasn’t claimed it. Your theory of change shows as your reconstruction. Funding shows only with an evidence link. The project can ask to have the page handed to it.')),
      field('Summary', 'summary', fields.summary, { multiline: true, rows: '4', maxlength: '3000', help: 'Up to 300 characters.' }),
      areasField(fields.areas, suggestions),
      field('Project status', 'status', fields.status, { options, optionLabel: (value) => value || 'No status' }),
      contributorPicker(fields.contributors, { api }),
      el('section', { className: 'editor-section' },
        el('h2', {}, 'Project links'),
        fields.links.map((entry, index) => el('fieldset', { className: 'report-editor' },
          el('legend', {}, `Link ${index + 1}`),
          field('Link label', `links.${index}.label`, entry.label, { required: true, maxlength: '600' }),
          field('Link URL', `links.${index}.url`, entry.url, { type: 'url', required: true, maxlength: '2048' }),
          el('button', { type: 'button', className: 'text-button', onClick: () => changeRows('links', index) }, `Remove link ${index + 1}`),
        )),
        fields.links.length < 8 && el('button', {
          type: 'button', className: 'button secondary small', onClick: () => changeRows('links'),
        }, 'Add a project link'),
      ),
      el('section', { className: 'editor-section', id: 'reports', tabindex: '-1' },
        el('h2', {}, 'Reports & learning'),
        el('p', {}, 'Link only reports that are approved for public sharing.'),
        fields.reports.map((report, index) => reportEditor(report, index, () => changeRows('reports', index), { records: true, error: reportError?.index === index ? reportError.message : '' })),
        fields.reports.length < 10 && el('button', {
          type: 'button', className: 'button secondary small', onClick: () => changeRows('reports'),
        }, 'Add a report link'),
      ),
      el('section', { className: 'editor-section' },
        el('h2', {}, 'Support'),
        supportLinkField('How people can support this project', fields.supportProfile),
        // Shown or hidden as the ownership box changes.
        el('p', { className: 'hint support-unclaimed', hidden: !fields.unclaimed }, 'Pages for projects you don’t run don’t show a support link.'),
      ),
      el('button', { type: 'submit', className: 'button' }, 'Review before publishing'),
    ),
  );
}
