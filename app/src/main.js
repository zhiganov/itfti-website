import '@fontsource/zilla-slab/500.css';
import '@fontsource/zilla-slab/700.css';
import '@fontsource/libre-franklin/400.css';
import '@fontsource/libre-franklin/400-italic.css';
import '@fontsource/libre-franklin/600.css';
import './app.css';
import { appPage, countPublishing, createAnalytics } from './analytics.js';
import { auth } from './auth.js';
import { createApi, HandleNotFoundError, hasContributionScope, hasProjectScope } from './api.js';
import { APP_ORIGIN, ITF_INSTALL_URL } from './config.js';
import { makeRecord, parseProfilePath, permanentProfilePath, profilePath, recordUri, validDid, graphemes, recordsEqual } from './profile.js';
import { handleGoneMessage, knownHandle } from './addresses.js';
import { applyProfileDraft, DRAFT_MAX_BYTES, parseProfileDraft } from './draft.js';
import { el, link, field, notice, supportLinkField, button, buttonLink, buttonGroup, badge, collapse } from './dom.js';
import { identityView, recordView } from './views.js';
import { accountField, validHandle } from './account-search.js';
import { handleOf } from './account-names.js';
import { forgetNotificationCount, NOTIFICATIONS_PATH, newNotificationCount, showNotifications } from './notifications.js';
import { signedInHint } from './signed-in.js';
import { confirmPart } from './contribution-editor.js';
import { CONTRIBUTIONS_PATH } from './contributions.js';
import { suppressedDids } from './moderation.js';
import { ownerPanel, publicProject, recordDate, showProfileProjects } from './project-view.js';
import { organisationView, quickly, readOrganisation, showOrganisation } from './organisation.js';
import { createOrganisationEditor } from './organisation-editor.js';
import { editProject, listEditableProjects, PROJECTS_PATH, projectEditorPath } from './project-editor.js';
import { editGuild, editSupport, guildEditRoute } from './guild-editor.js';
import { editGuildTheory } from './guild-theory-editor.js';
import { validRkey } from './projects.js';
import { collectReports, reportEditor } from './report-fields.js';
import { AREA_PREFIX, areasField, publicArea } from './area-view.js';
import { publicFunder } from './funder-view.js';
import { publicGuild } from './guild-view.js';
import { GUILD_PREFIX } from './guilds.js';
import { FUNDER_PREFIX } from './projects.js';
import { publicFundingLedger } from './funding-ledger-view.js';
import { USE_AI_ID, USE_AI_PATH, useAiLink, useAiSection } from './use-ai.js';

// The Christmas layer (src/festive.css), on from 1 December to 6 January: delete the next line to switch it off.
if (((day) => day.getMonth() === 11 || (day.getMonth() === 0 && day.getDate() <= 6))(new Date())) document.documentElement.classList.add('festive');

// Whether the person's last input was a key press, for focus moved by the app.
// Kept in this tab's session storage, because links with a # load a fresh page.
const INPUT_KEY = 'itfti:last-input-keyboard';
let lastInputWasKeyboard = (() => { try { return sessionStorage.getItem(INPUT_KEY) === '1'; } catch { return false; } })();
function noteInput(keyboard) {
  if (lastInputWasKeyboard === keyboard) return;
  lastInputWasKeyboard = keyboard;
  try { sessionStorage.setItem(INPUT_KEY, keyboard ? '1' : '0'); } catch { /* Storage can be unavailable; the flag then lasts for this page only. */ }
}
document.addEventListener('keydown', () => noteInput(true), true);
document.addEventListener('pointerdown', () => noteInput(false), true);

const analytics = createAnalytics({ page: appPage });
const api = countPublishing(createApi(), analytics);
const root = document.querySelector('#app');
let routeVersion = 0;
let session = null;
let dirty = false;
let writing = false;
let currentMain;
let activeUrl = window.location.pathname + window.location.search + window.location.hash;

// Paths served with inline styles allowed, for the theory diagram: project and
// guild pages and the editors. Keep in step with netlify.toml and
// netlify/lib/share-metadata.js.
const relaxedStyles = (path) => path.startsWith('/project/') || path.startsWith('/projects/') || path.startsWith('/guild/');
const AUTH_RETURN_KEY = 'itfti:oauth-project-return';

// A project page (/project/<handle or did>/<key>) to come back to after
// signing in, as from its members-only section (#117).
function projectPageReturn(path) {
  const match = typeof path === 'string' && /^\/project\/([A-Za-z0-9%._:-]+)\/([A-Za-z0-9._:~-]{1,512})$/.exec(path);
  if (!match) return null;
  let actor;
  try { actor = decodeURIComponent(match[1]); } catch { return null; }
  return (validDid(actor) || validHandle(actor)) && validRkey(match[2]) ? path : null;
}

// Your projects and its editors: a project page, the guild, or a support.
function projectEditRoute(path) {
  if (path === PROJECTS_PATH) return { list: true };
  const guild = guildEditRoute(path);
  if (guild) return guild;
  if (!path.startsWith(`${PROJECTS_PATH}/`)) return null;
  try {
    const key = decodeURIComponent(path.slice(PROJECTS_PATH.length + 1));
    return validRkey(key) ? { key: key === 'new' ? null : key } : null;
  } catch {
    return null;
  }
}

function replacePath(path) {
  history.replaceState(null, '', path);
  activeUrl = path;
}

// Shows a page's canonical address, with the handle (#163), once it is known.
// Only the address bar changes: the page isn't drawn again.
// A page opened from its "Permanent link" keeps the DID address it was asked for.
function showAddress(path, version) {
  if (version !== routeVersion || history.state?.permanent || path === location.pathname) return;
  replacePath(path + location.search + location.hash);
}

function navigate(path, { replace = false, permanent = false } = {}) {
  if (writing) return;
  if (dirty && !window.confirm('Leave without saving your draft?')) return;
  dirty = false;
  if (relaxedStyles(path) !== relaxedStyles(location.pathname)) {
    if (replace) location.replace(path);
    else location.assign(path);
    return;
  }
  history[replace ? 'replaceState' : 'pushState'](permanent ? { permanent } : null, '', path);
  render();
}

// A failed sign-out says so once, with a button to try again.
function signOutFailed(main, retry) {
  main.querySelector('.sign-out-failed')?.remove();
  const again = button('Try again', { kind: 'secondary', size: 'sm', onClick: retry });
  main.append(el('div', { className: 'sign-out-failed' }, notice('Sign-out failed.', true), again));
  again.focus();
}

