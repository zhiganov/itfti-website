import { badge, button, buttonGroup, buttonLink, collapse, el, link, notice } from './dom.js';
import { CONTACT_EMAIL, CONTACT_MAIL } from './config.js';
import { httpsUrl, profilePath, validDid } from './profile.js';
import { linkedText, reportView } from './views.js';
import { evidenceLink, previewRecords } from './evidence.js';
import { showHypercerts } from './hypercerts.js';
import { showSharedWork } from './shared-work.js';
import { organisationView, quickly, readOrganisation, showOrganisation } from './organisation.js';
import { contributorHidden, suppressedDids } from './moderation.js';
import {
  allowsTheoryView, funderHost, funderPath, fundingForProject, handoverAgrees, InvalidProjectRecord, parseProjectPath, PROJECT, THEORY, projectPageHolder,
  permanentProjectPath, projectPath, recordRef, sortFunding, validateProjectRecord,
} from './projects.js';
import { HandleNotFoundError } from './api.js';
import { handleGoneMessage, knownHandle } from './addresses.js';
import { supportCounts, tocLinks } from './toc-mermaid.mjs';
import { theoryDiagram } from './theory-diagram.js';
import { theoryKind } from './flywheel.js';
import { areaTags } from './area-view.js';
import { signedInHint } from './signed-in.js';
import { handleOf, NO_HANDLE } from './account-names.js';
import { guildPath, supportedByLine } from './guilds.js';
import { liveProjectName } from './project-ref.js';
import { confirmedLine, confirmPath, partDetails, partPlacement, partProject, partsByProject } from './contributions.js';

const dates = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' });

export function recordDate(createdAt) {
  return el('time', { datetime: createdAt }, dates.format(new Date(createdAt)));
}

function section(title, ...body) {
  return el('section', { className: 'work-section' }, el('h2', {}, title), body);
}

// "Couldn't load." and a Try again button, for a part of the page that can
// be read again on its own.
export function loadFailed(text, onRetry) {
  return el('p', { className: 'hint load-failed', role: 'status' }, text, ' ', button('Try again', { kind: 'secondary', size: 'sm', onClick: onRetry }));
}

// The owner's view of their own page: next steps visitors never see. The
// signed-in hint lives on this device and isn't a sign-in, so the panel names
// the account it was left for; the editor checks the real sign-in.
export function ownerPanel(handle, ...body) {
  return el('aside', { className: 'project-offer owner-panel', 'aria-label': 'For you only' }, ...body,
    typeof handle === 'string' && handle.startsWith('@') && el('p', { className: 'hint' }, `You: ${handle}`));
}

