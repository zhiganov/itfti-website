import { newProjectKey } from './api.js';
import { el, field, link, notice } from './dom.js';
import { ITF_INSTALL_URL } from './config.js';
import { DRAFT_MAX_BYTES } from './draft.js';
import { recordsEqual } from './profile.js';
import { parseProjectDraft } from './project-draft.js';
import { allowsTheoryView, PROJECT, THEORY, projectPageHolder, projectPath, recordRef, validateProjectRecord } from './projects.js';
import { contributorSection, projectDetails, projectTheories, theorySection, unclaimedNotice } from './project-view.js';
import { collectProjectFields, fieldsFromProject, makeProjectRecord, projectForm } from './project-form.js';
import { createFundingEditor } from './funding-editor.js';

export const PROJECTS_PATH = '/projects/edit';
export const projectEditorPath = (key) => `${PROJECTS_PATH}/${key ? encodeURIComponent(key) : 'new'}`;

const button = (label, onClick, secondary = false) => el('button', {
  type: 'button', className: secondary ? 'button secondary' : 'button', onClick,
}, label);
const actions = (...children) => el('div', { className: 'actions' }, children);
const heading = (title, signOut) => el('div', { className: 'heading-row' },
  el('h1', { tabindex: '-1' }, title),
  el('button', { type: 'button', className: 'text-button', onClick: signOut }, 'Sign out'));

export async function listEditableProjects(main, { api, signedIn, ownsRoute, reload, signOut }) {
  main.replaceChildren(heading('Your projects', signOut), notice('Loading projects from your account…'));
  try {
    const projects = (await api.listProjects(signedIn.sub)).filter(({ record }) => !record.movedTo);
    if (!ownsRoute()) return;
    main.replaceChildren(heading('Your projects', signOut),
      el('p', { className: 'lede' }, 'Create a public project in your account, or edit one you already published.'),
      actions(link(projectEditorPath(), 'New project', { className: 'button' })),
      el('section', { className: 'work-section' }, el('h2', {}, 'Published projects'),
        projects.length ? el('ul', { className: 'plain-links' }, projects.map(({ key, record }) =>
          el('li', {}, link(projectEditorPath(key), record.name))))
          : el('p', {}, 'You haven’t published a project yet.')));
  } catch {
    if (ownsRoute()) main.replaceChildren(heading('Your projects', signOut),
      notice('Your projects could not be loaded.', true), button('Reload from account', reload));
  }
}

async function loadProject(api, did, key) {
  const entry = await api.readProject(did, key);
  if (!entry) throw new Error('No published project at this address.');
  const record = validateProjectRecord(PROJECT, entry.record);
  if (record.movedTo) throw new Error('This project moved. Edit it from the account that holds its new record.');
  const uri = `at://${did}/${PROJECT}/${key}`;
  return { ...entry, record, uri, theories: await api.listTheories(did) };
}

function projectChanged(previous, candidate) {
  if (!previous) return true;
  const { updatedAt: previousUpdate, ...before } = previous;
  const { updatedAt: candidateUpdate, ...after } = candidate;
  return !recordsEqual(before, after);
}

const NEW_TAB = { target: '_blank', rel: 'noopener noreferrer' };
const ADD_MODES = new Set(['theory', 'reading']);

// The app publishes theories but doesn't write them: ItF drafts one with the
// person, and this panel says how to get from here to an importable draft.
function theoryGuide(mode, project) {
  const reading = mode === 'reading';
  const ask = reading
    ? `Prepare an app.itfti.org project draft with an inferred theory of change for the unclaimed project ${project.record.name}, projectUri ${project.uri}.`
    : `Prepare an app.itfti.org project draft with our stated theory of change for ${project.record.name}, projectUri ${project.uri}.`;
  return el('section', { className: 'theory-guide', id: 'add-theory', tabindex: '-1', 'aria-labelledby': 'add-theory-title' },
    el('h2', { id: 'add-theory-title' }, reading ? 'Add an outside reading' : 'Add a theory of change'),
    el('p', {}, 'You write it with ItF in your AI agent, then import it here. This app has no theory editor.'),
    el('ol', {},
      el('li', {}, link(`${ITF_INSTALL_URL}#install`, 'Install ItF', NEW_TAB), ' in Claude, Codex or another agent.'),
      el('li', {}, 'Ask it:', el('p', { className: 'theory-guide-ask' }, ask)),
      el('li', {}, 'Paste the JSON it gives you into the box below, or choose the file. You review the theory before anything is published.')));
}