// Shown only when this device has a signed-in account. The count is what's
// new since that account last opened Notifications.
function notificationsNav() {
  const did = signedInHint();
  if (!validDid(did)) return null;
  const anchor = link(NOTIFICATIONS_PATH, 'Notifications');
  newNotificationCount(api, did).then((count) => {
    // On the page itself the list has just been seen, so no count.
    if (count > 0 && anchor.isConnected && location.pathname !== NOTIFICATIONS_PATH) {
      anchor.append(' ', badge([String(count), el('span', { className: 'sr-only' }, ' new')], { className: 'notifications-count' }));
      showMenuCount();
    }
  }).catch(() => { /* The link works without a count. */ });
  return anchor;
}

// On phones the navigation folds behind one menu button (#170). Wider screens
// hide the button with CSS and keep the row of links.
const SVG = 'http://www.w3.org/2000/svg';
function menuIcon() {
  const svg = document.createElementNS(SVG, 'svg');
  for (const [key, value] of Object.entries({ viewBox: '0 0 24 24', width: 24, height: 24, 'aria-hidden': 'true', focusable: 'false' })) svg.setAttribute(key, value);
  for (const y of [5, 12, 19]) {
    const line = document.createElementNS(SVG, 'path');
    line.setAttribute('d', `M2 ${y}H22`);
    svg.append(line);
  }
  return svg;
}

let menuButton = null;
function setMenuOpen(open, { focus = false } = {}) {
  if (!menuButton) return;
  menuButton.setAttribute('aria-expanded', String(open));
  if (focus) menuButton.focus();
}

// The closed button repeats the Notifications count, so it stays visible.
function showMenuCount() {
  const count = document.querySelector('nav .notifications-count');
  const slot = menuButton?.querySelector('.menu-count');
  if (!slot) return;
  slot.replaceChildren(...(count ? [badge(count.firstChild.textContent, { className: 'notifications-count' })] : []));
}

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && menuButton?.getAttribute('aria-expanded') === 'true') {
    setMenuOpen(false, { focus: true });
  }
});
document.addEventListener('click', (event) => {
  if (menuButton?.getAttribute('aria-expanded') !== 'true') return;
  const nav = document.getElementById('main-nav');
  // Choosing a link closes the menu; so does a click anywhere outside it.
  if (event.target.closest?.('#main-nav a') || !(nav?.contains(event.target) || menuButton.contains(event.target))) setMenuOpen(false);
});

function shell() {
  const notificationsLink = notificationsNav();
  menuButton = el('button', {
    type: 'button', className: 'menu-button', 'aria-expanded': 'false', 'aria-controls': 'main-nav',
    onClick: () => setMenuOpen(menuButton.getAttribute('aria-expanded') !== 'true'),
  }, menuIcon(), el('span', { className: 'sr-only' }, 'Menu'), el('span', { className: 'menu-count', 'aria-hidden': 'true' }));
  root.replaceChildren(
    el('a', { href: '#main', className: 'skip-link' }, 'Skip to content'),
    el('header', { className: 'site-header' },
      link('/', [el('img', { src: '/itfti-seal.svg', alt: '', width: 42, height: 42 }), 'ItFtI'], {
        className: 'brand', 'aria-label': 'ItFtI impact profiles home',
      }),
      menuButton,
      el('nav', { id: 'main-nav', 'aria-label': 'Main navigation' },
        link('/edit', 'Your profile'), link(PROJECTS_PATH, 'Your projects'), notificationsLink, link('https://itfti.org', 'About ItFtI'),
      ),
    ),
    currentMain = el('main', { id: 'main', tabindex: '-1' }),
    el('footer', { className: 'site-footer' },
      el('p', {}, 'Your account. Your record.'),
      el('div', { className: 'footer-links' }, link('/funding', 'Who funds what'), link('/privacy', 'Privacy & publication'),
        link('mailto:hello@citizeninfra.org', 'Report a problem'),
        link('https://github.com/zhiganov/itfti-website/blob/main/app/CODE_OF_CONDUCT.md', 'Code of Conduct'),
        link('/licenses/itfti-profile-app.txt', 'App licence', { target: '_blank', rel: 'noopener noreferrer' }),
        link('https://www.netlify.com/', 'Hosted by Netlify')),
    ),
  );
  // Say which page you're on: the link whose section holds this address.
  const here = location.pathname;
  for (const anchor of root.querySelectorAll('nav a[href^="/"]')) {
    const path = anchor.getAttribute('href');
    if (here === path || (path !== '/' && here.startsWith(`${path}/`))) anchor.setAttribute('aria-current', 'page');
  }
  return currentMain;
}

function home(main, version) {
  document.title = 'Your impact profile — ItFtI';
  main.append(el('div', { className: 'intro-layout' },
    el('section', { className: 'intro' },
      el('h1', {}, 'Your work.', el('br'), 'In your own account.'),
      el('p', { className: 'lede' }, 'Show your work, what you’re learning, and what would help.'),
      buttonGroup(
        buttonLink('/edit', 'Create or edit your profile'),
        buttonLink('/edit#account-creation', 'New? Create an account', { kind: 'secondary' }),
        buttonLink(`${ITF_INSTALL_URL}#install`, 'Draft with your agent', { kind: 'quiet', target: '_self' }),
      ),
    ),
    el('section', { className: 'reading-column' },
      collapse('How it works',
        el('p', {}, 'Your name, photo and bio come from Bluesky. Your impact summary and public links are saved as a separate record in your own personal data server.'),
        el('p', {}, 'Preview everything before publishing. You can edit or unpublish your impact record here. Your Bluesky profile stays unchanged.'),
        el('p', {}, 'ItFtI presents the author’s account of their work.')),
      el('p', {}, 'ItFtI does not certify impact.'),
    ),
  ));
  // Choosing a suggestion opens that profile straight away.
  const lookup = accountField({
    label: 'Name or Bluesky handle', name: 'lookup', required: true,
    search: api.searchAccounts, onChoose: () => form.requestSubmit(),
  });
  const result = el('div', { 'aria-live': 'polite' });
  const open = button('Open profile', { type: 'submit', kind: 'secondary' });
  const form = el('form', { className: 'lookup', onSubmit: async (event) => {
    event.preventDefault();
    open.disabled = true;
    result.replaceChildren(notice('Finding the account…'));
    try {
      const did = await api.resolveDid(new FormData(form).get('lookup'));
      if (version !== routeVersion) return;
      navigate(profilePath(did));
    } catch (error) {
      result.replaceChildren();
      if (version === routeVersion) lookup.showError(`${error.message} Or pick a name from the list.`);
    } finally { open.disabled = false; }
  } }, lookup.element, open);
  main.append(useAiSection(), el('section', { className: 'lookup-section' },
    el('h2', {}, 'Looking for someone’s profile?'), form, result,
  ));
  // Arriving from "Manage with Claude or ChatGPT": show the section and move
  // focus to its heading, with the outline only after keyboard use.
  if (window.location.hash === `#${USE_AI_ID}`) {
    const heading = main.querySelector(`#${USE_AI_ID}`);
    heading.scrollIntoView({ block: 'start' });
    heading.focus({ preventScroll: true, focusVisible: lastInputWasKeyboard });
  }
}

