import '@fontsource/zilla-slab/500.css';
import '@fontsource/zilla-slab/700.css';
import '@fontsource/libre-franklin/400.css';
import '@fontsource/libre-franklin/600.css';
import './app.css';
import { auth } from './auth.js';
import { createApi, hasContributionScope, hasProjectScope } from './api.js';
import { APP_ORIGIN, ITF_INSTALL_URL } from './config.js';
import { makeRecord, profilePath, recordUri, validDid, graphemes, recordsEqual } from './profile.js';
import { applyProfileDraft, DRAFT_MAX_BYTES, parseProfileDraft } from './draft.js';
import { el, link, field, notice, supportLinkField } from './dom.js';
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
import { validRkey } from './projects.js';
import { collectReports, reportEditor } from './report-fields.js';
import { AREA_PREFIX, areasField, publicArea } from './area-view.js';
import { publicFunder } from './funder-view.js';
import { FUNDER_PREFIX } from './projects.js';

// The Christmas layer (src/festive.css): delete the next line to switch it off.
document.documentElement.classList.add('festive');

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

const api = createApi();
const root = document.querySelector('#app');
let routeVersion = 0;
let session = null;
let dirty = false;
let writing = false;
let currentMain;
let activeUrl = window.location.pathname + window.location.search + window.location.hash;

const relaxedStyles = (path) => path.startsWith('/project/') || path.startsWith('/projects/');
const AUTH_RETURN_KEY = 'itfti:oauth-project-return';

// A project page (/project/<did>/<key>) to come back to after signing in, as
// from its Shared work section (#117).
function projectPageReturn(path) {
  return typeof path === 'string' && /^\/project\/did(?:%3A|:)[A-Za-z0-9%._:-]+\/[A-Za-z0-9._:~-]{1,512}$/.test(path) ? path : null;
}

function projectEditRoute(path) {
  if (path === PROJECTS_PATH) return { list: true };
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

function navigate(path, { replace = false } = {}) {
  if (writing) return;
  if (dirty && !window.confirm('Leave without saving your draft?')) return;
  dirty = false;
  if (relaxedStyles(path) !== relaxedStyles(location.pathname)) {
    if (replace) location.replace(path);
    else location.assign(path);
    return;
  }
  history[replace ? 'replaceState' : 'pushState'](null, '', path);
  render();
}

// Shown only when this device has a signed-in account. The count is what's
// new since that account last opened Notifications.
function notificationsNav() {
  const did = signedInHint();
  if (!validDid(did)) return null;
  const anchor = link(NOTIFICATIONS_PATH, 'Notifications');
  newNotificationCount(api, did).then((count) => {
    // On the page itself the list has just been seen, so no count.
    if (count > 0 && anchor.isConnected && location.pathname !== NOTIFICATIONS_PATH) anchor.textContent = `Notifications (${count} new)`;
  }).catch(() => { /* The link works without a count. */ });
  return anchor;
}

function shell() {
  const notificationsLink = notificationsNav();
  root.replaceChildren(
    el('a', { href: '#main', className: 'skip-link' }, 'Skip to content'),
    el('header', { className: 'site-header' },
      link('/', [el('img', { src: '/itfti-seal.svg', alt: '', width: 42, height: 42 }), 'ItFtI'], {
        className: 'brand', 'aria-label': 'ItFtI impact profiles home',
      }),
      el('nav', { 'aria-label': 'Main navigation' },
        link('/edit', 'Your profile'), link(PROJECTS_PATH, 'Your projects'), notificationsLink, link('https://itfti.org', 'About ItFtI'),
      ),
    ),
    currentMain = el('main', { id: 'main', tabindex: '-1' }),
    el('footer', { className: 'site-footer' },
      el('p', {}, 'Your account holds the record. You decide what to share.'),
      el('div', { className: 'footer-links' }, link('/privacy', 'Privacy & publication'),
        link('mailto:hello@citizeninfra.org', 'Report a problem'),
        link('https://github.com/zhiganov/itfti-website/blob/main/app/CODE_OF_CONDUCT.md', 'Code of Conduct'),
        link('/licenses/itfti-profile-app.txt', 'App licence', { target: '_blank', rel: 'noopener noreferrer' }),
        link('https://www.netlify.com/', 'This site is powered by Netlify')),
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
      el('p', { className: 'lede' }, 'A public place to explain what you work on, what you’re learning, and what would help it continue.'),
      link('/edit', 'Create or edit your profile', { className: 'button' }),
      el('p', { className: 'hint' }, 'Use your existing Bluesky / ATProto account. New to ATProto? ', link('/edit#account-creation', 'Create an account')),
      el('p', { className: 'hint' }, link(`${ITF_INSTALL_URL}#install`, 'Use ItF in your agent', { target: '_self' }), ' to try drafting an impact profile.'),
    ),
    el('section', { className: 'reading-column' },
      el('h2', {}, 'A profile you can take with you'),
      el('p', {}, 'Your name, photo and bio come from Bluesky. Your impact summary and public links are saved as a separate record in your own personal data server.'),
      el('p', {}, 'Preview everything before publishing. You can edit or unpublish your impact record here. Your Bluesky profile stays unchanged.'),
      el('p', {}, 'ItFtI presents the author’s account of their work. It does not certify impact.'),
    ),
  ));
  // Choosing a suggestion opens that profile straight away.
  const lookup = accountField({
    label: 'Name or Bluesky handle', name: 'lookup', required: true,
    help: 'Type a name or handle. Choosing someone opens their profile.',
    search: api.searchAccounts, onChoose: () => form.requestSubmit(),
  });
  const result = el('div', { 'aria-live': 'polite' });
  const button = el('button', { type: 'submit', className: 'button secondary' }, 'Open profile');
  const form = el('form', { className: 'lookup', onSubmit: async (event) => {
    event.preventDefault();
    button.disabled = true;
    result.replaceChildren(notice('Finding the account…'));
    try {
      const did = await api.resolveDid(new FormData(form).get('lookup'));
      if (version !== routeVersion) return;
      navigate(profilePath(did));
    } catch (error) {
      result.replaceChildren();
      if (version === routeVersion) lookup.showError(`${error.message} Or type their name and choose them from the list.`);
    } finally { button.disabled = false; }
  } }, lookup.element, button);
  main.append(el('section', { className: 'lookup-section' },
    el('h2', {}, 'Looking for someone’s profile?'), form, result,
  ));
}

