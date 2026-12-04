import { el, link, notice } from './dom.js';
import { httpsUrl, profilePath, validDid } from './profile.js';
import { linkedText, reportView } from './views.js';
import { suppressedDids } from './moderation.js';
import { InvalidProjectRecord, PROJECT, THEORY, projectPath, recordRef, validRkey, validateProjectRecord } from './projects.js';
import { tocToText } from './toc-mermaid.mjs';
import { theoryDiagram } from './theory-diagram.js';

const dates = new Intl.DateTimeFormat(undefined, { dateStyle: 'long', timeZone: 'UTC' });

function recordDate(createdAt) {
  return el('time', { datetime: createdAt }, dates.format(new Date(createdAt)));
}

function routeParts(path) {
  try {
    const [, , actor, key, segment, theoryKey, ...extra] = path.split('/').map(decodeURIComponent);
    if (!actor || !validRkey(key) || extra.length ||
      (segment !== undefined && (segment !== 'toc' || !validRkey(theoryKey)))) return null;
    return { actor, key, theoryKey };
  } catch {
    return null;
  }
}

function section(title, ...body) {
  return el('section', { className: 'work-section' }, el('h2', {}, title), body);
}

function theoryContent(record) {
  const claims = tocToText(record);
  return [
    record.period && el('p', { className: 'hint' }, record.period),
    claims ? el('ol', { className: 'toc-claims', 'aria-label': 'Theory of change in words' },
      claims.split('\n').map(line => el('li', {}, line))) : el('p', {}, 'This theory of change has no links yet.'),
    record.uncertainty && el('p', {}, el('strong', {}, 'Uncertainty: '), record.uncertainty),
    el('p', { className: 'hint' }, 'Support labels are judgements with reasons, not measurements.'),
    theoryDiagram(record),
  ];
}

export function projectDetails(record) {
  return [
    record.status && el('p', { className: 'hint' }, 'Status: ', record.status),
    record.summary && el('p', { className: 'work-summary' }, linkedText(record.summary)),
    record.areas?.length > 0 && el('ul', { className: 'areas', 'aria-label': 'Areas of work' },
      record.areas.map(area => el('li', {}, area))),
    record.links?.length > 0 && section('Project links', el('ul', { className: 'plain-links' },
      record.links.map(entry => el('li', {}, link(httpsUrl(entry.url), entry.label))))),
    record.reports?.length > 0 && section('Reports & learning',
      el('p', { className: 'hint reports-note' }, 'Report bases are declared by the author; see each report for its review.'),
      el('ul', { className: 'reports' }, record.reports.map(reportView))),
    record.supportProfile && section('Support', link(httpsUrl(record.supportProfile), 'Read the support profile')),
  ];
}

function accountLabel(api, did) {
  return api.readIdentity(did).then(identity => identity.handle === did ? did : `@${identity.handle}`, () => did);
}

export async function contributorSection(api, contributors) {
  const names = await Promise.all([...new Set(contributors)].map(async did => {
    if (suppressedDids.has(did)) return null;
    return el('li', {}, validDid(did) ? link(profilePath(did), await accountLabel(api, did)) : did);
  }));
  return names.some(Boolean) ? section('Contributors', el('p', { className: 'hint' }, 'Named by the project'),
    el('ul', { className: 'plain-links' }, names)) : null;
}

async function showContributors(slot, api, contributors) {
  const view = await contributorSection(api, contributors);
  if (slot.isConnected && view) slot.replaceChildren(view);
}

export function statedTheories(theories, projectUri) {
  // A project edit changes its CID, but it is still the same project.
  return theories.filter(({ record }) => record.view === 'stated' && record.project.uri === projectUri)
    .sort((left, right) => Date.parse(right.record.createdAt) - Date.parse(left.record.createdAt) ||
      right.key.localeCompare(left.key));
}

export function theorySection(record) {
  return section('Theory of change', record ? [el('h3', {}, record.title), theoryContent(record)]
    : el('p', {}, 'No stated theory of change has been published.'));
}

async function showTheory(slot, api, did, key, projectUri) {
  try {
    const all = await api.listTheories(did);
    if (!slot.isConnected) return;
    const [current, ...earlier] = statedTheories(all, projectUri);
    slot.replaceChildren(theorySection(current?.record),
    earlier.length > 0 && section('Earlier versions', el('ul', { className: 'plain-links' },
      earlier.map(({ key: earlierKey, record }) => el('li', {},
        link(projectPath(did, key, earlierKey), [
          recordDate(record.createdAt),
          ': ', record.title,
        ]))))));
  } catch {
    if (slot.isConnected) slot.replaceChildren(section('Theory of change', notice('Theories of change could not be loaded.', true)));
  }
}

