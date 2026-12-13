import { el, link, notice } from './dom.js';
import { CONTACT_EMAIL, CONTACT_MAIL } from './config.js';
import { httpsUrl, profilePath, validDid } from './profile.js';
import { linkedText, reportView } from './views.js';
import { evidenceLink, previewRecords } from './evidence.js';
import { showHypercerts } from './hypercerts.js';
import { organisationView, quickly, readOrganisation, showOrganisation } from './organisation.js';
import { contributorHidden, suppressedDids } from './moderation.js';
import {
  allowsTheoryView, funderHost, funderPath, fundingForProject, handoverAgrees, InvalidProjectRecord, parseProjectPath, PROJECT, THEORY, projectPageHolder,
  projectPath, recordRef, sortFunding, validateProjectRecord,
} from './projects.js';
import { supportCounts, tocLinks } from './toc-mermaid.mjs';
import { theoryDiagram } from './theory-diagram.js';
import { areaTags } from './area-view.js';
import { signedInHint } from './signed-in.js';
import { handleOf, NO_HANDLE } from './account-names.js';
import { confirmedLine, confirmPath, partDetails, partPlacement, partProject, partsByProject } from './contributions.js';

const dates = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' });

export function recordDate(createdAt) {
  return el('time', { datetime: createdAt }, dates.format(new Date(createdAt)));
}

function section(title, ...body) {
  return el('section', { className: 'work-section' }, el('h2', {}, title), body);
}

// Spike for itfti-website#158: the project page in daisyUI and Tailwind
// classes. Shared markup (area tags, reports, the theory diagram) gets its
// classes here, so the other pages that use it keep the old look.
const dz = (node, classes) => {
  if (node?.classList) node.classList.add(...classes.split(/\s+/).filter(Boolean));
  return node;
};
const SECTION = 'work-section mt-10 pt-6 border-t-4 border-primary';
const LIST = 'list-none p-0 m-0 flex flex-col gap-3';
// A link row in the slab ghost style (DESIGN.md Buttons), small.
const GHOST = 'btn btn-outline btn-primary btn-sm h-auto min-h-10 py-1 text-base';
// Owner-only panels: a daisyUI alert on the red wash, under the 8px context rule.
const OWNER = 'alert alert-vertical grid-cols-1 justify-start items-start justify-items-start text-start gap-2 p-5 bg-base-300 text-base-content border-0 border-t-8 border-primary max-w-[68ch]';
const H1 = 'pb-4 border-b-4 border-primary';

function pageSection(title, ...body) {
  return el('section', { className: SECTION }, el('h2', { className: 'mb-5' }, title), body);
}

// The owner's view of their own page: next steps visitors never see. The
// signed-in hint lives on this device and isn't a sign-in, so the panel names
// the account it was left for; the editor checks the real sign-in.
export function ownerPanel(handle, ...body) {
  return el('aside', { className: 'project-offer owner-panel', 'aria-label': 'For you only' }, ...body,
    typeof handle === 'string' && handle.startsWith('@') && el('p', { className: 'hint' }, `Signed in on this device as ${handle}.`));
}

// What a page doesn't have yet, each with a link to add it.
export function missingPanel(handle, noun, missing) {
  return ownerPanel(handle,
    el('p', {}, el('strong', {}, 'Only you see this.'), ` Your ${noun} doesn’t have yet:`),
    el('ul', { className: 'owner-missing' }, missing.map(([href, label]) => el('li', {}, link(href, label)))),
    el('p', { className: 'hint' }, 'Visitors don’t see empty sections.'));
}

const linkCount = (count) => count === 1 ? '1 link' : `${count} links`;

function supportLine(record) {
  const counts = supportCounts(record);
  if (!counts.length) return 'No links yet.';
  if (counts.length === 1) {
    const { label, count } = counts[0];
    if (label === 'not checked yet') return `${linkCount(count)}, none checked against evidence yet.`;
    return label === 'supported' || label === 'partly supported' ? `${linkCount(count)}, all ${label}.` : `${linkCount(count)}, each marked “${label}”.`;
  }
  return `${linkCount(record.links.length)}. ${counts.map(({ label, count }) => `${label[0].toUpperCase()}${label.slice(1)}: ${count}`).join(' · ')}.`;
}

// A source links only to a plain HTTPS address; anything else stays as its title.
function sourceLink({ title, url }) {
  if (!url) return title;
  try { return link(httpsUrl(url), title); } catch { return title; }
}

function linkDetails(entry) {
  return [
    entry.mechanism && el('p', {}, el('span', { className: 'toc-detail-label' }, 'How: '), entry.mechanism),
    entry.assumptions.length > 0 && el('p', {}, el('span', { className: 'toc-detail-label' }, 'Assumes: '), entry.assumptions.join('; ')),
    entry.evidence.length > 0 && el('p', {}, el('span', { className: 'toc-detail-label' }, 'Evidence: '),
      entry.evidence.map((source, index) => [index > 0 && ', ', sourceLink(source)])),
    ...entry.notes.map(({ label, note }) => el('p', {}, el('span', { className: 'toc-detail-label' }, `${label}: `), note)),
  ];
}