function draftImport({ pasted, open, onToggle, onImport, onPasteChange }) {
  const file = field('Choose a project draft', 'project-draft-file', '', {
    type: 'file', accept: '.json,application/json',
  });
  const form = el('form', { onSubmit: (event) => {
    event.preventDefault();
    onImport(new FormData(form).get('project-draft-json'), file.querySelector('input').files[0]);
  } },
  el('p', {}, 'Paste JSON or choose a file from ItF. Import changes this tab only.'),
  el('p', { className: 'hint' }, 'ItF prepares drafts in your AI agent. A draft can hold project details, a theory of change and funding. ',
    link(`${ITF_INSTALL_URL}#install`, 'Get ItF (opens in a new tab)', NEW_TAB), '.'),
  field('Project draft JSON', 'project-draft-json', pasted, {
    multiline: true, rows: '4', spellcheck: 'false', onInput: (event) => onPasteChange(event.target.value),
  }),
  file,
  el('button', { type: 'submit', className: 'button secondary' }, 'Import draft'));
  return el('details', { className: 'draft-import project-draft-import', open, onToggle },
    el('summary', {}, el('h2', {}, 'Import a project draft')), form);
}

function theoryRecord(draft, { uri, cid }) {
  return validateProjectRecord(THEORY, {
    ...draft, $type: THEORY, project: { uri, cid }, createdAt: new Date().toISOString(),
  });
}

function checkTheoryForProject(theory, project) {
  if (theory && !allowsTheoryView(theory.view, project)) {
    throw new Error(theory.view === 'inferred'
      ? 'Use a stated theory of change on your project page. This draft contains an inferred reading.'
      : 'This draft uses an unsupported theory of change view.');
  }
}

