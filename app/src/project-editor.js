import { newProjectKey } from './api.js';
import { badge, button as uiButton, buttonGroup, buttonLink, collapse, el, field, link, notice } from './dom.js';
import { ITF_INSTALL_URL } from './config.js';
import { accountAvatar, accountField } from './account-search.js';
import { accountName, handleOf } from './account-names.js';
import { handoversFor, offerRow, waitingRow } from './handovers.js';
import { DRAFT_MAX_BYTES } from './draft.js';
import { recordsEqual, validDid } from './profile.js';
import { parseProjectDraft } from './project-draft.js';
import {
  allowsNewTheory, allowsTheoryView, fundingForProject, INFERRED_ON_CLAIMED, STATED_ON_UNCLAIMED, theoriesForPage, handoverAgrees, PROJECT, THEORY, projectPageHolder, projectPath, recordRef, sortFunding,
  validateProjectRecord,
} from './projects.js';
import { contributorSection, projectDetails, projectTheories, theorySection, unclaimedNotice } from './project-view.js';
import { theoryKind } from './flywheel.js';
import {
  changeFieldRows, collectProjectFields, editorHeading, fieldsFromProject, makeProjectRecord, projectForm, PROJECTS_PATH, publicationConfirmation,
} from './project-form.js';
import { guildSection } from './guild-editor.js';
import { createFundingEditor, draftRow } from './funding-editor.js';
import { toEvidence } from './evidence.js';
import { useAiLink } from './use-ai.js';

export { PROJECTS_PATH };
export const projectEditorPath = (key) => `${PROJECTS_PATH}/${key ? encodeURIComponent(key) : 'new'}`;

const button = (label, onClick, secondary = false) => uiButton(label, { kind: secondary ? 'secondary' : 'primary', onClick });
const quietButton = (label, onClick, props = {}) => uiButton(label, { kind: 'quiet', size: 'sm', onClick, ...props });
const srOnly = (text) => el('span', { className: 'sr-only' }, text);
const actions = (...children) => el('div', { className: 'actions' }, children);
const heading = editorHeading;


export async function listEditableProjects(main, context) {
  const { api, signedIn, ownsRoute, reload, signOut } = context;
  main.replaceChildren(heading('Your projects', signOut), notice('Loading…'));
  try {
    const all = await api.listProjects(signedIn.sub);
    const projects = all.filter(({ record }) => !record.movedTo);
    const moved = all.filter(({ record }) => record.movedTo && recordRef(record.movedTo, PROJECT));
    const handovers = await handoversFor(api, signedIn.sub, all).catch(() => null);
    if (!ownsRoute()) return;
    const waitingKeys = new Set(handovers?.waiting.map(({ key }) => key));
    // replaceChildren would print a skipped part as "false", so leave those out.
    main.replaceChildren(...[heading('Your projects', signOut),
      actions(buttonLink(projectEditorPath(), 'New project'), useAiLink()),
      handovers?.waiting.length > 0 && el('section', { className: 'work-section handover-list', 'aria-labelledby': 'waiting-title' },
        el('h2', { id: 'waiting-title' }, 'Waiting for you'),
        el('ul', { className: 'plain-links' }, handovers.waiting.map((entry) => {
          const { text, step } = waitingRow(entry);
          return el('li', {}, el('p', {}, text), step);
        }))),
      handovers?.offers.length > 0 && el('section', { className: 'work-section handover-list', 'aria-labelledby': 'offered-title' },
        el('h2', { id: 'offered-title' }, 'Offered to you'),
        el('ul', { className: 'plain-links' }, handovers.offers.map((entry) => {
          const { text, step } = offerRow(entry);
          return el('li', {}, el('p', {}, text), step);
        }))),
      guildSection(context),
      el('section', { className: 'work-section' }, el('h2', {}, 'Published projects'),
        projects.length ? el('ul', { className: 'plain-links' }, projects.map(({ key, record }) =>
          el('li', {}, link(projectEditorPath(key), record.name),
            record.offeredTo && !waitingKeys.has(key) && [' ', badge('Offered', { className: 'project-list-status' })],
            waitingKeys.has(key) && [' ', badge('Ready to move', { className: 'project-list-status' })])))
          : el('p', {}, 'You haven’t published a project yet.')),
      !handovers && el('p', { className: 'hint' }, 'Couldn’t check handovers.'),
      moved.length > 0 && el('section', { className: 'work-section' }, el('h2', {}, 'Moved'),
        el('p', { className: 'hint' }, 'Each old page links to the new one.'),
        el('ul', { className: 'plain-links' }, moved.map(({ key, record }) =>
          el('li', {}, link(projectEditorPath(key), record.name), ' ', badge('Moved', { className: 'project-list-status' })))))].filter(Boolean));
  } catch {
    if (ownsRoute()) main.replaceChildren(heading('Your projects', signOut),
      notice('Couldn’t load.', true), button('Try again', reload));
  }
}

async function loadProject(api, did, key) {
  const entry = await api.readProject(did, key);
  if (!entry) throw new Error('No published project at this address.');
  const record = validateProjectRecord(PROJECT, entry.record);
  const uri = `at://${did}/${PROJECT}/${key}`;
  const [theories, origin] = await Promise.all([api.listTheories(did), record.movedFrom && originStatus(api, uri, record)]);
  return { ...entry, record, uri, theories, origin: origin || null };
}

// Where a page started from, and where its handover stands: complete, waiting
// for the holder, or withdrawn.
async function originStatus(api, uri, record) {
  const ref = recordRef(record.movedFrom, PROJECT);
  try {
    const holderDid = await api.resolveDid(ref.actor);
    const [old, holder] = await Promise.all([api.readProject(holderDid, ref.key), projectPageHolder(api, holderDid)]);
    const state = handoverAgrees(record.movedFrom, old?.record, uri, record) ? 'complete'
      : handoverAgrees(record.movedFrom, old?.record, uri, record, { confirmed: false }) ? 'waiting' : 'withdrawn';
    return { did: holderDid, key: ref.key, name: old?.record.name || 'the earlier page', holderName: holder.name, state };
  } catch {
    return null;
  }
}

const withoutManaged = ({ $type, project, createdAt, updatedAt, ...rest }) => rest;

class OfferError extends Error {
  constructor(message, details = {}) {
    super(message);
    Object.assign(this, details);
  }
}

// The page offered to the signed-in account, with what can come across from it.
async function loadOffered(api, did, uri) {
  const ref = recordRef(uri, PROJECT);
  if (!ref) throw new OfferError('This page address is invalid.');
  const holderDid = await api.resolveDid(ref.actor).catch(() => null);
  if (!holderDid) throw new OfferError('The account that holds this page could not be found.');
  const pageUrl = projectPath(holderDid, ref.key);
  if (holderDid === did) throw new OfferError('This page is already in your account.', { pageUrl });
  const entry = await api.readProject(holderDid, ref.key);
  if (!entry) throw new OfferError('No published page at this address.');
  const record = validateProjectRecord(PROJECT, entry.record);
  const offeredUri = `at://${holderDid}/${PROJECT}/${ref.key}`;
  const [theories, funding, holder, me, mine] = await Promise.all([
    api.listTheories(holderDid), api.listFunding(holderDid).catch(() => []), projectPageHolder(api, holderDid),
    projectPageHolder(api, did), api.listProjects(did),
  ]);
  const details = { pageUrl, pageName: record.name };
  if (record.movedTo) throw new OfferError(`${record.name} has already moved to another account.`, details);
  if (record.offeredTo !== did) {
    throw new OfferError(`You’re signed in as ${me.name}. ${holder.name} hasn’t offered ${record.name} to this account.`, {
      ...details, wrongAccount: true,
    });
  }
  const started = mine.find(({ record: own }) => own.movedFrom === offeredUri && !own.movedTo);
  const readings = await Promise.all((record.readings || []).map(async (reading) => {
    const theoryRef = recordRef(reading.uri, THEORY);
    try {
      const author = await api.resolveDid(theoryRef.actor);
      const [found, label] = await Promise.all([api.readTheory(author, theoryRef.key), projectPageHolder(api, author)]);
      return { title: found?.record.title || 'A reconstruction', author: label.name };
    } catch {
      return { title: 'A reconstruction', author: 'another account' };
    }
  }));
  const offeredTheories = projectTheories(theories, offeredUri, record);
  return {
    uri: offeredUri, did: holderDid, key: ref.key, record, holderName: holder.name, holderHandle: holder.handle, readings,
    // The newest of each kind: the new owner chooses for each on its own.
    theory: offeredTheories.find(({ record: theory }) => theoryKind(theory) === 'impact') || null,
    flywheel: offeredTheories.find(({ record: theory }) => theoryKind(theory) === 'flywheel') || null,
    funding: sortFunding(fundingForProject(funding, offeredUri)).map(({ record: entry }) => withoutManaged(entry)),
    started: started || null,
  };
}

function projectChanged(previous, candidate) {
  if (!previous) return true;
  const { updatedAt: previousUpdate, ...before } = previous;
  const { updatedAt: candidateUpdate, ...after } = candidate;
  return !recordsEqual(before, after);
}

export const NEW_TAB = { target: '_blank', rel: 'noopener noreferrer' };

// An imported draft's project details and theory of change are kept on this
// device until each is published or discarded, as funding drafts are. A new
// project's draft keeps its funding too, until the project exists.
// The two theories a page can show: its theory of change and its flywheel.
const THEORY_SLOTS = ['theory', 'flywheel'];
// Words follow the kind of the record or draft, wherever it waits.
const isWheel = (theory) => theoryKind(theory) === 'flywheel';
const projectDraftKey = (did, key) => `itfti.projectDraft.${did}.${key || 'new'}`;

function readProjectDraft(storageKey) {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) || 'null');
    return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : null;
  } catch {
    return null;
  }
}