// One short line per link, in the diagram's words. Its full wording, how,
// assumptions and evidence unfold inside it.
function linkItem(entry, sameSupport) {
  const line = [`${entry.fromShort} → ${entry.toShort}`, !sameSupport && ` · ${entry.support}`, entry.condition && ' · Condition'];
  const full = (entry.from !== entry.fromShort || entry.to !== entry.toShort) && el('p', {}, `${entry.from} → ${entry.to}.`);
  const details = linkDetails(entry).filter(Boolean);
  if (!full && !details.length) return el('li', { className: 'border-b-2 border-base-300' }, el('p', { className: 'toc-claim' }, line));
  return el('li', { className: 'border-b-2 border-base-300' }, el('details', { className: 'toc-link' },
    el('summary', { className: 'list-item hover:text-ink-hover' }, line), el('div', { className: 'pb-3 ps-[1.1em]' }, full, details)));
}

const sourcesOf = (record) => [...new Map(record.links.flatMap(({ evidence = [] }) => evidence)
  .map((source) => [source.url || source.title, source])).values()];

// The diagram leads. Every link in words stays on the page, folded under it,
// as the diagram's text alternative. A reconstruction says who wrote it first,
// how it was made last, and what the project can do about it.
function theoryContent(record, { holder = null, projectName = '', unclaimed = false, pageUrl = '' } = {}) {
  const links = tocLinks(record);
  const sameSupport = new Set(links.map(({ support }) => support)).size === 1;
  const sources = sourcesOf(record);
  const name = projectName || 'The project';
  const mailto = `${CONTACT_MAIL}?subject=${encodeURIComponent(`${projectName || 'A project'} on ItFtI`)}${pageUrl
    ? `&body=${encodeURIComponent(`I run ${projectName || 'this project'}. About this page: ${window.location.origin}${pageUrl}`)}` : ''}`;
  return [
    holder && el('p', { className: 'toc-byline' }, `Written by ${holder.label || holder.name}. ${name} hasn’t confirmed it.`),
    el('p', { className: 'hint' }, record.createdAt && ['Published ', recordDate(record.createdAt)], record.createdAt && record.period && ' · ', record.period),
    record.uncertainty && el('p', { className: 'toc-uncertainty border-s-4 border-primary ps-4 py-1' }, el('strong', {}, 'Main uncertainty: '), record.uncertainty),
    el('p', { className: 'toc-support font-semibold' }, supportLine(record),
      supportCounts(record).some(({ label }) => label !== 'not checked yet')
        && el('span', { className: 'hint font-normal' }, 'Support labels are the author’s judgement, with reasons. They are not measurements.')),
    links.length > 0 && dz(theoryDiagram(record), 'border-2 border-primary p-4 sm:p-5 mt-5'),
    links.length > 0 && el('details', { className: 'toc-words collapse collapse-arrow border-2 border-primary mt-5 max-w-[68ch]' },
      el('summary', { className: 'collapse-title font-display font-bold text-lg' }, `Every link in words (${links.length})`),
      el('div', { className: 'collapse-content' },
        el('ol', { className: 'toc-claims list-decimal m-0 ps-[1.5em]', 'aria-label': 'Theory of change in words' }, links.map((entry) => linkItem(entry, sameSupport))))),
    holder && el('section', { className: 'toc-about', 'aria-label': 'About this reconstruction' },
      el('h3', {}, 'How it was reconstructed'),
      el('p', {}, `${holder.name} wrote it from outside the project.`),
      record.method ? el('p', {}, record.method) : el('p', { className: 'hint' }, 'It doesn’t say how it was made.'),
      sources.length > 0 && el('p', {}, 'Sources it cites: ', sources.map((source, index) => [index > 0 && ', ', sourceLink(source)]), '.')),
    unclaimed && el('section', { className: 'toc-next card card-border border-primary border-t-8 p-5 mt-8', 'aria-labelledby': 'toc-next-title' },
      el('h3', { id: 'toc-next-title' }, `Run ${projectName || 'this project'}?`),
      el('p', {}, 'Email ', link(mailto, CONTACT_EMAIL), ' to have this page handed to your account. You can then publish this reconstruction as your own, correct it, or add evidence for links not checked yet.'),
      el('p', { className: 'hint' }, 'Your account is a Bluesky account. ', link('/#account-creation', 'How accounts work'), '.')),
  ];
}

// On an unclaimed page, what the outside account linked is said to be theirs,
// and its support link isn't shown: nobody should give through a route the
// project didn't set (itfti-website#147).
export function projectDetails(record, holder = null) {
  const linkedBy = record.unclaimed && holder && el('p', { className: 'hint mb-3' }, `Linked by ${holder.label || holder.name}, not by ${record.name}.`);
  const areas = areaTags(record.areas);
  if (areas) {
    dz(areas, 'flex flex-wrap gap-2 mt-6');
    for (const tag of areas.querySelectorAll('a')) dz(tag, 'badge badge-outline badge-primary badge-lg border-2 font-semibold no-underline hover:bg-primary hover:text-primary-content');
  }
  return [
    record.summary && el('p', { className: 'work-summary' }, linkedText(record.summary)),
    record.status && el('p', { className: 'hint' }, el('span', { className: 'badge badge-primary badge-sm mt-4 font-semibold' }, 'Status: ', record.status)),
    areas,
    record.links?.length > 0 && pageSection('Project links', linkedBy, el('ul', { className: 'plain-links list-none p-0 m-0 flex flex-wrap gap-3' },
      record.links.map(entry => el('li', { className: 'mt-0!' }, link(httpsUrl(entry.url), entry.label, { className: GHOST }))))),
    record.reports?.length > 0 && pageSection('Reports & learning', linkedBy && linkedBy.cloneNode(true),
      el('p', { className: 'hint reports-note' }, 'Report bases are declared by the author; see each report for its review.'),
      el('ul', { className: 'reports list border-t-2 border-primary max-w-[68ch] [&>li]:py-4 [&>li:first-child]:pt-4' }, record.reports.map(reportView))),
    record.supportProfile && !record.unclaimed && pageSection('Support',
      link(httpsUrl(record.supportProfile), 'How to support this project', { className: 'btn btn-primary btn-lg' })),
  ];
}