async function publicProfile(main, path, version) {
  document.title = 'Impact profile — ItFtI';
  main.classList.add('profile-page');
  const address = parseProfilePath(path);
  if (!address) {
    main.append(el('h1', {}, 'This profile address is incomplete'), buttonLink('/', 'Find a profile'));
    return;
  }
  let { did } = address;
  if (!did) {
    // A handle address: find its account, then read by DID as for any profile.
    main.append(notice('Loading…'));
    try {
      did = await api.resolveDid(address.handle);
    } catch (error) {
      if (version !== routeVersion) return;
      main.replaceChildren(el('h1', {}, 'Couldn’t load.'), ...(error instanceof HandleNotFoundError
        ? [notice(handleGoneMessage(address.handle), true)]
        : [notice(error.message, true), button('Try again', { kind: 'secondary', onClick: () => render() })]));
      return;
    }
    if (version !== routeVersion) return;
    main.replaceChildren();
  }
  if (suppressedDids.has(did)) {
    main.append(el('h1', {}, 'This profile is unavailable on ItFtI'), link('/privacy', 'About host-level takedowns'));
    return;
  }
  main.append(notice('Loading…'));
  const organisationRead = readOrganisation(api, did).catch(() => null);
  const [recordResult, identityResult] = await Promise.allSettled([api.readRecord(did), api.readIdentity(did)]);
  if (version !== routeVersion) return;
  main.replaceChildren();
  if (knownHandle(did)) showAddress(profilePath(did), version);
  if (recordResult.status === 'rejected') {
    main.append(el('h1', {}, 'Couldn’t load.'),
      notice(recordResult.reason.message, true),
      button('Try again', { kind: 'secondary', onClick: () => render() }));
    return;
  }
  const { record, source } = recordResult.value;
  const identity = identityResult.status === 'fulfilled' ? identityResult.value : null;
  // The hint is this device's last sign-in, not a sign-in: owner text is only
  // a next step, and the editor checks the real session.
  const own = signedInHint() === did;
  if (!record) {
    main.append(el('h1', {}, 'No published impact profile'), ...(own ? [
      ownerPanel(handleOf(identity),
        el('p', {}, el('strong', {}, 'Only you see this.'), ' Not published yet.'),
        buttonLink('/edit', 'Create your profile')),
    ] : [
      el('p', {}, 'No profile published yet.'),
      buttonGroup(
        buttonLink(`https://bsky.app/profile/${encodeURIComponent(did)}`, 'View on Bluesky', { kind: 'secondary' }),
        buttonLink('/', 'Find another profile', { kind: 'secondary' })),
    ]));
    void showProfileProjects(main, api, did, { hasProfile: false });
    return;
  }
  document.title = `${identity?.displayName?.trim() || handleOf(identity) || 'Impact profile'} — impact profile`;
  // The account's organisation profile, if it has one (#136), in the name column.
  const organisation = el('div', { className: 'organisation-slot' });
  const organisationEarly = await quickly(organisationRead);
  if (version !== routeVersion) return;
  if (organisationEarly) organisation.replaceChildren(organisationView(organisationEarly, did));
  else if (organisationEarly === undefined) void showOrganisation(organisation, api, did, organisationRead);
  // append() would print a skipped part as "false", so leave those out.
  main.append(...[el('h1', { className: 'profile-heading' }, 'Impact profile'),
    identityView(did, identity, identity ? '' : 'Bluesky details could not be loaded.', organisation),
    own && el('p', { className: 'profile-edit' }, buttonLink('/edit', 'Edit profile', { kind: 'secondary', size: 'sm', className: 'owner-edit' })),
    recordView(record),
    el('section', { className: 'record-source' },
      el('p', {}, 'Updated ', recordDate(record.updatedAt || record.createdAt), ' · Not certified by ItFtI'),
      collapse('About this record',
        el('p', {}, `Published by ${handleOf(identity) || 'this account'}. Claims and linked reports belong to their authors; ItFtI does not certify them.`),
        link(source, 'Read the source record'),
        el('p', { className: 'record-uri' }, recordUri(did)),
        buttonGroup(buttonLink(permanentProfilePath(did), 'Permanent link', { kind: 'quiet', size: 'sm', 'data-permanent': '', 'aria-describedby': 'permanent-link-hint' }),
          button('Refresh from source', { kind: 'quiet', size: 'sm', onClick: () => render() })),
        el('p', { className: 'hint', id: 'permanent-link-hint' }, 'Keeps working if the handle changes.')),
    )].filter(Boolean));
  void showProfileProjects(main, api, did, { record, handle: handleOf(identity) });
}