// What a page doesn't have yet, a button for each.
export function missingPanel(handle, missing) {
  const group = buttonGroup(...missing.map(([href, label]) => buttonLink(href, label, { kind: 'secondary', size: 'sm' })));
  group.classList.add('owner-add');
  return ownerPanel(handle, el('p', {}, el('strong', {}, 'Only you see this.')), group);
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
// A theory's evidence: a web page, or a cited record (a dataset, a post…)
// that previewRecords describes once the page has loaded (#138).
function sourceLink({ title, url }) {
  if (!url) return title;
  return evidenceLink(url, title);
}

function linkDetails(entry) {
  return [
    entry.mechanism && el('p', {}, el('span', { className: 'toc-detail-label' }, 'How: '), entry.mechanism),
    entry.assumptions.length > 0 && el('p', {}, el('span', { className: 'toc-detail-label' }, 'Assumes: '), entry.assumptions.join('; ')),
    // Cited records get a preview line, so they're listed one per line.
    entry.evidence.length > 0 && (entry.evidence.some(({ url }) => typeof url === 'string' && url.startsWith('at://'))
      ? el('div', { className: 'toc-evidence' }, el('span', { className: 'toc-detail-label' }, 'Evidence:'),
        el('ul', { className: 'plain-links' }, entry.evidence.map((source) => el('li', {}, sourceLink(source)))))
      : el('p', {}, el('span', { className: 'toc-detail-label' }, 'Evidence: '),
        entry.evidence.map((source, index) => [index > 0 && ', ', sourceLink(source)]))),
    ...entry.notes.map(({ label, note }) => el('p', {}, el('span', { className: 'toc-detail-label' }, `${label}: `), note)),
  ];
}

// One short line per link, in the diagram's words. Its full wording, how,
// assumptions and evidence unfold inside it.
function linkItem(entry, sameSupport) {
  const line = [`${entry.fromShort} → ${entry.toShort}`, !sameSupport && ` · ${entry.support}`, entry.condition && ' · Condition'];
  const full = (entry.from !== entry.fromShort || entry.to !== entry.toShort) && el('p', {}, `${entry.from} → ${entry.to}.`);
  const details = linkDetails(entry).filter(Boolean);
  if (!full && !details.length) return el('li', {}, el('p', { className: 'toc-claim' }, line));
  return el('li', {}, collapse(line, { className: 'toc-link' }, full, details));
}

const sourcesOf = (record) => [...new Map(record.links.flatMap(({ evidence = [] }) => evidence)
  .map((source) => [source.url || source.title, source])).values()];

// The diagram leads. Every link in words stays on the page, folded under it,
// as the diagram's text alternative. A reconstruction says who wrote it first,
// how it was made last, and what the project can do about it.
function theoryContent(record, { holder = null, projectName = '', subject = 'project' } = {}) {
  const links = tocLinks(record);
  const sameSupport = new Set(links.map(({ support }) => support)).size === 1;
  const sources = sourcesOf(record);
  const name = projectName || 'the project';
  return [
    holder && el('p', { className: 'toc-byline' }, `Reconstructed by ${holder.label || holder.name}. Not confirmed by ${name}.`),
    el('p', { className: 'hint' }, record.createdAt && ['Published ', recordDate(record.createdAt)], record.createdAt && record.period && ' · ', record.period),
    record.uncertainty && el('p', { className: 'toc-uncertainty' }, el('strong', {}, 'Main uncertainty: '), record.uncertainty),
    el('p', { className: 'toc-support' }, supportLine(record),
      supportCounts(record).some(({ label }) => label !== 'not checked yet')
        && el('span', { className: 'hint' }, 'The author’s judgement, not measurements.')),
    links.length > 0 && theoryDiagram(record, { subject }),
    links.length > 0 && collapse(`All links as text (${links.length})`, { className: 'toc-words' },
      el('ol', { className: 'toc-claims', 'aria-label': theoryKind(record) === 'flywheel' ? 'Flywheel in words' : 'Theory of change in words' }, links.map((entry) => linkItem(entry, sameSupport)))),
    // The project's or guild's own theory says how it was made too, so
    // nothing is published that the preview didn't show (itfti-server#103).
    !holder && record.method && collapse('How it was made', { className: 'toc-method' }, el('p', {}, record.method)),
    holder && el('section', { className: 'toc-about', 'aria-label': 'About this reconstruction' },
      collapse('How it was reconstructed',
        el('p', {}, `${holder.name} wrote it from outside the project.`),
        record.method ? el('p', {}, record.method) : el('p', { className: 'hint' }, 'It doesn’t say how it was made.'),
        sources.length > 0 && el('p', {}, 'Sources it cites: ', sources.map((source, index) => [index > 0 && ', ', sourceLink(source)]), '.'))),
  ];
}

// The one way to ask for an unclaimed page: an email to ItFtI, saying which page.
function claimMailto(projectName = '', pageUrl = '') {
  return `${CONTACT_MAIL}?subject=${encodeURIComponent(`${projectName || 'A project'} on ItFtI`)}${pageUrl
    ? `&body=${encodeURIComponent(`I run ${projectName || 'this project'}. About this page: ${window.location.origin}${pageUrl}`)}` : ''}`;
}

// On an unclaimed page, what the outside account linked is said to be theirs,
// and its support link isn't shown: nobody should give through a route the
// project didn't set (itfti-website#147).
// A guild page shows the same details, with its own support button.
// afterStatus is a slot drawn under the status, such as "Supported by".
export function projectDetails(record, holder = null, { supportLabel = 'Support this project', linksLabel = 'Project links', afterStatus = null } = {}) {
  const linkedBy = record.unclaimed && holder && el('p', { className: 'linked-by' }, badge(`Linked by ${holder.label || holder.name}`));
  return [
    record.summary && el('p', { className: 'work-summary' }, linkedText(record.summary)),
    record.status && el('p', { className: 'hint' }, 'Status: ', record.status),
    afterStatus,
    areaTags(record.areas),
    record.links?.length > 0 && section(linksLabel, linkedBy, el('ul', { className: 'plain-links' },
      record.links.map(entry => el('li', {}, link(httpsUrl(entry.url), entry.label))))),
    record.reports?.length > 0 && section('Reports & learning', linkedBy && linkedBy.cloneNode(true),
      el('p', { className: 'hint reports-note' }, 'Basis set by the author.'),
      el('ul', { className: 'reports' }, record.reports.map(reportView))),
    record.supportProfile && !record.unclaimed && section('Support', buttonLink(httpsUrl(record.supportProfile), supportLabel)),
  ];
}

function accountLabel(api, did) {
  return api.readIdentity(did).then(identity => handleOf(identity) || NO_HANDLE, () => NO_HANDLE);
}

function lastUpdate(project) {
  return recordDate(project.updatedAt || project.createdAt);
}

const outcomeLabels = { rejected: 'Not funded', pending: 'Waiting for a decision', withdrawn: 'Withdrawn' };
export const amountText = ({ value, currency }) => {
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
  return el('li', {}, el('strong', {}, funder),
    details.length > 0 && el('span', { className: 'hint' }, ` · ${details.join(' · ')}`),
    record.outcome !== 'awarded' && el('p', { className: 'hint' }, outcomeLabels[record.outcome] || record.outcome),
    record.evidence && el('p', {}, evidenceLink(record.evidence, ['Evidence', el('span', { className: 'sr-only' }, ` for ${fundingLabel(record)}`)])));
}

// Said in full on unclaimed pages, and in the editor's preview of them.
export function fundingAttribution(holder, projectName) {
  return el('p', { className: 'funding-attribution' },
    `Stated by ${holder || 'the account that made this page'}. Not confirmed by ${projectName || 'the project'}.`);
}

// On an unclaimed page the holder's statements show only with public evidence,
// and the page says in so many words who makes them.
export function fundingSection(entries, { unclaimed = false, holder = '', projectName = '' } = {}) {
  const sorted = sortFunding(unclaimed ? entries.filter(({ record }) => record.evidence) : entries);
  const awarded = sorted.filter(({ record }) => record.outcome === 'awarded');
  const other = sorted.filter(({ record }) => record.outcome !== 'awarded');
  if (!sorted.length) return null;
  return section('Funding',
    unclaimed ? fundingAttribution(holder, projectName) : el('p', {}, badge('Stated by the project')),
    awarded.length > 0 && [el('h3', { className: 'funding-group' }, 'Awarded'),
      el('ul', { className: 'plain-links funding-list' }, awarded.map(fundingItem))],
    other.length > 0 && [el('h3', { className: 'funding-group' }, 'Other applications'),
      el('ul', { className: 'plain-links funding-list' }, other.map(fundingItem))]);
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
      slot.replaceChildren(loadFailed('Couldn’t load funding.', async () => {
        await showFunding(slot, api, did, projectUri, project, holder, onShown);
        // Keep focus here: the section on success, else the new Try again.
        const target = slot.querySelector('h2') || slot.querySelector('button');
        if (target) {
          if (target.tagName === 'H2') target.setAttribute('tabindex', '-1');
          target.focus();
        } else slot.parentElement?.querySelector('.owner-add a')?.focus();
      }));
    }
    onShown(null);
    return null;
  }
}

