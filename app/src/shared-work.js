import { button as daisyButton, buttonLink, el, field } from './dom.js';
import { auth as defaultAuth } from './auth.js';
import { handleOf, NO_HANDLE } from './account-names.js';
import { KINDS, STATUSES } from './contributions.js';
import {
  contributionRecord, createSharedItem, defaultUntil, deleteSharedItem, expired, groupHostFor, hasSpaceScope,
  needRecord, readSharedWork, SharedWorkError, updateSharedItem,
} from './spaces.js';

// "Before it goes public" (once "Shared work") on a project page held by an Atmosphere group (#117): the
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
const shortDate = (value) => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const dated = (date) => date && ['\u00a0· ', el('time', { datetime: date, className: 'record-date' }, shortDate(date))];

// One shared item as a line, or null for a record that doesn't hold what
// it should.
export function sharedItem(item, now = Date.now()) {
  const value = item.value || {};
  if (expired(value, now)) return null;
  if (item.collection === 'org.itfti.contribution') {
    const role = text(value.role, 300);
    if (!role) return null;
    const details = [capital(text(value.kind, 32)), text(value.status, 32)].filter(Boolean).join(', ');
    return { repo: item.repo, uri: item.uri, item, label: 'What we did ·', date: dateOf(value.createdAt), body: role, details };
  }
  if (item.collection === 'org.itfti.need') {
    const summary = text(value.summary, 300);
    if (!summary) return null;
    const status = text(value.status, 32);
    return { repo: item.repo, uri: item.uri, item, open: status === 'open', label: 'What we need ·', date: dateOf(value.createdAt), body: summary, details: status && status !== 'open' ? status : '' };
  }
  return null;
}

export function sharedLine(line, name, controls = null) {
  return el('li', {}, el('p', { className: 'shared-work-line' },
    `${line.label} `, account(name), dated(line.date), ': ', line.body, line.details && ` (${line.details})`), controls);
}

// The members-only note: its first sentence stands out, so private items
// never pass for public ones on a shared screen. Spaces give access control,
// not confidentiality (#229): members, their account servers and apps they
// allow can read items, so the note says not to share secrets.
function privacyNote() {
  return el('p', { className: 'hint shared-work-private' },
    el('strong', {}, 'Members only'), '\u00a0· each item stays in its author’s account · not encrypted, so don’t share secrets');
}

function heading() {
  return el('h2', {}, 'Before it goes public');
}

