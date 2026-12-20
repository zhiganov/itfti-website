import { el, link, notice, badge, button, buttonGroup, buttonLink, collapse } from './dom.js';
import { accountName, handleOf } from './account-names.js';
import { projectPath } from './projects.js';
import { profilePath } from './profile.js';
import { offerRow, pendingRow, waitingRow } from './handovers.js';
import { confirmPath } from './contributions.js';
import { notificationEvents } from './notification-events.js';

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

// Where a dismissed suggestion is kept: on this device only, by event key.
const DISMISSED_KEY = (did) => `itfti.notificationsDismissed.${did}`;

function dismissedKeys(did) {
  try {
    const keys = JSON.parse(localStorage.getItem(DISMISSED_KEY(did)) || '[]');
    return new Set(Array.isArray(keys) ? keys.filter((key) => typeof key === 'string') : []);
  } catch { return new Set(); }
}

function dismiss(did, key) {
  const keys = [...new Set([key, ...dismissedKeys(did)])].slice(0, SEEN_LIMIT);
  try { localStorage.setItem(DISMISSED_KEY(did), JSON.stringify(keys)); } catch { /* It shows again next time. */ }
}

const editorPath = (key) => `/projects/edit/${encodeURIComponent(key)}`;

// The sentence and step for one event.
function eventRow(event, did) {
  switch (event.type) {
    case 'offer': return offerRow(event.offer);
    case 'waiting': return waitingRow(event.handover);
    case 'pending': return pendingRow(event.page, event.offeredToHandle || 'the other account');
    case 'named': {
      const entry = event.project;
      return {
        text: [link(projectPath(entry.did, entry.key), entry.record.name), ' names you as a contributor.',
          entry.record.unclaimed && [' ', badge(`Made by ${madeBy(entry)}`)]],
        // Confirm your part, unless you already have.
        step: event.confirmed ? null
          : buttonLink(confirmPath(entry.uri), `Confirm your part in ${entry.record.name}`, { kind: 'secondary', size: 'sm' }),
      };
    }
    case 'listed': {
      const { project: entry, reconstruction: { title } } = event;
      return {
        text: [link(projectPath(entry.did, entry.key), entry.record.name),
          title ? ` lists your reconstruction “${title}”.` : ' lists one of your reconstructions.'],
        step: null,
      };
    }
    case 'claim': {
      const { person, project } = event;
      // "Name (@handle)", so a display name alone can't pass for someone
      // else; the name links to their profile (itfti-server#103).
      const name = madeBy(person);
      const displayName = person.displayName?.trim();
      const handle = handleOf(person);
      const projectName = project.record.name;
      return {
        text: [link(profilePath(person.did), displayName && handle ? displayName : name), displayName && handle ? ` (${handle})` : '',
          ' says they worked on ', link(projectPath(project.did, project.key), projectName), `: ${event.contribution.record.role}.`],
        step: buttonGroup(
          buttonLink(`${editorPath(project.key)}?contributor=${encodeURIComponent(person.did)}#contributors`, 'Name them as a contributor',
            { kind: 'secondary', size: 'sm', 'aria-label': `Name them as a contributor: ${name} on ${projectName}` }),
          button('Dismiss', {
            kind: 'quiet', size: 'sm', 'aria-label': `Dismiss ${name} on ${projectName}`,
            // Hidden on this device only; the row says so where it was.
            onClick: (click) => {
              dismiss(did, event.key);
              const row = click.currentTarget.closest('li');
              const said = el('p', { className: 'hint', role: 'status', tabindex: '-1' }, 'Dismissed. You can still name them from the editor.');
              row.replaceChildren(said);
              said.focus();
            },
          })),
      };
    }
    default: return { text: '', step: null };
  }
}

// Every event, with its sentence and step, for this device: suggestions it
// dismissed are left out.
export async function notificationsFor(api, did) {
  const events = await notificationEvents(api, did, { dismissed: dismissedKeys(did) });
  const rows = events.map((event) => ({ ...event, ...eventRow(event, did) }));
  if (events.claimsUnavailable) rows.claimsUnavailable = true;
  return rows;
}

// How many events are new since this device last showed them, for the
// navigation. Kept for a few minutes so moving between pages doesn't ask the
// index each time; any write in the app clears it.
export async function newNotificationCount(api, did) {
  if (cachedCount?.did === did && Date.now() - cachedCount.at < COUNT_TTL_MS) return cachedCount.count;
  const started = generation;
  const events = await notificationEvents(api, did, { dismissed: dismissedKeys(did) });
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

function group(id, title, hint, events, fresh, after = null) {
  return events.length > 0 && el('section', { className: 'work-section', 'aria-labelledby': id },
    el('h2', { id }, title),
    hint && el('p', { className: 'hint' }, hint),
    el('ul', { className: 'plain-links notification-list' }, events.map((event) => eventItem(event, fresh.has(event.key)))),
    after);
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
      notice('Couldn’t load. Your projects are unchanged.', true), retry);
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
    events.length === 0 && !events.claimsUnavailable && el('p', {}, 'Nothing needs you right now.'),
    group('step-title', 'Waiting for you', null, of('step'), fresh),
    group('others-title', 'Waiting for someone else', 'Nothing to do yet.', of('others'), fresh),
    group('claims-title', 'People who say they worked on your projects', 'Each person published this from their own account. Your page doesn’t name them yet.', of('claims'), fresh),
    // A failed read isn't "nobody": say so, with a way to try again.
    events.claimsUnavailable && el('p', { className: 'hint load-failed', role: 'status' },
      'Couldn’t load people who say they worked on your projects.', ' ',
      button('Try again', { kind: 'secondary', size: 'sm', onClick: () => showNotifications(main, { api, did, ownsRoute, onSeen, signOut, focusVisible: true }) })),
    group('listed-title', 'Projects that list your reconstruction', null, of('listed'), fresh),
    group('named-title', 'Projects that name you', null, of('named'), fresh, buttonLink(profilePath(did), 'Your profile', { kind: 'quiet' })),
    el('div', { className: 'notifications-note' },
      collapse('About this list', el('p', {}, 'This list comes from the public project index, so a change can take a few minutes to show.')),
      el('p', { className: 'hint' }, 'Kept on this device only. We don’t send emails.'))].filter(Boolean));
  // Keep focus moving for everyone, but show the outline only to keyboard users.
  title.focus({ focusVisible });
  markSeen(did, events);
  onSeen?.();
}