async function publicProfile(main, did, version) {
  document.title = 'Impact profile — ItFtI';
  main.classList.add('profile-page');
  if (!validDid(did)) {
    main.append(el('h1', {}, 'This profile address is incomplete'), el('p', {}, 'Open a profile using its Bluesky handle or DID.'), link('/', 'Find a profile'));
    return;
  }
  if (suppressedDids.has(did)) {
    main.append(el('h1', {}, 'This profile is unavailable on ItFtI'), link('/privacy', 'About host-level takedowns'));
    return;
  }
  main.append(notice('Reading the profile from its owner’s account…'));
  const organisationRead = readOrganisation(api, did).catch(() => null);
  const [recordResult, identityResult] = await Promise.allSettled([api.readRecord(did), api.readIdentity(did)]);
  if (version !== routeVersion) return;
  main.replaceChildren();
  if (recordResult.status === 'rejected') {
    main.append(el('h1', {}, 'The profile could not be loaded'),
      notice(recordResult.reason.message, true),
      el('button', { className: 'button secondary', onClick: () => render() }, 'Try loading again'));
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
        el('p', {}, el('strong', {}, 'Only you see this.'), ' You haven’t published an ItFtI profile yet. Visitors see this page until you do.'),
        link('/edit', 'Create your profile', { className: 'button' })),
    ] : [
      el('p', {}, 'This account has no ItFtI profile record. It may not have been published, or its owner may have removed it.'),
      el('p', { className: 'profile-links' }, link(`https://bsky.app/profile/${encodeURIComponent(did)}`, 'View the account on Bluesky')),
      link('/', 'Find another profile', { className: 'next-link' }),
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
    own && el('p', { className: 'profile-edit' }, link('/edit', 'Edit your profile', { className: 'owner-edit' })),
    recordView(record),
    el('section', { className: 'record-source' },
      el('h2', {}, 'About this record'),
      el('p', {}, `Published by ${handleOf(identity) || 'this account'}. Claims and linked reports belong to their authors; ItFtI does not certify them.`),
      el('p', {}, 'Updated ', recordDate(record.updatedAt || record.createdAt), '.'),
      link(source, 'Read the source record'),
      el('p', { className: 'record-uri' }, recordUri(did)),
      el('button', { className: 'text-button', onClick: () => render() }, 'Refresh from source'),
    )].filter(Boolean));
  void showProfileProjects(main, api, did, { record, handle: handleOf(identity) });
}