function signInLink(path) {
  const href = `${SIGN_IN_PATH}?${new URLSearchParams({ return: path })}`;
  return buttonLink(href, 'Sign in', { kind: 'secondary', size: 'sm' });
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
    if (slot.isConnected) slot.replaceChildren(el('section', { className: 'work-section shared-work-section', 'aria-label': 'For members only' }, heading(), ...body));
  };

  let session = null;
  try { session = await auth.init(); } catch { session = null; }
  if (!session) {
    draw(el('p', {}, 'Members only.'), el('div', { className: 'actions' }, signInLink(path)));
    return 'signed-out';
  }

  const memberCall = (pathname, init) => session.fetchHandler(pathname, init);
  let items = [];
  let names = new Map();
  // What's open below the list: null, 'contribution' or 'need'; and an item
  // being confirmed for removal.
  let form = null;
  let removing = null;
  let busy = false;
  let failure = '';

  const nameOf = async (did) => {
    if (!names.has(did)) {
      // A DID is never shown in place of an account.
      const identity = await api.readIdentity(did).catch(() => null);
      names.set(did, handleOf(identity) || identity?.displayName?.trim() || NO_HANDLE);
    }
    return names.get(did);
  };
  const textButton = (label, context, onClick) => daisyButton([label, el('span', { className: 'sr-only' }, ` ${context}`)], { kind: 'quiet', size: 'sm', disabled: busy, onClick });
  const button = (label, onClick, secondary = true) => daisyButton(label, { kind: secondary ? 'secondary' : 'primary', size: 'sm', disabled: busy, onClick });

  // Runs one change; on "no permission" asks again, otherwise says it failed.
  const change = async (work, after) => {
    busy = true;
    failure = '';
    render();
    try {
      await work();
      busy = false;
      render();
      after?.();
    } catch (error) {
      busy = false;
      if (error?.code === 'NoPermission') {
        draw(el('div', { className: 'actions' }, button('Allow access', () => onSignInAgain?.(session))));
        return;
      }
      failure = error?.code === 'Invalid' || form ? 'Couldn’t share.' : 'Couldn’t save.';
      render();
      slot.querySelector('[role="alert"]')?.focus();
    }
  };

  const ownControls = (line) => {
    if (line.repo !== session.sub) return null;
    const context = `${line.label.toLowerCase()} you, ${line.body}`;
    if (removing === line.uri) {
      return el('div', { className: 'actions' },
        button('Remove', () => change(async () => {
          await deleteSharedItem({ groupDid, did: session.sub, memberCall, item: line.item });
          items = items.filter((item) => item.uri !== line.uri);
          removing = null;
        }, () => slot.querySelector('h2')?.focus()), false),
        button('Keep it', () => { removing = null; render(); }));
    }
    return el('p', { className: 'shared-work-own' },
      line.open && textButton('Mark met', context, () => change(async () => {
        const updated = await updateSharedItem({ groupDid, did: session.sub, memberCall, item: line.item, record: { ...line.item.value, status: 'met', updatedAt: new Date().toISOString() } });
        items = items.map((item) => (item.uri === line.uri ? updated : item));
      })),
      textButton('Remove', context, () => { removing = line.uri; render(); }));
  };

  // What's typed in the open form, kept across redraws.
  let typed = {};
  const formView = () => {
    const contribution = form === 'contribution';
    const fields = contribution
      ? [field('What you did', 'role', typed.role || '', { required: true, maxlength: '120' }),
        field('Kind', 'kind', typed.kind || 'docs', { options: KINDS, optionLabel: (kind) => kind[0].toUpperCase() + kind.slice(1) }),
        field('Status', 'status', typed.status || 'done', { options: Object.keys(STATUSES), optionLabel: (key) => STATUSES[key] })]
      : [field('What’s needed', 'summary', typed.summary || '', { required: true, maxlength: '300' }),
        field('Until', 'until', typed.until || defaultUntil(), { type: 'date', required: true })];
    return el('form', { className: 'shared-work-form', onInput: (event) => {
      typed = Object.fromEntries(new FormData(event.currentTarget));
    }, onSubmit: (event) => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(event.currentTarget));
      typed = values;
      const collection = contribution ? 'org.itfti.contribution' : 'org.itfti.need';
      const record = contribution ? contributionRecord(values) : needRecord(values);
      void change(async () => {
        const created = await createSharedItem({ groupDid, did: session.sub, memberCall, collection, record });
        await nameOf(session.sub);
        items = [created, ...items];
        form = null;
        typed = {};
      }, () => {
        const first = slot.querySelector('.shared-work-list li p');
        first?.setAttribute('tabindex', '-1');
        first?.focus();
      });
    } }, ...fields, el('div', { className: 'actions' },
      daisyButton('Share', { type: 'submit', size: 'sm', disabled: busy }),
      button('Cancel', () => { form = null; typed = {}; failure = ''; render(); slot.querySelector('.shared-work-add button')?.focus(); })));
  };

  const render = () => {
    const lines = items.map((item) => sharedItem(item)).filter(Boolean)
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const formNode = form && formView();
    draw(privacyNote(),
      lines.length
        ? el('ul', { className: 'plain-links shared-work-list' }, lines.map((line) => sharedLine(line, names.get(line.repo) || NO_HANDLE, ownControls(line))))
        : el('p', {}, 'Nothing shared yet.'),
      failure && el('p', { role: 'alert', tabindex: '-1' }, failure),
      failure && formNode && el('div', { className: 'actions' }, button('Try again', () => formNode.requestSubmit())),
      formNode || el('div', { className: 'actions shared-work-add' },
        button('Add what you did', () => { form = 'contribution'; typed = {}; failure = ''; render(); slot.querySelector('.shared-work-form input')?.focus(); }),
        button('Add what’s needed', () => { form = 'need'; typed = {}; failure = ''; render(); slot.querySelector('.shared-work-form input')?.focus(); })));
  };

  const load = async () => {
    try {
      if (!(await hasSpaceScope(session))) throw new SharedWorkError('NoPermission');
      const result = await readSharedWork({
        groupDid, host, memberCall,
        pdsFor: (did) => api.pdsOf(did),
        keypair: await makeKeypair(),
        ...(fetcher && { fetcher }),
      });
      items = result.items;
      await Promise.all([...new Set(items.map((item) => item.repo))].map(nameOf));
      render();
      return items.some((item) => sharedItem(item)) ? 'shown' : 'empty';
    } catch (error) {
      if (error?.code === 'NotMember') {
        draw(el('p', {}, 'Members only.'));
        return 'not-member';
      }
      if (error?.code === 'NoPermission') {
        draw(el('div', { className: 'actions' }, button('Allow access', () => onSignInAgain?.(session))));
        return 'no-permission';
      }
      draw(el('p', { role: 'alert', tabindex: '-1' }, 'Couldn’t load.'), el('div', { className: 'actions' },
        daisyButton('Try again', { kind: 'secondary', size: 'sm', onClick: async (event) => {
          // One retry at a time; focus goes to the heading only when it worked.
          event.currentTarget.disabled = true;
          const outcome = await load();
          const focus = outcome === 'failed' ? slot.querySelector('[role="alert"]') : slot.querySelector('h2');
          if (outcome !== 'failed') focus?.setAttribute('tabindex', '-1');
          focus?.focus();
        } })));
      return 'failed';
    }
  };
  return load();
}
