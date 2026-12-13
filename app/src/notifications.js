import { el, link, notice, badge, button, buttonLink, collapse } from './dom.js';
import { accountName, handleOf } from './account-names.js';
import { contributorHidden, suppressedDids } from './moderation.js';
import { projectPath, THEORY } from './projects.js';
import { profilePath } from './profile.js';
import { handoversFor, offerRow, pendingRow, waitingRow } from './handovers.js';
import { confirmPath, partsByProject } from './contributions.js';

// What involves the signed-in account, read from the public index, grouped by
// what it asks of them. Which events they've seen is kept on this device only,
// by event, so an edit to a page doesn't make an old event new again.
export const NOTIFICATIONS_PATH = '/notifications';
const SEEN_KEY = (did) => `itfti.notificationsSeen.${did}`;
const SEEN_LIMIT = 500;
const COUNT_TTL_MS = 5 * 60 * 1000;
const dates = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' });
let cachedCount = null;
// Bumped whenever the count goes stale, so a read already under way can't put an old count back.
let generation = 0;

const updated = (record) => {
  const value = Date.parse(record?.updatedAt || record?.createdAt || '');
  return Number.isNaN(value) ? 0 : value;
};

function seenKeys(did) {
  try {
    const keys = JSON.parse(localStorage.getItem(SEEN_KEY(did)) || '[]');
    return new Set(Array.isArray(keys) ? keys.filter((key) => typeof key === 'string') : []);
  } catch { return new Set(); }
}

function markSeen(did, events) {
  const keys = [...new Set([...events.map(({ key }) => key), ...seenKeys(did)])].slice(0, SEEN_LIMIT);
  try { localStorage.setItem(SEEN_KEY(did), JSON.stringify(keys)); } catch { /* The count is optional. */ }
  generation += 1;
  cachedCount = { did, count: 0, at: Date.now() };
}

// "Name (@handle)", or whichever of the two the account has.
function madeBy(entry) {
  const name = entry.displayName?.trim();
  const handle = handleOf(entry);
  return name && handle ? `${name} (${handle})` : accountName(entry);
}

// Every event, in three groups. Waiting for someone else never counts as new.
export async function notificationsFor(api, did) {
  const own = await api.listProjects(did);
  const [handovers, named, listing, theories, parts] = await Promise.all([
    handoversFor(api, did, own), api.projectsWhere({ contributor: did }), api.projectsWhere({ readingsBy: did }), api.listTheories(did),
    api.listContributions(did).catch(() => []),
  ]);
  const confirmed = partsByProject(parts);
  const titles = new Map(theories.map(({ key, record }) => [`at://${did}/${THEORY}/${key}`, record.title]));
  const events = [];
  for (const entry of handovers.offers) {
    events.push({ group: entry.mine ? 'others' : 'step', key: `offer:${entry.uri}${entry.mine ? ':started' : ''}`, at: updated(entry.record), ...offerRow(entry) });
  }
  for (const entry of handovers.waiting) {
    events.push({ group: 'step', key: `waiting:${entry.page.uri}`, at: updated(entry.page.record), ...waitingRow(entry) });
  }
  for (const entry of handovers.pending) {
    events.push({ group: 'others', key: `pending:${entry.key}:${entry.record.offeredTo}`, at: updated(entry.record), ...(await pendingRow(api, entry)) });
  }
  for (const entry of named) {
    if (entry.did === did || entry.record.movedTo || !entry.record.name || suppressedDids.has(entry.did)
      || contributorHidden(entry.uri, did)) continue;
    events.push({
      group: 'named', key: `named:${entry.uri}`, at: updated(entry.record),
      text: [link(projectPath(entry.did, entry.key), entry.record.name), ' names you as a contributor.',
        entry.record.unclaimed && [' ', badge(`Made by ${madeBy(entry)}`)]],
      // Confirm your part, unless you already have.
      step: confirmed.has(entry.uri) ? null
        : buttonLink(confirmPath(entry.uri), `Confirm your part in ${entry.record.name}`, { kind: 'secondary', size: 'sm' }),
    });
  }
  // Other projects that list a reconstruction this account wrote.
  for (const entry of listing) {
    if (entry.did === did || entry.record.movedTo || !entry.record.name || suppressedDids.has(entry.did)) continue;
    for (const ref of entry.record.readings.filter(({ uri }) => uri.startsWith(`at://${did}/${THEORY}/`))) {
      const title = titles.get(ref.uri);
      events.push({
        group: 'listed', key: `listed:${entry.uri}:${ref.uri}`, at: updated(entry.record),
        text: [link(projectPath(entry.did, entry.key), entry.record.name),
          title ? ` lists your reconstruction “${title}”.` : ' lists one of your reconstructions.'],
        step: null,
      });
    }
  }
  return events.sort((a, b) => b.at - a.at);
}