function accountLabel(api, did) {
  return api.readIdentity(did).then(identity => handleOf(identity) || NO_HANDLE, () => NO_HANDLE);
}

function lastUpdate(project) {
  return recordDate(project.updatedAt || project.createdAt);
}

const outcomeLabels = { rejected: 'Not funded', pending: 'Waiting for a decision', withdrawn: 'Withdrawn' };
const amountText = ({ value, currency }) => {
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency, maximumFractionDigits: 0 }).format(value);
  } catch {
    return `${value.toLocaleString('en')} ${currency}`;
  }
};

// "Riverside Trust, 2025": names an entry for screen readers and headings.
export const fundingLabel = (record) => [record.funder.name, record.year].filter(Boolean).join(', ');

export function fundingItem({ record }) {
  const details = [record.programme, record.year, record.kind?.replaceAll('-', ' '), record.amount && amountText(record.amount)]
    .filter((part) => part !== undefined && part !== '');
  // Only awarded funding is listed on a funder page, so only it links there.
  const host = funderHost(record.funder.website);
  const funder = !host ? record.funder.name
    : record.outcome === 'awarded' ? link(funderPath(host), record.funder.name)
      : link(record.funder.website, record.funder.name);
  // Status by rule (DESIGN.md): awarded is a solid 8px rule, waiting is
  // dashed, and closed applications are a thin rule.
  const rule = record.outcome === 'awarded' ? 'border-s-8 border-primary'
    : record.outcome === 'pending' ? 'border-s-4 border-y-0 border-e-0 border-dashed border-primary' : 'border-s-2 border-primary';
  return el('li', { className: `${rule} ps-4 py-1` }, el('strong', {}, funder),
    details.length > 0 && el('span', { className: 'hint' }, ` · ${details.join(' · ')}`),
    record.outcome !== 'awarded' && el('p', { className: 'hint' }, outcomeLabels[record.outcome] || record.outcome),
    record.evidence && el('p', {}, evidenceLink(record.evidence, ['Evidence', el('span', { className: 'sr-only' }, ` for ${fundingLabel(record)}`)])));
}

// Said in full on unclaimed pages, and in the editor's preview of them.
export function fundingAttribution(holder, projectName) {
  return el('p', { className: 'funding-attribution' },
    `${holder || 'The account that made this page'} says ${projectName || 'this project'} received or applied for this funding. ${projectName || 'The project'} hasn’t confirmed it. Each entry links to its evidence.`);
}

// On an unclaimed page the holder's statements show only with public evidence,
// and the page says in so many words who makes them.
export function fundingSection(entries, { unclaimed = false, holder = '', projectName = '' } = {}) {
  const sorted = sortFunding(unclaimed ? entries.filter(({ record }) => record.evidence) : entries);
  const awarded = sorted.filter(({ record }) => record.outcome === 'awarded');
  const other = sorted.filter(({ record }) => record.outcome !== 'awarded');
  if (!sorted.length) return null;
  return pageSection('Funding',
    unclaimed ? fundingAttribution(holder, projectName) : el('p', { className: 'hint' }, 'Stated by the project.'),
    awarded.length > 0 && [el('h3', { className: 'funding-group mb-3' }, 'Awarded'),
      el('ul', { className: `plain-links funding-list ${LIST}` }, awarded.map(fundingItem))],
    other.length > 0 && [el('h3', { className: 'funding-group mb-3' }, 'Other applications'),
      el('ul', { className: `plain-links funding-list ${LIST}` }, other.map(fundingItem))]);
}

// Resolves to how many entries the page shows, or null if funding couldn't be
// read. onShown hears each result, retries included.
async function showFunding(slot, api, did, projectUri, project, holder, onShown = () => {}) {
  try {
    const entries = fundingForProject(await api.listFunding(did), projectUri);
    const view = fundingSection(entries, { unclaimed: project.unclaimed === true, holder: holder?.name, projectName: project.name });
    if (slot.isConnected) slot.replaceChildren(...(view ? [view] : []));
    const count = view ? entries.length : 0;
    onShown(count);
    return count;
  } catch {
    if (slot.isConnected) {
      slot.replaceChildren(el('p', { className: 'hint', role: 'status' }, 'Funding could not be loaded. ',
        el('button', { type: 'button', className: 'text-button btn btn-link btn-sm px-0', onClick: async () => {
          await showFunding(slot, api, did, projectUri, project, holder, onShown);
          // Keep focus here: the section on success, else the new Try again.
          const target = slot.querySelector('h2') || slot.querySelector('button');
          if (target) {
            if (target.tagName === 'H2') target.setAttribute('tabindex', '-1');
            target.focus();
          } else slot.parentElement?.querySelector('.owner-missing a')?.focus();
        } }, 'Try again')));
    }
    onShown(null);
    return null;
  }
}

