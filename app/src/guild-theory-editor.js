import { normaliseHandle } from './addresses.js';
import { HandleNotFoundError, hasGuildTheoryScope, newProjectKey } from './api.js';
import { badge, button, buttonLink, el, link, notice } from './dom.js';
import { DRAFT_MAX_BYTES } from './draft.js';
import { theoryKind } from './flywheel.js';
import { recordsEqual } from './profile.js';
import { parseProjectDraft } from './project-draft.js';
import { GUILD_SUBJECT, projectPageHolder, recordRef, THEORY, theoriesForPage, validateProjectRecord } from './projects.js';
import { theorySection } from './project-view.js';
import { editorHeading, PROJECTS_PATH, publicationConfirmation } from './project-form.js';
import { draftImport, importProblem, NEW_TAB, readDraftFile } from './project-editor.js';
import { ITF_INSTALL_URL } from './config.js';
import { approvalNeeded, GUILD_EDIT_PATH, loadError } from './guild-editor.js';
import { guildName, guildPath, guildRecordUri, guildTheoryPath } from './guilds.js';

// A guild's theory of change (#178), published from Your projects: a draft
// written with ItF is imported, previewed as the guild page will show it,
// approved, then written as an org.itfti.theoryOfChange whose subject is the
// guild record. Only the guild's own theories: no reconstructions for guilds.

const quietButton = (label, onClick, props = {}) => button(label, { kind: 'quiet', size: 'sm', onClick, ...props });
const actions = (...children) => el('div', { className: 'actions' }, children);

// The imported theory is kept on this device until it is published or
// discarded, as a project's waiting theory is.
const draftKey = (did) => `itfti.guildTheoryDraft.${did}`;

function readKept(did) {
  try {
    const kept = JSON.parse(localStorage.getItem(draftKey(did)) || 'null');
    return kept && typeof kept === 'object' && !Array.isArray(kept) && typeof kept.title === 'string' ? kept : null;
  } catch {
    return null;
  }
}

function keep(did, theory) {
  try {
    if (theory) localStorage.setItem(draftKey(did), JSON.stringify(theory));
    else localStorage.removeItem(draftKey(did));
  } catch { /* Kept only in this view. */ }
}

// Where the guild page's theories live: the account's theory records whose
// subject is its guild record, with or without a view the page shows.
export const guildTheoryVersions = (theories, did) => theoriesForPage(theories, guildRecordUri(did))
  .sort((left, right) => Date.parse(right.record.createdAt) - Date.parse(left.record.createdAt) || right.key.localeCompare(left.key));

export function guildTheoryRecord(theory, { uri, cid }, now = new Date().toISOString()) {
  return validateProjectRecord(THEORY, { ...theory, $type: THEORY, project: { uri, cid }, createdAt: now });
}

// How to get an importable draft, as the project editor's add-theory guide says it.
function guildTheoryGuide(name, uri) {
  return el('section', { className: 'theory-guide', id: 'add-theory', 'aria-labelledby': 'add-theory-title' },
    el('h2', { id: 'add-theory-title' }, 'Add a theory of change'),
    el('p', {}, 'Write it with ItF, then import it here.'),
    el('ol', {},
      el('li', {}, link(`${ITF_INSTALL_URL}#install`, 'Install ItF', NEW_TAB), ' in Claude, Codex or another agent.'),
      el('li', {}, 'Ask it:', el('p', { className: 'theory-guide-ask' },
        `Prepare an app.itfti.org draft with our stated theory of change for our guild ${name}, guildUri ${uri}.`)),
      el('li', {}, 'Import what it gives you. You review it first.')));
}