// How many events are new since this device last showed them, for the
// navigation. Kept for a few minutes so moving between pages doesn't ask the
// index each time; any write in the app clears it.
export async function newNotificationCount(api, did) {
  if (cachedCount?.did === did && Date.now() - cachedCount.at < COUNT_TTL_MS) return cachedCount.count;
  const started = generation;
  const events = await notificationsFor(api, did);
  if (started !== generation) return cachedCount?.did === did ? cachedCount.count : 0;
  const seen = seenKeys(did);
  const count = events.filter(({ group, key }) => group !== 'others' && !seen.has(key)).length;
  cachedCount = { did, count, at: Date.now() };
  return count;
}

export function forgetNotificationCount() {
  generation += 1;
  cachedCount = null;
}

function eventItem(event, fresh) {
  return el('li', { className: 'notification' },
    el('p', {}, fresh && [badge('New'), ' '], event.text),
    event.at > 0 && el('p', { className: 'hint' }, el('time', { datetime: new Date(event.at).toISOString() }, dates.format(new Date(event.at)))),
    event.step);
}

function group(id, title, hint, events, fresh) {
  return events.length > 0 && el('section', { className: 'work-section', 'aria-labelledby': id },
    el('h2', { id }, title),
    hint && el('p', { className: 'hint' }, hint),
    el('ul', { className: 'plain-links notification-list' }, events.map((event) => eventItem(event, fresh.has(event.key)))));
}

export async function showNotifications(main, { api, did, ownsRoute, onSeen, signOut, focusVisible = false }) {
  document.title = 'Notifications · ItFtI';
  const title = el('h1', { tabindex: '-1' }, 'Notifications');
  const top = el('div', { className: 'heading-row' }, title,
    button('Sign out', { kind: 'quiet', onClick: signOut }));
  main.replaceChildren(top, notice('Loading…'));
  let events;
  try {
    events = await notificationsFor(api, did);
  } catch {
    if (!ownsRoute()) return;
    const retry = button('Try again', { kind: 'secondary', onClick: () => showNotifications(main, { api, did, ownsRoute, onSeen, signOut, focusVisible: true }) });
    main.replaceChildren(top,
      notice('The project index couldn’t be read, so nothing could be checked. Your projects are unchanged.', true), retry);
    retry.focus();
    return;
  }
  if (!ownsRoute()) return;
  // New for this visit: events this device hadn't shown before. They are
  // marked seen now, so the count clears, but keep their mark until you leave.
  const seen = seenKeys(did);
  const fresh = new Set(events.filter(({ key }) => !seen.has(key)).map(({ key }) => key));
  const of = (name) => events.filter((event) => event.group === name);
  // replaceChildren would print a skipped part as "false", so leave those out.
  main.replaceChildren(...[top,
    events.length === 0 && el('p', {}, 'Nothing needs you right now.'),
    group('step-title', 'Waiting for you', null, of('step'), fresh),
    group('others-title', 'Waiting for someone else', 'Nothing to do yet.', of('others'), fresh),
    group('listed-title', 'Projects that list your reconstruction', null, of('listed'), fresh),
    group('named-title', 'Projects that name you', buttonLink(profilePath(did), 'Your profile', { kind: 'secondary', size: 'sm' }), of('named'), fresh),
    el('div', { className: 'notifications-note' },
      collapse('About this list', el('p', {}, 'This list comes from the public project index, so a change can take a few minutes to show.')),
      el('p', { className: 'hint' }, 'Kept on this device only. We don’t send emails.'))].filter(Boolean));
  // Keep focus moving for everyone, but show the outline only to keyboard users.
  title.focus({ focusVisible });
  markSeen(did, events);
  onSeen?.();
}