export function projectByline(did, label, project, editPath = '') {
  return el('p', { className: 'hint project-byline leading-loose' },
    'Published by ', link(profilePath(did), label, { className: 'font-semibold' }), '. Updated ', lastUpdate(project), '.',
    editPath && [' ', link(editPath, 'Edit this project', { className: `owner-edit ${GHOST} ms-2` })]);
}

// Names who published the record. A claimed page already gives the date in
// its byline, so only an unclaimed page repeats it here.
export function projectSource(project, projectUri, source, onRefresh, publisher = '') {
  const who = publisher ? `${publisher}, ` : '';
  return el('section', { className: 'record-source mt-12 pt-6 border-t-4 border-primary' },
    el('h2', { className: 'mb-4' }, 'About this record'),
    el('p', {}, project.unclaimed
      ? `Published by ${who}the account that made this page, not by the project. Claims and linked reports belong to their authors; ItFtI does not certify them.`
      : `Published by ${who}the account that runs this project. Claims and linked reports belong to their authors; ItFtI does not certify them.`),
    project.unclaimed && el('p', {}, 'Updated ', lastUpdate(project), '.'),
    el('div', { className: 'flex flex-wrap gap-3 mt-4' },
      source && link(source, 'Read the source record', { className: GHOST }),
      el('button', { className: 'text-button btn btn-ghost btn-sm h-auto min-h-10 text-base underline decoration-2 underline-offset-4 hover:bg-base-300', type: 'button', onClick: onRefresh }, 'Refresh from source')),
    el('p', { className: 'record-uri font-mono text-xs opacity-90' }, projectUri));
}

export async function contributorSection(api, contributors, unclaimed, projectUri = '') {
  const names = await Promise.all([...new Set(contributors)].map(async did => {
    if (suppressedDids.has(did) || contributorHidden(projectUri, did)) return null;
    // A contributor is named by handle. A value that isn't a DID is left out.
    if (!validDid(did)) return null;
    // Their part, if they published one from their own account for this page.
    const [label, parts] = await Promise.all([
      accountLabel(api, did),
      projectUri ? api.listContributions(did).catch(() => []) : [],
    ]);
    const part = partsByProject(parts).get(projectUri);
    return el('li', {}, link(profilePath(did), label), part && confirmedLine(part.record));
  }));
  return names.some(Boolean) ? pageSection('Contributors',
    el('p', { className: 'hint mb-3' }, unclaimed ? 'Named by the account that made this page.' : 'Named by the project.'),
    el('ul', { className: `plain-links ${LIST} sm:grid sm:grid-cols-2 lg:grid-cols-3 [&>li]:border-s-2 [&>li]:border-primary [&>li]:ps-4 [&>li]:mt-0!` }, names)) : null;
}

async function showContributors(slot, api, project, projectUri) {
  const view = await contributorSection(api, project.contributors, project.unclaimed, projectUri);
  if (slot.isConnected && view) slot.replaceChildren(view);
}

export function unclaimedNotice(project, holder, hasTheory) {
  return el('aside', { className: 'project-disclosure alert alert-outline alert-vertical grid-cols-1 justify-start items-start justify-items-start text-start border-2 border-primary border-s-8 bg-base-100 max-w-[68ch] gap-2', 'aria-label': 'Unclaimed project' },
    el('p', {}, el('strong', {}, holder.name),
      holder.did && holder.handle?.startsWith('@') && holder.handle !== holder.name && [' (', link(profilePath(holder.did), holder.handle), ')'],
      ' made this page. ',
      project.name, " hasn't claimed it",
      el('span', { className: 'project-reading-attribution', hidden: !hasTheory }, " and didn't write the theory of change below"), '.'),
    el('p', {}, `If you run ${project.name} and want this page claimed, changed or removed, email `,
      link(CONTACT_MAIL, CONTACT_EMAIL), '.'));
}

export function projectTheories(theories, projectUri, project) {
  // A project edit changes its CID, but it is still the same project.
  return theories.filter(({ record }) => record.project.uri === projectUri && allowsTheoryView(record.view, project))
    .sort((left, right) => Date.parse(right.record.createdAt) - Date.parse(left.record.createdAt) ||
      right.key.localeCompare(left.key));
}

const theoryTitle = (holder) => holder ? `Theory of change, reconstructed by ${holder.name}` : 'Theory of change';

// A project without a theory of change shows no theory section to visitors:
// an absence is not news about the project. Its own address still says so.
export function theorySection(record, holder, { version = false, projectName = '', pageUrl = '' } = {}) {
  const kind = holder ? 'reconstructed theory of change' : 'stated theory of change';
  if (!record && !version) return null;
  return dz(pageSection(theoryTitle(holder), record ? [
    el('h3', { className: 'text-2xl mb-1' }, record.title),
    theoryContent(record, { holder, projectName, unclaimed: !!holder, pageUrl }),
  ] : el('p', {}, `No ${kind} at this address.`)), 'toc-section');
}