// "Supported by Lantern Guild and Open Facilitation Library." under the
// status, each guild linked to its page (#162, slice 3). Filled in when the
// index answers; focus stays where it is.
export function showSupportedBy(slot, entries, holder, claimed) {
  const line = supportedByLine(entries, { holder, claimed });
  if (!line || !slot.isConnected) return;
  slot.replaceChildren(...line.parts.map(part => (typeof part === 'string' ? part : link(guildPath(part.did), part.name))),
    line.note ? ' The project hasn’t confirmed this.' : '');
  slot.hidden = false;
}

// The holder's edit button. Its name starts with what it shows, "Edit".
const editButton = (href, label) => buttonLink(href, 'Edit', { kind: 'quiet', size: 'sm', className: 'owner-edit', 'aria-label': label });

export function projectByline(did, label, project, editPath = '') {
  return el('p', { className: 'hint project-byline' },
    'Published by ', link(profilePath(did), label), '. Updated ', lastUpdate(project), '.',
    editPath && [' ', editButton(editPath, 'Edit this project')]);
}

// "About this record", which closes a project or guild page: who published
// it, then Source record, Permanent link (the DID address, which outlives a
// handle change, #163) and Refresh, and the record's address folded away.
export function recordColophon({ lines, source, permanent, uri, onRefresh }) {
  return el('section', { className: 'record-source' },
    el('h2', {}, 'About this record'),
    lines,
    buttonGroup(source && buttonLink(source, 'Source record', { kind: 'quiet', size: 'sm' }),
      permanent && buttonLink(permanent, 'Permanent link', { kind: 'quiet', size: 'sm', 'data-permanent': '', 'aria-describedby': 'permanent-link-hint' }),
      button('Refresh', { kind: 'quiet', size: 'sm', onClick: onRefresh })),
    permanent && el('p', { className: 'hint', id: 'permanent-link-hint' }, 'Keeps working if the handle changes.'),
    collapse('Record address', el('p', { className: 'record-uri' }, uri)));
}