async function readingView(api, reference, projectUri) {
  const ref = recordRef(reference.uri, THEORY);
  if (!ref) return null;
  let did;
  try { did = await api.resolveDid(ref.actor); } catch { return null; }
  if (suppressedDids.has(did)) return null;
  const [reading, name] = await Promise.allSettled([
    api.readTheory(did, ref.key), accountLabel(api, did),
  ]);
  const label = `A reading by ${name.value || did}`;
  if (reading.status === 'rejected') {
    return reading.reason instanceof InvalidProjectRecord ? null : el('p', {}, `${label} (unavailable)`);
  }
  if (!reading.value) return el('p', {}, `${label} (withdrawn by its author)`);
  if (reading.value.cid !== reference.cid) {
    return el('p', {}, `${label} (changed by its author since the project listed it)`);
  }
  // Only the version selected by the project is eligible to be shown.
  let record;
  try { record = validateProjectRecord(THEORY, reading.value.record); }
  catch (error) {
    if (error instanceof InvalidProjectRecord) return null;
    throw error;
  }
  if (record.view !== 'inferred' || record.project.uri !== projectUri) return null;
  return el('details', { className: 'toc-reading' }, el('summary', {}, label),
    el('h3', {}, record.title), theoryContent(record));
}

async function showReadings(slot, api, readings, projectUri) {
  const views = await Promise.all(readings.map(reference => readingView(api, reference, projectUri)));
  if (slot.isConnected && views.some(Boolean)) slot.replaceChildren(section('Readings', views));
}

export async function showProfileProjects(main, api, did) {
  const slot = el('div');
  main.append(slot);
  try {
    const projects = (await api.listProjects(did)).filter(({ record }) => !record.movedTo);
    if (slot.isConnected && projects.length) slot.append(section('Projects',
      el('ul', { className: 'plain-links' }, projects.map(({ key, record }) =>
        el('li', {}, link(projectPath(did, key), record.name))))));
  } catch {
    if (slot.isConnected) slot.append(el('p', { className: 'hint' }, 'Projects could not be loaded.'));
  }
}

export async function publicProject(main, api, path) {
  document.title = 'Project · ItFtI';
  main.classList.add('project-page');
  const route = routeParts(path);
  if (!route) {
    main.append(el('h1', {}, 'This project address is incomplete'));
    return;
  }
  const { actor, key, theoryKey } = route;
  main.append(notice('Reading the project from its owner’s account…'));
  try {
    const did = await api.resolveDid(actor);
    if (!main.isConnected) return;
    if (suppressedDids.has(did)) {
      main.replaceChildren(el('h1', {}, 'This project is unavailable on ItFtI'), link('/privacy', 'About host-level takedowns'));
      return;
    }
    const result = await api.readProject(did, key);
    if (!main.isConnected) return;
    if (!result) {
      main.replaceChildren(el('h1', {}, 'No published project at this address'));
      return;
    }
    const project = validateProjectRecord(PROJECT, result.record);
    if (project.movedTo) {
      const ref = recordRef(project.movedTo, PROJECT);
      main.replaceChildren(el('h1', {}, 'This project moved'), link(projectPath(ref.actor, ref.key), 'Open the new project record'));
      return;
    }
    const projectUri = `at://${did}/${PROJECT}/${key}`;
    document.title = `${project.name} · ItFtI`;
    if (theoryKey) {
      const theory = await api.readTheory(did, theoryKey);
      if (!main.isConnected) return;
      const record = theory && validateProjectRecord(THEORY, theory.record);
      main.replaceChildren(el('h1', {}, project.name), link(projectPath(did, key), 'Back to the project'),
        record?.view === 'stated' && record.project.uri === projectUri
          ? section('Theory of change', el('h3', {}, record.title),
            el('p', { className: 'hint' }, recordDate(record.createdAt)), theoryContent(record))
          : section('Theory of change', el('p', {}, 'No stated theory of change at this address.')));
      return;
    }
    const contributors = el('div');
    const theory = el('div', {}, notice('Reading the theory of change…'));
    const readings = el('div');
    main.replaceChildren(el('h1', {}, project.name), ...projectDetails(project).filter(Boolean), contributors, theory, readings);
    await Promise.all([
      showTheory(theory, api, did, key, projectUri),
      project.contributors?.length && showContributors(contributors, api, project.contributors),
      project.readings?.length && showReadings(readings, api, project.readings, projectUri),
    ]);
  } catch (error) {
    if (main.isConnected) main.replaceChildren(el('h1', {}, error instanceof InvalidProjectRecord
      ? "This project record can't be shown" : 'The project could not be loaded'));
  }
}