// Only for the signed-in account that holds the project.
function startTheory(holder, key, handle) {
  return dz(ownerPanel(handle,
    el('p', {}, el('strong', {}, 'Only you see this.'), ' ', holder ? 'You haven’t reconstructed this project’s theory of change yet.'
      : 'You haven’t published a theory of change for this project yet.'),
    link(`/projects/edit/${encodeURIComponent(key)}?add=${holder ? 'reading' : 'theory'}`,
      holder ? 'Add a reconstructed theory of change' : 'Add a theory of change', { className: 'btn btn-outline btn-primary' })), OWNER);
}

async function showTheory(slot, api, did, key, projectUri, project, holder, handle) {
  try {
    const all = await api.listTheories(did);
    if (!slot.isConnected) return;
    const [current, ...earlier] = projectTheories(all, projectUri, project);
    const view = current ? theorySection(current.record, holder, { projectName: project.name, pageUrl: projectPath(did, key) })
      : signedInHint() === did ? startTheory(holder, key, handle) : null;
    slot.replaceChildren(...(view ? [view] : []));
    if (earlier.length) {
      slot.append(pageSection('Earlier versions', el('ul', { className: `plain-links ${LIST} [&>li]:mt-0!` },
        earlier.map(({ key: earlierKey, record }) => el('li', { className: 'mt-0!' },
          link(projectPath(did, key, earlierKey), [recordDate(record.createdAt), ': ', record.title]))))));
    }
    return current?.record;
  } catch {
    if (slot.isConnected) {
      slot.replaceChildren(pageSection(theoryTitle(holder), notice('Theories of change could not be loaded.', true)));
    }
  }
}

async function readingView(api, reference, projectUris, projectName = '') {
  const ref = recordRef(reference.uri, THEORY);
  if (!ref) return null;
  let did;
  try { did = await api.resolveDid(ref.actor); } catch { return null; }
  if (suppressedDids.has(did)) return null;
  const [reading, name] = await Promise.allSettled([
    api.readTheory(did, ref.key), accountLabel(api, did),
  ]);
  const author = name.value || NO_HANDLE;
  const label = `Reconstructed by ${author}`;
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
  if (record.view !== 'inferred' || !projectUris.includes(record.project.uri)) return null;
  return el('details', { className: 'toc-reading collapse collapse-arrow border-2 border-primary' },
    el('summary', { className: 'collapse-title font-display font-bold text-lg' }, label),
    el('div', { className: 'collapse-content' }, el('h3', { className: 'text-2xl mb-1' }, record.title),
      theoryContent(record, { holder: { name: author }, projectName })));
}

// A page started from an offered one can keep the readings of the page it
// replaced, once the handover is complete.
async function showReadings(slot, api, readings, projectUris, projectName = '') {
  const views = await Promise.all(readings.map(reference => readingView(api, reference, projectUris, projectName)));
  if (slot.isConnected && views.some(Boolean)) {
    slot.replaceChildren(pageSection('Reconstructed by others',
      projectName && el('p', { className: 'hint mb-4' }, `${projectName} lists these. Other accounts wrote them; ${projectName} hasn’t confirmed them.`), views));
  }
}

export function summaryFirstLine(summary) {
  return typeof summary === 'string' ? summary.split('\n').map(line => line.trim()).find(Boolean) || '' : '';
}

export function projectListItem(href, record, ...extra) {
  const summary = summaryFirstLine(record.summary);
  return el('li', {}, link(href, record.name),
    record.status && el('span', { className: 'hint project-list-status' }, ` · ${record.status}`),
    summary && el('p', { className: 'project-list-summary' }, summary), extra);
}

// The earlier page, only once its holder has marked it moved to this one.
// Where a moved page went, if the new page agrees it started from this one
// (itfti-website#146). Any holder can write movedTo, so it alone proves nothing.
async function verifiedMove(api, project, projectUri) {
  const ref = recordRef(project.movedTo, PROJECT);
  if (!ref) return null;
  try {
    const did = await api.resolveDid(ref.actor);
    if (suppressedDids.has(did)) return null;
    const uri = `at://${did}/${PROJECT}/${ref.key}`;
    const next = await api.readProject(did, ref.key);
    if (uri !== project.movedTo || !next || !handoverAgrees(projectUri, project, uri, next.record)) return null;
    return { did, key: ref.key, name: next.record.name, holder: await accountLabel(api, did) };
  } catch {
    return null;
  }
}

async function verifiedOrigin(api, project, projectUri) {
  const ref = recordRef(project.movedFrom, PROJECT);
  if (!ref) return null;
  try {
    const did = await api.resolveDid(ref.actor);
    if (suppressedDids.has(did)) return null;
    const uri = `at://${did}/${PROJECT}/${ref.key}`;
    const old = await api.readProject(did, ref.key);
    if (uri !== project.movedFrom || !handoverAgrees(uri, old?.record, projectUri, project)) return null;
    return { uri, did, key: ref.key, pageName: old.record.name, name: (await projectPageHolder(api, did)).name };
  } catch {
    return null;
  }
}