export async function editGuildTheory(main, context) {
  const { api, signedIn, ownsRoute, loginAgain, reload, setDirty, setWorking, signOut } = context;
  const did = signedIn.sub;
  const title = 'Theory of change';
  main.replaceChildren(editorHeading(title, signOut), notice('Loading…'));
  let group;
  let theories;
  try {
    const [read, listed] = await Promise.all([api.readGroup(did), api.listTheories(did)]);
    group = read.record ? read : null;
    theories = guildTheoryVersions(listed, did);
  } catch {
    if (ownsRoute()) loadError(main, title, context);
    return;
  }
  if (!ownsRoute()) return;
  if (!group) {
    main.replaceChildren(editorHeading(title, signOut), el('p', {}, 'This account hasn’t published a guild page.'),
      actions(buttonLink(GUILD_EDIT_PATH, 'Create a guild', { kind: 'secondary' }), link(PROJECTS_PATH, 'Back to your projects')));
    return;
  }
  if (!await hasGuildTheoryScope(signedIn)) {
    if (ownsRoute()) approvalNeeded(main, title, context);
    return;
  }
  if (!ownsRoute()) return;

  const accountLine = el('p', { className: 'account-handle hint' });
  const holder = projectPageHolder(api, did);
  // The guild's name, or its @handle when it gives none, as its page is titled.
  const guildHandle = (await holder).handle;
  if (!ownsRoute()) return;
  accountLine.textContent = `Signed in as ${guildHandle}`;
  let staged = readKept(did);
  let candidate = null; // { theory, name }: what is being previewed
  let removal = null; // the version asked about
  let importOpen = !staged;
  let pasted = '';
  let importError = null;
  let importNote = '';
  let working = false;
  let published = false;
  let mustReload = false;
  let needsApproval = false;
  let statusText = '';
  let statusError = false;
  let statusSlot;
  setDirty(!!staged);

  function setStatus(text = '', error = false) {
    statusText = text;
    statusError = error;
    published = false;
  }

  function showStatus() {
    statusSlot.replaceChildren(...[statusText && notice(statusText, statusError),
      published && actions(buttonLink(guildPath(did), 'View guild page', { kind: 'secondary', size: 'sm' }))].filter(Boolean));
  }

  async function run(progress, work, { focus = '', redraw = true, onError = null } = {}) {
    if (working || !ownsRoute()) return;
    working = true;
    setWorking(true);
    setStatus(progress);
    showStatus();
    // An earlier import problem doesn't describe this action.
    importError = null;
    main.querySelector('.project-import-problem')?.replaceChildren();
    const controls = [...main.querySelectorAll('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled)')];
    for (const control of controls) control.disabled = true;
    let failed = false;
    try {
      await work();
    } catch (error) {
      if (ownsRoute()) {
        failed = true;
        if (!onError?.(error)) {
          mustReload = Boolean(error.mustReload);
          needsApproval = error.code === 'ProjectPermissionRequired';
          setStatus(error.message || 'The change could not be completed.', true);
        } else setStatus();
      }
    } finally {
      working = false;
      setWorking(false);
      if (ownsRoute()) {
        if (redraw || (failed && (mustReload || needsApproval || statusError))) draw();
        else {
          for (const control of controls) control.disabled = false;
          showStatus();
        }
        if (statusError) main.querySelector('.editor-status .notice')?.focus();
        else if (focus) main.querySelector(focus)?.focus();
      }
    }
  }

  // Only a draft for this account's guild comes in here.
  async function importDraft(text, file) {
    pasted = text;
    importError = null;
    await run('Checking the draft…', async () => {
      if (file && text.trim()) throw new Error('Paste a draft or choose a file. Use one at a time.');
      if (file?.size > DRAFT_MAX_BYTES) throw new Error(`The draft exceeds ${DRAFT_MAX_BYTES.toLocaleString('en')} bytes.`);
      const draft = parseProjectDraft(file ? await readDraftFile(file) : text);
      if (!draft.guildUri) throw new Error('This draft is for a project page. Import a draft with guildUri for your guild.');
      const ref = recordRef(draft.guildUri, GUILD_SUBJECT);
      let owner;
      try { owner = await api.resolveDid(ref.actor); } catch (error) {
        // A handle that couldn't be looked up is not a wrong guild. One that
        // no account has is reported as the ownership requirement below.
        if (!(error instanceof HandleNotFoundError) && normaliseHandle(ref.actor)) {
          throw new Error('Couldn’t check the guild address in this draft. Try again.');
        }
      }
      if (owner !== did) throw new Error('The draft must point to the guild in your signed-in account.');
      if (!ownsRoute()) return;
      staged = draft.theoryOfChange;
      keep(did, staged);
      candidate = null;
      removal = null;
      pasted = '';
      importOpen = false;
      setDirty(true);
      importNote = 'Draft imported. Each part is kept on this device until you publish or discard it.';
    }, {
      // Kept as it is on errors, so a chosen file stays chosen.
      redraw: false,
      onError: (error) => {
        importError = { message: error.message || 'The change could not be completed.' };
        return true;
      },
    });
    // Shown in place, inside the import form, where the person is looking.
    if (importError && ownsRoute()) {
      const slot = main.querySelector('.project-import-problem');
      slot?.replaceChildren(importProblem(importError));
      slot?.querySelector('#project-import-error')?.focus();
    } else if (importNote && ownsRoute()) {
      draw();
      main.querySelector('.project-import-result')?.focus();
    }
  }

  function review() {
    return run('Checking the theory of change…', async () => {
      guildTheoryRecord(staged, { uri: guildRecordUri(did), cid: group.cid });
      const { handle } = await holder;
      if (!ownsRoute()) return;
      candidate = { theory: staged, name: guildName(group.record) || handle };
      removal = null;
      importNote = '';
      setStatus();
    }, { focus: 'h1' });
  }

  function publish() {
    if (!candidate) return;
    return run('Publishing the approved content…', async () => {
      const key = newProjectKey();
      const record = guildTheoryRecord(candidate.theory, { uri: guildRecordUri(did), cid: group.cid });
      let result;
      try {
        result = await api.createGuildTheory(signedIn, record, key);
      } catch (error) {
        // A lost reply: the record the account server now holds decides.
        const confirmed = error.uncertain ? await api.readTheory(did, key).catch(() => undefined) : undefined;
        if (!confirmed || !recordsEqual(confirmed.record, record)) throw error;
        result = confirmed;
      }
      if (!ownsRoute()) return;
      theories = [{ key, record, cid: result.cid }, ...theories];
      candidate = null;
      staged = null;
      keep(did, null);
      importOpen = false;
      setDirty(false);
      setStatus('Published to your account.');
      published = true;
    }, { focus: '.editor-status .notice' });
  }

  function discard() {
    staged = null;
    candidate = null;
    keep(did, null);
    importOpen = true;
    importNote = '';
    setDirty(false);
    setStatus('Theory of change draft discarded.');
    draw();
    main.querySelector('.editor-status .notice')?.focus();
  }

  function removeVersion(entry) {
    return run('Deleting the selected version…', async () => {
      await api.deleteGuildTheory(signedIn, entry.key, entry.cid);
      if (!ownsRoute()) return;
      theories = theories.filter(({ key }) => key !== entry.key);
      removal = null;
      setStatus('Theory version deleted.');
    }, { focus: '.editor-status .notice' });
  }

  // The question replaces the row's button; Keep this version returns focus to it.
  function askRemoval(entry, back = null) {
    removal = entry;
    draw();
    main.querySelector(entry ? '.version-removal .btn' : `#remove-${back?.key}`)?.focus();
  }

  function versionItems(versions) {
    return el('ul', { className: 'plain-links project-versions' }, versions.map((entry) =>
      el('li', {},
        link(guildTheoryPath(did, entry.key), entry.record.title),
        el('time', { datetime: entry.record.createdAt, className: 'hint' },
          new Date(entry.record.createdAt).toLocaleDateString('en-GB', { dateStyle: 'long', timeZone: 'UTC' })),
        removal === entry ? el('div', { className: 'version-removal' },
          el('p', {}, 'Delete this version from your account?'),
          actions(button('Delete this version', { onClick: () => removeVersion(entry) }),
            button('Keep this version', { kind: 'secondary', onClick: () => askRemoval(null, entry) })))
          : quietButton('Remove version', () => askRemoval(entry), { id: `remove-${entry.key}` }))));
  }

  // Theory of change versions, then flywheel versions when there are any.
  function versionList() {
    const versions = theories.filter(({ record }) => theoryKind(record) === 'impact');
    const flywheels = theories.filter(({ record }) => theoryKind(record) === 'flywheel');
    return [el('section', { className: 'editor-section' },
      el('h2', {}, 'Theory of change versions'),
      versions.length ? versionItems(versions) : el('p', {}, 'No stated theory of change has been published.')),
    flywheels.length > 0 && el('section', { className: 'editor-section' }, el('h2', {}, 'Flywheel versions'), versionItems(flywheels))];
  }

  function importResult() {
    return importNote && el('div', { className: 'project-import-result', tabindex: '-1' }, notice(importNote));
  }

  function waiting() {
    return staged && el('div', { className: 'theory-waiting', id: 'theory-waiting', tabindex: '-1' },
      el('p', {}, el('strong', {}, 'Waiting: '), `${staged.title}, from your draft`),
      actions(button('Review and publish', { onClick: review }), button('Discard', { kind: 'secondary', onClick: discard })));
  }

  // The guild page's theory part, as it will read with this version.
  function preview() {
    const back = () => {
      candidate = null;
      draw();
      main.querySelector('h1')?.focus();
    };
    return [
      el('div', { className: 'review-note project-preview-intro' },
        el('p', {}, badge('Preview'), theoryKind(candidate.theory) === 'flywheel' && [' ', badge('Flywheel')])),
      el('article', { className: 'project-preview guild-preview' },
        el('h2', { className: 'preview-project-name' }, candidate.name),
        theorySection(candidate.theory, null, { subject: 'guild' })),
      publicationConfirmation('Publish theory of change', publish, back),
    ];
  }

  function draw() {
    if (!ownsRoute()) return;
    statusSlot = el('div', { className: 'editor-status', 'aria-live': 'polite' });
    main.replaceChildren(editorHeading(candidate ? 'Preview your theory of change' : title, signOut), statusSlot);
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
    main.append(
      el('ul', { className: 'plain-links editor-links' }, el('li', {}, link(PROJECTS_PATH, 'Back to your projects')),
        el('li', {}, link(guildPath(did), 'View guild page'))),
      ...(staged ? [] : [guildTheoryGuide(guildName(group.record) || guildHandle, guildRecordUri(did))]),
      draftImport({
        pasted, open: importOpen, onImport: importDraft, error: importError,
        intro: '', textLabel: 'Guild draft JSON', fileLabel: 'Choose a guild draft',
        onToggle: (event) => { if (event.target.isConnected) importOpen = event.target.open; },
        onPasteChange: (value) => { pasted = value; },
        onSourceChange: () => { importError = null; },
      }),
      ...[importResult(), waiting(), ...versionList()].filter(Boolean),
      el('footer', { className: 'editor-account' }, el('p', {}, 'Public once published.'), accountLine));
  }

  draw();
}
