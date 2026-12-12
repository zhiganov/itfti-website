import { el, field, link, notice } from './dom.js';
import { CONTRIBUTION, PROJECT, projectPath, recordRef, validateProjectRecord } from './projects.js';
import { profilePath } from './profile.js';
import { newProjectKey } from './api.js';
import { KINDS, partDetails, partProject, STATUSES } from './contributions.js';

// Where the signed-in account confirms its part in a project, and removes a
// part it published. Each part is its own public record in that account.
const monthValue = (value) => (typeof value === 'string' ? value.slice(0, 7) : '');
const monthStart = (value) => (value ? `${value}-01T00:00:00.000Z` : '');

function heading(title, signOut) {
  return el('div', { className: 'heading-row' },
    el('h1', { tabindex: '-1' }, title),
    el('button', { type: 'button', className: 'text-button', onClick: signOut }, 'Sign out'));
}

function partPreview(record, projectName) {
  return el('div', { className: 'funding-preview contribution-preview' },
    el('p', {}, el('strong', {}, projectName)),
    el('p', {}, `Confirmed: ${record.role}`),
    partDetails(record) && el('p', { className: 'hint' }, partDetails(record)),
    record.summary && el('p', {}, record.summary));
}

export function makePart(values, project, now = new Date().toISOString()) {
  const record = {
    $type: CONTRIBUTION,
    project: { name: project.name.slice(0, 120), uri: project.uri },
    role: values.role.trim(),
    kind: values.kind,
    status: values.status,
    createdAt: now,
  };
  if (values.summary.trim()) record.summary = values.summary.trim();
  if (values.from) record.periodStart = monthStart(values.from);
  if (values.until) record.periodEnd = monthStart(values.until);
  return validateProjectRecord(CONTRIBUTION, record);
}

