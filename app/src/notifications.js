import { el, link, notice } from './dom.js';
import { accountName } from './account-names.js';
import { contributorHidden, suppressedDids } from './moderation.js';
import { PROJECT, projectPath } from './projects.js';
import { profilePath } from './profile.js';

// What needs the signed-in account, read from the public index: pages offered
// to it, handovers waiting for its step, and pages that name it as a
// contributor. Nothing here is sent anywhere; when it was last seen is kept on
// this device only.
export const NOTIFICATIONS_PATH = '/notifications';
const SEEN_KEY = (did) => `itfti.notificationsSeen.${did}`;
const COUNT_TTL_MS = 5 * 60 * 1000;
const dates = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' });
let cachedCount = null;

const when = (record) => {
  const value = Date.parse(record?.updatedAt || record?.createdAt || '');
  return Number.isNaN(value) ? 0 : value;
};

export function lastSeen(did) {
  try { return Number(localStorage.getItem(SEEN_KEY(did))) || 0; } catch { return 0; }
}

function markSeen(did, at) {
  try { localStorage.setItem(SEEN_KEY(did), String(at)); } catch { /* The count is optional. */ }
  cachedCount = { did, count: 0, at: Date.now() };
}

// Every event, newest first. Each says what happened and links to the step.
export async function notificationsFor(api, did) {
  const [own, offered, named] = await Promise.all([
    api.listProjects(did),
    api.projectsWhere({ offeredTo: did }),
    api.projectsWhere({ contributor: did }),
  ]);
  const started = new Set(own.map(({ record }) => record.movedFrom).filter(Boolean));
  const events = [];
  for (const entry of offered) {
    // A page you already started from waits on them, not on you.
    if (entry.did === did || entry.record.movedTo || started.has(entry.uri) || suppressedDids.has(entry.did)) continue;
    events.push({
      kind: 'offer', at: when(entry.record), key: `offer:${entry.uri}`,
      text: [`${accountName(entry)} offered you `, link(projectPath(entry.did, entry.key), entry.record.name), '.'],
      action: link(`/projects/edit/new?from=${encodeURIComponent(entry.uri)}`, 'Start your page from this one', { className: 'button secondary small' }),
    });
  }
  const offering = own.filter(({ record }) => record.offeredTo && !record.movedTo);
  const startedFromMine = await Promise.all(offering.map(({ key }) => api.projectsWhere({ movedFrom: `at://${did}/${PROJECT}/${key}` })));
  offering.forEach(({ key, record }, index) => {
    const page = startedFromMine[index].find((entry) => entry.did === record.offeredTo);
    if (!page) return;
    events.push({
      kind: 'waiting', at: when(page.record), key: `waiting:${page.uri}`,
      text: [`${accountName(page)} started their page from ${record.name}: `, link(projectPath(page.did, page.key), page.record.name), '. Mark yours moved to finish the handover.'],
      action: link(`/projects/edit/${encodeURIComponent(key)}#handover`, `Mark ${record.name} moved`, { className: 'button secondary small' }),
    });
  });
  for (const entry of named) {
    if (entry.did === did || entry.record.movedTo || !entry.record.name || suppressedDids.has(entry.did)
      || contributorHidden(entry.uri, did)) continue;
    events.push({
      kind: 'named', at: when(entry.record), key: `named:${entry.uri}`,
      text: [link(projectPath(entry.did, entry.key), entry.record.name),
        entry.record.unclaimed ? ` names you as a contributor. ${accountName(entry)} made that page; the project hasn’t claimed it.` : ' names you as a contributor.'],
      action: link(profilePath(did), 'See it on your profile', { className: 'button secondary small' }),
    });
  }
  return events.sort((a, b) => b.at - a.at);
}

// How many events are new since the last visit, for the navigation. Kept for a
// few minutes so moving between pages doesn't ask the index each time.
export async function newNotificationCount(api, did) {
  if (cachedCount?.did === did && Date.now() - cachedCount.at < COUNT_TTL_MS) return cachedCount.count;
  const seen = lastSeen(did);
  const count = (await notificationsFor(api, did)).filter(({ at }) => at > seen).length;
  cachedCount = { did, count, at: Date.now() };
  return count;
}

export function forgetNotificationCount() {
  cachedCount = null;
}

function eventItem(event) {
  return el('li', { className: 'notification' },
    el('p', {}, event.text),
    event.at > 0 && el('p', { className: 'hint' }, el('time', { datetime: new Date(event.at).toISOString() }, dates.format(new Date(event.at)))),
    event.action);
}

function group(id, title, events) {
  return events.length > 0 && el('section', { className: 'work-section', 'aria-labelledby': id },
    el('h2', { id }, title),
    el('ul', { className: 'plain-links notification-list' }, events.map(eventItem)));
}

export async function showNotifications(main, { api, did, ownsRoute, onSeen }) {
  document.title = 'Notifications · ItFtI';
  const title = el('h1', { tabindex: '-1' }, 'Notifications');
  const intro = el('p', { className: 'lede' }, 'What needs you, newest first: pages offered to you, handovers waiting for your step, and projects that name you.');
  main.replaceChildren(title, intro, notice('Checking the project index…'));
  let events;
  try {
    events = await notificationsFor(api, did);
  } catch {
    if (!ownsRoute()) return;
    main.replaceChildren(title, intro,
      notice('The project index couldn’t be read, so nothing could be checked. Your projects are unchanged.', true),
      el('button', { type: 'button', className: 'button secondary', onClick: () => showNotifications(main, { api, did, ownsRoute, onSeen }) }, 'Try again'));
    return;
  }
  if (!ownsRoute()) return;
  const seen = lastSeen(did);
  const fresh = events.filter(({ at }) => at > seen);
  const earlier = events.filter(({ at }) => at <= seen);
  // replaceChildren would print a skipped part as "false", so leave those out.
  main.replaceChildren(...[title, intro,
    events.length === 0 && el('p', {}, 'Nothing needs you right now.'),
    group('new-title', `New since your last visit: ${fresh.length}`, fresh),
    group('earlier-title', 'Earlier', earlier),
    el('p', { className: 'hint' }, 'This list comes from the public project index, so a change can take a few minutes to show. When you last looked is kept on this device only. We don’t send emails.')].filter(Boolean));
  markSeen(did, Math.max(Date.now(), ...events.map(({ at }) => at)));
  onSeen?.();
}
