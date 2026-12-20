import { isValidTid } from '@atproto/syntax';
import { hasGuildScope, hasGuildTheoryScope, newProjectKey } from './api.js';
import { areasField } from './area-view.js';
import { APP_ORIGIN, DEFAULT_ORIGIN } from './config.js';
import {
  badge, button, buttonGroup, buttonLink, clearFieldError, el, field, link, notice, showFieldError, supportLinkField,
} from './dom.js';
import { toEvidence } from './evidence.js';
import { theoryKind } from './flywheel.js';
import { recordsEqual } from './profile.js';
import { PROJECT, projectPageHolder, projectPath, theoriesForPage } from './projects.js';
import { loadFailed } from './project-view.js';
import {
  changeFieldRows, collectProjectFields, editorHeading, fieldsFromProject, linksSection, PROJECTS_PATH,
  publicationConfirmation, reportsSection,
} from './project-form.js';
import {
  endSupportRecord, GUILD_THEORY_EDIT_PATH, guildName, guildPath, guildRecordUri, makeGroupRecord, makeSupportRecord, monthOf, resolveSupportProject,
  sortSupports, SupportFieldError, supportedPage, supportEnded, supportProjectRef,
} from './guilds.js';
import { guildByline, guildDetails, readSupportedPage, supportItem, supportList } from './guild-view.js';
import { projectNames } from './project-ref.js';

// Publishing a guild from Your projects (#162, slice 2): the guild record,
// edited on its own page, and the supports records, each added or edited on
// its own page and ended or removed in place on Your projects.

export const GUILD_EDIT_PATH = '/projects/guild';
export const supportEditorPath = (key) => `${GUILD_EDIT_PATH}/support/${key ? encodeURIComponent(key) : 'new'}`;

// { guild: true }, { guildTheory: true }, { support: true, key }, or null
// for any other address.
export function guildEditRoute(path) {
  if (path === GUILD_EDIT_PATH) return { guild: true };
  if (path === GUILD_THEORY_EDIT_PATH) return { guildTheory: true };
  const match = /^\/projects\/guild\/support\/([^/]+)$/.exec(path);
  if (!match) return null;
  if (match[1] === 'new') return { support: true, key: null };
  return isValidTid(match[1]) ? { support: true, key: match[1] } : null;
}

// The addresses a pasted project page link may use.
const appOrigins = () => [...new Set([DEFAULT_ORIGIN, APP_ORIGIN, window.location.origin])];
const srOnly = (text) => el('span', { className: 'sr-only' }, text);
const quietButton = (label, onClick, props = {}) => button(label, { kind: 'quiet', size: 'sm', onClick, ...props });
const actions = (...children) => el('div', { className: 'actions' }, children);
// Unchanged apart from when it was last edited.
const sameRecord = (left, right) => {
  const { updatedAt: _left, ...a } = left;
  const { updatedAt: _right, ...b } = right;
  return recordsEqual(a, b);
};

// What removing the guild did, said on Your projects where it lands.
let removedNotice = '';

export function approvalNeeded(main, title, { loginAgain, signOut }) {
  const allow = button('Allow access', { onClick: loginAgain });
  main.replaceChildren(editorHeading(title, signOut), el('p', {}, 'This needs a new approval.'), actions(allow));
  main.querySelector('h1').focus();
}

export function loadError(main, title, { reload, signOut }) {
  main.replaceChildren(editorHeading(title, signOut), notice('Couldn’t load.', true),
    actions(button('Try again', { onClick: reload }), link(PROJECTS_PATH, 'Back to your projects')));
}