function loginView(main, message = '', { returnTo, account = '' } = {}) {
  document.title = 'Sign in — ItFtI';
  main.replaceChildren(el('h1', {}, returnTo?.startsWith('/projects') ? 'Your projects' : returnTo?.startsWith('/project/') ? 'Sign in' : 'Your impact profile'),
    el('p', { className: 'lede' }, 'Sign in with the account that will hold your record.'),
    el('p', {}, 'You’ll approve access on your account provider’s own page. ItFtI never asks for your password.'),
    el('p', {}, 'The app asks to write profile, project, theory-of-change, funding and contribution records, and your organisation profile on Certified. If you signed in before, approve the new access to use projects, add funding, confirm your part in a project or save an organisation profile.'),
  );
  const status = el('div', { 'aria-live': 'polite' });
  if (message) status.append(notice(message, true));
  const button = el('button', { type: 'submit', className: 'button' }, 'Continue with Bluesky / ATProto');
  const accountInput = accountField({
    label: 'Your Bluesky handle', name: 'account', value: account, required: true, autocomplete: 'username', minLength: 3,
    help: 'Such as name.bsky.social. Type your name to find it, and choosing it continues to sign-in. Just made your account? Type the full handle Bluesky gave you.',
    search: api.searchAccounts, onChoose: () => form.requestSubmit(),
  });
  const form = el('form', { className: 'sign-in', onSubmit: async (event) => {
    event.preventDefault();
    const typed = String(new FormData(form).get('account') || '').trim().replace(/^@+/, '');
    const handleHelp = 'Enter your full handle, such as name.bsky.social, or type your name and choose it from the list.';
    if (!validHandle(typed.toLowerCase()) && !validDid(typed)) {
      accountInput.showError(handleHelp);
      return;
    }
    button.disabled = true;
    status.replaceChildren(notice('Opening your account provider…'));
    try {
      try {
        if (returnTo) sessionStorage.setItem(AUTH_RETURN_KEY, returnTo);
        else sessionStorage.removeItem(AUTH_RETURN_KEY);
      } catch { /* The profile remains the default destination. */ }
      await auth.signIn(typed);
    } catch {
      status.replaceChildren();
      accountInput.showError('Sign-in couldn’t start. Check your handle and your connection, then try again.');
      button.disabled = false;
    }
  } },
  accountInput.element, button);
  main.append(form, status,
    el('section', { className: 'explainer account-creation' },
      el('h2', { id: 'account-creation', tabindex: '-1' }, 'Need an account?'),
      el('p', {}, 'Create a Bluesky account to hold your identity and public impact record. You do not need to post or let ItFtI change your Bluesky profile.'),
      el('p', {}, link('https://itfti.org/#atproto', 'Why ItFtI uses a Bluesky account')),
      el('ol', {},
        el('li', {}, 'Open Bluesky in a new tab, choose Create account and follow the steps.'),
        el('li', {}, 'Return here and enter your new handle, such as name.bsky.social.'),
        el('li', {}, 'Approve access to your ItFtI records.'),
      ),
      link('https://bsky.app/', 'Create an account on Bluesky'),
      el('p', { className: 'hint' }, 'Bluesky handles sign-up and your password. Creating an account or signing in does not publish an ItFtI impact record. Existing accounts on compatible ATProto providers can sign in directly above.'),
    ),
    el('section', { className: 'explainer' },
      el('h2', {}, 'Only your ItFtI records'),
      el('p', {}, 'Your Bluesky posts, follows, messages and profile are outside that permission.'),
      el('p', {}, 'Bluesky details are read publicly. Signing in alone publishes nothing.'),
      link('/privacy', 'Read about browser sessions and public records'),
    ));
  // Keep focus moving for everyone, but show the outline only to keyboard users.
  if (window.location.hash === '#account-creation') main.querySelector('#account-creation')?.focus({ focusVisible: lastInputWasKeyboard });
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
  main.append(notice('Checking your sign-in…'));
  try { session = await auth.init(); } catch {
    if (version === routeVersion) loginView(main, 'Your sign-in could not be restored. Sign in again, or check that this host is configured for OAuth.');
    return;
  }
  if (version !== routeVersion) return;
  if (window.location.pathname === '/oauth/callback') {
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
  main.replaceChildren(notice('Loading your existing record before editing…'));
  const [recordResult, identityResult] = await Promise.allSettled([api.readRecord(signedIn.sub), api.readIdentity(signedIn.sub)]);
  if (version !== routeVersion || session !== signedIn) return;
  if (recordResult.status === 'rejected') {
    main.replaceChildren(el('h1', {}, 'Your record could not be loaded'),
      notice(recordResult.reason.message, true),
      el('p', {}, 'Editing stays off so a connection problem cannot overwrite an existing profile.'),
      el('button', { className: 'button', onClick: () => render() }, 'Load again'),
      signOutButton());
    return;
  }
  const loaded = recordResult.value;
  const identity = identityResult.status === 'fulfilled' ? identityResult.value : null;
  const suggestions = api.listAreas().catch(() => []);
  let fields = fieldsFrom(loaded.record);
  let mustReload = false;
  let candidate = null;
  let deleting = false;
  let form;

  function signOutButton() {
    return el('button', { className: 'text-button', disabled: writing || importing, onClick: async () => {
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
    } }, 'Sign out');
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
      statusText = 'Draft imported into this tab. Check the fields, then review before publishing.';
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
      statusText = action === 'delete'
        ? 'Your impact record is unpublished. Copies held elsewhere may remain.'
        : 'Published and read back from your account. Open your public page to see it signed out.';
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
    const statusRegion = el('div', { className: 'editor-status', 'aria-live': 'polite' }, status);
    main.replaceChildren(
      el('div', { className: 'heading-row' }, el('h1', { tabindex: '-1' }, candidate ? 'Review your public profile' : 'Your impact profile'), signOutButton()),
      statusRegion,
    );
    if (mustReload) {
      main.append(el('button', { className: 'button', onClick: () => { dirty = false; render(); } }, 'Reload the source record'));
      return;
    }
    const aside = el('aside', { className: 'editor-context' },
      identityView(signedIn.sub, identity, identity ? '' : 'Bluesky details are temporarily unavailable.'),
      el('p', { className: 'hint' }, 'Name, photo and bio come from Bluesky. Edit them there.'),
      el('section', { className: 'explainer' },
        el('h2', {}, 'You control the record'),
        el('p', {}, 'Your impact profile lives in your own ATProto account. Anyone can read it once you publish.'),
        el('p', {}, 'Keep private evidence and other people’s contact details out. A linked report stays on its existing website.'),
        loaded.record && link(profilePath(signedIn.sub), 'Open your public profile'),
      ),
    );
    const body = el('div', { className: 'editor-body' });
    main.append(el('div', { className: 'editor-layout' }, aside, body));
    if (candidate) {
      body.append(el('p', { className: 'review-note' }, 'This is a preview. Publishing will save the impact content below as a public record in your account.'),
        recordView(candidate),
        el('section', { className: 'publication-confirmation' },
          el('h2', {}, 'Ready to make this public?'),
          el('p', {}, 'Deleting the record later cannot recall copies already held by others.'),
          el('p', { className: 'record-uri' }, recordUri(signedIn.sub)),
        ));
      const confirmButton = el('button', {
        className: 'button', type: 'button', disabled: true,
        onClick: () => perform('publish'),
      }, loaded.record ? 'Publish these changes' : 'Publish my impact profile');
      const approval = el('input', { type: 'checkbox', disabled: writing || importing, onChange: (event) => {
        confirmButton.disabled = !event.target.checked || writing;
      } });
      body.append(el('label', { className: 'checkbox-label' }, approval, 'I approve this impact content for anyone to read.'),
        el('div', { className: 'actions' }, confirmButton,
          el('button', { className: 'button secondary', disabled: writing || importing, onClick: () => {
            candidate = null; draw(); main.querySelector('h1').focus();
          } }, 'Back to editing')));
      if (writing) body.querySelectorAll('button, input').forEach((control) => { control.disabled = true; });
      return;
    }
    const draftInput = field('Agent-prepared JSON draft (optional)', 'profile-draft', '', {
      type: 'file', accept: '.json,application/json', required: true, disabled: writing || importing,
      help: 'Use itf.profile-draft/0.1-local. Import changes this tab only; nothing is saved or published.',
    });
    const importForm = el('form', { className: 'editor-section draft-import', onSubmit: (event) => {
      event.preventDefault();
      importDraft(draftInput.querySelector('input').files[0]);
    } },
    el('h2', {}, 'Import a profile draft'),
    el('p', {}, link(`${ITF_INSTALL_URL}#profile-draft`, 'Prepare a draft with your agent (opens in a new tab)', { target: '_blank', rel: 'noopener noreferrer' }),
      '. Return to this tab with your JSON file, import it, and review the changes before publishing. ',
      link('/examples/profile-draft-fictional.json', 'Fictional JSON example', { target: '_blank', rel: 'noopener noreferrer' })),
    draftInput,
    el('button', { type: 'submit', className: 'button secondary', disabled: writing || importing }, importing ? 'Importing…' : 'Import draft'));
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
        help: 'Explain your actual work and role in a few sentences. Keep impact claims within their evidence.',
        onInput: (event) => { counter.textContent = `${graphemes(event.target.value)} / 300 characters`; },
      }), counter,
      areasField(fields.areas, suggestions),
      el('section', { className: 'editor-section', id: 'reports', tabindex: '-1' },
        el('h2', {}, 'Reports & learning'),
        el('p', {}, 'Link only reports you have approved for public sharing.'),
        fields.reports.map((report, index) => reportEditor(report, index, () => {
          collect(); fields.reports.splice(index, 1); candidate = null; dirty = true; draw();
        })),
        fields.reports.length < 10 && el('button', { type: 'button', className: 'button secondary small', onClick: () => {
          collect(); fields.reports.push({ provenance: 'self-report', state: 'current' });
          candidate = null; dirty = true; draw();
          document.getElementById(`reports-${fields.reports.length - 1}-title`)?.focus();
        } }, 'Add a report link'),
      ),
      el('section', { className: 'editor-section' },
        el('h2', {}, 'Support & further detail'),
        supportLinkField('How people can support your work', fields.supportProfile),
        field('Impact-card URL (optional)', 'badge', fields.badge, {
          type: 'url', maxlength: '2048', help: 'A public card or itf-badge.json. Adding a link does not certify its claims.',
        }),
      ),
      el('button', { type: 'submit', className: 'button', disabled: writing || importing }, 'Review before publishing'),
      el('p', { className: 'hint' }, loaded.record ? 'Your published version stays unchanged until you approve the next one.' : 'This draft is kept in this tab only. Nothing is saved until you publish.'),
    ));
    body.append(importForm, form, organisationEditor.element);
    if (loaded.record) {
      body.append(el('section', { className: 'unpublish-section' },
        el('h2', {}, 'Unpublish this profile'),
        el('p', {}, 'Delete your ItFtI profile record from your account. Your Bluesky profile and linked reports stay where they are.'),
        !deleting ? el('button', { className: 'text-button', disabled: writing || importing, onClick: () => {
          collect(); deleting = true; draw();
        } }, 'Unpublish…') : el('div', {},
          el('p', {}, 'This removes the source record. Copies already held elsewhere may remain.'),
          el('div', { className: 'actions' },
            el('button', { className: 'button', disabled: writing || importing, onClick: () => perform('delete') }, 'Delete my impact record'),
            el('button', { className: 'button secondary', disabled: writing || importing, onClick: () => { collect(); deleting = false; draw(); } }, 'Keep it published'),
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
  main.append(notice('Checking your sign-in…'));
  let signedIn;
  try {
    signedIn = await auth.init();
  } catch {
    if (version === routeVersion) loginView(main, 'Your sign-in could not be restored. Sign in again.', { returnTo: path });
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
  const permitted = await hasProjectScope(signedIn);
  if (!ownsRoute()) return;
  if (!permitted) {
    main.replaceChildren(el('h1', {}, 'Your projects'),
      el('p', {}, 'Projects need a new approval. You can still edit your profile with your current access.'),
      el('div', { className: 'actions' },
        el('button', { className: 'button', onClick: loginAgain }, 'Sign in again'),
        link('/edit', 'Edit your profile')));
    return;
  }
  const context = {
    api, signedIn, navigate, ownsRoute, loginAgain,
    reload: () => { dirty = false; render(); },
    replaceEditorKey: (key) => replacePath(projectEditorPath(key)),
    setDirty: (value) => { dirty = value; },
    // A finished write can change what needs you, so count again next time.
    setWorking: (value) => { writing = value; if (!value) forgetNotificationCount(); },
    signOut: async () => {
      if (dirty && !window.confirm('Discard this draft and sign out?')) return;
      try {
        await auth.signOut(signedIn);
        if (!ownsRoute()) return;
        session = null;
        dirty = false;
        navigate(PROJECTS_PATH, { replace: true });
      } catch {
        if (ownsRoute()) main.append(notice('Sign-out could not be confirmed. Try again.', true));
      }
    },
  };
  if (route.list) await listEditableProjects(main, context);
  else await editProject(main, context, route.key);
}

// Confirming your part in a project needs a real sign-in and its own approval.
async function contributionPage(main, version) {
  document.title = 'Your part · ItFtI';
  const returnTo = location.pathname + location.search;
  main.append(notice('Checking your sign-in…'));
  let signedIn;
  try {
    signedIn = await auth.init();
  } catch {
    if (version === routeVersion) loginView(main, 'Your sign-in could not be restored. Sign in again.', { returnTo });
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
      el('p', {}, 'Confirming your part needs a new approval. Your profile and projects keep working with your current access.'),
      el('div', { className: 'actions' }, el('button', { className: 'button', onClick: loginAgain }, 'Sign in again')));
    return;
  }
  await confirmPart(main, {
    api, signedIn, ownsRoute, loginAgain,
    projectUri: new URLSearchParams(location.search).get('project') || '',
    removing: new URLSearchParams(location.search).get('remove') === '1',
    setWorking: (value) => { writing = value; if (!value) forgetNotificationCount(); },
    signOut: async () => {
      try {
        await auth.signOut(signedIn);
        session = null;
        if (ownsRoute()) navigate('/', { replace: true });
      } catch {
        if (ownsRoute()) main.append(notice('Sign-out could not be confirmed. Try again.', true));
      }
    },
  });
}

async function notificationsPage(main, version) {
  document.title = 'Notifications · ItFtI';
  main.append(notice('Checking your sign-in…'));
  let signedIn;
  try {
    signedIn = await auth.init();
  } catch {
    if (version === routeVersion) loginView(main, 'Your sign-in could not be restored. Sign in again.', { returnTo: NOTIFICATIONS_PATH });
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
    signOut: async () => {
      try {
        await auth.signOut(signedIn);
        session = null;
        forgetNotificationCount();
        if (ownsRoute()) navigate('/', { replace: true });
      } catch {
        if (ownsRoute()) main.append(notice('Sign-out could not be confirmed. Try again.', true));
      }
    },
    // Clear the count in the navigation once the list has been seen.
    // On a first visit the navigation was drawn before sign-in was known; add the link.
    onSeen: () => {
      const anchor = document.querySelector(`nav a[href="${NOTIFICATIONS_PATH}"]`);
      if (anchor) anchor.textContent = 'Notifications';
      else document.querySelector(`nav a[href="${PROJECTS_PATH}"]`)?.after(link(NOTIFICATIONS_PATH, 'Notifications', { 'aria-current': 'page' }));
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
    el('p', {}, 'This app’s OAuth library stores session credentials and signing keys in this browser’s IndexedDB. Sign out when you finish on a shared device. Clearing site data removes these local credentials; your account provider controls its grants. A small session-storage flag remembers whether you last used a keyboard, so links can move focus appropriately.'),
    el('h2', {}, 'Public indexing'),
    el('p', {}, 'The service at mcp.itfti.org discovers eligible published profiles from ATProto, even if their authors never connect an agent. Anyone can list and search its public index without signing in. It runs on Railway and stores the index without encryption, separate from source records in people’s accounts.'),
    el('p', {}, 'The app uses the index to suggest tags and find profiles by area of impact. Opening an area page sends its tag to the index. Profile pages read their source records directly from their PDS.'),
    el('h2', {}, 'If you connect an agent'),
    el('p', {}, 'The optional profile MCP lets a connected agent read and prepare changes. Preparation sends proposed content to the service before you approve publication. An agent client can register before you sign in. See the ', link('https://github.com/zhiganov/impact-to-funding/blob/main/docs/hosted-profile-mcp.md', 'profile MCP setup guide'), '.'),
    el('p', {}, 'The MCP can also publish projects and theories of change. Every project change is approved in your browser on mcp.itfti.org. Until you decide, the server keeps the pending project and theory of change, encrypted, for up to ten minutes, with your decision or any note you leave for your agent.'),
    el('p', {}, 'The server stores client registrations and, after sign-in, your account’s OAuth session and browser sign-in sessions. The confirmation browser uses its own session cookie. Requesting browser-confirmed publication stores the pending candidate before you confirm. Confirmation links expire after 10 minutes; expired actions can remain in storage until cleanup. These stores are encrypted at rest; the running service can use them.'),
    el('p', {}, 'Chat-publishing drafts are held in server memory and are lost on restart. Their IDs expire after ten minutes; expired content can remain until cleanup.'),
    el('p', {}, 'The agent sends tool requests to the service, so its provider and conversation history may also receive profile text, prepared changes, draft IDs and confirmation links. Keep private evidence out of profiles and tool requests. Server logs include tool names, account DIDs, client IDs and error messages. Hosting providers may retain request and service logs under their own policies.'),
    el('p', {}, 'To stop chat publishing for this connection, ask your agent to run profile_revoke_publishing. It stays signed in for reads, drafts and browser-confirmed updates.'),
    el('p', {}, 'To end hosted access, ask your agent to run profile_sign_out. It removes stored account and browser sessions and pending confirmations, and invalidates that account’s access across the server’s clients. The server keeps unbound client registrations and a sign-out timestamp to reject old tokens. If remote revocation fails, also remove the grant in your account provider’s settings. Signing out of this app, ending only the confirmation browser session or deleting a client configuration does not revoke agent access.'),
    el('h2', {}, 'If you sign in to another service through ItFtI'),
    el('p', {}, 'Some services, such as Funding to Impact\'s discovery service, can use your ItFtI sign-in to learn who you are. When you approve it, mcp.itfti.org confirms your account identifier (DID) to that service. It shares nothing else. That sign-in gives no permission to publish or change your profile, and no Bluesky session is kept for it.'),
    el('p', {}, 'mcp.itfti.org stores, for each connected client, which service it signed you in to and a hash of its refresh token, encrypted. Its logs can include your DID and the client ID. The other service\'s own privacy notice covers what it does with your DID.'),
    el('p', {}, 'profile_sign_out also ends these sign-ins. Access the other service already received can last up to 30 minutes.'),
    el('h2', {}, 'Who receives requests'),
    el('p', {}, 'This browser contacts your personal data server, your account’s authorization provider, the PLC directory for did:plc identities, and did:web websites when needed. Bluesky’s public API resolves handles and provides public names, avatars and bios. These services see your IP address and requested account identifiers. Avatars load from their image host.'),
    el('p', {}, 'When someone opens a public profile, project or theory link, the app host also reads public records and identity details to make its share preview. Those reads use no sign-in credentials.'),
    el('p', {}, 'If you create an account, you do so on the account provider’s own site. Its terms and privacy policy cover that sign-up. Public profile responses are requested fresh rather than saved in this app.'),
    el('h2', {}, 'Analytics and performance'),
    el('p', {}, 'Netlify hosts this app and uses its hosting logs to report page views and referral sources. Its Real User Monitoring script sends measurements of loading speed, responsiveness and layout stability from your browser to Netlify. Neither tool uses cookies. The app does not show ads. See ', link('https://www.netlify.com/privacy/', 'Netlify’s privacy notice'), '.'),
    el('h2', {}, 'What publication means'),
    el('p', {}, 'Preview and approve the impact content before it is written. Browser confirmation is the default for agent writes: you confirm the exact action on mcp.itfti.org, signed in as the same account.'),
    el('p', {}, 'At sign-in, Allow this app to publish or remove text-only ItFtI records lets that client publish, edit and remove your profile, projects and theory text after you approve each exact change in chat. New theory-of-change diagrams still need your browser. The client must show the account and the exact change and wait for your approval. The server checks the grant, the change and the record revision; it relies on the client for the approval itself. Some apps run tools without asking unless you change their settings, so set this connection’s write tools to ask every time. Existing connections keep browser confirmation until you opt in.'),
    el('p', {}, 'The app and the MCP request access to your ItFtI profile, project, theory-of-change and funding records. The app also asks for your contribution records, so you can confirm your part in a project. Neither gets access to your Bluesky bio, posts, follows or private messages. The app reads public names and bios from Bluesky.'),
    el('p', {}, 'Unpublishing deletes the ItFtI record from your PDS. Refreshing this app then reads its absence. A successful MCP profile removal also removes the profile’s index entry after verifying the source is gone. Changes made elsewhere reach the index through network updates and may take longer. Other services may already have copied the public record; deletion cannot recall those copies.'),
    el('h2', {}, 'Claims, corrections and takedowns'),
    el('p', {}, 'Profiles are accounts of work published by their authors. ItFtI does not certify impact or verify linked claims. Authors can correct their record or unpublish it.'),
    el('p', {}, 'For a privacy, abuse or takedown request about this app or the hosted MCP, contact ', link('mailto:hello@citizeninfra.org', 'hello@citizeninfra.org'), ' with the profile URL or DID. The operator can hide it from this app and the hosted index and public read tools. Hiding stops display, but a saved copy can remain in server storage. Only the account owner can change the source record. Avoid sending private evidence, credentials or confirmation links in an initial report.'),
    link('/', 'Back to impact profiles'),
  ));
}

function render() {
  const version = ++routeVersion;
  activeUrl = window.location.pathname + window.location.search + window.location.hash;
  const main = shell();
  const path = window.location.pathname;
  const projectRoute = projectEditRoute(path);
  if (path === '/') home(main, version);
  else if (['/edit', '/oauth/callback'].includes(path)) editor(main, version);
  else if (path === '/privacy') privacy(main);
  else if (path === NOTIFICATIONS_PATH) void notificationsPage(main, version);
  else if (path === `${CONTRIBUTIONS_PATH}/new`) void contributionPage(main, version);
  else if (projectRoute) void projectEditor(main, path, projectRoute, version);
  else if (path.startsWith('/project/')) void publicProject(main, api, path, {
    // Shared work asks for a new approval in place, coming back to the page.
    signInAgain: (signedIn) => loginView(main, '', { returnTo: path, account: signedIn?.sub || '' }),
  });
  else if (path === '/area' || path.startsWith(AREA_PREFIX)) publicArea(main, api, path);
  else if (path === '/funder' || path.startsWith(FUNDER_PREFIX)) publicFunder(main, api, path);
  else if (path.startsWith('/profile/')) {
    let did = '';
    try { did = decodeURIComponent(path.slice('/profile/'.length)); } catch { /* Show the invalid-address state. */ }
    publicProfile(main, did, version);
  } else main.append(el('h1', {}, 'Page not found'), link('/', 'Back to impact profiles'));
}

document.addEventListener('click', (event) => {
  const anchor = event.target.closest?.('a[href]');
  if (!anchor || anchor.target || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
  const url = new URL(anchor.href);
  // A document's CSP doesn't change during client-side history navigation.
  if (relaxedStyles(url.pathname) !== relaxedStyles(location.pathname)) return;
  if (url.origin === location.origin && !url.hash && ['http:', 'https:'].includes(url.protocol)) {
    event.preventDefault();
    navigate(url.pathname + url.search);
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