export async function editProject(main, context, key) {
  const { api, signedIn, ownsRoute, loginAgain, reload, replaceEditorKey, setWorking, signOut } = context;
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
  if (key) {
    main.replaceChildren(heading('Edit project', signOut), notice('Loading this project and its theory versions…'));
    try {
      loaded = await loadProject(api, did, key);
    } catch (error) {
      if (ownsRoute()) main.replaceChildren(heading('Edit project', signOut),
        notice(error.message, true), actions(button('Reload from account', reload), link(PROJECTS_PATH, 'Back to your projects')));
      return;
    }
    if (!ownsRoute()) return;
  }

  let fields = fieldsFromProject(loaded?.record);
  const suggestions = api.listAreas().catch(() => []);
  let stagedTheory = null;
  let candidate = null;
  let pendingTheory = null;
  let removal = null;
  let removed = false;
  let remainingDeletions = [];
  let working = false;
  let mustReload = false;
  let needsApproval = false;
  let statusText = '';
  let statusError = false;
  let statusSlot;
  let pasted = '';
  let importOpen = true;
  const addParam = new URLSearchParams(window.location.search).get('add');
  const addMode = key && ADD_MODES.has(addParam) ? addParam : null;
  let guideFocused = false;
  let form;
  let fundingEditor = null;
  let stagedFunding = [];
  let importedFunding = 0;

  // Funding entries need the project's address, so they wait until it exists.
  function fundingPanel() {
    if (!loaded) return null;
    if (!fundingEditor) {
      fundingEditor = createFundingEditor({
        api, signedIn, project: () => loaded, ownsRoute, loginAgain, setDirty: setFundingDirty,
        publicUrl: () => projectPath(did, key),
      });
      if (stagedFunding.length) fundingEditor.stage(stagedFunding);
      stagedFunding = [];
    }
    return fundingEditor.element;
  }

  function collect() {
    if (form) fields = collectProjectFields(form, fields);
  }

  function versionsFor(project = loaded?.record) {
    return loaded ? projectTheories(loaded.theories, loaded.uri, project) : [];
  }

  function setStatus(text = '', error = false) {
    statusText = text;
    statusError = error;
  }

  function showStatus() {
    statusSlot.replaceChildren(...(statusText ? [notice(statusText, statusError)] : []));
    if (statusError) statusSlot.firstElementChild?.focus();
  }

  function fail(error) {
    mustReload = Boolean(error.mustReload);
    needsApproval = error.code === 'ProjectPermissionRequired';
    setStatus(error.message || 'The change could not be completed.', true);
  }

  async function run(progress, work, { redraw = true, focus = '' } = {}) {
    if (working || !ownsRoute()) return;
    working = true;
    setWorking(true);
    setStatus(progress);
    showStatus();
    const disabled = [...main.querySelectorAll('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled)')];
    for (const control of disabled) control.disabled = true;
    try {
      await work();
    } catch (error) {
      if (ownsRoute()) fail(error);
    } finally {
      working = false;
      setWorking(false);
      if (ownsRoute()) {
        if (redraw || mustReload || !statusError) draw();
        else {
          for (const control of disabled) control.disabled = false;
          showStatus();
        }
        if (focus && !statusError) main.querySelector(focus)?.focus();
      }
    }
  }

  async function importDraft(text, file) {
    if (pendingTheory || removed) return;
    collect();
    pasted = text;
    await run('Checking the draft…', async () => {
      if (file && text.trim()) throw new Error('Paste a draft or choose a file. Use one at a time.');
      if (file?.size > DRAFT_MAX_BYTES) throw new Error(`The draft exceeds ${DRAFT_MAX_BYTES.toLocaleString('en')} bytes.`);
      const draft = parseProjectDraft(file ? await file.text() : text);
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
        key = targetKey;
        fields = targetFields;
        stagedTheory = null;
        fundingEditor = null;
        stagedFunding = [];
        replaceEditorKey(key);
      }
      importedFunding = draft.funding?.length ?? 0;
      if (draft.funding) {
        if (loaded) fundingPanel();
        if (fundingEditor) fundingEditor.stage(structuredClone(draft.funding));
        else stagedFunding.push(...structuredClone(draft.funding));
      }
      if (draft.project) {
        const incoming = fieldsFromProject(draft.project);
        for (const name of Object.keys(draft.project)) fields[name] = incoming[name];
      }
      if (draft.theoryOfChange) stagedTheory = draft.theoryOfChange;
      candidate = null;
      removal = null;
      pasted = '';
      importOpen = false;
      setDirty(true);
      setStatus('Draft imported into this tab. Review it before publishing.');
    }, { redraw: false, focus: '.project-import-result, #name' });
  }

  async function review(event) {
    event.preventDefault();
    collect();
    await run('Checking the project…', async () => {
      checkTheoryForProject(stagedTheory, fields);
      const unchanged = loaded && recordsEqual(fields, fieldsFromProject(loaded.record));
      const project = unchanged ? loaded.record : await makeProjectRecord(fields, loaded?.record, api.resolveDid);
      if (!ownsRoute()) return;
      const writeProject = projectChanged(loaded?.record, project);
      if (!writeProject && !stagedTheory) throw new Error('Make a change or import a theory before publishing.');
      const [contributors, holder] = await Promise.all([
        project.contributors?.length ? contributorSection(api, project.contributors, project.unclaimed) : null,
        project.unclaimed && projectPageHolder(api, did),
      ]);
      if (!ownsRoute()) return;
      candidate = { project, writeProject, theory: stagedTheory, contributors, holder };
      removal = null;
      setDirty(true);
      setStatus();
    }, { redraw: false, focus: 'h1' });
  }

  async function verifyProjectVersion() {
    const latest = await api.readProject(did, key);
    if (latest?.cid !== loaded.cid) {
      throw Object.assign(new Error('The project changed in your account. Reload it before publishing a theory.'), { mustReload: true });
    }
  }

  async function savePendingTheory({ retry = false } = {}) {
    const { key: theoryKey, record } = pendingTheory;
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
        const projectState = candidate?.writeProject
          ? (confirmed === null ? 'The project was published without its theory.' : 'The project was published. The theory write could not be confirmed.')
          : 'The new theory could not be confirmed.';
        needsApproval = error.code === 'ProjectPermissionRequired';
        const problem = needsApproval ? error.message : 'Retry checks for this version before writing it again.';
        setStatus(`${projectState}\n${problem}`, true);
        return;
      }
    }
    if (!ownsRoute()) return;
    loaded.theories.push({ key: theoryKey, record, cid: result.cid });
    pendingTheory = null;
    stagedTheory = null;
  }

  async function publish() {
    if (!candidate || pendingTheory) return;
    await run('Publishing the approved content…', async () => {
      if (candidate.writeProject) {
        const projectKey = key || newProjectKey();
        const saved = key
          ? await api.updateProject(signedIn, key, candidate.project, loaded.cid)
          : await api.createProject(signedIn, candidate.project, projectKey);
        if (!ownsRoute()) return;
        loaded = { ...saved, record: candidate.project, theories: loaded?.theories || [] };
        if (!key) {
          key = projectKey;
          replaceEditorKey(key);
        }
      } else await verifyProjectVersion();
      if (!ownsRoute()) return;
      if (candidate.theory) {
        pendingTheory = { key: newProjectKey(), record: theoryRecord(candidate.theory, loaded) };
        await savePendingTheory();
      }
      if (!pendingTheory && ownsRoute()) finishPublish();
    });
  }

  function finishPublish() {
    candidate = null;
    stagedTheory = null;
    fields = fieldsFromProject(loaded.record);
    setDirty(false);
    setStatus('Published to your account.');
  }

  function retryTheory() {
    return run('Checking and publishing only the theory…', async () => {
      await savePendingTheory({ retry: true });
      if (!pendingTheory && ownsRoute()) finishPublish();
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
    if (index === undefined) fields[kind].push(kind === 'links' ? { label: '', url: '' } : { provenance: 'self-report', state: 'current' });
    else fields[kind].splice(index, 1);
    setDirty(true);
    draw();
    if (index === undefined) main.querySelector(`#${kind}-${fields[kind].length - 1}-${kind === 'links' ? 'label' : 'title'}`)?.focus();
  }

  function changeRemoval(value) {
    collect();
    removal = value;
    draw();
  }

  function versionList() {
    const unclaimed = loaded.record.unclaimed === true;
    const versions = versionsFor();
    return el('section', { className: 'editor-section' },
      el('h2', {}, unclaimed ? 'Outside reading versions' : 'Theory of change versions'),
      versions.length ? el('ul', { className: 'plain-links project-versions' }, versions.map((entry) =>
        el('li', {},
          link(projectPath(did, key, entry.key), entry.record.title),
          el('time', { datetime: entry.record.createdAt, className: 'hint' },
            new Date(entry.record.createdAt).toLocaleDateString(undefined, { dateStyle: 'long', timeZone: 'UTC' })),
          removal === entry ? el('div', {},
            el('p', {}, 'Delete this version from your account?'),
            actions(button('Delete this version', () => removeVersion(entry)), button('Keep this version', () => changeRemoval(null), true)))
            : el('button', { className: 'text-button', onClick: () => changeRemoval(entry) }, 'Remove version'))))
        : el('p', {}, unclaimed ? 'No outside reading has been published.' : 'No stated theory of change has been published.'));
  }

  function removalSection() {
    const checkbox = el('input', { type: 'checkbox' });
    const kind = loaded.record.unclaimed === true ? 'outside readings' : 'stated theories';
    const versions = versionsFor();
    return el('section', { className: 'unpublish-section' }, el('h2', {}, 'Remove this project'),
      removal !== 'project' ? el('button', { className: 'text-button', onClick: () => changeRemoval('project') }, 'Remove project') : [
        el('p', {}, `Delete “${loaded.record.name}” from your account. Readings in other people’s accounts stay theirs. Funding entries stay in your account until you remove them under Funding.`),
        versions.length > 0 ? [
          el('label', { className: 'checkbox-label' }, checkbox, `Also delete the ${kind} for this project`),
          el('ul', { className: 'plain-links' }, versions.map(({ record }) => el('li', {}, record.title))),
        ] : el('p', {}, loaded.record.unclaimed ? 'There are no outside readings to delete.' : 'There are no stated theory versions to delete.'),
        actions(button('Delete this project', () => removeProject(checkbox.checked)),
          button('Keep this project', () => changeRemoval(null), true)),
      ]);
  }

  function preview() {
    const { project, holder, contributors } = candidate;
    const theory = candidate.theory || versionsFor(project)[0]?.record;
    const backToEditing = () => {
      candidate = null;
      draw();
      main.querySelector('h1')?.focus();
    };
    const approve = el('input', { type: 'checkbox', onChange: (event) => {
      publishButton.disabled = !event.target.checked;
    } });
    const publishButton = button(key ? 'Publish changes' : 'Publish project', publish);
    publishButton.disabled = true;
    return [
      el('div', { className: 'review-note project-preview-intro' },
        el('p', {}, 'This is a preview. Publishing will save the approved content as public records in your account.'),
        el('button', { className: 'text-button', onClick: backToEditing }, 'Back to editing')),
      el('article', { className: 'project-preview' }, el('h2', { className: 'preview-project-name' }, project.name),
        holder && unclaimedNotice(project, holder, !!theory),
        projectDetails(project), contributors, theorySection(theory, holder)),
      el('section', { className: 'publication-confirmation' }, el('h2', {}, 'Ready to make this public?'),
        el('p', {}, 'Other services may keep copies of public records.'),
        el('label', { className: 'checkbox-label' }, approve, 'I approve this content for anyone to read.'),
        actions(publishButton, button('Back to editing', backToEditing, true))),
    ];
  }

  function draw() {
    if (!ownsRoute()) return;
    form = null;
    statusSlot = el('div', { className: 'editor-status project-editor-status', 'aria-live': 'polite' });
    const title = removed ? 'Project removed' : pendingTheory ? 'Finish publishing'
      : candidate ? 'Preview your project' : key ? 'Edit project' : 'New project';
    main.replaceChildren(heading(title, signOut), statusSlot);
    showStatus();
    if (needsApproval) {
      main.append(el('p', {}, 'Signing in again closes the draft in this tab.'), actions(button('Sign in again', loginAgain)));
      return;
    }
    if (mustReload) {
      main.append(actions(button('Reload from account', reload)));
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
      main.append(el('p', {}, `Theory to publish: ${pendingTheory.record.title}`),
        actions(button('Retry theory only', retryTheory), publicLink,
          button('Discard the pending theory', finishWithoutTheory, true)));
      return;
    }
    if (candidate) {
      main.append(...preview());
      return;
    }
    form = projectForm(fields, {
      suggestions, onInput: () => setDirty(true), onSubmit: review, changeRows, hasTheory: !!stagedTheory,
    });
    main.append(el('div', { className: 'editor-layout project-editor-layout' },
      el('aside', { className: 'editor-context' },
        el('h2', {}, loaded?.record.name || 'Your account'),
        el('p', {}, 'Your account holds the project. Anyone can read it after you publish.'),
        el('p', { className: 'account-did' }, did),
        el('ul', { className: 'plain-links' }, el('li', {}, link(PROJECTS_PATH, 'Back to your projects')),
          publicLink && el('li', {}, publicLink)),
      ),
      el('div', { className: 'editor-body' }, addMode && loaded && !stagedTheory && theoryGuide(addMode, loaded), draftImport({
        pasted, open: importOpen, onImport: importDraft,
        onToggle: (event) => { if (event.target.isConnected) importOpen = event.target.open; },
        onPasteChange: (value) => { pasted = value; setDirty(true); },
      }),
        stagedTheory && el('div', { className: 'review-note project-import-result', tabindex: '-1' },
          el('p', {}, `Theory ready for review: ${stagedTheory.title}`),
          el('button', { className: 'text-button', onClick: () => {
            collect(); stagedTheory = null; setStatus('Theory draft removed from this tab.'); draw();
          } }, 'Remove theory draft')),
        importedFunding > 0 && el('div', { className: 'review-note project-import-result', tabindex: '-1' },
          el('p', {}, loaded
            ? `${importedFunding === 1 ? 'One funding entry' : `${importedFunding} funding entries`} ready for review under Funding.`
            : `${importedFunding === 1 ? 'One funding entry' : `${importedFunding} funding entries`} can be published once the project is.`)),
        form, loaded && versionList(), fundingPanel(), loaded && removalSection())));
    const guide = !guideFocused && main.querySelector('#add-theory');
    if (guide) {
      guideFocused = true;
      guide.focus();
    }
  }

  function finishWithoutTheory() {
    pendingTheory = null;
    stagedTheory = null;
    candidate = null;
    fields = fieldsFromProject(loaded.record);
    setDirty(false);
    setStatus('Pending theory discarded from this tab.');
    draw();
  }

  draw();
}