// "Your guild" on Your projects: the guild, or a way to create one, and the
// projects it supports. Ending or removing a support asks in place.
export function guildSection({ api, signedIn, ownsRoute, loginAgain, setWorking }) {
  const did = signedIn.sub;
  const section = el('section', { className: 'work-section guild-own', 'aria-labelledby': 'guild-title' });
  let group = null;
  let supports = null;
  let names = new Map(); // project uri → the live page's name
  let failed = false;
  let asking = null; // { kind: 'end' | 'remove', key }
  let working = false;
  let status = removedNotice ? { text: removedNotice } : null;
  removedNotice = '';

  async function load() {
    failed = false;
    try {
      const [read, listed] = await Promise.all([api.readGroup(did), api.listSupports(did)]);
      group = read.record;
      const nameOf = projectNames(api);
      const refs = listed.map(({ record }) => record.project).filter((ref) => ref?.uri);
      names = new Map(await Promise.all(refs.map(async (ref) => [ref.uri, await nameOf(ref)])));
      supports = sortSupports(listed);
    } catch {
      failed = true;
    }
    if (ownsRoute()) draw();
  }

  async function act(entry, kind) {
    if (working || !ownsRoute()) return;
    working = true;
    setWorking(true);
    status = { text: kind === 'end' ? 'Publishing the approved content…' : 'Removing it from your account…' };
    draw();
    try {
      if (kind === 'end') {
        const record = endSupportRecord(entry.record);
        const saved = await api.putSupport(signedIn, entry.key, record, entry.cid);
        supports = sortSupports(supports.map((other) => (other.key === entry.key ? { ...other, record, cid: saved.cid } : other)));
      } else {
        await api.deleteSupport(signedIn, entry.key, entry.cid);
        supports = supports.filter((other) => other.key !== entry.key);
      }
      if (!ownsRoute()) return;
      asking = null;
      status = { text: kind === 'end' ? 'Support ended.' : 'Removed from your account.' };
    } catch (error) {
      if (!ownsRoute()) return;
      status = { text: error.message || 'The change could not be completed.', error: true, approval: error.code === 'ProjectPermissionRequired' };
      if (error.mustReload) {
        asking = null;
        try { supports = sortSupports(await api.listSupports(did)); } catch { /* Keep the rows as they were. */ }
      }
    } finally {
      working = false;
      setWorking(false);
      if (ownsRoute()) draw('.guild-status .notice');
    }
  }

  // The question replaces the row's buttons; focus moves to its answer.
  function ask(kind, key) {
    asking = { kind, key };
    status = null;
    draw('.guild-confirm .btn');
  }

  function row(entry) {
    const { key, record } = entry;
    const name = names.get(record.project.uri) || record.project.name;
    const page = supportedPage(record);
    const ended = supportEnded(record);
    const head = [page ? link(projectPath(page.did, page.key), name) : el('strong', {}, name), ended && [' ', badge('Ended')]];
    if (asking?.key === key) {
      const question = asking.kind === 'end' ? `End support for ${name}? The guild page will show it as ended.` : 'Delete this support from your account?';
      const kind = asking.kind;
      return el('li', { className: 'guild-support-row' }, head,
        el('div', { className: 'guild-confirm', role: 'group', 'aria-labelledby': `support-${key}-question` },
          el('p', { id: `support-${key}-question` }, question),
          actions(
            button(kind === 'end' ? 'End support' : 'Remove', { kind: 'danger', onClick: () => act(entry, kind) }),
            button('Keep it', { kind: 'secondary', onClick: () => {
              asking = null;
              draw(`#support-${key}-${kind}`);
            } }))));
    }
    return el('li', { className: 'guild-support-row' }, head,
      buttonGroup(
        buttonLink(supportEditorPath(key), ['Edit', srOnly(` ${name}`)], { kind: 'quiet', size: 'sm' }),
        !ended && quietButton(['End support', srOnly(` for ${name}`)], () => ask('end', key), { id: `support-${key}-end` }),
        quietButton(['Remove', srOnly(` ${name}`)], () => ask('remove', key), { id: `support-${key}-remove` })));
  }

  function draw(focus = '') {
    const statusSlot = el('div', { className: 'guild-status', 'aria-live': 'polite' },
      status && notice(status.text, status.error),
      status?.approval && actions(button('Allow access', { kind: 'secondary', onClick: loginAgain })));
    const body = failed ? [loadFailed('Couldn’t load.', () => {
      failed = false;
      draw();
      void load().then(() => section.querySelector('.load-failed .btn, h2')?.focus());
    })]
      : !supports ? [el('p', { className: 'hint' }, 'Loading…')]
        : [
          group ? [
            el('p', { className: 'guild-own-name' }, link(guildPath(did), guildName(group) || 'Your guild')),
            buttonGroup(
              buttonLink(GUILD_EDIT_PATH, 'Edit guild', { kind: 'secondary', size: 'sm' }),
              buttonLink(GUILD_THEORY_EDIT_PATH, 'Add a theory of change', { kind: 'secondary', size: 'sm' }),
              buttonLink(supportEditorPath(), 'Add a project it supports', { kind: 'secondary', size: 'sm' })),
          ] : [
            el('p', { className: 'hint' }, 'For a group that supports several projects.'),
            buttonGroup(buttonLink(GUILD_EDIT_PATH, 'Create a guild', { kind: 'secondary', size: 'sm' })),
          ],
          supports.length > 0 && el('ul', { className: 'plain-links guild-own-supports' }, supports.map(row)),
        ];
    section.replaceChildren(el('h2', { id: 'guild-title', tabindex: '-1' }, 'Your guild'), statusSlot, ...body.flat().filter(Boolean));
    if (working) for (const control of section.querySelectorAll('button')) control.disabled = true;
    if (focus) section.querySelector(focus)?.focus();
  }

  draw();
  void load().then(() => {
    if (status && ownsRoute()) section.querySelector('.guild-status .notice')?.focus();
  });
  return section;
}