// Names who published the record. A claimed page already gives the date in
// its byline, so only an unclaimed page repeats it here.
export function projectSource(project, projectUri, source, onRefresh, publisher = '') {
  const who = publisher ? `${publisher}, ` : '';
  const ref = recordRef(projectUri, PROJECT);
  const permanent = ref && validDid(ref.actor) ? permanentProjectPath(ref.actor, ref.key) : '';
  return recordColophon({
    lines: [el('p', {}, project.unclaimed
      ? `Published by ${who}the account that made this page, not by the project. Claims and linked reports belong to their authors; ItFtI does not certify them.`
      : `${publisher ? `Published by ${publisher}. ` : ''}Not certified by ItFtI.`),
    project.unclaimed && el('p', {}, 'Updated ', lastUpdate(project), '.')],
    source, permanent, uri: projectUri, onRefresh,
  });
}

export async function contributorSection(api, contributors, unclaimed, projectUri = '', holderName = '') {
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
  return names.some(Boolean) ? section('Contributors',
    el('p', {}, badge(!unclaimed ? 'Named by the project' : holderName ? `Named by ${holderName}` : 'Named by the account that made this page')),
    el('ul', { className: 'plain-links' }, names)) : null;
}

async function showContributors(slot, api, project, projectUri, holder) {
  const view = await contributorSection(api, project.contributors, project.unclaimed, projectUri, holder?.label || holder?.name);
  if (slot.isConnected && view) slot.replaceChildren(view);
}

export function unclaimedNotice(project, holder, hasTheory, pageUrl = '') {
  return el('aside', { className: 'project-disclosure', 'aria-label': 'Unclaimed project' },
    el('p', {}, el('strong', {}, holder.name),
      holder.did && holder.handle?.startsWith('@') && holder.handle !== holder.name && [' (', link(profilePath(holder.did), holder.handle), ')'],
      ' made this page. ',
      project.name, " hasn't claimed it",
      el('span', { className: 'project-reading-attribution', hidden: !hasTheory }, " and didn't write the theory of change below"), '.'),
    el('p', { className: 'claim-line' }, `Run ${project.name}? Ask for this page to be handed to you. `,
      buttonLink(claimMailto(project.name, pageUrl), 'Email us', { kind: 'secondary', size: 'sm', 'aria-label': `Email us at ${CONTACT_EMAIL}` })));
}

export function projectTheories(theories, projectUri, project) {
  // A project edit changes its CID, but it is still the same project.
  return theories.filter(({ record }) => record.project.uri === projectUri && allowsTheoryView(record.view, project))
    .sort((left, right) => Date.parse(right.record.createdAt) - Date.parse(left.record.createdAt) ||
      right.key.localeCompare(left.key));
}

// Each kind of theory has its own heading (ttW#211); a reconstruction adds who wrote it.
const kindTitles = { impact: 'Theory of change', flywheel: 'Flywheel: how each turn reinforces the next' };
export const theoryTitle = (holder, kind = 'impact') => holder ? `${kindTitles[kind]}, reconstructed by ${holder.name}` : kindTitles[kind];