// signedOut: the sign-in couldn't be restored; say so with a button to the form.
function loginView(main, message = '', { returnTo, account = '', signedOut = false } = {}) {
  document.title = 'Sign in — ItFtI';
  main.replaceChildren(el('h1', {}, returnTo?.startsWith('/projects') ? 'Your projects' : returnTo?.startsWith('/project/') ? 'Sign in' : 'Your impact profile'),
    el('p', { className: 'lede' }, 'Sign in with the account that will hold your record.'),
    el('p', {}, 'ItFtI never sees your password.'),
    collapse('What ItFtI can change',
      el('p', {}, 'The app asks to write profile, project, theory-of-change, funding, contribution, guild and support records, and your organisation profile on Certified.')),
    el('p', {}, 'Signed in before? Approve the new access.'),
  );
  const status = el('div', { 'aria-live': 'polite' });
  if (signedOut) {
    status.append(notice('Signed out.', true),
      button('Sign in again', { kind: 'secondary', size: 'sm', onClick: () => accountInput.input.focus() }));
  } else if (message) status.append(notice(message, true));
  const submit = button('Continue with Bluesky / ATProto', { type: 'submit' });
  const accountInput = accountField({
    label: 'Your Bluesky handle', name: 'account', value: account, required: true, autocomplete: 'username', minLength: 3,
    help: 'Such as name.bsky.social, or type your name.',
    search: api.searchAccounts, onChoose: () => form.requestSubmit(),
  });
  const form = el('form', { className: 'sign-in', onSubmit: async (event) => {
    event.preventDefault();
    const typed = String(new FormData(form).get('account') || '').trim().replace(/^@+/, '');
    const handleHelp = 'Use your full handle, such as name.bsky.social.';
    if (!validHandle(typed.toLowerCase()) && !validDid(typed)) {
      accountInput.showError(handleHelp);
      return;
    }
    submit.disabled = true;
    status.replaceChildren(notice('Opening your account provider…'));
    try {
      try {
        if (returnTo) sessionStorage.setItem(AUTH_RETURN_KEY, returnTo);
        else sessionStorage.removeItem(AUTH_RETURN_KEY);
      } catch { /* The profile remains the default destination. */ }
      analytics.step('sign-in started');
      await auth.signIn(typed);
    } catch {
      status.replaceChildren(button('Try again', { kind: 'secondary', size: 'sm', onClick: () => form.requestSubmit() }));
      accountInput.showError('Sign-in couldn’t start.');
      submit.disabled = false;
    }
  } },
  accountInput.element, submit);
  const accountCreation = collapse('Need an account?',
    el('p', {}, 'Create a Bluesky account to hold your identity and public impact record. You do not need to post or let ItFtI change your Bluesky profile.'),
    el('p', {}, link('https://itfti.org/#atproto', 'Why ItFtI uses a Bluesky account')),
    el('ol', {},
      el('li', {}, 'Open Bluesky in a new tab, choose Create account and follow the steps.'),
      el('li', {}, 'Return here and enter your new handle, such as name.bsky.social.'),
      el('li', {}, 'Approve access to your ItFtI records.'),
    ),
    el('p', { className: 'hint' }, 'Bluesky handles sign-up and your password. Creating an account or signing in does not publish an ItFtI impact record. Existing accounts on compatible ATProto providers can sign in directly above.'));
  // The home page's "New? Create an account" lands on this section's toggle.
  const accountToggle = accountCreation.querySelector('summary');
  accountToggle.id = 'account-creation';
  main.append(form, status,
    el('section', { className: 'explainer account-creation' },
      accountCreation,
      buttonLink('https://bsky.app/', 'Create an account on Bluesky', { kind: 'secondary' }),
    ),
    el('p', {}, 'Your posts, follows and messages stay private. Signing in publishes nothing. ', link('/privacy', 'Privacy')));
  // Keep focus moving for everyone, but show the outline only to keyboard users.
  if (window.location.hash === '#account-creation') {
    accountCreation.open = true;
    accountToggle.focus({ focusVisible: lastInputWasKeyboard });
  }
}

function fieldsFrom(record) {
  return {
    summary: record?.summary || '',
    areas: (record?.areas || []).map((area) => area.replaceAll('\n', ' ')).join('\n'),
    supportProfile: record?.supportProfile || '', badge: record?.badge || '',
    reports: structuredClone(record?.reports || []),
  };
}