// The guild record: name, summary, areas, links, reports and support link,
// with the same fields as a project page. Reviewed, approved, then published.
export async function editGuild(main, context) {
  const { api, signedIn, ownsRoute, loginAgain, reload, navigate, setDirty, setWorking, signOut } = context;
  const did = signedIn.sub;
  main.replaceChildren(notice('Loading…'));
  let loaded;
  try {
    const read = await api.readGroup(did);
    loaded = read.record ? read : null;
  } catch {
    if (ownsRoute()) loadError(main, 'Your guild', context);
    return;
  }
  if (!ownsRoute()) return;
  if (!await hasGuildScope(signedIn)) {
    if (ownsRoute()) approvalNeeded(main, loaded ? 'Edit guild' : 'New guild', context);
    return;
  }
  if (!ownsRoute()) return;

  const accountLine = el('p', { className: 'account-handle hint' });
  const holder = projectPageHolder(api, did);
  void holder.then(({ handle }) => { accountLine.textContent = `Signed in as ${handle}`; });
  const suggestions = api.listAreas().catch(() => []);
  let fields = fieldsFromProject(loaded?.record);
  let form = null;
  let candidate = null; // { record, holder }
  let removing = false;
  // The guild's theory versions, removed with it: null while they load,
  // false when they couldn't be listed.
  let removalTheories = null;
  let working = false;
  let published = false;
  let mustReload = false;
  let needsApproval = false;
  let reportError = null;
  let statusText = '';
  let statusError = false;
  let statusSlot;

  const collect = () => { if (form) fields = collectProjectFields(form, fields); };

  function setStatus(text = '', error = false) {
    statusText = text;
    statusError = error;
    published = false;
  }

  function showStatus() {
    statusSlot.replaceChildren(...[statusText && notice(statusText, statusError),
      published && actions(buttonLink(guildPath(did), 'View guild page', { kind: 'secondary', size: 'sm' }))].filter(Boolean));
  }

  async function run(progress, work, focus = '') {
    if (working || !ownsRoute()) return;
    working = true;
    setWorking(true);
    setStatus(progress);
    showStatus();
    for (const control of main.querySelectorAll('button, input, textarea, select')) control.disabled = true;
    try {
      await work();
    } catch (error) {
      if (ownsRoute()) {
        mustReload = Boolean(error.mustReload);
        needsApproval = error.code === 'ProjectPermissionRequired';
        setStatus(error.message || 'The change could not be completed.', true);
      }
    } finally {
      working = false;
      setWorking(false);
      if (ownsRoute()) {
        draw();
        if (reportError) main.querySelector(`#reports-${reportError.index}-url`)?.focus();
        else if (statusError) main.querySelector('.editor-status .notice')?.focus();
        else if (focus) main.querySelector(focus)?.focus();
      }
    }
  }

  function changeRows(kind, index) {
    collect();
    reportError = null;
    const focus = changeFieldRows(fields, kind, index);
    setDirty(true);
    draw();
    if (focus) main.querySelector(focus)?.focus();
  }

  function review(event) {
    event.preventDefault();
    collect();
    reportError = null;
    return run('Checking…', async () => {
      // A pasted Bluesky or Smoke Signal link is saved as its record's address,
      // as on a project page.
      for (const [index, report] of fields.reports.entries()) {
        if (!report.url?.trim()) continue;
        try { report.url = await toEvidence(report.url, api, 'Report link'); } catch (error) {
          reportError = { index, message: error.message };
          throw new Error(`Report ${index + 1}: ${error.message}`);
        }
      }
      const record = makeGroupRecord(fields, loaded?.record);
      if (loaded && sameRecord(record, loaded.record)) throw new Error('Make a change before publishing.');
      const who = await holder;
      if (!ownsRoute()) return;
      candidate = { record, holder: who };
      removing = false;
      setStatus();
    }, 'h1');
  }

  function publish() {
    return run('Publishing the approved content…', async () => {
      const saved = await api.putGroup(signedIn, candidate.record, { swapCid: loaded?.cid ?? null });
      if (!ownsRoute()) return;
      loaded = { record: candidate.record, cid: saved.cid };
      candidate = null;
      fields = fieldsFromProject(loaded.record);
      setDirty(false);
      setStatus('Published.');
      published = true;
    }, '.editor-status .notice');
  }

  // Your projects says what happened, and offers a new guild.
  // The guild's theories go first, so a failure leaves none of them without
  // their guild: deleting a theory reads the theory, never the guild record.
  async function remove() {
    if (!removalTheories) return;
    let removed = false;
    const theories = removalTheories;
    await run('Removing it from your account…', async () => {
      try {
        for (const { key, cid } of theories) await api.deleteGuildTheory(signedIn, key, cid);
      } catch (error) {
        // The guild stays. Asking again lists what is still there.
        removing = false;
        throw error;
      }
      await api.deleteGroup(signedIn, loaded.cid);
      if (!ownsRoute()) return;
      setDirty(false);
      removed = true;
    });
    if (!removed || !ownsRoute()) return;
    removedNotice = 'Removed from your account.';
    navigate(PROJECTS_PATH);
  }

  // The question waits for the guild's theories of change: every version of
  // both kinds, since removing the guild removes them all.
  async function askRemove(value) {
    collect();
    removing = value;
    removalTheories = null;
    draw();
    if (!value) {
      main.querySelector('.guild-remove-start')?.focus();
      return;
    }
    let theories = false;
    try {
      theories = theoriesForPage(await api.listTheories(did), guildRecordUri(did))
        .sort((left, right) => Date.parse(right.record.createdAt) - Date.parse(left.record.createdAt) || right.key.localeCompare(left.key));
    } catch { /* Shown as "Couldn’t load." with Try again. */ }
    // Removing theories needs the theory approval as well as the guild's.
    const permitted = !theories || !theories.length || await hasGuildTheoryScope(signedIn);
    if (!ownsRoute() || !removing || working) return;
    if (!permitted) {
      approvalNeeded(main, 'Edit guild', context);
      return;
    }
    collect();
    removalTheories = theories;
    draw();
    main.querySelector('.guild-remove .btn')?.focus();
  }

  function preview() {
    const { record, holder: who } = candidate;
    return [
      el('div', { className: 'review-note project-preview-intro' }, el('p', {}, badge('Preview'))),
      el('article', { className: 'project-preview guild-preview' },
        el('h2', { className: 'preview-project-name' }, guildName(record) || who.handle),
        guildByline(did, who, record), ...guildDetails(record)),
      publicationConfirmation(loaded ? 'Publish changes' : 'Publish guild', publish, () => {
        candidate = null;
        draw();
        main.querySelector('h1')?.focus();
      }),
    ];
  }

  function guildForm() {
    return el('form', { className: 'guild-form', onInput: () => setDirty(true), onSubmit: review },
      el('fieldset', {},
        el('legend', { className: 'sr-only' }, loaded ? 'Edit guild' : 'New guild'),
        field('Name', 'name', fields.name, { required: true, maxlength: '1200', help: 'Up to 120 characters.' }),
        field('Summary', 'summary', fields.summary, { multiline: true, rows: '4', maxlength: '3000', help: 'Up to 300 characters.' }),
        areasField(fields.areas, suggestions),
        linksSection(fields, changeRows, { title: 'Guild links', addLabel: 'Add a guild link' }),
        reportsSection(fields, changeRows, reportError),
        el('section', { className: 'editor-section' }, el('h2', {}, 'Support'), supportLinkField('Support link', fields.supportProfile)),
        button('Review before publishing', { type: 'submit' })));
  }

  // What goes with the guild: one theory in a sentence, several as a list.
  function removalTheoryLines() {
    if (removalTheories.length === 1) {
      const [{ record }] = removalTheories;
      return [el('p', {}, `This also removes its ${theoryKind(record) === 'flywheel' ? 'flywheel' : 'theory of change'}: ${record.title}`)];
    }
    return removalTheories.length ? [
      el('p', {}, `This also removes its ${removalTheories.length} theories of change and flywheels:`),
      el('ul', { className: 'guild-remove-theories' }, removalTheories.map(({ record }) => el('li', {}, record.title))),
    ] : [];
  }

  function removal() {
    if (removing && !removalTheories) {
      return el('section', { className: 'unpublish-section guild-remove' }, removalTheories === null
        ? el('p', { className: 'hint' }, 'Loading…')
        : loadFailed('Couldn’t load.', () => askRemove(true)));
    }
    return el('section', { className: 'unpublish-section guild-remove' }, removing ? [
      ...removalTheoryLines(),
      el('p', {}, 'Delete your guild page from your account? Its supports stay until you remove them.'),
      actions(button('Remove guild', { kind: 'danger', onClick: remove }), button('Keep it', { kind: 'secondary', onClick: () => askRemove(false) })),
    ] : quietButton('Remove guild', () => askRemove(true), { className: 'guild-remove-start' }));
  }

  function draw() {
    if (!ownsRoute()) return;
    form = null;
    statusSlot = el('div', { className: 'editor-status', 'aria-live': 'polite' });
    const title = candidate ? 'Preview your guild' : loaded ? 'Edit guild' : 'New guild';
    main.replaceChildren(editorHeading(title, signOut), statusSlot);
    showStatus();
    if (needsApproval) {
      main.append(actions(button('Allow access', { onClick: loginAgain })));
      return;
    }
    if (mustReload) {
      main.append(actions(button('Try again', { onClick: reload })));
      return;
    }
    if (candidate) {
      main.append(...preview());
      return;
    }
    form = guildForm();
    main.append(
      el('ul', { className: 'plain-links editor-links' }, el('li', {}, link(PROJECTS_PATH, 'Back to your projects')),
        loaded && el('li', {}, link(guildPath(did), 'View guild page'))),
      el('div', { className: 'editor-body guild-editor-body' }, form, loaded && removal()),
      el('footer', { className: 'editor-account' }, el('p', {}, 'Public once published.'), accountLine));
  }

  draw();
}

