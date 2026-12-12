import { el, field, link, notice } from './dom.js';
import { CONTRIBUTION, PROJECT, projectPageHolder, recordRef, validateProjectRecord } from './projects.js';
import { profilePath } from './profile.js';
import { newProjectKey } from './api.js';
import { confirmPath, KINDS, partPlacement, partProject, STATUSES } from './contributions.js';
import { contributionItem, otherPartItem } from './project-view.js';

// Where the signed-in account confirms its part in a project, changes it, or
// removes it. Each part is its own public record in that account.
const ROLE_LIMIT = 120;
const SUMMARY_LIMIT = 500;
const monthValue = (value) => (typeof value === 'string' ? value.slice(0, 7) : '');
const monthStart = (value) => (value ? `${value}-01T00:00:00.000Z` : '');
const graphemes = (text) => [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].length;

class FieldError extends Error {
  constructor(name, message) {
    super(message);
    this.field = name;
  }
}

function heading(title, signOut) {
  return el('div', { className: 'heading-row' },
    el('h1', { tabindex: '-1' }, title),
    el('button', { type: 'button', className: 'text-button', onClick: signOut }, 'Sign out'));
}

// Announce after the region is in the page, so screen readers hear it.
const liveRegion = () => el('div', { role: 'status' });
function announce(region, text) {
  requestAnimationFrame(() => region.replaceChildren(el('p', { className: 'notice' }, text)));
}

export function makePart(values, project, previous = null, now = new Date().toISOString()) {
  const role = values.role.trim();
  if (!role) throw new FieldError('role', 'Say what you did.');
  if (graphemes(role) > ROLE_LIMIT) throw new FieldError('role', 'Keep what you did to 120 characters.');
  if (values.from && values.until && values.until < values.from) throw new FieldError('until', 'Until must be after From.');
  const summary = values.summary.trim();
  if (graphemes(summary) > SUMMARY_LIMIT) throw new FieldError('summary', 'Keep more detail to 500 characters.');
  // A change keeps every field the form doesn't show, such as links or sharedWith.
  const record = {
    ...previous,
    $type: CONTRIBUTION,
    project: { ...previous?.project, name: project.name.slice(0, 120), uri: project.uri },
    role,
    kind: values.kind,
    status: values.status,
    createdAt: previous?.createdAt || now,
  };
  if (previous) record.updatedAt = now;
  for (const [name, value] of [['summary', summary], ['periodStart', monthStart(values.from)], ['periodEnd', monthStart(values.until)]]) {
    if (value) record[name] = value;
    else delete record[name];
  }
  return validateProjectRecord(CONTRIBUTION, record);
}

