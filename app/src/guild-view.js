import { badge, button, buttonGroup, buttonLink, el, link, notice } from './dom.js';
import { profilePath } from './profile.js';
import { HandleNotFoundError } from './api.js';
import { handleGoneMessage, knownHandle } from './addresses.js';
import { suppressedDids } from './moderation.js';
import { allowsTheoryView, InvalidProjectRecord, PROJECT, projectPageHolder, projectPath, THEORY, validateProjectRecord } from './projects.js';
import {
  loadFailed, projectDetails, projectListItem, projectTheories, recordColophon, recordDate, startTheory, theorySection, theoryTitle, theoryViews,
} from './project-view.js';
import {
  GUILD_THEORY_EDIT_PATH, guildName, guildPath, guildRecordUri, guildTheoryPath, InvalidGuildRecord, parseGuildPath, parseGuildTheoryPath,
  permanentGuildPath, sortSupports, supportEnded, supportedPage, supportPeriod,
} from './guilds.js';
import { previewRecords } from './evidence.js';
import { signedInHint } from './signed-in.js';

// How many project pages a guild page reads at once.
const PAGE_READS = 4;

async function mapLimited(items, limit, task) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await task(items[index], index);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

// The project page a support points at: { record } when it was read,
// { missing: true } when it can't be found or read, or {} when the support
// names no project page (or one ItFtI doesn't show), so only its name shows.
export async function readSupportedPage(api, record) {
  const page = supportedPage(record);
  if (!page || suppressedDids.has(page.did)) return {};
  try {
    const result = await api.readProject(page.did, page.key);
    if (!result) return { missing: true };
    return { ...page, record: validateProjectRecord(PROJECT, result.record) };
  } catch {
    return { missing: true };
  }
}

// The guild record's own parts, as its page shows them under the byline.
// The editor's preview draws the same.
export const guildDetails = (group) => projectDetails(group, null, { supportLabel: 'Support this guild', linksLabel: 'Guild links' }).filter(Boolean);

export const guildByline = (did, holder, group) => el('p', { className: 'hint project-byline' },
  'Guild by ', link(profilePath(did), holder.label), '. Updated ', recordDate(group.updatedAt || group.createdAt), '.');

// A list of supported projects, as the guild page shows it.
export const supportList = (...items) => el('ul', { className: 'plain-links project-list guild-supports' }, ...items);

// One supported project. One-sided: the row says nothing the project agreed to.
export function supportItem({ record }, page, now = Date.now()) {
  const period = supportPeriod(record);
  const ended = supportEnded(record, now);
  const extra = [
    record.covers?.trim() && el('p', { className: 'hint' }, `Covers: ${record.covers.trim()}`),
    (period || ended) && el('p', { className: 'hint support-period' }, period, period && ended && ' ', ended && badge('Ended')),
  ];
  if (page.record) return projectListItem(projectPath(page.did, page.key), page.record, ...extra);
  return el('li', {}, el('strong', {}, record.project.name),
    page.missing && el('p', { className: 'hint' }, 'Page not found.'), ...extra);
}

async function showSupports(slot, api, did) {
  slot.replaceChildren(el('p', { className: 'hint' }, 'Loading…'));
  try {
    const entries = sortSupports(await api.listSupports(did));
    const pages = await mapLimited(entries, PAGE_READS, (entry) => readSupportedPage(api, entry.record));
    if (!slot.isConnected) return;
    const now = Date.now();
    slot.replaceChildren(...(entries.length ? [
      el('p', { className: 'hint' }, 'The guild says it supports these. The projects haven’t confirmed it.'),
      supportList(entries.map((entry, index) => supportItem(entry, pages[index], now))),
    ] : [el('p', {}, 'No projects listed yet.')]));
  } catch {
    if (!slot.isConnected) return;
    slot.replaceChildren(loadFailed('Couldn’t load.', async () => {
      await showSupports(slot, api, did);
      // Keep focus here: the list on success, else the new Try again.
      const target = slot.querySelector('button') || slot.closest('section')?.querySelector('h2');
      if (target?.tagName === 'H2') target.setAttribute('tabindex', '-1');
      target?.focus();
    }));
  }
}

// The guild's own theories of change (#178): the account's theory records
// whose subject is its guild record, newest first. A guild's theory is
// always its own, so only stated theories count.
export const guildTheories = (theories, did, group) => projectTheories(theories, guildRecordUri(did), group);