// A project without a theory of change shows no theory section to visitors:
// an absence is not news about the project. Its own address still says so.
// subject is 'project' or 'guild' (#178): whose work its diagram runs from.
export function theorySection(record, holder, { version = false, projectName = '', subject = 'project' } = {}) {
  const kind = holder ? 'reconstructed theory of change' : 'stated theory of change';
  if (!record && !version) return null;
  const view = section(theoryTitle(holder, record ? theoryKind(record) : 'impact'), record ? [
    el('h3', {}, record.title),
    theoryContent(record, { holder, projectName, subject }),
  ] : el('p', {}, `No ${kind} at this address.`));
  view.classList.add('toc-section');
  return view;
}

// Only for the signed-in account that holds the project. A guild's holder
// gets the same panel, linking to the guild's theory editor (#178).
export function startTheory(holder, href, handle) {
  return ownerPanel(handle,
    el('p', {}, el('strong', {}, 'Only you see this.'), ' ', holder ? 'You haven’t reconstructed this project’s theory of change yet.'
      : 'No theory of change yet.'),
    buttonLink(href, holder ? 'Add a reconstructed theory of change' : 'Add a theory of change', { kind: 'secondary' }));
}

// The newest theory of change, then its earlier versions, then the newest
// flywheel and its earlier versions (ttW#211). theories are newest first and
// already belong to the page. A guild page draws the same (#178).
export function theoryViews(theories, { holder = null, projectName = '', versionPath, start = null, subject = 'project' }) {
  const [current, ...earlier] = theories.filter(({ record }) => theoryKind(record) === 'impact');
  const [flywheel, ...earlierFlywheels] = theories.filter(({ record }) => theoryKind(record) === 'flywheel');
  const versions = (title, entries) => entries.length > 0 && section(title, el('ul', { className: 'plain-links' },
    entries.map(({ key: earlierKey, record }) => el('li', {},
      link(versionPath(earlierKey), [recordDate(record.createdAt), ': ', record.title])))));
  return {
    views: [current ? theorySection(current.record, holder, { projectName, subject }) : start, versions('Earlier versions', earlier),
      flywheel && theorySection(flywheel.record, holder, { projectName, subject }),
      versions('Earlier versions of the flywheel', earlierFlywheels)].filter(Boolean),
    shown: current?.record || flywheel?.record,
  };
}