function showOrigin(main, origin) {
  const published = main.querySelector('.record-source > h2 + p');
  if (!origin || !published) return;
  published.after(el('p', { className: 'record-origin' }, 'This page started from ',
    link(projectPath(origin.did, origin.key), origin.pageName), `, a page ${origin.name} made. That page now links here.`));
}

// Shown only to the account a page is offered to. The hint is not a sign-in;
// the editor checks the offer against the real session.
function offerPrompt(project, projectUri, holderName) {
  return el('aside', { className: `project-offer ${OWNER}`, 'aria-label': 'Offered to you' },
    el('p', {}, el('strong', {}, `${holderName} offered this page to your account.`),
      ' Start your own page from it and choose what to keep. Then they mark this page moved, and anyone who opens it finds a link to yours.'),
    link(`/projects/edit/new?from=${encodeURIComponent(projectUri)}`, 'Start your page from this one', { className: 'btn btn-primary' }),
    el('p', { className: 'hint' }, 'If you don’t want it, tell them. They can withdraw the offer.'));
}

// A project that names this person, with who named them. An unclaimed page's
// naming is said in full, at body size, as on funder pages.
export function contributionItem(entry, part) {
  const { did, key, record } = entry;
  const holder = handleOf(entry) || entry.displayName?.trim() || NO_HANDLE;
  return projectListItem(projectPath(did, key), record,
    record.unclaimed && el('p', { className: 'contribution-source' }, `Named by ${holder}, which made this page. The project hasn’t claimed it.`),
    part ? confirmedLine(part.record) : !record.unclaimed && el('p', { className: 'hint' }, 'Named by the project; not confirmed.'));
}

// A part this person published for a project that doesn't name them.
// The provenance is said in full at body size, as for unclaimed pages. When the
// project page can't be checked (moved or gone), only who described it is said.
export function otherPartItem(part, own, { checked = true } = {}) {
  const name = part.record.project?.name || 'A project';
  const ref = recordRef(partProject(part.record), PROJECT);
  return el('li', {},
    ref ? link(projectPath(ref.actor, ref.key), name) : el('strong', {}, name),
    el('p', {}, part.record.role),
    partDetails(part.record) && el('p', { className: 'hint' }, partDetails(part.record)),
    el('p', { className: 'contribution-source' }, checked ? `Described by them. ${name} doesn’t list them as a contributor.` : 'Described by them.'),
    own && ref && el('p', { className: 'part-actions' },
      link(confirmPath(partProject(part.record)), 'Change your part', { className: 'text-button', 'aria-label': `Change your part in ${name}` }),
      link(confirmPath(partProject(part.record), { remove: true }), 'Remove your part', { className: 'text-button', 'aria-label': `Remove your part in ${name}` })));
}

// Only for the person named, on their own profile. The hint is not a sign-in:
// asking to be hidden goes by email and is checked by a person.
function namedPrompt(named, did, parts, handle) {
  const profile = `${window.location.origin}${profilePath(did)}`;
  const mailto = (record, href) => `${CONTACT_MAIL}?subject=${encodeURIComponent(`Hide me on ${record.name} on ItFtI`)}&body=${encodeURIComponent(
    `I'm named as a contributor to ${record.name} and don't want to be shown there.\nThe page: ${window.location.origin}${href}\nMy profile: ${profile}`)}`;
  // One row per project, its name first, then what you can do about it.
  const panel = ownerPanel(handle,
    el('p', {}, el('strong', {}, 'Only you see this.')),
    el('ul', { className: 'named-actions' }, named.map(({ did: holder, key, record, uri }) => {
      const href = projectPath(holder, key);
      return el('li', {},
        el('p', {}, el('strong', {}, record.name)),
        parts.has(uri)
          ? el('p', { className: 'part-actions' },
            link(confirmPath(uri), 'Change your part', { className: 'text-button', 'aria-label': `Change your part in ${record.name}` }),
            link(confirmPath(uri, { remove: true }), 'Remove your part', { className: 'text-button', 'aria-label': `Remove your part in ${record.name}` }))
          : link(confirmPath(uri), `Confirm your part in ${record.name}`, { className: 'button secondary small' }),
        el('p', {}, link(mailto(record, href), `Ask to hide me on ${record.name}`)));
    })),
    el('p', { className: 'hint' }, 'Don’t want to be shown on one? Ask ItFtI to hide it: we stop showing you on that project’s page and on this list. The project’s own record isn’t changed. The hide links open an email; you can also write to ', link(CONTACT_MAIL, CONTACT_EMAIL), ' with the project’s address.'));
  panel.classList.add('named-prompt');
  return panel;
}