// One supports record: the project it supports, picked from the account's
// own pages or by any project page's link, what it covers and when.
export async function editSupport(main, context, key) {
  const { api, signedIn, ownsRoute, loginAgain, reload, replacePath, setDirty, setWorking, signOut } = context;
  const did = signedIn.sub;
  const title = () => (key ? 'Edit support' : 'Add a project it supports');
  main.replaceChildren(editorHeading(title(), signOut), notice('Loading…'));
  let own;
  let existing = null;
  try {
    const [projects, found] = await Promise.all([api.listProjects(did), key ? api.readSupport(did, key) : null]);
    own = projects.filter(({ record }) => !record.movedTo);
    existing = found;
  } catch {
    if (ownsRoute()) loadError(main, title(), context);
    return;
  }
  if (!ownsRoute()) return;
  if (key && !existing) {
    main.replaceChildren(editorHeading('Page not found', signOut), actions(link(PROJECTS_PATH, 'Back to your projects')));
    return;
  }
  if (!await hasGuildScope(signedIn)) {
    if (ownsRoute()) approvalNeeded(main, title(), context);
    return;
  }
  if (!ownsRoute()) return;

  const valuesFrom = (record) => {
    const page = record && supportedPage(record);
    const mine = page?.did === did && own.some((entry) => entry.key === page.key);
    return {
      project: mine ? page.key : '',
      projectLink: page && !mine ? `${DEFAULT_ORIGIN}${projectPath(page.did, page.key)}` : '',
      covers: record?.covers || '', since: monthOf(record?.periodStart), until: monthOf(record?.periodEnd),
    };
  };
  let values = valuesFrom(existing?.record);
  let candidate = null; // { record, page }
  let working = false;
  let published = false;
  let mustReload = false;
  let needsApproval = false;
  let statusText = '';
  let statusError = false;
  let statusSlot;
  let form = null;

  function setStatus(text = '', error = false) {
    statusText = text;
    statusError = error;
    published = false;
  }

  function showStatus() {
    statusSlot.replaceChildren(...[statusText && notice(statusText, statusError),
      published && actions(buttonLink(guildPath(did), 'View guild page', { kind: 'secondary', size: 'sm' }))].filter(Boolean));
  }

  function read() {
    if (!form) return;
    const data = new FormData(form);
    for (const name of Object.keys(values)) values[name] = String(data.get(name) || '');
  }

  async function run(progress, work, focus = '') {
    if (working || !ownsRoute()) return;
    working = true;
    setWorking(true);
    setStatus(progress);
    showStatus();
    const controls = [...main.querySelectorAll('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled)')];
    for (const control of controls) control.disabled = true;
    let fieldError = null;
    try {
      await work();
    } catch (error) {
      if (ownsRoute()) {
        if (error instanceof SupportFieldError && form) fieldError = error;
        else {
          mustReload = Boolean(error.mustReload);
          needsApproval = error.code === 'ProjectPermissionRequired';
          setStatus(error.message || 'The change could not be completed.', true);
        }
      }
    } finally {
      working = false;
      setWorking(false);
      if (ownsRoute()) {
        if (fieldError) {
          // The form stays as typed, with the problem under its field.
          for (const control of controls) control.disabled = false;
          setStatus();
          showStatus();
          // Without pages of its own, the account names a project by its link.
          showFieldError(form.elements[fieldError.field] || form.elements.projectLink, fieldError.message);
        } else {
          draw();
          if (statusError) main.querySelector('.editor-status .notice')?.focus();
          else if (focus) main.querySelector(focus)?.focus();
        }
      }
    }
  }

  // The project the form names: one of the account's pages, a pasted link,
  // or, on an edit that names neither, the one already stored.
  async function chosenProject() {
    if (values.project) {
      const entry = own.find((page) => page.key === values.project);
      if (!entry) throw new SupportFieldError('project', 'Choose one of your projects or paste a project page link.');
      return { ref: supportProjectRef(did, entry.key, entry.record), page: { did, key: entry.key, uri: `at://${did}/${PROJECT}/${entry.key}`, record: entry.record } };
    }
    if (values.projectLink.trim()) return resolveSupportProject(api, values.projectLink, appOrigins());
    if (existing && !supportedPage(existing.record)) return { ref: existing.record.project, page: {} };
    throw new SupportFieldError('project', 'Choose one of your projects or paste a project page link.');
  }

  function review(event) {
    event.preventDefault();
    read();
    for (const control of form.elements) if (control.id) clearFieldError(control);
    return run('Checking…', async () => {
      const { ref, page } = await chosenProject();
      const record = makeSupportRecord(values, ref, existing?.record);
      if (existing && sameRecord(record, existing.record)) throw new Error('Make a change before publishing.');
      if (!ownsRoute()) return;
      candidate = { record, page: page.record ? page : await readSupportedPage(api, record) };
      setStatus();
    }, 'h1');
  }

  function publish() {
    return run('Publishing the approved content…', async () => {
      const supportKey = key || newProjectKey();
      const saved = key
        ? await api.putSupport(signedIn, key, candidate.record, existing.cid)
        : await api.createSupport(signedIn, candidate.record, supportKey);
      if (!ownsRoute()) return;
      existing = { key: supportKey, record: candidate.record, cid: saved.cid };
      if (!key) {
        key = supportKey;
        replacePath(supportEditorPath(key));
      }
      candidate = null;
      values = valuesFrom(existing.record);
      setDirty(false);
      setStatus('Published.');
      published = true;
    }, '.editor-status .notice');
  }

  function supportForm() {
    const options = ['', ...own.map((entry) => entry.key)];
    const nameOf = (projectKey) => own.find((entry) => entry.key === projectKey)?.record.name || 'Choose a project';
    const element = el('form', { className: 'support-form', noValidate: true, onSubmit: review, onInput: (event) => {
      setDirty(true);
      const target = event.target;
      if (target.id) clearFieldError(target);
      // One project at a time: picking one clears the other way of naming it.
      const { project, projectLink } = element.elements;
      if (target === project && target.value) projectLink.value = '';
      if (target === projectLink && target.value && project) project.value = '';
      if (target === project || target === projectLink) for (const control of [project, projectLink]) if (control) clearFieldError(control);
    } },
    el('fieldset', {},
      el('legend', { className: 'sr-only' }, title()),
      own.length > 0 && field('One of your projects', 'project', values.project, { options, optionLabel: nameOf }),
      field('Or paste a project page link', 'projectLink', values.projectLink, {
        type: 'text', inputmode: 'url', spellcheck: 'false', autocomplete: 'off', maxlength: '2048', help: 'Any app.itfti.org project page.',
      }),
      field('What the support covers', 'covers', values.covers, { multiline: true, rows: '3', maxlength: '3000', help: 'Such as maintenance help and peer review.' }),
      el('div', { className: 'field-pair' },
        field('Since', 'since', values.since, { type: 'month' }),
        field('Until', 'until', values.until, { type: 'month', help: 'Leave empty while it continues.' })),
      button('Review before publishing', { type: 'submit' })));
    return element;
  }

  function preview() {
    return [
      el('div', { className: 'review-note project-preview-intro' }, el('p', {}, badge('Preview'))),
      el('div', { className: 'funding-preview support-preview' }, supportList(supportItem({ record: candidate.record }, candidate.page))),
      publicationConfirmation('Publish support', publish, () => {
        candidate = null;
        draw();
        main.querySelector('h1')?.focus();
      }),
    ];
  }

  function draw() {
    if (!ownsRoute()) return;
    form = null;
    statusSlot = el('div', { className: 'editor-status', 'aria-live': 'polite' });
    main.replaceChildren(editorHeading(title(), signOut), statusSlot);
    showStatus();
    if (needsApproval) {
      main.append(actions(button('Allow access', { onClick: loginAgain })));
      return;
    }
    if (mustReload) {
      main.append(actions(button('Try again', { onClick: reload })));
      return;
    }
    if (candidate) {
      main.append(...preview());
      return;
    }
    form = supportForm();
    main.append(
      el('ul', { className: 'plain-links editor-links' }, el('li', {}, link(PROJECTS_PATH, 'Back to your projects'))),
      el('div', { className: 'editor-body support-editor-body' }, form));
  }

  draw();
}