// The guild's newest theory of change and flywheel, each with its earlier
// versions, drawn as a project page draws them. Visitors see nothing when
// there is none; the holder gets the project page's prompt.
async function showGuildTheory(slot, api, did, group, handle) {
  try {
    const theories = guildTheories(await api.listTheories(did), did, group);
    if (!slot.isConnected) return;
    const { views } = theoryViews(theories, {
      versionPath: (key) => guildTheoryPath(did, key), subject: 'guild',
      start: signedInHint() === did ? startTheory(null, GUILD_THEORY_EDIT_PATH, handle) : null,
    });
    slot.replaceChildren(...views);
  } catch {
    if (!slot.isConnected) return;
    slot.replaceChildren(el('section', { className: 'work-section' }, el('h2', {}, theoryTitle(null)), loadFailed('Couldn’t load.', async () => {
      await showGuildTheory(slot, api, did, group, handle);
      // Keep focus here: the first heading on success, else the new Try again.
      const target = slot.querySelector('.load-failed button') || slot.querySelector('h2');
      if (target?.tagName === 'H2') target.setAttribute('tabindex', '-1');
      target?.focus();
    })));
  }
}

// One version of the guild's theory, at /guild/<actor>/toc/<key>.
async function guildTheoryVersion(main, api, did, group, name, theoryKey) {
  let selected = null;
  try {
    const theory = await api.readTheory(did, theoryKey);
    const record = theory && validateProjectRecord(THEORY, theory.record);
    selected = record?.project.uri === guildRecordUri(did) && allowsTheoryView(record.view, group) ? record : null;
  } catch (error) {
    // A record the app can't show reads as no version at this address.
    if (!(error instanceof InvalidProjectRecord)) {
      if (main.isConnected) main.replaceChildren(el('h1', { tabindex: '-1' }, 'Couldn’t load.'));
      return;
    }
  }
  if (!main.isConnected) return;
  main.replaceChildren(el('h1', {}, name), link(guildPath(did), 'View guild page'),
    theorySection(selected, null, { version: true, subject: 'guild' }));
  await previewRecords(main, api);
}

export async function publicGuild(main, api, path, options = {}) {
  document.title = 'Guild · ItFtI';
  main.classList.add('project-page', 'guild-page');
  const again = () => {
    main.replaceChildren();
    void publicGuild(main, api, path, options);
  };
  const failed = (retry = true) => main.replaceChildren(el('h1', { tabindex: '-1' }, 'Couldn’t load.'),
    ...(retry ? [buttonGroup(button('Try again', { kind: 'secondary', onClick: again }))] : []));
  const version = parseGuildTheoryPath(path);
  const address = version || parseGuildPath(path);
  if (!address) {
    main.append(el('h1', {}, 'Page not found'), buttonLink('/', 'All profiles', { kind: 'secondary' }));
    return;
  }
  main.append(notice('Loading…'));
  let did = address.did;
  if (!did) {
    try {
      did = await api.resolveDid(address.handle);
    } catch (error) {
      if (!main.isConnected) return;
      // An old handle: say so, without a Try again that can't help.
      if (error instanceof HandleNotFoundError) main.replaceChildren(el('h1', { tabindex: '-1' }, 'Couldn’t load.'), notice(handleGoneMessage(address.handle), true));
      else failed();
      return;
    }
    if (!main.isConnected) return;
  }
  if (suppressedDids.has(did)) {
    main.replaceChildren(el('h1', {}, 'Page not found'), buttonLink('/', 'All profiles', { kind: 'secondary' }));
    return;
  }
  const [groupRead, holder] = await Promise.all([
    api.readGroup(did).then((value) => ({ value }), (error) => ({ error })),
    projectPageHolder(api, did),
  ]);
  if (!main.isConnected) return;
  // The address with the handle, once it is known (#163).
  if (knownHandle(did)) options.showAddress?.(version ? guildTheoryPath(did, version.theoryKey) : guildPath(did));
  if (groupRead.error) {
    failed(!(groupRead.error instanceof InvalidGuildRecord));
    return;
  }
  const { record: group, source } = groupRead.value;
  if (!group) {
    main.replaceChildren(el('h1', {}, 'No guild here'), el('p', {}, 'This account hasn’t published a guild page.'));
    return;
  }
  const name = guildName(group) || holder.handle;
  document.title = `${name} · Guild · ItFtI`;
  if (version) {
    await guildTheoryVersion(main, api, did, group, name, version.theoryKey);
    return;
  }
  const theory = el('div', { className: 'guild-theory' });
  const supports = el('div');
  main.replaceChildren(
    el('h1', {}, name),
    guildByline(did, holder, group),
    ...guildDetails(group),
    // The guild's own story first, then the projects it supports (#178).
    theory,
    el('section', { className: 'work-section' }, el('h2', {}, 'Projects it supports'), supports),
    recordColophon({
      lines: el('p', {}, `Published by ${holder.label}. Not certified by ItFtI.`),
      source, permanent: permanentGuildPath(did), uri: guildRecordUri(did), onRefresh: again,
    }),
  );
  await Promise.all([showGuildTheory(theory, api, did, group, holder.handle), showSupports(supports, api, did)]);
  // Say what each cited record is, once the theory that cites them is in.
  if (main.isConnected) await previewRecords(main, api);
}