async function showTheory(slot, api, did, key, projectUri, project, holder, handle) {
  try {
    const all = await api.listTheories(did);
    if (!slot.isConnected) return;
    const theories = projectTheories(all, projectUri, project);
    const { views, shown } = theoryViews(theories, {
      holder, projectName: project.name, versionPath: (earlierKey) => projectPath(did, key, earlierKey),
      start: signedInHint() === did ? startTheory(holder, `/projects/edit/${encodeURIComponent(key)}?add=${holder ? 'reading' : 'theory'}`, handle) : null,
    });
    slot.replaceChildren(...views);
    return shown;
  } catch {
    if (slot.isConnected) {
      slot.replaceChildren(section(theoryTitle(holder), loadFailed('Couldn’t load.', async () => {
        await showTheory(slot, api, did, key, projectUri, project, holder, handle);
        // Keep focus here: the first heading on success, else the new Try again.
        const target = slot.querySelector('.load-failed button') || slot.querySelector('h2');
        if (target?.tagName === 'H2') target.setAttribute('tabindex', '-1');
        target?.focus();
      })));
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
  return collapse(label, { className: 'toc-reading' },
    el('h3', {}, record.title), theoryContent(record, { holder: { name: author }, projectName }));
}

// A page started from an offered one can keep the readings of the page it
// replaced, once the handover is complete.
async function showReadings(slot, api, readings, projectUris, projectName = '') {
  const views = await Promise.all(readings.map(reference => readingView(api, reference, projectUris, projectName)));
  if (slot.isConnected && views.some(Boolean)) {
    slot.replaceChildren(section('Reconstructed by others',
      projectName && el('p', {}, badge(`Not confirmed by ${projectName}`)), views));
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
  published.after(el('p', { className: 'record-origin' }, 'Moved here from ',
    link(projectPath(origin.did, origin.key), origin.pageName), ` (${origin.name}).`));
}

// Shown only to the account a page is offered to. The hint is not a sign-in;
// the editor checks the offer against the real session.
function offerPrompt(project, projectUri, holderName) {
  return el('aside', { className: 'project-offer', 'aria-label': 'Offered to you' },
    el('p', {}, el('strong', {}, `${holderName} offered you this page.`)),
    buttonLink(`/projects/edit/new?from=${encodeURIComponent(projectUri)}`, 'Start your page from it'),
    el('p', { className: 'hint' }, `Don’t want it? Tell ${holderName}.`));
}

// A project that names this person, with who named them. An unclaimed page's
// naming is said in full, at body size, as on funder pages.
export function contributionItem(entry, part) {
  const { did, key, record } = entry;
  const holder = handleOf(entry) || entry.displayName?.trim() || NO_HANDLE;
  return projectListItem(projectPath(did, key), record,
    // The holder links to their profile, as on area pages, so readers can check who made the claim.
    record.unclaimed && el('p', { className: 'contribution-source' }, 'Named by ',
      validDid(did) ? link(profilePath(did), holder) : holder, ', which made this page. The project hasn’t claimed it.'),
    part ? confirmedLine(part.record) : !record.unclaimed && el('p', { className: 'hint' }, 'Named by the project; not confirmed.'));
}

// A part this person published for a project that doesn't name them.
// The provenance is said in full at body size, as for unclaimed pages. When the
// project page can't be checked (moved or gone), only who described it is said.
// `record` is the live project page, when it was read: its name wins over the
// copy saved in the part (#162).
export function otherPartItem(part, own, { checked = true, record = null } = {}) {
  const name = liveProjectName(part.record.project, record) || 'A project';
  const ref = recordRef(partProject(part.record), PROJECT);
  return el('li', {},
    ref ? link(projectPath(ref.actor, ref.key), name) : el('strong', {}, name),
    el('p', {}, part.record.role),
    partDetails(part.record) && el('p', { className: 'hint' }, partDetails(part.record)),
    el('p', { className: 'contribution-source' }, checked ? `Described by them. ${name} doesn’t list them as a contributor.` : 'Described by them.'),
    own && ref && el('p', { className: 'part-actions' },
      buttonLink(confirmPath(partProject(part.record)), 'Change your part', { kind: 'quiet', size: 'sm', 'aria-label': `Change your part in ${name}` }),
      buttonLink(confirmPath(partProject(part.record), { remove: true }), 'Remove your part', { kind: 'quiet', size: 'sm', 'aria-label': `Remove your part in ${name}` })));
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
            buttonLink(confirmPath(uri), 'Change your part', { kind: 'quiet', size: 'sm', 'aria-label': `Change your part in ${record.name}` }),
            buttonLink(confirmPath(uri, { remove: true }), 'Remove your part', { kind: 'quiet', size: 'sm', 'aria-label': `Remove your part in ${record.name}` }))
          : buttonLink(confirmPath(uri), `Confirm your part in ${record.name}`, { kind: 'secondary', size: 'sm' }),
        el('p', {}, link(mailto(record, href), `Ask to hide me on ${record.name}`)));
    })),
    el('p', { className: 'hint' }, 'Don’t want to be shown on one? Ask ItFtI to hide it: we stop showing you on that project’s page and on this list. The project’s own record isn’t changed. The hide links open an email; you can also write to ', link(CONTACT_MAIL, CONTACT_EMAIL), ' with the project’s address.'));
  panel.classList.add('named-prompt');
  return panel;
}

// Long lists show a batch at a time, as area pages do: "More" adds the next
// batch and moves focus to its first row.
const LIST_BATCH = 12;

function batchedList(items, rowFor) {
  const list = el('ul', { className: 'plain-links project-list' });
  let shown = 0;
  const more = button('More', { kind: 'secondary', onClick: () => showNext(true) });
  // daisyUI's .btn display beats the hidden attribute, so its row is hidden instead.
  const moreRow = el('div', { className: 'list-more', hidden: true }, more);
  function showNext(focus) {
    const rows = items.slice(shown, shown + LIST_BATCH).map(rowFor);
    shown += rows.length;
    list.append(...rows);
    moreRow.hidden = shown >= items.length;
    if (focus) rows[0]?.querySelector('a')?.focus();
  }
  showNext(false);
  return [list, moreRow];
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
      if (placement === 'moved') return { part, checked: false, record: page.record };
      // A page that names them but isn't in the index yet still shows as confirmed.
      if (placement === 'confirmed') return { late: { did: ref.actor, key: ref.key, uri, record: page.record, handle: '' }, part };
      return { part, checked: true, record: page.record };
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
      batchedList(named, (entry) => contributionItem(entry, parts.get(entry.uri))),
      own && namedPrompt(named, did, parts, handle)));
    if (others.length) slot.append(section('Other contributions',
      el('ul', { className: 'plain-links project-list' }, others.map(({ part, checked, record }) => otherPartItem(part, own, { checked, record })))));
  } catch {
    if (slot.isConnected) {
      slot.append(loadFailed('Couldn’t load contributions.', async () => {
        await showContributions(slot, api, did, { hasProfile, handle });
        // Keep focus in the section: its heading on success, else the new Try again.
        const heading = slot.querySelector('h2');
        if (heading) {
          heading.setAttribute('tabindex', '-1');
          heading.focus();
        } else slot.querySelector('button')?.focus();
      }));
    }
  }
}