async function editor(main, version) {
  document.title = 'Edit your impact profile — ItFtI';
  let importing = false;
  main.append(notice('Loading…'));
  try { session = await auth.init(); } catch {
    if (version === routeVersion) loginView(main, '', { signedOut: true });
    return;
  }
  if (version !== routeVersion) return;
  if (window.location.pathname === '/oauth/callback') {
    if (session) analytics.step('sign-in finished');
    let returnTo;
    try {
      returnTo = sessionStorage.getItem(AUTH_RETURN_KEY);
      sessionStorage.removeItem(AUTH_RETURN_KEY);
    } catch { /* The profile remains the default destination. */ }
    if (session && returnTo && (projectEditRoute(returnTo) || projectPageReturn(returnTo))) {
      navigate(returnTo, { replace: true });
      return;
    }
    replacePath('/edit');
    analytics.pageView('/edit');
  }
  if (!session) {
    let asked = null;
    try { asked = projectPageReturn(new URLSearchParams(window.location.search).get('return')); } catch { /* No return path. */ }
    loginView(main, '', asked ? { returnTo: asked } : {});
    return;
  }
  const signedIn = session;
  let statusText = '';
  let statusError = false;
  if (!validDid(signedIn.sub)) { loginView(main, 'The signed-in account has no supported DID.'); return; }
  main.replaceChildren(notice('Loading…'));
  const [recordResult, identityResult] = await Promise.allSettled([api.readRecord(signedIn.sub), api.readIdentity(signedIn.sub)]);
  if (version !== routeVersion || session !== signedIn) return;
  if (recordResult.status === 'rejected') {
    main.replaceChildren(el('h1', {}, 'Couldn’t load.'),
      notice(recordResult.reason.message, true),
      el('p', {}, 'Editing stays off so a connection problem cannot overwrite an existing profile.'),
      buttonGroup(button('Try again', { onClick: () => render() }), signOutButton()));
    return;
  }
  analytics.step('editor opened');
  const loaded = recordResult.value;
  const identity = identityResult.status === 'fulfilled' ? identityResult.value : null;
  const suggestions = api.listAreas().catch(() => []);
  let fields = fieldsFrom(loaded.record);
  let mustReload = false;
  let candidate = null;
  let deleting = false;
  // After a publish the status offers the public page; the import section
  // stays open across redraws once opened.
  let showPublicLink = false;
  let importOpen = false;
  let form;

  function signOutButton() {
    return button('Sign out', { kind: 'quiet', disabled: writing || importing, onClick: async () => {
      if (dirty && !window.confirm('Discard this draft and sign out?')) return;
      try {
        await auth.signOut(signedIn);
        session = null;
        dirty = false;
        navigate('/edit', { replace: true });
      } catch {
        statusText = 'Sign-out could not be confirmed. Close this tab or retry before using a shared device.';
        statusError = true;
        main.append(notice(statusText, true));
      }
    } });
  }

  function collect() {
    if (!form) return;
    const data = new FormData(form);
    fields = {
      summary: data.get('summary') || '', areas: data.get('areas') || '',
      supportProfile: data.get('supportProfile') || '', badge: data.get('badge') || '',
      reports: collectReports(data, fields.reports),
    };
  }

  async function importDraft(file) {
    if (!file || writing || importing || mustReload || session !== signedIn) return;
    collect();
    if (dirty && !window.confirm('Replace the fields supplied by this draft? Other unsaved fields stay unchanged.')) return;
    importing = true;
    statusText = 'Reading the profile draft…';
    statusError = false;
    draw();
    try {
      if (file.size > DRAFT_MAX_BYTES) throw new Error(`The profile draft is too large. Keep it under ${DRAFT_MAX_BYTES.toLocaleString('en')} bytes.`);
      const changes = parseProfileDraft(await file.text());
      if (version !== routeVersion || session !== signedIn) return;
      fields = applyProfileDraft(fields, changes);
      candidate = null;
      deleting = false;
      dirty = true;
      statusText = 'Draft imported. Check it, then review.';
    } catch (error) {
      statusText = error.message;
      statusError = true;
    } finally {
      importing = false;
      if (version === routeVersion && session === signedIn) {
        draw();
        main.querySelector(statusError ? '[role=alert]' : '.editor-status [role=status]')?.focus();
      }
    }
  }

  async function perform(action) {
    if (writing || importing || mustReload || session !== signedIn) return;
    writing = true;
    statusText = action === 'delete' ? 'Deleting your impact record…' : 'Saving your approved record…';
    statusError = false;
    draw();
    try {
      if (action === 'delete') await api.unpublish(signedIn, loaded.cid);
      else await api.publish(signedIn, candidate, loaded.cid);
      // A successful write alone does not prove anonymous public reads.
      const fresh = await api.readRecord(signedIn.sub);
      if (action === 'delete' ? fresh.record !== null : !recordsEqual(fresh.record, candidate)) {
        throw new Error('Read-back differs from the requested change.');
      }
      loaded.record = fresh.record;
      loaded.cid = fresh.cid;
      fields = fieldsFrom(fresh.record);
      candidate = null;
      deleting = false;
      dirty = false;
      showPublicLink = action !== 'delete';
      statusText = action === 'delete'
        ? 'Your impact record is unpublished. Copies held elsewhere may remain.'
        : 'Published.';
    } catch (error) {
      mustReload = true;
      statusError = true;
      statusText = error.mustReload ? error.message : 'The change could not be verified. Reload the record before trying again.';
    } finally {
      writing = false;
      if (version === routeVersion && session === signedIn) draw();
    }
  }

  // Its own record, saved on its own; kept across redraws (#136).
  const organisationEditor = createOrganisationEditor({
    api, signedIn, identity: identityResult.status === 'fulfilled' ? identityResult.value : null,
    // Back to /edit, where the section restores what was typed. Unsaved profile
    // edits are lost on the way, so ask first; false means stay.
    loginAgain: () => {
      if (dirty && !window.confirm('Leave without saving your draft?')) return false;
      dirty = false;
      loginView(main, '', { account: signedIn.sub });
      return true;
    },
  });
  function draw() {
    if (version !== routeVersion) return;
    const status = statusText && notice(statusText, statusError);
    const publicLink = status && showPublicLink && !statusError
      && buttonLink(profilePath(signedIn.sub), 'View public profile', { kind: 'secondary', size: 'sm' });
    showPublicLink = false;
    const statusRegion = el('div', { className: 'editor-status', 'aria-live': 'polite' }, status, publicLink);
    main.replaceChildren(
      el('div', { className: 'heading-row' }, el('h1', { tabindex: '-1' }, candidate ? 'Review your public profile' : 'Your impact profile'), signOutButton()),
      statusRegion,
    );
    if (mustReload) {
      main.append(button('Reload the source record', { onClick: () => { dirty = false; render(); } }));
      return;
    }
    const aside = el('aside', { className: 'editor-context' },
      identityView(signedIn.sub, identity, identity ? '' : 'Bluesky details are temporarily unavailable.'),
      el('p', { className: 'hint' }, 'Name, photo and bio come from Bluesky. Edit them there.'),
      el('section', { className: 'explainer' },
        collapse('Who can see this',
          el('p', {}, 'Your impact profile lives in your own ATProto account.'),
          el('p', {}, 'Keep private evidence and other people’s contact details out. A linked report stays on its existing website.')),
        el('p', {}, 'Anyone can read it once you publish.'),
        loaded.record && buttonLink(profilePath(signedIn.sub), 'View public profile', { kind: 'secondary', size: 'sm' }),
      ),
      el('p', { className: 'use-ai-link' }, useAiLink({ size: 'sm' })),
    );
    const body = el('div', { className: 'editor-body' });
    main.append(el('div', { className: 'editor-layout' }, aside, body));
    if (candidate) {
      body.append(el('p', { className: 'review-note' }, 'Preview. Publishing makes this public.'),
        recordView(candidate),
        el('section', { className: 'publication-confirmation' },
          el('h2', {}, 'Ready to make this public?'),
          el('p', {}, 'Deleting the record later cannot recall copies already held by others.'),
          el('p', { className: 'record-uri' }, recordUri(signedIn.sub)),
        ));
      const confirmButton = button(loaded.record ? 'Publish these changes' : 'Publish my impact profile', {
        disabled: true, onClick: () => perform('publish'),
      });
      const approval = el('input', { type: 'checkbox', disabled: writing || importing, onChange: (event) => {
        confirmButton.disabled = !event.target.checked || writing;
      } });
      body.append(el('label', { className: 'checkbox-label' }, approval, 'I approve this impact content for anyone to read.'),
        el('div', { className: 'actions' }, confirmButton,
          button('Back to editing', { kind: 'secondary', disabled: writing || importing, onClick: () => {
            candidate = null; draw(); main.querySelector('h1').focus();
          } })));
      if (writing) body.querySelectorAll('button, input').forEach((control) => { control.disabled = true; });
      return;
    }
    const draftInput = field('Agent-prepared JSON draft (optional)', 'profile-draft', '', {
      type: 'file', accept: '.json,application/json', required: true, disabled: writing || importing,
      help: 'Changes this tab only.',
    });
    const importForm = el('form', { onSubmit: (event) => {
      event.preventDefault();
      importDraft(draftInput.querySelector('input').files[0]);
    } },
    el('p', {},
      buttonLink(`${ITF_INSTALL_URL}#profile-draft`, ['Draft with your agent', el('span', { className: 'sr-only' }, ' (opens in a new tab)')], { kind: 'secondary', size: 'sm', target: '_blank', rel: 'noopener noreferrer' }),
      ' ',
      link('/examples/profile-draft-fictional.json', ['Example', el('span', { className: 'sr-only' }, ' (opens in a new tab)')], { className: 'hint', target: '_blank', rel: 'noopener noreferrer' })),
    draftInput,
    button(importing ? 'Importing…' : 'Import draft', { type: 'submit', kind: 'secondary', disabled: writing || importing }));
    const importSection = collapse('Import an agent draft', {
      className: 'editor-section draft-import', open: importOpen || importing || undefined,
      onToggle: (event) => { importOpen = event.currentTarget.open; },
    }, importForm);
    const counter = el('p', { className: 'hint', id: 'summary-count', 'aria-live': 'polite' }, `${graphemes(fields.summary)} / 300 characters`);
    form = el('form', { onInput: () => { dirty = true; }, onSubmit: (event) => {
      event.preventDefault();
      if (writing || importing) return;
      collect();
      try {
        candidate = makeRecord(fields, loaded.record);
        deleting = false;
        statusText = ''; statusError = false; draw();
        main.querySelector('h1').focus();
      } catch (error) {
        statusText = error.message; statusError = true;
        statusRegion.replaceChildren(notice(statusText, true));
        statusRegion.querySelector('[role=alert]').focus();
      }
    } },
    el('fieldset', { disabled: writing || importing },
      el('legend', { className: 'sr-only' }, 'Impact content'),
      field('What are you working on?', 'summary', fields.summary, {
        multiline: true, rows: '5', required: true, maxlength: '3000', 'aria-describedby': 'summary-help summary-count',
        help: 'Your work and role, in a few sentences.',
        onInput: (event) => { counter.textContent = `${graphemes(event.target.value)} / 300 characters`; },
      }), counter,
      areasField(fields.areas, suggestions),
      el('section', { className: 'editor-section', id: 'reports', tabindex: '-1' },
        el('h2', {}, 'Reports & learning'),
        el('p', {}, 'Public reports only.'),
        fields.reports.map((report, index) => reportEditor(report, index, () => {
          collect(); fields.reports.splice(index, 1); candidate = null; dirty = true; draw();
        })),
        fields.reports.length < 10 && button('Add a report link', { kind: 'secondary', size: 'sm', onClick: () => {
          collect(); fields.reports.push({ provenance: 'self-report', state: 'current' });
          candidate = null; dirty = true; draw();
          document.getElementById(`reports-${fields.reports.length - 1}-title`)?.focus();
        } }),
      ),
      el('section', { className: 'editor-section' },
        el('h2', {}, 'Support & further detail'),
        supportLinkField('How people can support your work', fields.supportProfile),
        field('ItF badge URL (optional)', 'badge', fields.badge, {
          type: 'url', maxlength: '2048', help: 'Linking doesn’t certify it.',
        }),
      ),
      button('Review before publishing', { type: 'submit', disabled: writing || importing }),
      el('p', { className: 'publish-state' }, !loaded.record && badge('Not published yet'), ' ', badge('Draft: this tab only')),
    ));
    body.append(importSection, form, organisationEditor.element);
    if (loaded.record) {
      body.append(el('section', { className: 'unpublish-section' },
        el('h2', {}, 'Unpublish this profile'),
        !deleting ? button('Unpublish…', { kind: 'quiet', disabled: writing || importing, onClick: () => {
          collect(); deleting = true; draw();
          main.querySelector('.unpublish-section .btn')?.focus();
        } }) : el('div', {},
          el('p', {}, 'This removes the source record. Copies already held elsewhere may remain.'),
          el('div', { className: 'actions' },
            button('Delete my impact record', { kind: 'danger', disabled: writing || importing, onClick: () => perform('delete') }),
            button('Keep it published', { kind: 'secondary', disabled: writing || importing, onClick: () => { collect(); deleting = false; draw(); } }),
          )),
      ));
    }
  }
  draw();
  // A public profile's owner links straight to the part to fill in.
  if (window.location.hash === '#reports') main.querySelector('#reports')?.focus();
  else if (window.location.hash === '#support') main.querySelector('#supportProfile')?.focus();
}