function forgetProjectDraft(storageKey) {
  try { localStorage.removeItem(storageKey); } catch { /* Nothing was kept. */ }
}

// Only fields of the form's own shape come back from storage.
function keptFields(fields, stored) {
  const next = { ...fields };
  if (!stored || typeof stored !== 'object') return next;
  for (const [name, value] of Object.entries(fields)) {
    const kept = stored[name];
    if (kept !== undefined && Array.isArray(kept) === Array.isArray(value) && typeof kept === typeof value) next[name] = kept;
  }
  return next;
}

// The editor's tabs, one per kind of record. Each publishes on its own.
const TABS = [['details', 'Details'], ['theory', 'Theory of change'], ['funding', 'Funding'], ['handover', 'Handover and removal']];
const ADD_MODES = new Set(['theory', 'reading']);

// The app publishes theories but doesn't write them: ItF drafts one with the
// person, and this panel says how to get from here to an importable draft.
function theoryGuide(mode, project) {
  const reading = mode === 'reading';
  const ask = reading
    ? `Prepare an app.itfti.org project draft with an inferred theory of change for the unclaimed project ${project.record.name}, projectUri ${project.uri}.`
    : `Prepare an app.itfti.org project draft with our stated theory of change for ${project.record.name}, projectUri ${project.uri}.`;
  return el('section', { className: 'theory-guide', id: 'add-theory', tabindex: '-1', 'aria-labelledby': 'add-theory-title' },
    el('h2', { id: 'add-theory-title' }, reading ? 'Add a reconstructed theory of change' : 'Add a theory of change'),
    el('p', {}, 'Write it with ItF, then import it here.'),
    el('ol', {},
      el('li', {}, link(`${ITF_INSTALL_URL}#install`, 'Install ItF', NEW_TAB), ' in Claude, Codex or another agent.'),
      el('li', {}, 'Ask it:', el('p', { className: 'theory-guide-ask' }, ask)),
      el('li', {}, 'Import what it gives you. You review it first.')));
}

// A failed import says so inside the import form, right after its button, so
// it shows where the person is looking (#79).
export function importProblem({ message, withoutTheory }) {
  return el('div', { className: 'project-import-error' },
    el('p', { className: 'notice', role: 'alert', tabindex: '-1', id: 'project-import-error' },
      el('strong', {}, 'Couldn’t import.'), ' ', message),
    withoutTheory && uiButton('Import without the theory', { kind: 'secondary', size: 'sm', onClick: withoutTheory }));
}

// A guild's theory editor uses the same import, with its own first line (#178).
export function draftImport({
  pasted, open, onToggle, onImport, onPasteChange, onSourceChange = null, error, intro = 'Each part goes to its own tab. You review each before publishing.',
  textLabel = 'Project draft JSON', fileLabel = 'Choose a project draft',
}) {
  // An import problem is about the source it was read from: once the pasted
  // text or the chosen file changes, it and its retry no longer apply.
  const problem = el('div', { className: 'project-import-problem' }, error && importProblem(error));
  const sourceChanged = () => {
    problem.replaceChildren();
    onSourceChange?.();
  };
  const file = field(fileLabel, 'project-draft-file', '', {
    type: 'file', accept: '.json,application/json',
  });
  const form = el('form', { onSubmit: (event) => {
    event.preventDefault();
    onImport(new FormData(form).get('project-draft-json'), file.querySelector('input').files[0]);
  } },
  intro && el('p', {}, intro),
  el('p', {}, buttonLink(`${ITF_INSTALL_URL}#install`, ['Get ItF', srOnly(' (opens in a new tab)')], { kind: 'quiet', size: 'sm', ...NEW_TAB })),
  field(textLabel, 'project-draft-json', pasted, {
    multiline: true, rows: '4', spellcheck: 'false', onInput: (event) => { sourceChanged(); onPasteChange(event.target.value); },
  }),
  file,
  uiButton('Import draft', { type: 'submit' }),
  problem);
  file.querySelector('input').addEventListener('change', sourceChanged);
  return collapse(el('h2', {}, 'Import a draft from ItF'), { className: 'draft-import project-draft-import', open, onToggle }, form);
}

function theoryRecord(draft, { uri, cid }) {
  return validateProjectRecord(THEORY, {
    ...draft, $type: THEORY, project: { uri, cid }, createdAt: new Date().toISOString(),
  });
}

// A new theory must fit the page: the project's own on a page the account
// runs, a reconstruction on one it doesn't.
function checkTheoryForProject(theory, project) {
  if (theory && !allowsNewTheory(theory.view, project)) {
    const error = new Error(theory.view === 'inferred' ? INFERRED_ON_CLAIMED
      : theory.view === 'stated' ? STATED_ON_UNCLAIMED : 'This draft uses an unsupported theory of change view.');
    if (theory.view === 'inferred') error.code = INFERRED_THEORY;
    throw error;
  }
}

const INFERRED_THEORY = 'InferredOnClaimed';
// Said in the import form, where the rest of the draft can still come in.
const IMPORT_INFERRED = 'Your page shows your own theory of change. This draft has a theory someone else reconstructed.';
// A guild's theory of change is imported where the guild is edited (#178).
const GUILD_DRAFT = 'This draft is for a guild’s theory of change. Import it under “Your guild” on Your projects.';
const FILE_CHANGED = 'This file changed after you chose it. Choose it again, then import.';

// Browsers refuse to read a chosen file that changed or moved on disk since,
// with a DOMException in their own words.
export async function readDraftFile(file) {
  try {
    return await file.text();
  } catch (error) {
    if (error instanceof DOMException) throw new Error(FILE_CHANGED);
    throw error;
  }
}