export async function showProfileProjects(main, api, did, { hasProfile = true, record = null, handle = '' } = {}) {
  // Both sections wait, hidden, behind one "Loading…" and appear together once
  // both reads finish, so the page moves once rather than twice (#122).
  const slot = el('div', { hidden: true });
  const contributions = el('div', { hidden: true });
  const loading = el('p', { className: 'hint profile-lists-loading', role: 'status' }, 'Loading…');
  // Provenance closes the page, as on project pages.
  const source = main.querySelector(':scope > .record-source');
  if (source) source.before(loading, slot, contributions);
  else main.append(loading, slot, contributions);
  const contributionsRead = showContributions(contributions, api, did, { hasProfile, handle });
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
      slot.replaceChildren(...[missing.length && missingPanel(handle, missing),
        projects.length && section('Projects', el('ul', { className: 'plain-links project-list' }, projects.map(({ key, record: project }) =>
          projectListItem(projectPath(did, key), project))))].filter(Boolean));
    } catch {
      if (!slot.isConnected) return;
      const missing = own ? gaps(null) : [];
      slot.replaceChildren(...[missing.length && missingPanel(handle, missing),
        loadFailed('Couldn’t load projects.', async () => {
          await draw();
          // Keep focus here: the Projects heading on success, else the new Try again.
          const target = slot.querySelector('h2') || slot.querySelector('[role="status"] button') || slot.querySelector('.owner-add a');
          if (target?.tagName === 'H2') target.setAttribute('tabindex', '-1');
          target?.focus();
        })].filter(Boolean));
    }
  };
  // The person's own projects come from their account's server; "Named as a
  // contributor" also needs the index. Wait for both so the page moves once,
  // but only briefly: a slow index must not hold back the Projects list
  // (itfti-server#103). The contributions section then appears when it's ready.
  const drawn = draw();
  await Promise.all([drawn, quickly(contributionsRead, 2500)]);
  loading.remove();
  slot.hidden = false;
  contributions.hidden = false;
}