async function showContributions(slot, api, did, { hasProfile = true, handle = '' } = {}) {
  slot.replaceChildren();
  try {
    const own = signedInHint() === did;
    // A person's own projects are listed above; here only other accounts' pages.
    // Their own parts come from their account; without them nothing shows as confirmed.
    const [found, ownParts] = await Promise.all([
      api.projectsWhere({ contributor: did }),
      api.listContributions(did).catch(() => []),
    ]);
    const named = found.map((entry) => ({ ...entry, uri: entry.uri || `at://${entry.did}/${PROJECT}/${entry.key}` }))
      .filter(({ did: holder, uri, record }) => holder !== did && !record.movedTo && record.name && !suppressedDids.has(holder)
        && !contributorHidden(uri, did));
    if (!slot.isConnected) return;
    const parts = partsByProject(ownParts);
    const namedUris = new Set(named.map(({ uri }) => uri));
    // Check each other part's project page before saying it doesn't name them:
    // hidden or taken-down pages are left out, and moved or missing ones can't be checked.
    const checkedParts = (await Promise.all(ownParts.filter(({ record }) => !namedUris.has(partProject(record))).map(async (part) => {
      const uri = partProject(part.record);
      const ref = recordRef(uri, PROJECT);
      if (!ref) return { part, checked: false };
      const page = await api.readProject(ref.actor, ref.key).catch(() => null);
      if (!page) return suppressedDids.has(ref.actor) || contributorHidden(uri, did) ? null : { part, checked: false };
      const placement = partPlacement({ did: ref.actor, uri, record: page.record }, did);
      if (placement === 'hidden') return null;
      if (placement === 'moved') return { part, checked: false };
      // A page that names them but isn't in the index yet still shows as confirmed.
      if (placement === 'confirmed') return { late: { did: ref.actor, key: ref.key, uri, record: page.record, handle: '' }, part };
      return { part, checked: true };
    }))).filter(Boolean);
    if (!slot.isConnected) return;
    for (const { late, part } of checkedParts.filter(({ late }) => late)) {
      named.push(late);
      parts.set(late.uri, part);
    }
    const others = checkedParts.filter(({ late }) => !late);
    if (named.length) slot.append(section('Named as a contributor',
      el('p', {}, 'These projects name this person as a contributor. Where they’ve confirmed it, their part is shown.'),
      !hasProfile && el('p', {}, 'This account hasn’t published an ItFtI profile. The list comes from other people’s project pages.'),
      el('ul', { className: 'plain-links project-list' }, named.map((entry) => contributionItem(entry, parts.get(entry.uri)))),
      own && namedPrompt(named, did, parts, handle)));
    if (others.length) slot.append(section('Other contributions',
      el('ul', { className: 'plain-links project-list' }, others.map(({ part, checked }) => otherPartItem(part, own, { checked })))));
  } catch {
    if (slot.isConnected) {
      slot.append(el('p', { className: 'hint', role: 'status' }, 'Projects that name this person could not be loaded. ',
        el('button', { type: 'button', className: 'text-button', onClick: async () => {
          await showContributions(slot, api, did, { hasProfile, handle });
          // Keep focus in the section: its heading on success, else the new Try again.
          const heading = slot.querySelector('h2');
          if (heading) {
            heading.setAttribute('tabindex', '-1');
            heading.focus();
          } else slot.querySelector('button')?.focus();
        } }, 'Try again')));
    }
  }
}

export async function showProfileProjects(main, api, did, { hasProfile = true, record = null, handle = '' } = {}) {
  const slot = el('div');
  const contributions = el('div');
  // Provenance closes the page, as on project pages.
  const source = main.querySelector(':scope > .record-source');
  if (source) source.before(slot, contributions);
  else main.append(slot, contributions);
  void showContributions(contributions, api, did, { hasProfile, handle });
  // On their own profile, the owner sees what it doesn't have yet. The record's
  // gaps show even if their projects can't be read.
  const own = record && signedInHint() === did;
  const gaps = (projects) => [
    !record.reports?.length && ['/edit#reports', 'Link a report'],
    !record.supportProfile && ['/edit#support', 'Add a support link'],
    projects && !projects.length && ['/projects/edit/new', 'Add a project'],
  ].filter(Boolean);
  const draw = async () => {
    try {
      const projects = (await api.listProjects(did)).filter(({ record: project }) => !project.movedTo);
      if (!slot.isConnected) return;
      const missing = own ? gaps(projects) : [];
      slot.replaceChildren(...[missing.length && missingPanel(handle, 'profile', missing),
        projects.length && section('Projects', el('ul', { className: 'plain-links project-list' }, projects.map(({ key, record: project }) =>
          projectListItem(projectPath(did, key), project))))].filter(Boolean));
    } catch {
      if (!slot.isConnected) return;
      const missing = own ? gaps(null) : [];
      slot.replaceChildren(...[missing.length && missingPanel(handle, 'profile', missing),
        el('p', { className: 'hint', role: 'status' }, 'Projects could not be loaded. ',
          el('button', { type: 'button', className: 'text-button', onClick: async () => {
            await draw();
            // Keep focus here: the Projects heading on success, else the new Try again.
            const target = slot.querySelector('h2') || slot.querySelector('[role="status"] button') || slot.querySelector('.owner-missing a');
            if (target?.tagName === 'H2') target.setAttribute('tabindex', '-1');
            target?.focus();
          } }, 'Try again'))].filter(Boolean));
    }
  };
  await draw();
}

