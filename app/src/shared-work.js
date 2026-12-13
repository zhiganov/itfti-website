import { el } from './dom.js';
import { auth as defaultAuth } from './auth.js';
import { handleOf, NO_HANDLE } from './account-names.js';
import { longDate } from './evidence.js';
import { groupHostFor, hasSpaceScope, readSharedWork, SharedWorkError } from './spaces.js';

// "Shared work" on a project page held by an Atmosphere group (#117): the
// contributions and needs its members keep in the group's org.itfti.work
// space. Only members can read them, so the section asks the signed-in
// account's own server for access, and says plainly when it can't.

const SIGN_IN_PATH = '/edit';
const text = (value, max) => {
  if (typeof value !== 'string') return '';
  const line = value.trim();
  if (line.length <= max) return line;
  // Cut at a word, as other sections do.
  const cut = line.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
};
const dateOf = (value) => (typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : '');
const capital = (word) => (word ? word[0].toUpperCase() + word.slice(1) : '');
const account = (name) => el('span', { className: 'account-name' }, name.replaceAll('-', '‑'));
const dated = (date) => date && [' · ', el('time', { datetime: date, className: 'record-date' }, longDate(date))];

// One shared item as a line, or null for a record that doesn't hold what
// it should.
export function sharedItem(item) {
  const value = item.value || {};
  if (item.collection === 'org.itfti.contribution') {
    const role = text(value.role, 300);
    if (!role) return null;
    const details = [capital(text(value.kind, 32)), text(value.status, 32)].filter(Boolean).join(', ');
    return { repo: item.repo, uri: item.uri, label: 'Contribution by', date: dateOf(value.createdAt), body: role, details };
  }
  if (item.collection === 'org.itfti.need') {
    const summary = text(value.summary, 300);
    if (!summary) return null;
    const status = text(value.status, 32);
    return { repo: item.repo, uri: item.uri, label: 'Need posted by', date: dateOf(value.createdAt), body: summary, details: status && status !== 'open' ? status : '' };
  }
  return null;
}

export function sharedLine(line, name) {
  return el('li', {}, el('p', { className: 'shared-work-line' },
    `${line.label} `, account(name), dated(line.date), ': ', line.body, line.details && ` (${line.details})`));
}

// The members-only note: its first sentence stands out, so private items
// never pass for public ones on a shared screen.
function privacyNote() {
  return el('p', { className: 'hint shared-work-private' },
    el('strong', {}, 'Only this group’s members can see this.'), ' Each item stays in its author’s own account.');
}

function heading() {
  return el('h2', {}, 'Shared work');
}

function signInLink(path) {
  const href = `${SIGN_IN_PATH}?${new URLSearchParams({ return: path })}`;
  return el('a', { href }, 'Sign in');
}

// Fills slot with the section when the project's account is a group; leaves
// it empty for any other account.
export async function showSharedWork(slot, api, groupDid, {
  auth = defaultAuth,
  path = typeof location === 'undefined' ? '/' : location.pathname,
  onSignInAgain,
  makeKeypair = async () => (await import('@atproto/crypto')).P256Keypair.create(),
  fetcher,
} = {}) {
  let host;
  try { host = await groupHostFor(await api.readDidDocument(groupDid), fetcher); } catch { return 'none'; }
  if (!host || !slot.isConnected) return 'none';
  const draw = (...body) => {
    if (slot.isConnected) slot.replaceChildren(el('section', { className: 'work-section shared-work-section' }, heading(), ...body));
  };

  let session = null;
  try { session = await auth.init(); } catch { session = null; }
  if (!session) {
    draw(el('p', {}, 'This project is run by a group. Its members share work here that only they can see. ',
      signInLink(path), ' if you’re a member.'));
    return 'signed-out';
  }

  const load = async () => {
    try {
      if (!(await hasSpaceScope(session))) throw new SharedWorkError('NoPermission');
      const result = await readSharedWork({
        groupDid, host,
        memberCall: (pathname, init) => session.fetchHandler(pathname, init),
        pdsFor: (did) => api.pdsOf(did),
        keypair: await makeKeypair(),
        ...(fetcher && { fetcher }),
      });
      const lines = result.items.map(sharedItem).filter(Boolean)
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      if (!lines.length) {
        draw(privacyNote(),
          el('p', {}, 'Nothing shared yet.'));
        return 'empty';
      }
      const names = new Map(await Promise.all([...new Set(lines.map((line) => line.repo))].map(async (did) => {
        // A DID is never shown in place of an account.
        const identity = await api.readIdentity(did).catch(() => null);
        return [did, handleOf(identity) || identity?.displayName?.trim() || NO_HANDLE];
      })));
      draw(privacyNote(),
        el('ul', { className: 'plain-links shared-work-list' }, lines.map((line) => sharedLine(line, names.get(line.repo) || NO_HANDLE))));
      return 'shown';
    } catch (error) {
      if (error?.code === 'NotMember') {
        draw(el('p', {}, 'Only members of this group can see its shared work.'));
        return 'not-member';
      }
      if (error?.code === 'NoPermission') {
        draw(el('p', {}, 'To see the shared work, sign in again and allow it. '),
          el('div', { className: 'actions' }, el('button', { type: 'button', className: 'button secondary small', onClick: () => onSignInAgain?.(session) }, 'Sign in again')));
        return 'no-permission';
      }
      draw(el('p', { className: 'hint', role: 'alert', tabindex: '-1' }, 'The shared work couldn’t be loaded. ',
        el('button', { type: 'button', className: 'text-button', onClick: async (event) => {
          // One retry at a time; focus goes to the heading only when it worked.
          event.currentTarget.disabled = true;
          const outcome = await load();
          const focus = outcome === 'failed' ? slot.querySelector('[role="alert"]') : slot.querySelector('h2');
          if (outcome !== 'failed') focus?.setAttribute('tabindex', '-1');
          focus?.focus();
        } }, 'Try again')));
      return 'failed';
    }
  };
  return load();
}