// Confirm your part in one project, or see the part you already published.
export async function confirmPart(main, { api, signedIn, ownsRoute, loginAgain, setWorking, signOut, projectUri }) {
  const did = signedIn.sub;
  const ref = recordRef(projectUri, PROJECT);
  main.replaceChildren(heading('Your part', signOut), notice('Reading the project and your parts…'));
  if (!ref) {
    main.replaceChildren(heading('Your part', signOut), notice('This project address is incomplete.', true));
    return;
  }
  let project;
  let parts;
  try {
    const holder = await api.resolveDid(ref.actor);
    const [found, mine] = await Promise.all([api.readProject(holder, ref.key), api.listContributions(did)]);
    if (!found) throw new Error('No published project at this address.');
    project = { ...validateProjectRecord(PROJECT, found.record), uri: `at://${holder}/${PROJECT}/${ref.key}`, did: holder, key: ref.key };
    parts = mine;
  } catch (error) {
    if (ownsRoute()) main.replaceChildren(heading('Your part', signOut), notice(error.message || 'The project could not be read.', true));
    return;
  }
  if (!ownsRoute()) return;
  const title = `Your part in ${project.name}`;
  document.title = `${title} · ItFtI`;
  const existing = parts.find(({ record }) => partProject(record) === project.uri);
  const named = Array.isArray(project.contributors) && project.contributors.includes(did);
  const projectLink = link(projectPath(project.did, project.key), project.name);
  if (existing) {
    showExisting(existing);
    return;
  }
  // Your part is already published: show it, with removal asked in place.
  function showExisting(part, { asking = false, message = null } = {}) {
    const status = el('div', { 'aria-live': 'polite' }, message);
    async function remove() {
      setWorking(true);
      status.replaceChildren(notice('Removing your part…'));
      try {
        await api.deleteContribution(signedIn, part.key, part.cid);
        if (!ownsRoute()) return;
        main.replaceChildren(heading(title, signOut), notice(`Removed your part in ${project.name}.`), link(profilePath(did), 'Back to your profile'));
        main.querySelector('h1').focus();
      } catch (error) {
        if (!ownsRoute()) return;
        status.replaceChildren(notice(error.message || 'Your part could not be removed.', true));
        if (error.code === 'ProjectPermissionRequired') status.append(el('button', { type: 'button', className: 'button secondary', onClick: loginAgain }, 'Sign in again'));
      } finally {
        setWorking(false);
      }
    }
    main.replaceChildren(heading(title, signOut),
      el('p', {}, 'You published your part in ', projectLink, '.'),
      partPreview(part.record, project.name),
      asking
        ? el('div', { className: 'remove-part' },
          el('p', {}, `Remove your part in ${project.name}?`),
          el('div', { className: 'actions' },
            el('button', { type: 'button', className: 'button', onClick: remove }, 'Remove'),
            el('button', { type: 'button', className: 'button secondary', onClick: () => { showExisting(part); main.querySelector('.text-button.remove-part-button')?.focus(); } }, 'Keep it')))
        : el('button', { type: 'button', className: 'text-button remove-part-button', onClick: () => { showExisting(part, { asking: true }); main.querySelector('.remove-part .button')?.focus(); } }, 'Remove your part'),
      status);
    if (!asking) main.querySelector('h1').focus();
  }

  const values = { role: '', kind: 'other', status: 'done', summary: '', from: '', until: '' };
  const status = el('div', { 'aria-live': 'polite' });
  const approve = el('input', { type: 'checkbox', id: 'approve-part' });
  const previewSlot = el('div');
  const form = el('form', { className: 'contribution-form', onInput: () => { read(); draw(); }, onSubmit: (event) => { event.preventDefault(); publish(); } },
    field('What you did', 'role', '', { required: true, maxlength: '1200', help: 'One line, such as “one editing pass on the meeting guide”.' }),
    field('Kind of work', 'kind', values.kind, { options: KINDS, optionLabel: (kind) => kind[0].toUpperCase() + kind.slice(1) }),
    field('Status', 'status', values.status, { options: Object.keys(STATUSES), optionLabel: (key) => STATUSES[key] }),
    field('More detail', 'summary', '', { multiline: true, rows: '3', maxlength: '5000', help: 'Optional. Up to 500 characters.' }),
    el('div', { className: 'field-pair' },
      field('From', 'from', '', { type: 'month' }),
      field('Until', 'until', '', { type: 'month' })),
    el('h2', {}, 'This is how it will read'),
    previewSlot,
    el('label', { className: 'checkbox-label' }, approve, 'I approve this for anyone to read.'),
    el('div', { className: 'actions' }, el('button', { type: 'submit', className: 'button' }, 'Publish your part')),
    status);

  function read() {
    const data = new FormData(form);
    for (const name of Object.keys(values)) values[name] = String(data.get(name) || '');
  }

  function draw() {
    previewSlot.replaceChildren(values.role.trim()
      ? partPreview({ role: values.role.trim(), kind: values.kind, status: values.status, summary: values.summary.trim(), periodStart: monthStart(values.from), periodEnd: monthStart(values.until) }, project.name)
      : el('p', { className: 'hint' }, 'Say what you did to see it here.'));
  }

  async function publish() {
    read();
    let record;
    try {
      record = makePart(values, project);
    } catch (error) {
      status.replaceChildren(notice(error.message, true));
      return;
    }
    if (!approve.checked) {
      status.replaceChildren(notice('Tick the approval box to publish your part.', true));
      approve.focus();
      return;
    }
    setWorking(true);
    status.replaceChildren(notice('Publishing your part…'));
    try {
      await api.createContribution(signedIn, record, newProjectKey());
      if (!ownsRoute()) return;
      main.replaceChildren(heading(title, signOut),
        notice('Published to your account.'),
        partPreview(record, project.name),
        el('p', {}, named ? `${project.name} names you as a contributor, so your profile and its page now show your part as confirmed.`
          : `${project.name} doesn’t list you as a contributor, so your part shows under Other contributions on your profile.`),
        link(profilePath(did), 'See it on your profile'));
      main.querySelector('h1').focus();
    } catch (error) {
      if (!ownsRoute()) return;
      status.replaceChildren(notice(error.message || 'Your part could not be published.', true));
      if (error.code === 'ProjectPermissionRequired') status.append(el('button', { type: 'button', className: 'button secondary', onClick: loginAgain }, 'Sign in again'));
    } finally {
      setWorking(false);
    }
  }

  main.replaceChildren(heading(title, signOut),
    el('p', { className: 'lede' }, named
      ? ['Say what you did for ', projectLink, '. Your part is saved in your own account and shown on your profile and the project page as confirmed.']
      : [projectLink, ' doesn’t list you as a contributor. You can still publish your part; it shows on your profile.']),
    form);
  draw();
  main.querySelector('h1').focus();
}
