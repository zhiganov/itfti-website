// PostHog counts page views and four steps for itfti.org and app.itfti.org
// (#39). The privacy page and the site footer say exactly what it receives.
// Change those words first, with Artem's approval, before sending more.
export const POSTHOG_KEY = 'phc_ms8HgDyDr97EoNSC7bu72drSxPpeTqRyLmc2U6RrVhJL'; // Public by design: it can only send events.
export const POSTHOG_HOST = 'https://us.i.posthog.com';
const LIVE_HOSTS = ['itfti.org', 'app.itfti.org'];
const STEPS = ['editor opened', 'sign-in started', 'sign-in finished', 'published'];

// The only properties that leave the browser. The user agent, host and time
// zone are what PostHog needs to count visitors without cookies.
const SENT = new Set([
  'token', 'distinct_id', '$cookieless_mode', '$process_person_profile', '$insert_id', '$lib', '$lib_version',
  '$raw_user_agent', '$host', '$timezone', '$browser', '$device_type',
  '$current_url', '$pathname', '$referrer', '$referring_domain',
]);

const SIGN_IN_RETURN = '/oauth/callback';
const APP_PAGES = new Set([
  '/', '/edit', '/privacy', '/notifications', '/contributions/new', '/area', '/funder', '/funding', SIGN_IN_RETURN,
  '/projects/edit', '/projects/edit/new', '/projects/guild', '/projects/guild/theory', '/projects/guild/support/new',
]);
// The rest of these addresses names a person, project, guild, funder or tag.
const APP_PREFIXES = [
  ['/projects/guild/support/', '/projects/guild/support/:support'],
  ['/projects/edit/', '/projects/edit/:project'],
  ['/project/', '/project/:project'],
  ['/profile/', '/profile/:profile'],
  ['/guild/', '/guild/:guild'],
  ['/funder/', '/funder/:funder'],
  ['/area/', '/area/:area'],
];

// The type of an app page, never the address itself.
export function appPage(path) {
  if (APP_PAGES.has(path)) return path;
  return APP_PREFIXES.find(([prefix]) => path.startsWith(prefix))?.[1] || '/:unknown';
}

// The landing site's pages are the same for everyone, so their paths are sent.
export function sitePage(path) {
  return path.replace(/\.html$/, '').replace(/(^|\/)index$/, '$1').replace(/(.)\/$/, '$1') || '/';
}

// The site that linked here, without the page. Coming back from sign-in, that
// site is the person's own account provider, so nothing is sent.
export function linkedFrom(referrer, path) {
  if (path === SIGN_IN_RETURN) return null;
  try {
    const url = new URL(referrer);
    return ['http:', 'https:'].includes(url.protocol) ? { origin: `${url.origin}/`, host: url.host } : null;
  } catch {
    return null;
  }
}

export function keepOnlySent(event) {
  if (!event) return null;
  return {
    uuid: event.uuid, event: event.event, timestamp: event.timestamp,
    properties: Object.fromEntries(Object.entries(event.properties || {}).filter(([name]) => SENT.has(name))),
  };
}

export const optedOut = ({ navigator = {}, doNotTrack } = {}) =>
  navigator.globalPrivacyControl === true || [navigator.doNotTrack, doNotTrack].some((value) => value === '1' || value === 'yes');

export const posthogConfig = {
  api_host: POSTHOG_HOST,
  cookieless_mode: 'always',
  person_profiles: 'never',
  before_send: keepOnlySent,
  // Only what this file sends by hand.
  autocapture: false,
  rageclick: false,
  capture_pageview: false,
  capture_pageleave: false,
  capture_performance: false,
  capture_heatmaps: false,
  capture_dead_clicks: false,
  capture_exceptions: false,
  disable_session_recording: true,
  disable_surveys: true,
  disable_external_dependency_loading: true,
  advanced_disable_flags: true,
};

const loadPosthog = () => import('posthog-js/dist/module.slim.no-external.js').then((module) => module.default);

export function createAnalytics({ page, view = globalThis.window, load = loadPosthog }) {
  const on = LIVE_HOSTS.includes(view.location.hostname) && !optedOut(view);
  const from = on ? linkedFrom(view.document.referrer, view.location.pathname) : null;
  let shown = null;
  let opened = false;
  let client;

  function send(name) {
    if (!on) return;
    const path = page(shown);
    const properties = {
      $current_url: `${view.location.origin}${path}`, $pathname: path,
      $referrer: from?.origin || '$direct', $referring_domain: from?.host || '$direct',
    };
    const timestamp = new Date();
    client ||= load().then((posthog) => { posthog.init(POSTHOG_KEY, posthogConfig); return posthog; });
    // Counting must never get in the way of the page.
    client.then((posthog) => posthog.capture(name, properties, { timestamp, send_instantly: true })).catch(() => {});
  }

  return {
    // Drawing the same page again, as after a reload button, is one view.
    pageView(path) {
      if (path === shown) return;
      shown = path;
      opened = false;
      if (path !== SIGN_IN_RETURN) send('$pageview');
    },
    step(name) {
      if (!STEPS.includes(name)) throw new Error(`Unknown step: ${name}`);
      if (name === 'editor opened') {
        if (opened) return;
        opened = true;
      }
      send(name);
    },
  };
}

// The app's writes that put a public record in someone's account. Removals and
// the records an organisation profile needs beside it don't count.
const always = () => true;
const PUBLISHES = {
  publish: always, createProject: always, updateProject: always, createTheory: always, createGuildTheory: always,
  createFunding: always, updateFunding: always, createContribution: always, updateContribution: always,
  putGroup: always, createSupport: always, putSupport: always,
  putCertified: (_session, collection) => collection === 'app.certified.actor.organization',
};

export function countPublishing(api, analytics) {
  const counted = { ...api };
  for (const [name, counts] of Object.entries(PUBLISHES)) {
    counted[name] = async (...args) => {
      const result = await api[name](...args);
      if (counts(...args)) analytics.step('published');
      return result;
    };
  }
  return counted;
}