async function projectEditor(main, path, route, version) {
  document.title = 'Your projects · ItFtI';
  main.classList.add('project-page');
  main.append(notice('Loading…'));
  let signedIn;
  try {
    signedIn = await auth.init();
  } catch {
    if (version === routeVersion) loginView(main, '', { returnTo: path, signedOut: true });
    return;
  }
  if (version !== routeVersion) return;
  if (!validDid(signedIn?.sub)) {
    loginView(main, '', { returnTo: path });
    return;
  }
  session = signedIn;
  const ownsRoute = () => version === routeVersion && session === signedIn;
  const loginAgain = () => loginView(main, '', { returnTo: location.pathname, account: signedIn.sub });
  // The guild's editors ask for their own approval (#162).
  const permitted = route.guild || route.guildTheory || route.support || await hasProjectScope(signedIn);
  if (!ownsRoute()) return;
  if (!permitted) {
    main.replaceChildren(el('h1', {}, 'Your projects'),
      el('p', {}, 'Projects need a new approval. You can still edit your profile with your current access.'),
      el('div', { className: 'actions' },
        button('Sign in again', { onClick: loginAgain }),
        link('/edit', 'Edit your profile')));
    return;
  }
  const context = {
    api, signedIn, navigate, ownsRoute, loginAgain,
    reload: () => { dirty = false; render(); },
    replaceEditorKey: (key) => replacePath(projectEditorPath(key)),
    // Drops a one-time query from the address, keeping the page and its hash.
    dropQuery: () => replacePath(window.location.pathname + window.location.hash),
    replacePath,
    setDirty: (value) => { dirty = value; },
    // A finished write can change what needs you, so count again next time.
    setWorking: (value) => { writing = value; if (!value) forgetNotificationCount(); },
    signOut: async function signOut() {
      if (dirty && !window.confirm('Discard this draft and sign out?')) return;
      try {
        await auth.signOut(signedIn);
        if (!ownsRoute()) return;
        session = null;
        dirty = false;
        navigate(PROJECTS_PATH, { replace: true });
      } catch {
        if (ownsRoute()) signOutFailed(main, signOut);
      }
    },
  };
  if (!route.list) analytics.step('editor opened');
  if (route.list) await listEditableProjects(main, context);
  else if (route.guild) await editGuild(main, context);
  else if (route.guildTheory) await editGuildTheory(main, context);
  else if (route.support) await editSupport(main, context, route.key);
  else await editProject(main, context, route.key);
}

// Confirming your part in a project needs a real sign-in and its own approval.
async function contributionPage(main, version) {
  document.title = 'Your part · ItFtI';
  const returnTo = location.pathname + location.search;
  main.append(notice('Loading…'));
  let signedIn;
  try {
    signedIn = await auth.init();
  } catch {
    if (version === routeVersion) loginView(main, '', { returnTo, signedOut: true });
    return;
  }
  if (version !== routeVersion) return;
  if (!validDid(signedIn?.sub)) {
    loginView(main, '', { returnTo });
    return;
  }
  session = signedIn;
  const ownsRoute = () => version === routeVersion && session === signedIn;
  const loginAgain = () => loginView(main, '', { returnTo, account: signedIn.sub });
  if (!await hasContributionScope(signedIn)) {
    if (!ownsRoute()) return;
    main.replaceChildren(el('h1', {}, 'Your part'),
      el('p', {}, 'This needs a new approval.'),
      el('div', { className: 'actions' }, button('Allow access', { onClick: loginAgain })));
    return;
  }
  analytics.step('editor opened');
  await confirmPart(main, {
    api, signedIn, ownsRoute, loginAgain,
    projectUri: new URLSearchParams(location.search).get('project') || '',
    removing: new URLSearchParams(location.search).get('remove') === '1',
    setWorking: (value) => { writing = value; if (!value) forgetNotificationCount(); },
    signOut: async function signOut() {
      try {
        await auth.signOut(signedIn);
        session = null;
        if (ownsRoute()) navigate('/', { replace: true });
      } catch {
        if (ownsRoute()) signOutFailed(main, signOut);
      }
    },
  });
}