// Confirm your part in one project, or change or remove the part you published.
export async function confirmPart(main, { api, signedIn, ownsRoute, loginAgain, setWorking, signOut, projectUri, removing = false }) {
  const did = signedIn.sub;
  const ref = recordRef(projectUri, PROJECT);
  main.replaceChildren(heading('Your part', signOut), notice('Reading the project and your parts…'));
  if (!ref) {
    main.replaceChildren(heading('Your part', signOut), notice('This project address is incomplete.', true));
    return;
  }
  let project;
  let holder;
  let parts;
  try {
    const holderDid = await api.resolveDid(ref.actor);
    const [found, mine, who] = await Promise.all([
      api.readProject(holderDid, ref.key), api.listContributions(did), projectPageHolder(api, holderDid).catch(() => null),
    ]);
    if (!found) throw new Error('No published project at this address.');
    project = { ...validateProjectRecord(PROJECT, found.record), uri: `at://${holderDid}/${PROJECT}/${ref.key}`, did: holderDid, key: ref.key };
    holder = who;
    parts = mine;
  } catch (error) {
    if (ownsRoute()) main.replaceChildren(heading('Your part', signOut), notice(error.message || 'The project could not be read.', true));
    return;
  }
  if (!ownsRoute()) return;
  const title = `Your part in ${project.name}`;
  document.title = `${title} · ItFtI`;
  const placement = partPlacement({ did: project.did, uri: project.uri, record: project }, did);
  const named = placement === 'confirmed';
  const projectLink = link(`/project/${encodeURIComponent(project.did)}/${encodeURIComponent(project.key)}`, project.name);
  const entry = { did: project.did, key: project.key, uri: project.uri, record: project, handle: holder?.handle?.replace(/^@/, '') || '' };

  // The part as the public pages draw it: confirmed on a page that names you,
  // otherwise under Other contributions.
  function asPublished(record) {
    return el('ul', { className: 'plain-links project-list' },
      named ? contributionItem(entry, { record }) : otherPartItem({ record }, false));
  }

  function failed(region, error, fallback) {
    region.replaceChildren(notice(error.message || fallback, true));
    if (error.code === 'ProjectPermissionRequired') region.append(el('button', { type: 'button', className: 'button secondary', onClick: loginAgain }, 'Sign in again'));
  }

  function showExisting(part, { asking = false } = {}) {
    const status = el('div');
    const questionId = 'remove-part-question';
    async function remove() {
      setWorking(true);
      status.replaceChildren(notice('Removing your part…'));
      try {
        await api.deleteContribution(signedIn, part.key, part.cid);
        if (!ownsRoute()) return;
        const done = liveRegion();
        main.replaceChildren(heading(title, signOut), done, link(confirmPath(project.uri), `Confirm your part in ${project.name}`, { className: 'button secondary' }));
        main.querySelector('h1').focus();
        announce(done, `Removed your part in ${project.name}.`);
      } catch (error) {
        if (ownsRoute()) failed(status, error, 'Your part could not be removed.');
      } finally {
        setWorking(false);
      }
    }
    main.replaceChildren(heading(title, signOut),
      el('p', {}, 'You published your part in ', projectLink, '.'),
      asPublished(part.record),
      asking
        ? el('div', { className: 'remove-part', role: 'group', 'aria-labelledby': questionId },
          el('p', { id: questionId }, `Remove your part in ${project.name}?`),
          el('div', { className: 'actions' },
            el('button', { type: 'button', className: 'button', onClick: remove }, 'Remove your part'),
            el('button', { type: 'button', className: 'button secondary', onClick: () => { showExisting(part); main.querySelector('.remove-part-button')?.focus(); } }, 'Keep your part')))
        : el('div', { className: 'actions' },
          el('button', { type: 'button', className: 'button secondary', onClick: () => showForm(part) }, 'Change your part'),
          el('button', { type: 'button', className: 'text-button remove-part-button', onClick: () => { showExisting(part, { asking: true }); main.querySelector('.remove-part .button')?.focus(); } }, 'Remove your part')),
      status);
    if (asking) main.querySelector('.remove-part .button').focus();
    else main.querySelector('h1').focus();
  }

  function showForm(previous = null) {
    const start = previous?.record;
    const values = {
      role: start?.role || '', kind: start?.kind || 'other', status: start?.status || 'done', summary: start?.summary || '',
      from: monthValue(start?.periodStart), until: monthValue(start?.periodEnd),
    };
    const status = el('div');
    const approve = el('input', { type: 'checkbox', id: 'approve-part', name: 'approve' });
    const approveError = el('p', { id: 'approve-part-error', className: 'field-error', hidden: true });
    const previewSlot = el('div', { className: 'funding-preview contribution-preview' });
    const form = el('form', { className: 'contribution-form', noValidate: true, onInput: (event) => { clearError(event.target.name); if (event.target.name === 'from') clearError('until'); read(); draw(); }, onSubmit: (event) => { event.preventDefault(); save(); } },
      field('What you did', 'role', values.role, { required: true, help: 'One line, up to 120 characters, such as “one editing pass on the meeting guide”.' }),
      // A value written elsewhere that isn't listed stays selected, as written.
      field('Kind of work', 'kind', values.kind, { options: KINDS.includes(values.kind) ? KINDS : [...KINDS, values.kind], optionLabel: (kind) => kind[0].toUpperCase() + kind.slice(1) }),
      field('Status', 'status', values.status, { options: STATUSES[values.status] ? Object.keys(STATUSES) : [...Object.keys(STATUSES), values.status], optionLabel: (key) => STATUSES[key] || key }),
      field('More detail', 'summary', values.summary, { multiline: true, rows: '3', help: 'Optional. Up to 500 characters.' }),
      el('div', { className: 'field-pair' },
        field('From', 'from', values.from, { type: 'month' }),
        field('Until', 'until', values.until, { type: 'month' })),
      el('h2', {}, 'This is how it will read'),
      previewSlot,
      el('label', { className: 'checkbox-label' }, approve, 'I approve this for anyone to read.'),
      approveError,
      el('div', { className: 'actions' }, el('button', { type: 'submit', className: 'button' }, previous ? 'Save changes' : 'Publish your part')),
      status);

    function read() {
      const data = new FormData(form);
      for (const name of Object.keys(values)) values[name] = String(data.get(name) || '');
    }

    function draw() {
      previewSlot.replaceChildren(values.role.trim()
        ? asPublished({ role: values.role.trim(), kind: values.kind, status: values.status, summary: values.summary.trim(), periodStart: monthStart(values.from), periodEnd: monthStart(values.until), project: { name: project.name, uri: project.uri } })
        : el('p', { className: 'hint' }, 'Say what you did to see it here.'));
    }

    // An error sits under its field, tied to it, and focus moves there.
    function showError(name, message) {
      const control = name === 'approve' ? approve : form.elements[name];
      const line = name === 'approve' ? approveError : (() => {
        const existing = form.querySelector(`#${name}-error`);
        if (existing) return existing;
        const created = el('p', { id: `${name}-error`, className: 'field-error' });
        control.closest('.field').append(created);
        return created;
      })();
      line.textContent = message;
      line.hidden = false;
      control.setAttribute('aria-invalid', 'true');
      control.setAttribute('aria-describedby', [...new Set([...(control.getAttribute('aria-describedby') || '').split(' ').filter(Boolean), line.id])].join(' '));
      control.focus();
    }

    function clearError(name) {
      const control = name === 'approve' ? approve : form.elements[name];
      const line = form.querySelector(`#${name === 'approve' ? 'approve-part' : name}-error`);
      if (!control || !line || line.hidden) return;
      line.hidden = true;
      control.removeAttribute('aria-invalid');
      const rest = (control.getAttribute('aria-describedby') || '').split(' ').filter((id) => id && id !== line.id);
      if (rest.length) control.setAttribute('aria-describedby', rest.join(' '));
      else control.removeAttribute('aria-describedby');
    }

    async function save() {
      read();
      let record;
      try {
        record = makePart(values, project, start);
      } catch (error) {
        if (error instanceof FieldError) showError(error.field, error.message);
        else status.replaceChildren(notice(error.message, true));
        return;
      }
      if (!approve.checked) {
        showError('approve', 'Tick the approval box to publish your part.');
        return;
      }
      setWorking(true);
      status.replaceChildren(notice('Publishing your part…'));
      try {
        const key = previous?.key || newProjectKey();
        const saved = previous
          ? await api.updateContribution(signedIn, key, record, previous.cid)
          : await api.createContribution(signedIn, record, key);
        if (!ownsRoute()) return;
        const part = { key, cid: saved.cid, record };
        const done = liveRegion();
        main.replaceChildren(heading(title, signOut), done,
          asPublished(record),
          el('p', {}, named ? `${project.name} names you, so your part shows as confirmed on your profile and its page.`
            : `${project.name} doesn’t list you as a contributor, so your part shows under Other contributions on your profile.`),
          el('div', { className: 'actions' },
            link(profilePath(did), 'See it on your profile', { className: 'button secondary' }),
            el('button', { type: 'button', className: 'text-button', onClick: () => showForm(part) }, 'Change your part'),
            el('button', { type: 'button', className: 'text-button', onClick: () => showExisting(part, { asking: true }) }, 'Remove your part')));
        main.querySelector('h1').focus();
        announce(done, 'Published to your account.');
      } catch (error) {
        if (ownsRoute()) failed(status, error, 'Your part could not be published.');
      } finally {
        setWorking(false);
      }
    }

    main.replaceChildren(heading(title, signOut),
      el('p', { className: 'lede contribution-lede' }, named
        ? ['Say what you did for ', projectLink, '. Your part is saved in your own account and shown on your profile and the project page as confirmed.']
        : [projectLink, ' doesn’t list you as a contributor. You can still publish your part; it shows on your profile.']),
      el('p', { className: 'hint' }, 'What you did is required; everything else is optional.'),
      form);
    draw();
    main.querySelector('h1').focus();
  }

  const existing = parts.find(({ record }) => partProject(record) === project.uri);
  // A page ItFtI doesn't show you on, or one that moved, takes no new part.
  if (!existing && placement === 'hidden') {
    main.replaceChildren(heading(title, signOut), notice(`ItFtI doesn’t show you on ${project.name}, so there’s nothing to confirm here.`));
    return;
  }
  if (!existing && placement === 'moved') {
    const next = recordRef(project.movedTo, PROJECT);
    main.replaceChildren(heading(title, signOut), el('p', {}, `${project.name} moved to a new page. `,
      next ? link(confirmPath(project.movedTo), 'Confirm your part on its new page') : null));
    return;
  }
  if (existing) showExisting(existing, { asking: removing });
  else {
    showForm();
    if (removing) main.querySelector('.heading-row').after(notice(`You have no part published in ${project.name}.`));
  }
}