export async function editProject(main, context, key) {
  const { api, signedIn, ownsRoute, loginAgain, reload, replaceEditorKey, dropQuery, setWorking, signOut } = context;
  // The project form and the funding form each track their own unsaved work.
  let projectDirty = false;
  let fundingDirty = false;
  const setDirty = (value) => {
    projectDirty = value;
    context.setDirty(projectDirty || fundingDirty);
  };
  const setFundingDirty = (value) => {
    fundingDirty = value;
    context.setDirty(projectDirty || fundingDirty);
  };
  const did = signedIn.sub;
  let loaded = null;
  let offered = null;
  if (key) {
    main.replaceChildren(heading('Edit project', signOut), notice('Loading…'));
    try {
      loaded = await loadProject(api, did, key);
    } catch (error) {
      if (ownsRoute()) main.replaceChildren(heading('Edit project', signOut),
        notice(error.message, true), actions(button('Try again', reload), link(PROJECTS_PATH, 'Back to your projects')));
      return;
    }
    if (!ownsRoute()) return;
  }
  const fromParam = !key ? new URLSearchParams(window.location.search).get('from') : null;
  if (fromParam) {
    main.replaceChildren(heading('New project', signOut), notice('Loading…'));
    try {
      offered = await loadOffered(api, did, fromParam);
    } catch (error) {
      if (ownsRoute()) main.replaceChildren(heading('Can’t start from this page', signOut),
        notice(error.message || 'The page offered to you could not be read.', true),
        error.wrongAccount && el('p', {}, 'If you have another account, sign out and sign in with that one.'),
        actions(error.pageUrl && link(error.pageUrl, `Back to ${error.pageName || 'the page'}`), link(PROJECTS_PATH, 'Back to your projects')));
      return;
    }
    if (!ownsRoute()) return;
  }

  // The side panel names the signed-in account by its handle, read once.
  const accountLine = el('p', { className: 'account-handle hint' });
  projectPageHolder(api, did).then(({ handle }) => { accountLine.textContent = `Signed in as ${handle}`; });

  let fields = fieldsFromProject(offered && !offered.started ? offered.record : loaded?.record);
  // A page is usually handed to the account that runs the project, so the
  // copy starts claimed even when the offered page was unclaimed. An account
  // that doesn't run it either ticks the box (ItF#217, 2026-12-15).
  if (offered && !offered.started) fields.unclaimed = false;
  const suggestions = api.listAreas().catch(() => []);
  let stagedTheory = null;
  // A second waiting theory: the flywheel adopted from an offered page. It has
  // its own review and approval, as the first has.
  let stagedFlywheel = null;
  const stagedIn = (slot) => (slot === 'flywheel' ? stagedFlywheel : stagedTheory);
  function setStaged(slot, theory) {
    if (slot === 'flywheel') stagedFlywheel = theory;
    else stagedTheory = theory;
  }
  let candidate = null;
  let pendingTheory = null;
  let removal = null;
  let removed = false;
  let remainingDeletions = [];
  let working = false;
  // The report link the last check refused, shown at its field.
  let reportError = null;
  let mustReload = false;
  let needsApproval = false;
  let statusText = '';
  let statusError = false;
  // What other tabs still hold after a publish, shown as badges in the status.
  let statusBadges = [];
  let statusSlot;
  let pasted = '';
  const addParam = new URLSearchParams(window.location.search).get('add');
  const addMode = key && ADD_MODES.has(addParam) ? addParam : null;
  // A new project starts from the import; an existing one keeps it closed.
  let importOpen = !key || !!addMode;
  // A public page's owner links straight to a tab: #funding, #details, #handover.
  const HASH_TABS = { '#handover': 'handover', '#funding': 'funding', '#details': 'details', '#reports': 'details', '#support': 'details', '#contributors': 'details' };
  // Notifications opens a page with one person to name (#202): added as if
  // chosen from the search, and published only once reviewed.
  const contributorParam = new URLSearchParams(window.location.search).get('contributor');
  let contributorToAdd = key && validDid(contributorParam || '') ? contributorParam : null;
  // People who say they worked on this page, for the Contributors field. If
  // the index can't be read, the field shows no list.
  const pageUri = key ? `at://${did}/${PROJECT}/${key}` : '';
  const suggestedContributors = key ? api.contributionsFor(did)
    .then((found) => found.filter((entry) => entry.projectUri === pageUri)).catch(() => []) : null;
  let tab = addMode ? 'theory' : (key && HASH_TABS[window.location.hash]) || 'details';
  let theoryCandidate = null;
  let draftKept = true;
  // What the last import or discard did, said where it happened: in the import
  // result, or at the top of the tab acted in.
  let importNote = '';
  let importError = null;
  let tabNotice = null;
  let guideFocused = false;
  let form;
  let fundingEditor = null;
  let stagedFunding = [];
  let importedDetails = false;
  // Handing a page over: the holder's offer, and the page offered to this account.
  let offer = null;
  let offerInput = '';
  let offerCandidate = null;
  let confirmMove = false;
  let handoverError = '';
  // A problem with the account typed shows under that field, not above the steps.
  let accountError = '';
  let handoverField = null;
  let confirmWithdraw = false;
  let leftBehind = { theories: [], funding: [] };
  let moved = null;
  // What the new owner chose for the offered theory of change and flywheel.
  const choices = { theory: null, flywheel: null };
  let draftReadings = null;
  let offeredFocused = false;

  // Funding entries need the project's address, so they wait until it exists.
  function fundingPanel() {
    if (!loaded) return null;
    if (!fundingEditor) {
      fundingEditor = createFundingEditor({
        api, signedIn, project: () => loaded, ownsRoute, loginAgain, setDirty: setFundingDirty,
        publicUrl: () => projectPath(did, key), onStagedChange: () => updateMarks(),
      });
      if (stagedFunding.length) fundingEditor.stage(stagedFunding);
      stagedFunding = [];
    }
    return fundingEditor.element;
  }

  function collect() {
    if (form) fields = collectProjectFields(form, fields);
  }

  // Keep this project's waiting draft parts on this device. A page started
  // from an offer isn't kept: the offer itself is where it comes from.
  function keepDraft() {
    if (offered && !loaded) return;
    const draft = {
      ...(importedDetails && { fields, readings: draftReadings }),
      ...(stagedTheory && { theory: stagedTheory }),
      ...(stagedFlywheel && { flywheel: stagedFlywheel }),
      ...(!loaded && stagedFunding.length && { funding: stagedFunding }),
    };
    try {
      if (Object.keys(draft).length) localStorage.setItem(projectDraftKey(did, key), JSON.stringify(draft));
      else localStorage.removeItem(projectDraftKey(did, key));
      draftKept = true;
    } catch {
      draftKept = false;
    }
  }

  // Once a new project has its own address, its draft moves there.
  function moveDraftTo(newKey) {
    forgetProjectDraft(projectDraftKey(did, null));
    key = newKey;
    keepDraft();
  }

  // The offered page's theory of change and flywheel each come across only as
  // the new owner chooses. On a page the new holder doesn't run either, an
  // adopted one stays a reconstruction.
  function applyTheoryChoice(slot) {
    const theory = offered?.[slot]?.record;
    setStaged(slot, theory && choices[slot] === 'adopt' ? { ...withoutManaged(theory), view: fields.unclaimed ? 'inferred' : 'stated' } : null);
  }

  function defaultTheoryChoice(slot) {
    if (!offered?.[slot]) return null;
    return offered[slot].record.view === 'inferred' && !fields.unclaimed ? 'reading' : 'adopt';
  }

  function offeredReadings() {
    const readings = [...(offered.record.readings || [])];
    for (const slot of THEORY_SLOTS) {
      if (choices[slot] === 'reading') readings.push({ uri: `at://${offered.did}/${THEORY}/${offered[slot].key}`, cid: offered[slot].cid });
    }
    return [...new Map(readings.map((reading) => [reading.uri, reading])).values()].slice(0, 10);
  }

  async function checkStillOffered() {
    const latest = await api.readProject(offered.did, offered.key);
    if (!latest || latest.record.offeredTo !== did || latest.record.movedTo) {
      throw new Error(`${offered.holderName} has withdrawn the offer, or the page has moved. Nothing was published.`);
    }
  }

  async function refreshOffer() {
    const to = loaded?.record.offeredTo;
    if (!to) {
      offer = null;
      return;
    }
    const [holder, projects] = await Promise.all([projectPageHolder(api, to), api.listProjects(to).catch(() => null)]);
    const started = projects?.find(({ key: theirs, record }) =>
      handoverAgrees(loaded.uri, loaded.record, `at://${to}/${PROJECT}/${theirs}`, record, { confirmed: false }));
    offer = { did: to, name: holder.name, handle: holder.handle, checked: projects !== null, started: started ? { key: started.key, name: started.record.name } : null };
  }

  async function saveHolderRecord(change) {
    const record = { ...loaded.record, updatedAt: new Date().toISOString() };
    change(record);
    const saved = await api.updateProject(signedIn, key, record, loaded.cid);
    if (ownsRoute()) loaded = { ...loaded, ...saved, record };
  }

  // `actor` is the suggestion chosen, if any: the question shows its photo and name.
  async function findAccount(value, actor = null) {
    collect();
    offerInput = value.trim();
    accountError = '';
    await run('Finding the account…', async () => {
      const input = offerInput.replace(/^@/, '');
      if (!input) {
        setStatus();
        accountError = 'Enter their handle, or type their name and choose them from the list.';
        return;
      }
      let target;
      try { target = await api.resolveDid(input); } catch (error) {
        setStatus();
        accountError = `${error.message} Or pick a name from the list.`;
        return;
      }
      if (target === did) {
        setStatus();
        accountError = 'That’s your own account. Enter the account you want to give this page to.';
        return;
      }
      const holder = await projectPageHolder(api, target);
      if (!ownsRoute()) return;
      const chosen = actor?.did === target ? actor : null;
      offerCandidate = chosen
        ? { did: target, name: accountName(chosen), handle: handleOf(chosen) || holder.handle, url: holder.url, actor: chosen }
        : { did: target, name: holder.name, handle: holder.handle, url: holder.url };
      setStatus();
    }, { local: true, redraw: false, focus: '#handover-confirm' });
    if (accountError && ownsRoute()) handoverField?.showError(accountError);
  }

  function makeOffer() {
    collect();
    return run('Offering the page…', async () => {
      const { did: target, name } = offerCandidate;
      await saveHolderRecord((record) => { record.offeredTo = target; });
      if (!ownsRoute()) return;
      offerCandidate = null;
      offerInput = '';
      await refreshOffer();
      setStatus(`Offered to ${name}.`);
    }, { local: true, focus: '#handover h2' });
  }

  function withdrawOffer() {
    collect();
    // Their page already names this one. Say what withdrawing does to it first.
    if (offer?.started && !confirmWithdraw) {
      confirmWithdraw = true;
      draw();
      main.querySelector('#withdraw-warning')?.focus();
      return undefined;
    }
    return run('Withdrawing the offer…', async () => {
      await saveHolderRecord((record) => { delete record.offeredTo; });
      if (!ownsRoute()) return;
      offer = null;
      confirmMove = false;
      confirmWithdraw = false;
      setStatus('Offer withdrawn.');
    }, { local: true, focus: '#handover h2' });
  }

  function checkOffer() {
    collect();
    return run('Checking for their page…', async () => {
      await refreshOffer();
      setStatus(offer?.started ? `${offer.name} has started their page.` : `${offer?.name || 'The account'} hasn’t started their page yet.`);
    }, { local: true, focus: '#handover h2' });
  }

  // Before the move, list what stays behind in this account: theory versions
  // (except any reconstruction their page keeps) and funding entries.
  function prepareMove() {
    collect();
    return run('Checking what stays with this page…', async () => {
      const newUri = `at://${offer.did}/${PROJECT}/${offer.started.key}`;
      const [latest, funding] = await Promise.all([api.readProject(offer.did, offer.started.key), api.listFunding(did).catch(() => [])]);
      if (!latest || !handoverAgrees(loaded.uri, loaded.record, newUri, latest.record, { confirmed: false })) {
        throw new Error(`${offer.name}’s page no longer starts from this one. Nothing was changed.`);
      }
      const kept = new Set((latest.record.readings || []).map(({ uri }) => uri));
      leftBehind = {
        theories: versionsFor().filter((entry) => !kept.has(`at://${did}/${THEORY}/${entry.key}`)),
        funding: fundingForProject(funding, loaded.uri),
      };
      confirmMove = true;
      setStatus();
    }, { local: true, focus: '#move-warning' });
  }

  function markMoved(removeLeftBehind) {
    return run('Marking this page moved…', async () => {
      const { did: target, name } = offer;
      const latest = await api.readProject(target, offer.started.key);
      const newUri = `at://${target}/${PROJECT}/${offer.started.key}`;
      if (!latest || !handoverAgrees(loaded.uri, loaded.record, newUri, latest.record, { confirmed: false })) {
        throw new Error(`${name}’s page no longer starts from this one. Nothing was changed.`);
      }
      await saveHolderRecord((record) => {
        record.movedTo = newUri;
        delete record.offeredTo;
      });
      if (!ownsRoute()) return;
      let removed = 0;
      let failed = 0;
      if (removeLeftBehind) {
        const remaining = { theories: [], funding: [] };
        for (const [kind, remove] of [['theories', api.deleteTheory], ['funding', api.deleteFunding]]) {
          for (const entry of leftBehind[kind]) {
            try { await remove(signedIn, entry.key, entry.cid); removed++; } catch { failed++; remaining[kind].push(entry); }
          }
        }
        leftBehind = remaining;
      }
      moved = { did: target, key: offer.started.key, name: latest.record.name, holderName: name, removed, failed };
      offer = null;
      confirmMove = false;
      setDirty(false);
      setStatus();
    }, { local: true, focus: 'h1' });
  }

  // Every theory version that belongs to this page, shown on it or not, so the
  // holder can always remove them or leave them behind in a handover.
  function versionsFor() {
    if (!loaded) return [];
    return theoriesForPage(loaded.theories, loaded.uri)
      .sort((left, right) => Date.parse(right.record.createdAt) - Date.parse(left.record.createdAt) || right.key.localeCompare(left.key));
  }

  function setStatus(text = '', error = false) {
    statusText = text;
    statusError = error;
    statusBadges = [];
    if (text) {
      importNote = '';
      importError = null;
      tabNotice = null;
    }
  }

  function showStatus() {
    const message = statusText && notice(statusText, statusError);
    if (message && statusBadges.length) message.append(' ', ...statusBadges.flatMap((text) => [badge(text), ' ']));
    statusSlot.replaceChildren(...(message ? [message] : []));
    if (statusError) statusSlot.firstElementChild?.focus();
  }

  function fail(error) {
    mustReload = Boolean(error.mustReload);
    needsApproval = error.code === 'ProjectPermissionRequired';
    setStatus(error.message || 'The change could not be completed.', true);
  }

  // onError, when given, takes the problems the caller shows next to its
  // action (returning true); those leave the page as it is, without a redraw.
  async function run(progress, work, { redraw = true, focus = '', local = false, onError = null } = {}) {
    if (working || !ownsRoute()) return;
    working = true;
    if (local) handoverError = '';
    setWorking(true);
    setStatus(progress);
    showStatus();
    // setStatus dropped any import problem; take it off the page too.
    main.querySelector('.project-import-problem')?.replaceChildren();
    const disabled = [...main.querySelectorAll('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled)')];
    for (const control of disabled) control.disabled = true;
    let handled = false;
    try {
      await work();
    } catch (error) {
      if (ownsRoute() && onError && !error.mustReload && error.code !== 'ProjectPermissionRequired') {
        setStatus();
        handled = onError(error);
      }
      if (ownsRoute() && !handled) {
        fail(error);
        // Show handover problems in the handover section, next to the action.
        if (local && !mustReload && !needsApproval) {
          handoverError = statusText;
          setStatus();
        }
      }
    } finally {
      working = false;
      setWorking(false);
      if (ownsRoute() && handled) {
        for (const control of disabled) control.disabled = false;
        showStatus();
      } else if (ownsRoute()) {
        if (redraw || mustReload || !statusError) {
          draw();
          // draw() rebuilds most controls but reuses the funding editor's, which
          // would otherwise stay disabled.
          for (const control of disabled) if (control.isConnected) control.disabled = false;
        } else {
          for (const control of disabled) control.disabled = false;
          showStatus();
        }
        if (handoverError && local) main.querySelector('#handover-error')?.focus();
        else if (focus && !statusError) main.querySelector(focus)?.focus();
      }
    }
  }

  // retry imports a draft already read, leaving out its theory: the rest of
  // a draft whose reconstruction can't go on this page.
  async function importDraft(text, file, retry = null) {
    if (pendingTheory || removed) return;
    collect();
    if (!retry) pasted = text;
    let source = retry?.source;
    // Whether the draft holds anything besides its theory of change.
    let hasRest = false;
    await run('Checking the draft…', async () => {
      if (!retry) {
        if (file && text.trim()) throw new Error('Paste a draft or choose a file. Use one at a time.');
        if (file?.size > DRAFT_MAX_BYTES) throw new Error(`The draft exceeds ${DRAFT_MAX_BYTES.toLocaleString('en')} bytes.`);
        source = file ? await readDraftFile(file) : text;
      }
      const draft = parseProjectDraft(source);
      if (draft.guildUri) throw new Error(GUILD_DRAFT);
      hasRest = Boolean(draft.project || draft.funding);
      if (retry) delete draft.theoryOfChange;
      if (draft.project?.movedFrom) {
        if (key) throw new Error('A draft that starts from an offered page makes a new project. Open “New project” to import it.');
        if (offered && offered.uri !== draft.project.movedFrom) throw new Error('This draft starts from a different page than the one open here.');
        if (!offered) offered = { ...await loadOffered(api, did, draft.project.movedFrom), fromDraft: true };
        if (offered.started) throw new Error('You already started a page from this one. Edit that page instead.');
      }
      let target = loaded;
      let targetKey = key;
      if (draft.projectUri) {
        const ref = recordRef(draft.projectUri, PROJECT);
        let owner;
        try { owner = await api.resolveDid(ref.actor); } catch { /* Report the ownership requirement below. */ }
        if (owner !== did) throw new Error('The draft must point to a project in your signed-in account.');
        if (key && key !== ref.key) throw new Error('This draft is for a different project. Open that project to import it.');
        if (!key) {
          target = await loadProject(api, did, ref.key);
          targetKey = ref.key;
        }
      }
      if (!ownsRoute()) return;
      const openingProject = target !== loaded;
      const targetFields = openingProject ? fieldsFromProject(target.record) : fields;
      checkTheoryForProject(draft.theoryOfChange, {
        unclaimed: draft.project?.unclaimed ?? targetFields.unclaimed,
      });
      if (openingProject) {
        loaded = target;
        fields = targetFields;
        stagedTheory = null;
        stagedFlywheel = null;
        fundingEditor = null;
        stagedFunding = [];
        moveDraftTo(targetKey);
        replaceEditorKey(key);
      }
      importedDetails ||= !!draft.project;
      if (draft.funding) {
        if (loaded) fundingPanel();
        if (fundingEditor) fundingEditor.stage(structuredClone(draft.funding));
        else stagedFunding.push(...structuredClone(draft.funding));
      }
      if (draft.project) {
        const incoming = fieldsFromProject(draft.project);
        for (const name of Object.keys(draft.project)) {
          if (Object.hasOwn(incoming, name)) fields[name] = incoming[name];
        }
        if (Object.hasOwn(draft.project, 'readings')) draftReadings = draft.project.readings;
      }
      if (draft.theoryOfChange) {
        // On a page started from an offer, a draft's theory takes the place
        // of the offered one of its kind, and the other choice stands.
        const slot = offered && !loaded && theoryKind(draft.theoryOfChange) === 'flywheel' ? 'flywheel' : 'theory';
        setStaged(slot, draft.theoryOfChange);
        if (offered) choices[slot] = null;
      }
      candidate = null;
      theoryCandidate = null;
      removal = null;
      pasted = '';
      importOpen = false;
      keepDraft();
      setDirty(true);
      setStatus();
      importNote = draftKept ? 'Draft imported. Each part is kept on this device until you publish or discard it.'
        : 'Draft imported into this tab. Review it before publishing.';
    }, {
      redraw: false, focus: '.project-import-result',
      onError: (error) => {
        importError = error.code === INFERRED_THEORY
          ? { message: IMPORT_INFERRED, ...(hasRest && { withoutTheory: () => importDraft('', null, { source }) }) }
          : { message: error.message || 'The change could not be completed.' };
        return true;
      },
    });
    // Shown in place, without a redraw, so a chosen file stays chosen.
    if (importError && ownsRoute()) {
      const slot = main.querySelector('.project-import-problem');
      slot?.replaceChildren(importProblem(importError));
      slot?.querySelector('#project-import-error')?.focus();
    }
  }

  async function review(event) {
    event.preventDefault();
    collect();
    reportError = null;
    await run('Checking the project…', async () => {
      const unchanged = loaded && recordsEqual(fields, fieldsFromProject(loaded.record));
      // A pasted Bluesky or Smoke Signal link is saved as its record's address,
      // and a record address must lead to a public record (#130).
      if (!unchanged) {
        for (const [index, report] of fields.reports.entries()) {
          if (!report.url?.trim()) continue;
          try { report.url = await toEvidence(report.url, api, 'Report link'); } catch (error) {
            reportError = { index, message: error.message };
            throw new Error(`Report ${index + 1}: ${error.message}`);
          }
        }
      }
      const project = unchanged && !draftReadings ? loaded.record : await makeProjectRecord(fields, loaded?.record, api.resolveDid);
      if (!ownsRoute()) return;
      const readings = draftReadings ?? (offered && !loaded ? offeredReadings() : null);
      if (readings) {
        if (readings.length) project.readings = readings;
        else delete project.readings;
      }
      if (offered && !loaded) {
        project.movedFrom = offered.uri;
        validateProjectRecord(PROJECT, project);
        await checkStillOffered();
        if (!ownsRoute()) return;
      }
      const writeProject = projectChanged(loaded?.record, project);
      if (!writeProject) throw new Error('Make a change before publishing.');
      const holder = project.unclaimed ? await projectPageHolder(api, did) : null;
      const contributors = project.contributors?.length
        ? await contributorSection(api, project.contributors, project.unclaimed, loaded?.uri || '', holder?.label || holder?.name)
        : null;
      if (!ownsRoute()) return;
      // Versions the page shows now and won't after this change.
      const hidden = loaded ? versionsFor().filter(({ record }) =>
        allowsTheoryView(record.view, loaded.record) && !allowsTheoryView(record.view, project)).length : 0;
      candidate = { project, contributors, holder, hidden };
      removal = null;
      setDirty(true);
      setStatus();
    }, { redraw: false, focus: 'h1' });
    // A report link that leads nowhere is marked at its field (the run keeps
    // the form as it is on errors, so draw it again with the error).
    if (reportError && ownsRoute()) {
      draw();
      main.querySelector(`#reports-${reportError.index}-url`)?.focus();
    }
  }

  async function verifyProjectVersion() {
    const latest = await api.readProject(did, key);
    if (latest?.cid !== loaded.cid) {
      throw Object.assign(new Error('The project changed in your account. Reload it before publishing a theory.'), { mustReload: true });
    }
  }

  async function savePendingTheory({ retry = false } = {}) {
    const { key: theoryKey, record, slot } = pendingTheory;
    let result;
    if (retry) {
      // If a reply was lost, the same TID lets us find the approved version
      // instead of creating a duplicate.
      const existing = await api.readTheory(did, theoryKey);
      if (existing) {
        if (!recordsEqual(existing.record, record)) throw new Error('The theory at this address differs from your draft. No version was overwritten.');
        result = existing;
      } else await verifyProjectVersion();
    }
    if (!ownsRoute()) return;
    try {
      result ||= await api.createTheory(signedIn, record, theoryKey);
    } catch (error) {
      const confirmed = await api.readTheory(did, theoryKey).catch(() => undefined);
      if (confirmed && recordsEqual(confirmed.record, record)) result = confirmed;
      else {
        if (error.mustReload && !error.uncertain) throw error;
        const projectState = 'The new theory could not be confirmed.';
        needsApproval = error.code === 'ProjectPermissionRequired';
        const problem = needsApproval ? error.message : 'Retry checks for this version before writing it again.';
        setStatus(`${projectState}\n${problem}`, true);
        return;
      }
    }
    if (!ownsRoute()) return;
    loaded.theories.push({ key: theoryKey, record, cid: result.cid });
    pendingTheory = null;
    setStaged(slot, null);
  }

  // The details publish on their own. A waiting theory of change stays in its tab.
  async function publish() {
    if (!candidate || pendingTheory) return;
    await run('Publishing the approved content…', async () => {
      if (candidate.project.movedFrom && !key) await checkStillOffered();
      const projectKey = key || newProjectKey();
      const saved = key
        ? await api.updateProject(signedIn, key, candidate.project, loaded.cid)
        : await api.createProject(signedIn, candidate.project, projectKey);
      if (!ownsRoute()) return;
      loaded = {
        ...saved, record: candidate.project, theories: loaded?.theories || [],
        origin: loaded?.origin ?? (offered && { did: offered.did, key: offered.key, name: offered.record.name, holderName: offered.holderName, state: 'waiting' }),
      };
      if (!key) {
        moveDraftTo(projectKey);
        replaceEditorKey(key);
      }
      finishPublish();
    });
  }

  // "your theory of change and 2 funding entries": what other tabs still hold.
  function stillWaiting() {
    const funding = fundingEditor ? fundingEditor.waiting() : stagedFunding.length;
    return waitingParts(funding).join(' and ');
  }

  function waitingParts(funding = fundingEditor ? fundingEditor.waiting() : stagedFunding.length) {
    const kinds = THEORY_SLOTS.map(stagedIn).filter(Boolean).map(isWheel);
    return [kinds.includes(false) && 'your theory of change', kinds.includes(true) && 'your flywheel',
      funding > 0 && (funding === 1 ? '1 funding entry' : `${funding} funding entries`)].filter(Boolean);
  }

  function finishPublish() {
    candidate = null;
    importedDetails = false;
    draftReadings = null;
    fields = fieldsFromProject(loaded.record);
    const drafts = offered && offered.funding.length
      ? ` Review the funding ${offered.funding.length === 1 ? 'draft' : 'drafts'} under Funding.` : '';
    setStatus(offered && loaded.origin?.state === 'waiting'
      ? `Published to your account. ${offered.holderName} can now mark the old page moved.${drafts}`
      : stillWaiting() ? 'Published.' : 'Published to your account.');
    statusBadges = stillWaiting() ? waitingParts().map((part) => `Waiting: ${part}`) : [];
    offered = null;
    keepDraft();
    setDirty(!!(stagedTheory || stagedFlywheel));
  }

  // A theory of change has its own review and approval, once the project exists.
  async function reviewTheory(slot = 'theory') {
    collect();
    const theory = stagedIn(slot);
    await run(isWheel(theory) ? 'Checking the flywheel…' : 'Checking the theory of change…', async () => {
      checkTheoryForProject(theory, loaded.record);
      theoryRecord(theory, loaded);
      const holder = loaded.record.unclaimed ? await projectPageHolder(api, did) : null;
      if (!ownsRoute()) return;
      theoryCandidate = { theory, holder, slot };
      removal = null;
      setStatus();
    }, { focus: 'h1' });
  }

  async function publishTheory() {
    if (!theoryCandidate || pendingTheory) return;
    await run('Publishing the approved content…', async () => {
      await verifyProjectVersion();
      if (!ownsRoute()) return;
      pendingTheory = { key: newProjectKey(), record: theoryRecord(theoryCandidate.theory, loaded), slot: theoryCandidate.slot };
      await savePendingTheory();
      if (!pendingTheory && ownsRoute()) finishTheory();
    });
  }

  // savePendingTheory has cleared the published one's slot. Another theory
  // that still waits keeps its place in the tab and in the kept draft.
  function finishTheory() {
    theoryCandidate = null;
    tab = 'theory';
    keepDraft();
    setDirty(importedDetails || !!(stagedTheory || stagedFlywheel));
    setStatus('Published to your account.');
  }

  function discardTheory(slot = 'theory') {
    collect();
    const wheel = isWheel(stagedIn(slot));
    setStaged(slot, null);
    theoryCandidate = null;
    if (offered && !loaded) choices[slot] = 'leave';
    keepDraft();
    setStatus();
    tabNotice = { tab: 'theory', text: wheel ? 'Flywheel draft discarded.' : 'Theory of change draft discarded.' };
    draw();
    main.querySelector('.tab-notice .notice')?.focus();
  }

  function discardDetails() {
    importedDetails = false;
    draftReadings = null;
    fields = fieldsFromProject(loaded?.record);
    keepDraft();
    setDirty(!!(stagedTheory || stagedFlywheel));
    setStatus();
    importNote = 'Draft details discarded.';
    draw();
    main.querySelector('.project-import-result')?.focus();
  }

  function retryTheory() {
    return run('Checking and publishing only the theory…', async () => {
      await savePendingTheory({ retry: true });
      if (!pendingTheory && ownsRoute()) finishTheory();
    });
  }

  function removeVersion(entry) {
    return run('Deleting the selected version…', async () => {
      await api.deleteTheory(signedIn, entry.key, entry.cid);
      if (!ownsRoute()) return;
      loaded.theories = loaded.theories.filter(({ key }) => key !== entry.key);
      removal = null;
      setStatus('Theory version deleted.');
    });
  }

  async function removeSelectedVersions() {
    const failed = [];
    for (const entry of remainingDeletions) {
      if (!ownsRoute()) return;
      try {
        await api.deleteTheory(signedIn, entry.key, entry.cid);
      } catch {
        // A lost reply may mean the record is already gone. A changed record
        // still needs its own approval and is never deleted without CAS.
        const current = await api.readTheory(did, entry.key).catch(() => undefined);
        if (current !== null) failed.push(entry);
      }
    }
    remainingDeletions = failed;
    setStatus(failed.length ? 'The project was deleted. Some theory versions could not be deleted.'
      : 'Project deleted from your account.', failed.length > 0);
  }

  function removeProject(includeVersions) {
    return run('Deleting the confirmed records…', async () => {
      await api.deleteProject(signedIn, key, loaded.cid);
      if (!ownsRoute()) return;
      remainingDeletions = includeVersions ? versionsFor() : [];
      removed = true;
      removal = null;
      setDirty(false);
      await removeSelectedVersions();
    });
  }

  function changeRows(kind, index) {
    collect();
    reportError = null;
    const focus = changeFieldRows(fields, kind, index);
    setDirty(true);
    draw();
    if (focus) main.querySelector(focus)?.focus();
  }

  function changeRemoval(value) {
    collect();
    removal = value;
    draw();
  }

  // Theory of change versions, then flywheel versions when there are any (ttW#211).
  function versionList() {
    const unclaimed = loaded.record.unclaimed === true;
    const all = versionsFor();
    const versions = all.filter(({ record }) => theoryKind(record) === 'impact');
    const flywheels = all.filter(({ record }) => theoryKind(record) === 'flywheel');
    return [el('section', { className: 'editor-section' },
      el('h2', {}, unclaimed ? 'Versions of your reconstruction' : 'Theory of change versions'),
      versions.length ? versionItems(versions)
        : el('p', {}, unclaimed ? 'No reconstruction has been published.' : 'No stated theory of change has been published.')),
    flywheels.length > 0 && el('section', { className: 'editor-section' }, el('h2', {}, 'Flywheel versions'), versionItems(flywheels))];
  }

  function versionItems(versions) {
    return el('ul', { className: 'plain-links project-versions' }, versions.map((entry) =>
        el('li', {},
          link(projectPath(did, key, entry.key), entry.record.title),
          el('time', { datetime: entry.record.createdAt, className: 'hint' },
            new Date(entry.record.createdAt).toLocaleDateString('en-GB', { dateStyle: 'long', timeZone: 'UTC' })),
          !allowsTheoryView(entry.record.view, loaded.record) && [' ', badge('Hidden', { title: 'Not shown on the page while it says your account runs the project.' })],
          removal === entry ? el('div', {},
            el('p', {}, 'Delete this version from your account?'),
            actions(button('Delete this version', () => removeVersion(entry)), button('Keep this version', () => changeRemoval(null), true)))
            : quietButton('Remove version', () => changeRemoval(entry)))));
  }

  function removalSection() {
    const checkbox = el('input', { type: 'checkbox' });
    const versions = versionsFor();
    // A page can hold both kinds: a hidden reconstruction on a page the account runs.
    const views = new Set(versions.map(({ record }) => record.view));
    const kind = views.size > 1 ? 'theory versions' : views.has('inferred') || (!views.size && loaded.record.unclaimed === true)
      ? 'reconstructions' : 'stated theories';
    return el('section', { className: 'unpublish-section' }, el('h2', {}, 'Remove this project'),
      removal !== 'project' ? quietButton('Remove project', () => changeRemoval('project')) : [
        el('p', {}, `Delete “${loaded.record.name}”? You can’t undo this. Others’ reconstructions and your funding entries stay.`),
        versions.length > 0 ? [
          el('label', { className: 'checkbox-label' }, checkbox, `Also delete the ${kind} for this project`),
          el('ul', { className: 'plain-links' }, versions.map(({ record }) => el('li', {}, record.title))),
        ] : el('p', {}, loaded.record.unclaimed ? 'There are no reconstructions to delete.' : 'There are no stated theory versions to delete.'),
        actions(button('Delete this project', () => removeProject(checkbox.checked)),
          button('Keep this project', () => changeRemoval(null), true)),
      ]);
  }

  function theoryOption(slot, value, label, hint) {
    return el('label', { className: 'choice-label' },
      el('input', { type: 'radio', name: `offered-${slot}`, value, checked: choices[slot] === value, onChange: () => {
        choices[slot] = value;
        applyTheoryChoice(slot);
        // The Theory of change tab shows what now waits.
        updateMarks();
        main.querySelector('#panel-theory')?.replaceChildren(...el('div', {}, theoryPanel()).childNodes);
        setDirty(true);
      } }),
      el('span', {}, label, el('span', { className: 'hint' }, hint)));
  }

  // One choice group for the offered theory of change, one for its flywheel.
  function offeredTheoryChoice(slot) {
    const theory = offered[slot];
    if (!theory || offered.fromDraft) return null;
    const { holderName } = offered;
    const wheel = slot === 'flywheel';
    // A theory on an unclaimed page was written from outside the project,
    // whatever its record says.
    const view = theory.record.view === 'inferred';
    const outside = view || offered.record.unclaimed === true;
    return el('fieldset', { className: 'offered-theory' },
      el('legend', {}, `${wheel ? 'Flywheel' : 'Theory of change'}: ${theory.record.title}`),
      el('p', { className: 'hint' }, outside ? `${holderName} wrote it from outside the project, as their view of how it works. ` : '',
        link(projectPath(offered.did, offered.key, theory.key), 'Read it (opens in a new tab)', NEW_TAB)),
      fields.unclaimed
        ? theoryOption(slot, 'adopt', 'Publish it as your reconstruction', 'Shows as your reconstruction.')
        : theoryOption(slot, 'adopt', `Publish it as your project’s ${wheel ? 'flywheel' : 'theory of change'}`, 'Shows as the project’s own.'),
      view && !fields.unclaimed && theoryOption(slot, 'reading', `Keep it as ${holderName}’s reconstruction`, `Stays in ${holderName}’s account.`),
      theoryOption(slot, 'leave', 'Leave it out', `You can add a ${wheel ? 'flywheel' : 'theory of change'} later.`));
  }

  function offeredPanel() {
    const { record, holderName, funding, readings, started } = offered;
    const title = el('h2', { id: 'offered-title' }, `Starting from ${record.name}`);
    const attrs = { className: 'offered-panel', id: 'offered', tabindex: '-1', 'aria-labelledby': 'offered-title' };
    if (started) {
      return el('section', attrs, title,
        el('p', {}, 'You already started your page from this one: ', link(projectEditorPath(started.key), started.record.name), '.'),
        el('p', {}, `${holderName} still needs to mark the old page moved. It shows on their Notifications and Your projects pages.`));
    }
    return el('section', attrs, title,
      el('p', {}, `${holderName}${offered.holderHandle !== holderName ? ` (${offered.holderHandle})` : ''} offered you this page. Edit the copy below, then publish.`),
      THEORY_SLOTS.map(offeredTheoryChoice),
      funding.length > 0 && el('p', {}, funding.length === 1
        ? '1 funding draft: review it under Funding after publishing.'
        : `${funding.length} funding drafts: review them under Funding after publishing.`),
      readings.length > 0 && collapse(`Also copied (${readings.length})`,
        el('p', {}, readings.length === 1
          ? 'Also copied: a theory of change another account reconstructed, which this page lists.'
          : `Also copied: ${readings.length} theories of change other accounts reconstructed, which this page lists.`),
        el('ul', {}, readings.map(({ title: readingTitle, author }) => el('li', {}, `${readingTitle}, by ${author}`))),
        el('p', { className: 'hint' }, readings.length === 1 ? 'It shows on your page once the move is complete.' : 'They show on your page once the move is complete.')));
  }

  function originNote() {
    const { did: holderDid, key: oldKey, name, holderName, state } = loaded.origin;
    const old = link(projectPath(holderDid, oldKey), name);
    const texts = {
      complete: () => [el('p', {}, 'Started from ', old, ` by ${holderName}. That page now links here.`)],
      waiting: () => [el('p', {}, `${holderName} still needs to mark `, old, ' moved.'),
        el('p', { className: 'hint' }, 'Until then, both pages are public.')],
      withdrawn: () => [el('p', {}, `${holderName} withdrew the offer of `, old, '. Your page stands on its own.')],
    };
    return el('div', { className: 'review-note origin-note', role: 'status' }, texts[state]());
  }

  function startLink() {
    return `${window.location.origin}/projects/edit/new?from=${encodeURIComponent(loaded.uri)}`;
  }

  function copyField(value) {
    const input = el('input', { id: 'handover-link', type: 'text', readonly: true, value, onFocus: (event) => event.target.select() });
    const copied = el('span', { className: 'hint', 'aria-live': 'polite' });
    return el('div', { className: 'field handover-link' },
      el('label', { for: 'handover-link' }, 'Link to send them'), input,
      el('div', { className: 'actions' }, button('Copy link', async () => {
        input.select();
        try {
          await navigator.clipboard.writeText(value);
          copied.textContent = 'Copied.';
        } catch {
          copied.textContent = 'Select the link and copy it.';
        }
      }, true), copied));
  }

  function handoverSection() {
    const head = el('h2', { tabindex: '-1' }, 'Hand this page over');
    const problem = handoverError && el('div', { id: 'handover-error', tabindex: '-1' }, notice(handoverError, true));
    const section = (...body) => el('section', { className: 'editor-section handover-section', id: 'handover' }, head, problem, ...body);
    if (offer) {
      const { name, started, checked } = offer;
      if (started) {
        const leftCount = leftBehind.theories.length + leftBehind.funding.length;
        const remove = el('input', { type: 'checkbox' });
        return section(
          el('p', {}, `Offered to ${name}. They started their page: `, link(projectPath(offer.did, started.key), started.name), '.'),
          confirmWithdraw ? withdrawConfirm() : confirmMove ? [
            el('p', { id: 'move-warning', className: 'handover-warning', tabindex: '-1' },
              el('strong', {}, 'You can’t undo this.'), ' This page will only link to theirs and can’t be edited again.'),
            leftCount > 0 && el('label', { className: 'checkbox-label' }, remove, [
              'Also remove from my account: ',
              [leftBehind.theories.length && `${leftBehind.theories.length} theory ${leftBehind.theories.length === 1 ? 'version' : 'versions'}`,
                leftBehind.funding.length && `${leftBehind.funding.length} funding ${leftBehind.funding.length === 1 ? 'entry' : 'entries'}`].filter(Boolean).join(' and '),
            ]),
            leftCount > 0 && el('p', { className: 'hint' }, 'Kept items stay in your account, hidden.'),
            actions(button('Mark this page moved', () => markMoved(remove.checked)), button('Not yet', () => { collect(); confirmMove = false; draw(); main.querySelector('#handover .actions button')?.focus(); }, true)),
          ] : actions(button('Mark this page moved…', prepareMove)),
          !confirmMove && !confirmWithdraw && quietButton('Withdraw offer', withdrawOffer, { className: 'withdraw-offer' }));
      }
      return section(
        el('p', {}, checked ? `Offered to ${name}. They haven’t started their page yet.` : `Offered to ${name}. Their projects could not be checked.`),
        el('p', {}, 'They’ll see it when they sign in. We don’t email them: send this link.'),
        copyField(startLink()),
        actions(button('Check again', checkOffer, true)),
        quietButton('Withdraw offer', withdrawOffer, { className: 'withdraw-offer' }));
    }
    const lookup = el('form', { className: 'handover-lookup', onSubmit: (event) => {
      event.preventDefault();
      findAccount(new FormData(lookup).get('handover-account') || '');
    } },
    (handoverField = accountField({
      label: 'Their Bluesky account', name: 'handover-account', value: offerInput,
      help: 'Name or handle, such as name.bsky.social',
      search: api.searchAccounts, onChoose: findAccount,
    })).element,
    uiButton('Find account', { type: 'submit', kind: 'secondary' }));
    return section(
      collapse('How a handover works', el('ol', { className: 'handover-steps' },
        el('li', {}, 'You offer this page to another account, such as the project’s own.'),
        el('li', {}, 'They start their own page from it and choose what to keep.'),
        el('li', {}, 'You mark this page moved. Anyone who opens it then finds a link to theirs.'))),
      offerCandidate ? [
        el('p', { id: 'handover-confirm', tabindex: '-1' }, 'Offer this page to ',
          offerCandidate.actor
            ? el('span', { className: 'handover-person' }, accountAvatar(offerCandidate.actor), el('strong', { dir: 'auto' }, offerCandidate.name))
            : el('strong', {}, offerCandidate.name),
          offerCandidate.handle !== offerCandidate.name ? ` (${offerCandidate.handle})` : '', '?'),
        el('p', {}, buttonLink(offerCandidate.url, ['View profile', srOnly(' (opens in a new tab)')], { kind: 'quiet', size: 'sm', ...NEW_TAB })),
        el('p', { className: 'hint' }, 'Offers are public. You can withdraw until it moves.'),
        actions(button('Offer this page', makeOffer), button('Cancel', () => { offerCandidate = null; draw(); main.querySelector('#handover-account')?.focus(); }, true)),
      ] : lookup);
  }

  // A moved page's theory versions and funding entries no longer show anywhere.
  // The holder can still remove them here.
  function leftBehindSection() {
    const { theories, funding } = leftBehind;
    if (!theories.length && !funding.length) return null;
    const row = (label, onRemove) => el('li', {}, label, ' ',
      quietButton(['Remove', srOnly(` ${label}`)], onRemove));
    return el('section', { className: 'editor-section left-behind', id: 'left-behind' },
      el('h2', { tabindex: '-1' }, 'Left in your account'),
      el('p', { className: 'hint' }, 'Hidden everywhere. You can remove them.'),
      el('ul', { className: 'plain-links' },
        theories.map((entry) => row(`${isWheel(entry.record) ? 'Flywheel' : 'Theory of change'}: ${entry.record.title}`, () => removeLeftBehind('theories', entry))),
        funding.map((entry) => row(`Funding: ${entry.record.funder.name}${entry.record.year ? `, ${entry.record.year}` : ''}`,
          () => removeLeftBehind('funding', entry)))));
  }

  function removeLeftBehind(kind, entry) {
    return run('Removing it from your account…', async () => {
      await (kind === 'theories' ? api.deleteTheory : api.deleteFunding)(signedIn, entry.key, entry.cid);
      if (!ownsRoute()) return;
      leftBehind = { ...leftBehind, [kind]: leftBehind[kind].filter(({ key: other }) => other !== entry.key) };
      moved = { ...moved, removed: 0, failed: 0 };
      setStatus('Removed from your account.');
    }, { focus: '#left-behind h2, h1' });
  }

  function withdrawConfirm() {
    return [
      el('p', { id: 'withdraw-warning', className: 'handover-warning', tabindex: '-1' },
        `${offer.name} has already published a page from this one. If you withdraw, their page stays, but this page won’t link to it.`),
      actions(button('Withdraw offer', withdrawOffer), button('Keep the offer', () => {
        collect();
        confirmWithdraw = false;
        draw();
        main.querySelector('#handover > .withdraw-offer')?.focus();
      }, true)),
    ];
  }

  // How many funding drafts wait: in the Funding tab once the project exists,
  // otherwise with the new project's draft.
  function waitingFunding() {
    if (loaded) return fundingEditor?.waiting() ?? 0;
    return offered ? 0 : stagedFunding.length;
  }

  // What a draft brought in and where each part is reviewed. Buttons, not
  // hash links, so the page doesn't navigate and drop the draft.
  function importResult() {
    const theory = (stagedTheory || stagedFlywheel) && !(offered && !loaded);
    const funding = waitingFunding();
    if (!importedDetails && !theory && !funding) return importNote ? el('div', { className: 'project-import-result', tabindex: '-1' }, notice(importNote)) : null;
    const goTo = (id, selector, part) => quietButton(['Review', srOnly(` ${part}`)], () => {
      selectTab(id);
      const target = main.querySelector(selector);
      target?.scrollIntoView({ block: 'start' });
      target?.focus({ preventScroll: true });
    });
    const row = (part, state, ...steps) => el('li', {}, el('strong', {}, part), ' ', badge(state), ' ', buttonGroup(...steps));
    return el('section', { className: 'project-import-result', tabindex: '-1', 'aria-labelledby': 'import-result-title' },
      el('h3', { id: 'import-result-title' }, 'What your draft brought'),
      importNote && notice(importNote),
      el('ul', { className: 'import-parts' },
        importedDetails && row('Project details', 'Updated', goTo('details', '#name', 'project details'),
          quietButton(['Discard', srOnly(' the draft details')], () => { collect(); discardDetails(); })),
        theory && THEORY_SLOTS.filter(stagedIn).map((slot) => (isWheel(stagedIn(slot))
          ? row('Flywheel', 'Waiting', goTo('theory', `#${slot}-waiting`, 'flywheel'))
          : row('Theory of change', 'Waiting', goTo('theory', `#${slot}-waiting`, 'theory of change')))),
        funding > 0 && row(funding === 1 ? '1 funding entry' : `${funding} funding entries`, 'Waiting', goTo('funding', '#funding', 'funding'))));
  }

  function preview() {
    const { project, holder, contributors } = candidate;
    // What the public page shows: the newest theory of change, then the newest flywheel.
    const theories = loaded ? projectTheories(loaded.theories, loaded.uri, project) : [];
    const shown = ['impact', 'flywheel'].map((kind) => theories.find(({ record }) => theoryKind(record) === kind)?.record).filter(Boolean);
    const backToEditing = () => {
      candidate = null;
      draw();
      main.querySelector('h1')?.focus();
    };
    return [
      el('div', { className: 'review-note project-preview-intro' },
        el('p', {}, badge('Preview')),
        stillWaiting() && el('p', {}, 'Details only. Other drafts publish from their tabs.'),
        candidate.hidden > 0 && el('p', {}, `This hides ${candidate.hidden === 1 ? '1 theory version' : `${candidate.hidden} theory versions`}.`),
        offered && !loaded && el('p', {}, `It starts from ${offered.record.name} by ${offered.holderName}. After you publish, they mark that page moved.`)),
      el('article', { className: 'project-preview' }, el('h2', { className: 'preview-project-name' }, project.name),
        holder && unclaimedNotice(project, holder, shown.length > 0, key ? projectPath(did, key) : ''),
        projectDetails(project, holder), contributors,
        shown.map((record) => theorySection(record, holder, { projectName: project.name }))),
      publicationConfirmation(key ? 'Publish changes' : 'Publish project', publish, backToEditing),
    ];
  }

  function theoryPreview() {
    const { theory, holder } = theoryCandidate;
    const backToEditing = () => {
      theoryCandidate = null;
      draw();
      main.querySelector('h1')?.focus();
    };
    return [
      el('div', { className: 'review-note project-preview-intro' },
        el('p', {}, badge('Preview'), theoryKind(theory) === 'flywheel' && [' ', badge('Flywheel')])),
      el('article', { className: 'project-preview' }, el('h2', { className: 'preview-project-name' }, loaded.record.name),
        holder && unclaimedNotice(loaded.record, holder, true, key ? projectPath(did, key) : ''),
        theorySection(theory, holder, { projectName: loaded.record.name })),
      publicationConfirmation(isWheel(theory) ? 'Publish flywheel' : 'Publish theory of change', publishTheory, backToEditing),
    ];
  }

  // The theory tab: a waiting draft first, then the published versions.
  function theoryPanel() {
    const unclaimed = (loaded?.record ?? fields).unclaimed === true;
    // A theory that doesn't fit the page as it stands says so here, before review.
    const waiting = THEORY_SLOTS.map((slot) => {
      const theory = stagedIn(slot);
      if (!theory) return null;
      let mismatch = '';
      try { checkTheoryForProject(theory, loaded?.record ?? fields); } catch (error) { mismatch = error.message; }
      return el('div', { className: 'theory-waiting', id: `${slot}-waiting`, tabindex: '-1' },
        el('p', {}, el('strong', {}, 'Waiting: '), `${theory.title}, from your draft`),
        mismatch && el('p', { className: 'hint' }, mismatch),
        loaded ? actions(button('Review and publish', () => reviewTheory(slot)), button('Discard', () => discardTheory(slot), true))
          : [el('p', { className: 'hint' }, 'Publish the details first.'),
            actions(button('Discard', () => discardTheory(slot), true))]);
    });
    return [waiting, loaded ? versionList()
      : !stagedTheory && !stagedFlywheel && el('p', {}, unclaimed ? 'No reconstruction has been published.' : 'No stated theory of change has been published.')];
  }

  // A new project's funding drafts wait here until the project exists.
  function fundingWaiting() {
    return el('section', { className: 'editor-section funding-editor', id: 'funding', tabindex: '-1' },
      el('h2', {}, 'Funding'),
      stagedFunding.length && !offered ? [
        el('h3', {}, `Waiting from your draft (${stagedFunding.length})`),
        el('ul', { className: 'plain-links funding-list funding-drafts' }, stagedFunding.map((draft, index) => draftRow(draft,
          el('div', { className: 'funding-entry-actions' }, quietButton(['Discard', srOnly(` ${draft.funder?.name || 'funding entry'}`)], () => {
            collect();
            stagedFunding = stagedFunding.filter((_, i) => i !== index);
            keepDraft();
            setStatus();
            tabNotice = { tab: 'funding', text: 'Draft entry discarded.' };
            draw();
            main.querySelector('.tab-notice .notice')?.focus();
          }))))),
        el('p', { className: 'hint' }, 'Publish the project details first. Your funding entries wait here until then.'),
      ] : el('p', {}, 'No funding yet.'));
  }

  function tabMarks() {
    const funding = waitingFunding();
    return {
      details: importedDetails ? 'from your draft' : '',
      theory: stagedTheory && stagedFlywheel ? '2 drafts' : stagedTheory || stagedFlywheel ? '1 draft' : '',
      funding: funding ? `${funding} ${funding === 1 ? 'draft' : 'drafts'}` : '',
    };
  }

  function updateMarks() {
    const marks = tabMarks();
    for (const [id] of TABS) {
      const mark = main.querySelector(`#tab-${id} .tab-mark`);
      if (mark) mark.textContent = marks[id] ? ` · ${marks[id]}` : '';
    }
    const result = main.querySelector('.project-import-result');
    const next = importResult();
    if (result && next) result.replaceWith(next);
    else if (result) result.remove();
  }

  // Switching tabs keeps every panel's state: nothing is redrawn.
  function selectTab(id, focus = false) {
    tab = id;
    for (const button of main.querySelectorAll('[role="tab"]')) {
      const selected = button.dataset.tab === id;
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected ? 0 : -1;
      if (selected && focus) button.focus();
    }
    for (const panel of main.querySelectorAll('[role="tabpanel"]')) panel.hidden = panel.dataset.tab !== id;
  }

  function tabbed(panels) {
    const ids = TABS.filter(([id]) => panels[id]);
    if (!ids.some(([id]) => id === tab)) tab = 'details';
    const marks = tabMarks();
    const move = (event, index) => {
      const last = ids.length - 1;
      const next = { ArrowRight: index === last ? 0 : index + 1, ArrowLeft: index === 0 ? last : index - 1, Home: 0, End: last }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      selectTab(ids[next][0], true);
    };
    return [
      el('div', { className: 'editor-tabs', role: 'tablist', 'aria-label': 'Parts of this project' },
        ids.map(([id, label], index) => el('button', {
          type: 'button', role: 'tab', id: `tab-${id}`, 'data-tab': id, 'aria-controls': `panel-${id}`,
          'aria-selected': String(id === tab), tabindex: id === tab ? '0' : '-1',
          onClick: () => selectTab(id), onKeydown: (event) => move(event, index),
        }, el('span', { className: 'tab-label' }, label), el('span', { className: 'tab-mark' }, marks[id] ? ` · ${marks[id]}` : '')))),
      ids.map(([id]) => el('section', {
        className: 'editor-tab', role: 'tabpanel', id: `panel-${id}`, 'data-tab': id, 'aria-labelledby': `tab-${id}`, hidden: id !== tab,
      }, tabNotice?.tab === id && el('div', { className: 'tab-notice' }, notice(tabNotice.text)), panels[id])),
    ];
  }

  function draw() {
    drawView();
    if (needsApproval && ownsRoute()) {
      for (const control of main.querySelectorAll('button:not([data-approval]), input, textarea, select')) control.disabled = true;
    }
  }

  function drawView() {
    if (!ownsRoute()) return;
    form = null;
    statusSlot = el('div', { className: 'editor-status project-editor-status', 'aria-live': 'polite' });
    const title = removed ? 'Project removed' : moved ? 'Page moved' : pendingTheory ? 'Finish publishing'
      : candidate ? 'Preview your project' : theoryCandidate ? (isWheel(theoryCandidate.theory) ? 'Preview your flywheel' : 'Preview your theory of change') : key ? 'Edit project' : 'New project';
    main.replaceChildren(heading(title, signOut), statusSlot);
    showStatus();
    // Signing in again: the drafts stay in view, and only that button works.
    if (needsApproval) {
      const signIn = button('Sign in again', loginAgain);
      signIn.dataset.approval = '';
      main.append(el('div', { className: 'editor-approval' }, el('p', {}, draftKept && (importedDetails || stagedTheory || stagedFlywheel) ? 'Your draft is kept on this device while you sign in again.'
        : 'Signing in again closes the draft in this tab.'), actions(signIn)));
    }
    if (mustReload) {
      main.append(actions(button('Try again', reload)));
      return;
    }
    if (moved) {
      const { removed = 0, failed = 0 } = moved;
      main.append(el('p', { className: 'lede' }, 'This page now links to ', link(projectPath(moved.did, moved.key), moved.name),
        `, ${moved.holderName}’s page.`),
      removed > 0 && el('p', {}, failed ? `${removed} of ${removed + failed} were removed from your account. Remove the rest below.`
        : 'What it left in your account was removed.'),
      leftBehindSection(),
      actions(link(PROJECTS_PATH, 'Back to your projects')));
      return;
    }
    if (offered?.started) {
      main.append(offeredPanel(), actions(link(PROJECTS_PATH, 'Back to your projects')));
      return;
    }
    const publicLink = loaded && !removed && link(projectPath(did, key), 'Open public project');
    if (removed) {
      if (remainingDeletions.length) {
        main.append(el('ul', { className: 'plain-links' }, remainingDeletions.map(({ record }) => el('li', {}, record.title))),
          button('Retry remaining theory deletions', () => run('Checking the remaining versions…', removeSelectedVersions)));
      }
      main.append(actions(link(PROJECTS_PATH, 'Back to your projects')));
      return;
    }
    if (pendingTheory) {
      const wheel = isWheel(pendingTheory.record);
      main.append(el('p', {}, `${wheel ? 'Flywheel' : 'Theory'} to publish: ${pendingTheory.record.title}`),
        actions(button(wheel ? 'Retry flywheel only' : 'Retry theory only', retryTheory), publicLink,
          button(wheel ? 'Discard the pending flywheel' : 'Discard the pending theory', finishWithoutTheory, true)));
      return;
    }
    if (candidate) {
      main.append(...preview());
      return;
    }
    if (theoryCandidate) {
      main.append(...theoryPreview());
      return;
    }
    form = projectForm(fields, {
      api, suggestedContributors,
      suggestions, onSubmit: review, changeRows, reportError,
      onInput: (event) => {
        setDirty(true);
        // Changes to imported details are kept with the draft.
        if (importedDetails) {
          collect();
          keepDraft();
        }
        // Whether the new holder runs the project changes the theory choices.
        if (offered && !loaded && event.target.name === 'unclaimed') {
          collect();
          for (const slot of THEORY_SLOTS) {
            if (choices[slot] !== 'leave') choices[slot] = defaultTheoryChoice(slot);
            applyTheoryChoice(slot);
          }
          draw();
          main.querySelector('[name="unclaimed"]')?.focus();
        }
      },
      handover: !!(offered && !loaded),
    });
    main.append(
      el('ul', { className: 'plain-links editor-links' }, el('li', {}, link(PROJECTS_PATH, 'Back to your projects')),
        publicLink && el('li', {}, publicLink)),
      el('div', { className: 'editor-body project-editor-body' },
        offered && !loaded && offeredPanel(), loaded?.origin && originNote(),
        addMode && loaded && !stagedTheory && !stagedFlywheel && theoryGuide(addMode, loaded),
        el('div', { className: 'project-import' }, draftImport({
          pasted, open: importOpen, onImport: importDraft, error: importError,
          onToggle: (event) => { if (event.target.isConnected) importOpen = event.target.open; },
          onPasteChange: (value) => { pasted = value; setDirty(true); },
          onSourceChange: () => { importError = null; },
        }), importResult()),
        tabbed({
          details: form,
          theory: theoryPanel(),
          funding: loaded ? fundingPanel() : fundingWaiting(),
          handover: loaded && [handoverSection(), removalSection()],
        })),
      el('footer', { className: 'editor-account' },
        el('p', {}, 'Public once published.'), accountLine));
    const panel = !offeredFocused && main.querySelector('#offered');
    if (panel) {
      offeredFocused = true;
      panel.focus();
    }
    const guide = !guideFocused && main.querySelector('#add-theory');
    if (guide) {
      guideFocused = true;
      guide.focus();
    }
  }

  function finishWithoutTheory() {
    setStaged(pendingTheory.slot, null);
    pendingTheory = null;
    theoryCandidate = null;
    keepDraft();
    setDirty(importedDetails || !!(stagedTheory || stagedFlywheel));
    setStatus('Pending theory discarded.');
    draw();
  }

  // Bring back draft parts kept on this device for this project.
  const kept = !offered && readProjectDraft(projectDraftKey(did, key));
  if (kept) {
    if (kept.fields) {
      fields = keptFields(fields, kept.fields);
      draftReadings = Array.isArray(kept.readings) ? kept.readings : null;
      importedDetails = true;
    }
    if (kept.theory && typeof kept.theory === 'object') stagedTheory = kept.theory;
    if (kept.flywheel && typeof kept.flywheel === 'object') stagedFlywheel = kept.flywheel;
    if (!loaded && Array.isArray(kept.funding)) stagedFunding = kept.funding.filter((entry) => entry && typeof entry === 'object');
    if (importedDetails || stagedTheory || stagedFlywheel || stagedFunding.length) setDirty(true);
  }
  if (offered && !offered.started) {
    for (const slot of THEORY_SLOTS) {
      choices[slot] = defaultTheoryChoice(slot);
      applyTheoryChoice(slot);
    }
    stagedFunding = [...offered.funding];
    importOpen = false;
    setDirty(true);
  }
  if (loaded?.record.movedTo) {
    const ref = recordRef(loaded.record.movedTo, PROJECT);
    const newDid = await api.resolveDid(ref.actor).catch(() => ref.actor);
    const [next, holder, funding] = await Promise.all([
      api.readProject(newDid, ref.key).catch(() => null), projectPageHolder(api, newDid), api.listFunding(did).catch(() => []),
    ]);
    if (!ownsRoute()) return;
    const kept = new Set((next?.record.readings || []).map(({ uri }) => uri));
    moved = { did: newDid, key: ref.key, name: next?.record.name || loaded.record.name, holderName: holder.name };
    leftBehind = {
      theories: versionsFor().filter((entry) => !kept.has(`at://${did}/${THEORY}/${entry.key}`)),
      funding: fundingForProject(funding, loaded.uri),
    };
  }
  if (loaded?.record.offeredTo) {
    try { await refreshOffer(); } catch { offer = { did: loaded.record.offeredTo, name: loaded.record.offeredTo, checked: false, started: null }; }
    if (!ownsRoute()) return;
  }
  draw();
  if (contributorToAdd) {
    // Only someone who says they worked on this page is added, and only on the
    // Details tab, where the list is in view: a link can't slip in any other
    // account (itfti-server#103). Named as the index names them until their
    // account's own details load.
    const person = !loaded?.record.movedTo && tab === 'details' && form?.isConnected
      ? (await suggestedContributors).find((entry) => entry.did === contributorToAdd) : null;
    if (!ownsRoute()) return;
    if (person) main.querySelector('.contributor-picker')?.addContributor(contributorToAdd, person);
    contributorToAdd = null;
    // Used once: a reload doesn't add them again after they were removed.
    dropQuery?.();
  }
  // Your projects links straight to a page's handover step, in its tab.
  if (key && window.location.hash === '#contributors') main.querySelector('#contributors')?.focus();
  else if (window.location.hash === '#handover') main.querySelector('#handover h2')?.focus();
  else if (key && window.location.hash === '#funding') main.querySelector('#funding')?.focus();
  else if (key && window.location.hash === '#details') main.querySelector('#name')?.focus();
  else if (key && window.location.hash === '#reports') main.querySelector('#reports')?.focus();
  else if (key && window.location.hash === '#support') main.querySelector('#supportProfile')?.focus();
}