async function notificationsPage(main, version) {
  document.title = 'Notifications · ItFtI';
  main.append(notice('Loading…'));
  let signedIn;
  try {
    signedIn = await auth.init();
  } catch {
    if (version === routeVersion) loginView(main, '', { returnTo: NOTIFICATIONS_PATH, signedOut: true });
    return;
  }
  if (version !== routeVersion) return;
  if (!validDid(signedIn?.sub)) {
    loginView(main, '', { returnTo: NOTIFICATIONS_PATH });
    return;
  }
  const ownsRoute = () => version === routeVersion;
  await showNotifications(main, {
    api, did: signedIn.sub, ownsRoute, focusVisible: lastInputWasKeyboard,
    signOut: async function signOut() {
      try {
        await auth.signOut(signedIn);
        session = null;
        forgetNotificationCount();
        if (ownsRoute()) navigate('/', { replace: true });
      } catch {
        if (ownsRoute()) signOutFailed(main, signOut);
      }
    },
    // Clear the count in the navigation once the list has been seen.
    // On a first visit the navigation was drawn before sign-in was known; add the link.
    onSeen: () => {
      const anchor = document.querySelector(`nav a[href="${NOTIFICATIONS_PATH}"]`);
      if (anchor) anchor.textContent = 'Notifications';
      else document.querySelector(`nav a[href="${PROJECTS_PATH}"]`)?.after(link(NOTIFICATIONS_PATH, 'Notifications', { 'aria-current': 'page' }));
      showMenuCount();
    },
  });
}

function privacy(main) {
  document.title = 'Privacy & publication — ItFtI';
  main.append(el('article', { className: 'policy' },
    el('h1', {}, 'Privacy & publication'),
    el('p', { className: 'lede' }, 'Your impact record is public. Where sign-in is stored depends on whether you use this app or the optional profile MCP.'),
    el('h2', {}, 'What is stored where'),
    el('p', {}, 'Your source profile record is stored in your ATProto account’s personal data server (PDS). In this app, draft text stays in the current tab’s memory and is lost when you leave or reload.'),
    el('p', {}, 'Published projects and theories of change are public records in the same account. Naming a contributor publishes their DID on the project.'),
    el('p', {}, 'This app’s OAuth library stores session credentials and signing keys in this browser’s IndexedDB. Sign out when you finish on a shared device. Clearing site data removes these local credentials; your account provider controls its grants. A small flag remembers if you use a keyboard.'),
    el('h2', {}, 'Public indexing'),
    el('p', {}, 'The service at mcp.itfti.org discovers eligible published profiles from ATProto, even if their authors never connect an agent. Anyone can list and search its public index without signing in. It runs on Railway and stores the index without encryption, separate from source records in people’s accounts.'),
    el('p', {}, 'The app uses the index to suggest tags and find profiles by area of impact. Opening an area page sends its tag to the index. Profile pages read their source records directly from their PDS.'),
    collapse('If you use an agent (MCP)',
      el('h3', {}, 'If you connect an agent'),
      el('p', {}, 'The optional profile MCP lets a connected agent read and prepare changes. Preparation sends proposed content to the service before you approve publication. An agent client can register before you sign in. See the ', link('https://github.com/zhiganov/impact-to-funding/blob/main/docs/hosted-profile-mcp.md', 'profile MCP setup guide'), '.'),
      el('p', {}, 'The MCP can also publish projects and theories of change. Every project change is approved in your browser on mcp.itfti.org. Until you decide, the server keeps the pending project and theory of change, encrypted, for up to ten minutes, with your decision or any note you leave for your agent.'),
      el('p', {}, 'The server stores client registrations and, after sign-in, your account’s OAuth session and browser sign-in sessions. The confirmation browser uses its own session cookie. Requesting browser-confirmed publication stores the pending candidate before you confirm. Confirmation links expire after 10 minutes; expired actions can remain in storage until cleanup. These stores are encrypted at rest; the running service can use them.'),
      el('p', {}, 'Chat-publishing drafts are held in server memory and are lost on restart. Their IDs expire after ten minutes; expired content can remain until cleanup.'),
      el('p', {}, 'The agent sends tool requests to the service, so its provider and conversation history may also receive profile text, prepared changes, draft IDs and confirmation links. Keep private evidence out of profiles and tool requests. Server logs include tool names, account DIDs, client IDs and error messages. Hosting providers may retain request and service logs under their own policies.'),
      el('p', {}, 'We use Axiom to see how often each tool is used, which requests fail and how long they take. For each request, it receives the tool name, the outcome, the time and the type of app you connected, such as Claude Code. It also receives a random code for you that changes every day, so we can count people. It doesn’t receive your name, handle, DID, IP address, or anything you send or get back. The data is stored in the European Union for 30 days. See ', link('https://axiom.co/privacy', 'Axiom’s privacy notice'), '.'),
      el('p', {}, 'To stop chat publishing for this connection, ask your agent to run profile_revoke_publishing. It stays signed in for reads, drafts and browser-confirmed updates.'),
      el('p', {}, 'To end hosted access, ask your agent to run profile_sign_out. It removes stored account and browser sessions and pending confirmations, and invalidates that account’s access across the server’s clients. The server keeps unbound client registrations and a sign-out timestamp to reject old tokens. If remote revocation fails, also remove the grant in your account provider’s settings. Signing out of this app, ending only the confirmation browser session or deleting a client configuration does not revoke agent access.'),
      el('h3', {}, 'If you sign in to another service through ItFtI'),
      el('p', {}, 'Some services, such as Funding to Impact\'s discovery service, can use your ItFtI sign-in to learn who you are. When you approve it, mcp.itfti.org confirms your account identifier (DID) to that service. It shares nothing else. That sign-in gives no permission to publish or change your profile, and no Bluesky session is kept for it.'),
      el('p', {}, 'mcp.itfti.org stores, for each connected client, which service it signed you in to and a hash of its refresh token, encrypted. Its logs can include your DID and the client ID. The other service\'s own privacy notice covers what it does with your DID.'),
      el('p', {}, 'profile_sign_out also ends these sign-ins. Access the other service already received can last up to 30 minutes.')),
    el('h2', {}, 'Who receives requests'),
    el('p', {}, 'This browser contacts your personal data server, your account’s authorization provider, the PLC directory for did:plc identities, and did:web websites when needed. Bluesky’s public API resolves handles and provides public names, avatars and bios. When you search for an account, what you type goes to Bluesky’s public service to suggest matching accounts, including when you type your name to sign in. These services see your IP address and requested account identifiers. Avatars load from their image host.'),
    el('p', {}, 'When someone opens a public profile, project or theory link, the app host also reads public records and identity details to make its share preview. Those reads use no sign-in credentials.'),
    el('p', {}, 'If you create an account, you do so on the account provider’s own site. Its terms and privacy policy cover that sign-up. Public profile responses are requested fresh rather than saved in this app.'),
    el('h2', {}, 'Analytics and performance'),
    el('p', {}, 'Netlify hosts this app and uses its hosting logs to report page views and referral sources. Its Real User Monitoring script sends measurements of loading speed, responsiveness and layout stability from your browser to Netlify. Neither tool uses cookies. The app does not show ads. See ', link('https://www.netlify.com/privacy/', 'Netlify’s privacy notice'), '.'),
    el('p', {}, 'PostHog counts page views and four steps: opening the editor, starting sign-in, finishing sign-in and publishing. It receives the type of page, such as “a profile”, the site that linked you here, and your browser, type of device and time zone. It doesn’t receive your name, handle, searches or anything you write.'),
    el('p', {}, 'PostHog uses your IP address and browser details to count visitors, then discards the address. The count starts fresh every day, so it can’t tell if you come back. It uses no cookies and saves nothing in your browser. The data is stored in the United States. To opt out, turn on Do Not Track or Global Privacy Control in your browser. See ', link('https://posthog.com/privacy', 'PostHog’s privacy notice'), '.'),
    el('h2', {}, 'What publication means'),
    el('p', {}, 'Preview and approve the impact content before it is written. Browser confirmation is the default for agent writes: you confirm the exact action on mcp.itfti.org, signed in as the same account.'),
    el('p', {}, 'At sign-in, Allow this app to publish or remove text-only ItFtI records lets that client publish, edit and remove your profile, projects and theory text after you approve each exact change in chat. New theory-of-change diagrams still need your browser. The client must show the account and the exact change and wait for your approval. The server checks the grant, the change and the record revision; it relies on the client for the approval itself. Some apps run tools without asking unless you change their settings, so set this connection’s write tools to ask every time. Existing connections keep browser confirmation until you opt in.'),
    el('p', {}, 'The app and the MCP request access to your ItFtI profile, project, theory-of-change and funding records. The app also asks for your contribution records, so you can confirm your part in a project, and your guild and support records, so a guild can say which projects it supports. Neither gets access to your Bluesky bio, posts, follows or private messages. The app reads public names and bios from Bluesky.'),
    el('p', {}, 'Unpublishing deletes the ItFtI record from your PDS. Refreshing this app then reads its absence. A successful MCP profile removal also removes the profile’s index entry after verifying the source is gone. Changes made elsewhere reach the index through network updates and may take longer. Other services may already have copied the public record; deletion cannot recall those copies.'),
    el('h2', {}, 'Claims, corrections and takedowns'),
    el('p', {}, 'Profiles are accounts of work published by their authors. ItFtI does not certify impact or verify linked claims. Authors can correct their record or unpublish it.'),
    el('p', {}, 'For a privacy, abuse or takedown request about this app or the hosted MCP, contact ', link('mailto:hello@citizeninfra.org', 'hello@citizeninfra.org'), ' with the profile URL or DID. The operator can hide it from this app and the hosted index and public read tools. Hiding stops display, but a saved copy can remain in server storage. Only the account owner can change the source record. Avoid sending private evidence, credentials or confirmation links in an initial report.'),
    buttonLink('/', 'All profiles', { kind: 'secondary' }),
  ));
}