export async function publicProject(main, api, path, options = {}) {
  document.title = 'Project · ItFtI';
  // project-view marks the public page only; the editor shares project-page.
  main.classList.add('project-page', 'project-view');
  const route = parseProjectPath(path);
  if (!route) {
    main.append(el('h1', {}, 'This project address is incomplete'));
    return;
  }
  const { actor, key, theoryKey } = route;
  main.append(notice('Loading…'));
  try {
    let did;
    try {
      did = await api.resolveDid(actor);
    } catch (error) {
      if (!(error instanceof HandleNotFoundError)) throw error;
      // An old handle: say so, without a Try again that can't help.
      if (main.isConnected) main.replaceChildren(el('h1', { tabindex: '-1' }, 'Couldn’t load.'), notice(handleGoneMessage(actor), true));
      return;
    }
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
      main.replaceChildren(el('h1', {}, 'This page moved'), ...(moved ? [
        el('p', { className: 'lede' }, buttonLink(projectPath(moved.did, moved.key), `Go to ${moved.name}`)),
        el('p', { className: 'hint moved-holder' }, `Now held by ${moved.holder}`)] : []));
      return;
    }
    const projectUri = `at://${did}/${PROJECT}/${key}`;
    // Guilds that say they support the page, read alongside everything else.
    // Any failure just leaves the line out.
    const supportsRead = theoryKey ? null : api.supportsFor(projectUri).catch(() => []);
    document.title = `${project.name} · ItFtI`;
    // The holder's organisation profile, only when the holder runs the project
    // (#136). Started now so a quick answer is in the first paint.
    const organisationRead = !project.unclaimed && !theoryKey ? readOrganisation(api, did).catch(() => null) : null;
    const [holder, publisher] = await Promise.all([
      project.unclaimed && projectPageHolder(api, did),
      !project.unclaimed && !theoryKey && accountLabel(api, did),
      // A theory version names no one, so read the handle for the address.
      !project.unclaimed && theoryKey && !knownHandle(did) && api.readIdentity(did).catch(() => null),
    ]);
    if (!main.isConnected) return;
    // The address with the handle, once it is known (#163).
    const here = projectPath(did, key, theoryKey);
    if (knownHandle(did)) options.showAddress?.(here);
    if (theoryKey) {
      const theory = await api.readTheory(did, theoryKey);
      if (!main.isConnected) return;
      const record = theory && validateProjectRecord(THEORY, theory.record);
      const selected = record?.project.uri === projectUri && allowsTheoryView(record.view, project) ? record : null;
      main.replaceChildren(...[el('h1', {}, project.name),
        holder && unclaimedNotice(project, holder, !!selected, projectPath(did, key)), link(projectPath(did, key), 'Back to the project'),
        theorySection(selected, holder, { version: true, projectName: project.name, pageUrl: projectPath(did, key) })].filter(Boolean));
      await previewRecords(main, api);
      return;
    }
    const contributors = el('div');
    // Members' shared work, when a group holds the page (#117).
    const sharedWork = el('div');
    const funding = el('div', {}, el('p', { className: 'hint' }, 'Loading…'));
    // What people using Hypercerts apps say about the page, after Funding (#140).
    const othersSay = el('div');
    const organisation = el('div', { className: 'organisation-slot' });
    const organisationEarly = organisationRead && await quickly(organisationRead);
    if (organisationEarly) organisation.replaceChildren(organisationView(organisationEarly, did));
    const theory = el('div', {}, notice('Loading…'));
    const readings = el('div');
    const disclosure = holder && unclaimedNotice(project, holder, false, projectPath(did, key));
    const refresh = () => {
      main.replaceChildren();
      void publicProject(main, api, path, options);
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
    const supportedBy = el('p', { className: 'hint supported-by', hidden: true });
    main.replaceChildren(...[el('h1', {}, project.name), disclosure || projectByline(did, publisher, project, own ? editPath : ''), organisation,
      own && disclosure && el('p', { className: 'hint project-byline' }, editButton(editPath, 'Edit this page')),
      offered, ...projectDetails(project, holder, { afterStatus: supportedBy }), own && missing, funding, othersSay, contributors, sharedWork, theory, readings,
      projectSource(project, projectUri, result.source, refresh, publisher || holder?.label)].filter(Boolean));
    // Funding decides the first gap, so the panel waits for it, and is drawn again after a retry.
    const fillMissing = (count) => {
      if (!own || !missing.isConnected) return;
      const gaps = [
        count === 0 && [`${editPath}#funding`, 'Add funding'],
        !project.reports?.length && [`${editPath}#reports`, 'Link a report'],
        !project.supportProfile && !project.unclaimed && [`${editPath}#support`, 'Add a support link'],
      ].filter(Boolean);
      missing.replaceChildren(...(gaps.length ? [missingPanel(ownHandle, gaps)] : []));
    };
    const fundingShown = showFunding(funding, api, did, projectUri, project, holder, fillMissing);
    await Promise.all([
      showTheory(theory, api, did, key, projectUri, project, holder, ownHandle).then(record => {
        if (record && disclosure?.isConnected) disclosure.querySelector('.project-reading-attribution').hidden = false;
      }),
      project.contributors?.length && showContributors(contributors, api, project, projectUri, holder),
      fundingShown,
      supportsRead.then(entries => showSupportedBy(supportedBy, entries, did, !project.unclaimed)),
      showHypercerts(othersSay, api, projectUri),
      showSharedWork(sharedWork, api, did, { path: here, onSignInAgain: options.signInAgain }),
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
    if (!main.isConnected) return;
    if (error instanceof InvalidProjectRecord) main.replaceChildren(el('h1', {}, "This project record can't be shown"));
    else {
      main.replaceChildren(el('h1', { tabindex: '-1' }, 'Couldn’t load.'), buttonGroup(button('Try again', { kind: 'secondary', onClick: () => {
        main.replaceChildren();
        void publicProject(main, api, path, options);
      } })));
    }
  }
}