export async function publicProject(main, api, path) {
  document.title = 'Project · ItFtI';
  main.classList.add('project-page');
  const route = parseProjectPath(path);
  if (!route) {
    main.append(el('h1', {}, 'This project address is incomplete'));
    return;
  }
  const { actor, key, theoryKey } = route;
  main.append(notice('Reading the project from the account that holds it…'));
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
      // Name the new page only when it really started from this one and its
      // account isn't hidden. Otherwise the page just says it moved.
      const moved = await verifiedMove(api, project, `at://${did}/${PROJECT}/${key}`);
      if (!main.isConnected) return;
      main.replaceChildren(el('h1', {}, 'This page moved'), ...(moved ? [el('p', { className: 'lede' },
        link(projectPath(moved.did, moved.key), `Go to ${moved.name}`), `, now held by ${moved.holder}.`)] : []));
      return;
    }
    const projectUri = `at://${did}/${PROJECT}/${key}`;
    document.title = `${project.name} · ItFtI`;
    // The holder's organisation profile, only when the holder runs the project
    // (#136). Started now so a quick answer is in the first paint.
    const organisationRead = !project.unclaimed && !theoryKey ? readOrganisation(api, did).catch(() => null) : null;
    const [holder, publisher] = await Promise.all([
      project.unclaimed && projectPageHolder(api, did),
      !project.unclaimed && !theoryKey && accountLabel(api, did),
    ]);
    if (!main.isConnected) return;
    if (theoryKey) {
      const theory = await api.readTheory(did, theoryKey);
      if (!main.isConnected) return;
      const record = theory && validateProjectRecord(THEORY, theory.record);
      const selected = record?.project.uri === projectUri && allowsTheoryView(record.view, project) ? record : null;
      main.replaceChildren(...[el('h1', { className: H1 }, project.name),
        holder && unclaimedNotice(project, holder, !!selected), link(projectPath(did, key), 'Back to the project'),
        theorySection(selected, holder, { version: true, projectName: project.name, pageUrl: projectPath(did, key) })].filter(Boolean));
      return;
    }
    const contributors = el('div');
    const funding = el('div', {}, el('p', { className: 'hint' }, 'Reading funding…'));
    // What people using Hypercerts apps say about the page, after Funding (#140).
    const othersSay = el('div');
    const organisation = el('div', { className: 'organisation-slot' });
    const organisationEarly = organisationRead && await quickly(organisationRead);
    if (organisationEarly) organisation.replaceChildren(organisationView(organisationEarly, did));
    const theory = el('div', {}, notice('Reading the theory of change…'));
    const readings = el('div');
    const disclosure = holder && unclaimedNotice(project, holder, false);
    const refresh = () => {
      main.replaceChildren();
      void publicProject(main, api, path);
    };
    const offered = project.offeredTo && signedInHint() === project.offeredTo
      && offerPrompt(project, projectUri, (holder || await projectPageHolder(api, did)).name);
    if (!main.isConnected) return;
    // The account that holds the page gets an edit link and, once funding is
    // read, a list of what the page doesn't have yet.
    const own = signedInHint() === did;
    const editPath = `/projects/edit/${encodeURIComponent(key)}`;
    const ownHandle = own ? (holder ? holder.handle : publisher) : '';
    const missing = el('div');
    main.replaceChildren(...[el('h1', { className: H1 }, project.name), disclosure || projectByline(did, publisher, project, own ? editPath : ''), organisation,
      own && disclosure && el('p', { className: 'hint project-byline' }, link(editPath, 'Edit this page', { className: `owner-edit ${GHOST}` })),
      offered, ...projectDetails(project, holder), own && missing, funding, othersSay, contributors, theory, readings,
      projectSource(project, projectUri, result.source, refresh, publisher || holder?.label)].filter(Boolean));
    // Funding decides the first gap, so the panel waits for it, and is drawn again after a retry.
    const fillMissing = (count) => {
      if (!own || !missing.isConnected) return;
      const gaps = [
        count === 0 && [`${editPath}#funding`, 'Add funding'],
        !project.reports?.length && [`${editPath}#reports`, 'Link a report'],
        !project.supportProfile && !project.unclaimed && [`${editPath}#support`, 'Add a support link'],
      ].filter(Boolean);
      missing.replaceChildren(...(gaps.length ? [dz(missingPanel(ownHandle, 'page', gaps), OWNER)] : []));
    };
    const fundingShown = showFunding(funding, api, did, projectUri, project, holder, fillMissing);
    await Promise.all([
      showTheory(theory, api, did, key, projectUri, project, holder, ownHandle).then(record => {
        if (record && disclosure?.isConnected) disclosure.querySelector('.project-reading-attribution').hidden = false;
      }),
      project.contributors?.length && showContributors(contributors, api, project, projectUri),
      fundingShown,
      showHypercerts(othersSay, api, projectUri),
      organisationRead && organisationEarly === undefined && showOrganisation(organisation, api, did, organisationRead),
      (project.movedFrom ? verifiedOrigin(api, project, projectUri) : Promise.resolve(null)).then(origin => {
        if (main.isConnected) showOrigin(main, origin);
        if (!project.unclaimed && project.readings?.length) {
          return showReadings(readings, api, project.readings, [projectUri, origin?.uri].filter(Boolean), project.name);
        }
      }),
    ]);
    // Say what each cited record is, once the sections that cite them are in.
    if (main.isConnected) await previewRecords(main, api);
  } catch (error) {
    if (main.isConnected) main.replaceChildren(el('h1', {}, error instanceof InvalidProjectRecord
      ? "This project record can't be shown" : 'The project could not be loaded'));
  }
}