function render() {
  const version = ++routeVersion;
  activeUrl = window.location.pathname + window.location.search + window.location.hash;
  const main = shell();
  const path = window.location.pathname;
  analytics.pageView(path);
  const projectRoute = projectEditRoute(path);
  if (path === '/') home(main, version);
  else if (['/edit', '/oauth/callback'].includes(path)) editor(main, version);
  else if (path === '/privacy') privacy(main);
  else if (path === NOTIFICATIONS_PATH) void notificationsPage(main, version);
  else if (path === `${CONTRIBUTIONS_PATH}/new`) void contributionPage(main, version);
  else if (projectRoute) void projectEditor(main, path, projectRoute, version);
  else if (path.startsWith('/project/')) void publicProject(main, api, path, {
    // The members-only section asks for a new approval in place, coming back to the page.
    signInAgain: (signedIn) => loginView(main, '', { returnTo: location.pathname, account: signedIn?.sub || '' }),
    showAddress: (canonical) => showAddress(canonical, version),
  });
  else if (path === '/area' || path.startsWith(AREA_PREFIX)) publicArea(main, api, path);
  else if (path === '/funding') publicFundingLedger(main, api);
  else if (path === '/funder' || path.startsWith(FUNDER_PREFIX)) publicFunder(main, api, path);
  else if (path.startsWith('/profile/')) void publicProfile(main, path, version);
  else if (path.startsWith(GUILD_PREFIX)) void publicGuild(main, api, path, { showAddress: (canonical) => showAddress(canonical, version) });
  else main.append(el('h1', {}, 'Page not found'), buttonLink('/', 'All profiles', { kind: 'secondary' }));
}

document.addEventListener('click', (event) => {
  const anchor = event.target.closest?.('a[href]');
  if (!anchor || anchor.target || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
  const url = new URL(anchor.href);
  // A document's CSP doesn't change during client-side history navigation.
  if (relaxedStyles(url.pathname) !== relaxedStyles(location.pathname)) return;
  if (url.origin !== location.origin || !['http:', 'https:'].includes(url.protocol)) return;
  // Other links with a # load a fresh page; the home page's AI section is
  // drawn by the app, which then moves focus to it.
  if (!url.hash || url.pathname + url.hash === USE_AI_PATH) {
    event.preventDefault();
    navigate(url.pathname + url.search + url.hash, { permanent: anchor.hasAttribute('data-permanent') });
  }
});
window.addEventListener('popstate', () => {
  if (writing || (dirty && !window.confirm('Leave without saving your draft?'))) {
    // Restore the address without destroying the draft's live DOM and closure.
    history.pushState(null, '', activeUrl);
    return;
  }
  dirty = false;
  render();
});
window.addEventListener('beforeunload', (event) => {
  if (dirty || writing) { event.preventDefault(); event.returnValue = ''; }
});
auth.onDeleted((did) => {
  if (session?.sub !== did) return;
  session = null;
  dirty = false;
  routeVersion++;
  const path = window.location.pathname;
  loginView(currentMain, 'Your session expired or was revoked. Sign in again before editing.',
    { returnTo: projectEditRoute(path) ? path : undefined });
});
render();
