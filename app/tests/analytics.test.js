import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appPage, countPublishing, createAnalytics, keepOnlySent, linkedFrom, optedOut, posthogConfig, sitePage } from '../src/analytics.js';
import { createApi } from '../src/api.js';

const settle = () => new Promise((resolve) => setImmediate(resolve));
function setUp({ host = 'app.itfti.org', path = '/', referrer = '', navigator = {}, page = appPage } = {}) {
  const sent = [];
  const inits = [];
  let loads = 0;
  const analytics = createAnalytics({
    page,
    view: { location: { hostname: host, origin: `https://${host}`, pathname: path }, document: { referrer }, navigator },
    load: async () => { loads++; return { init: (...args) => inits.push(args), capture: (name, properties) => sent.push({ name, ...properties }) }; },
  });
  return { analytics, sent, inits, loads: () => loads };
}

test('app addresses are sent as page types, never with a handle, DID, key or tag', () => {
  for (const [path, expected] of [
    ['/', '/'], ['/edit', '/edit'], ['/funding', '/funding'],
    ['/profile/maple.example.org', '/profile/:profile'],
    ['/project/did:plc:abc123/3kxyz', '/project/:project'],
    ['/guild/maple.example.org', '/guild/:guild'],
    ['/area/housing%20repair', '/area/:area'],
    ['/funder/fund.example.org', '/funder/:funder'],
    ['/projects/edit/new', '/projects/edit/new'], ['/projects/edit/3kxyz', '/projects/edit/:project'],
    ['/projects/guild/support/3kxyz', '/projects/guild/support/:support'],
    ['/maple.example.org', '/:unknown'], ['/profile', '/:unknown'],
  ]) assert.equal(appPage(path), expected);
});

test('landing pages use their public address', () => {
  assert.equal(sitePage('/'), '/');
  assert.equal(sitePage('/index.html'), '/');
  assert.equal(sitePage('/fti/needs.html'), '/fti/needs');
  assert.equal(sitePage('/itf/'), '/itf');
});

test('a referrer keeps the site and drops the page, and sign-in returns send none', () => {
  assert.deepEqual(linkedFrom('https://bsky.app/profile/maple.example.org?q=1', '/'), { origin: 'https://bsky.app/', host: 'bsky.app' });
  assert.equal(linkedFrom('https://pds.maple.example.org/oauth', '/oauth/callback'), null);
  assert.equal(linkedFrom('', '/'), null);
  assert.equal(linkedFrom('android-app://example', '/'), null);
});

test('only listed properties leave the browser', () => {
  const event = keepOnlySent({
    uuid: 'u', event: '$pageview', timestamp: 't',
    properties: { $pathname: '/profile/:profile', $browser: 'Chrome', $timezone: 'Europe/Berlin', title: 'Maple Desk', $screen_width: 1, $browser_language: 'en', $os: 'x', $initial_referrer: 'x' },
    $set: { name: 'x' }, $set_once: { $initial_current_url: 'x' },
  });
  assert.deepEqual(event, { uuid: 'u', event: '$pageview', timestamp: 't', properties: { $pathname: '/profile/:profile', $browser: 'Chrome', $timezone: 'Europe/Berlin' } });
  assert.equal(posthogConfig.before_send, keepOnlySent);
  assert.equal(posthogConfig.cookieless_mode, 'always');
});

test('PostHog is never loaded off the live sites or after an opt-out', async () => {
  assert.equal(optedOut({ navigator: { doNotTrack: '1' } }), true);
  assert.equal(optedOut({ navigator: { globalPrivacyControl: true } }), true);
  assert.equal(optedOut({ navigator: { doNotTrack: null }, doNotTrack: undefined }), false);
  for (const options of [
    { host: '127.0.0.1' }, { host: 'deploy-preview-1--itfti-app.netlify.app' },
    { navigator: { doNotTrack: '1' } }, { navigator: { globalPrivacyControl: true } },
  ]) {
    const { analytics, sent, loads } = setUp(options);
    analytics.pageView('/');
    analytics.step('published');
    await settle();
    assert.equal(loads(), 0);
    assert.deepEqual(sent, []);
  }
});

test('page views and steps are each counted once per page', async () => {
  const { analytics, sent, inits, loads } = setUp({ referrer: 'https://itfti.org/itf' });
  analytics.pageView('/profile/maple.example.org');
  analytics.pageView('/profile/maple.example.org');
  analytics.pageView('/edit');
  analytics.step('editor opened');
  analytics.step('editor opened');
  analytics.pageView('/projects/edit/new');
  analytics.step('editor opened');
  await settle();
  assert.deepEqual(sent.map(({ name, $pathname }) => [name, $pathname]), [
    ['$pageview', '/profile/:profile'], ['$pageview', '/edit'], ['editor opened', '/edit'],
    ['$pageview', '/projects/edit/new'], ['editor opened', '/projects/edit/new'],
  ]);
  assert.equal(sent[0].$current_url, 'https://app.itfti.org/profile/:profile');
  assert.equal(sent[0].$referring_domain, 'itfti.org');
  assert.equal(loads(), 1);
  assert.equal(inits.length, 1);
  assert.throws(() => analytics.step('typed a name'), /Unknown step/);
});

test('the return from sign-in counts the step, not a page view', async () => {
  const { analytics, sent } = setUp({ path: '/oauth/callback', referrer: 'https://pds.maple.example.org/' });
  analytics.pageView('/oauth/callback');
  analytics.step('sign-in finished');
  await settle();
  assert.deepEqual(sent.map(({ name }) => name), ['sign-in finished']);
  assert.equal(sent[0].$referring_domain, '$direct');
});

test('a failure to load PostHog never reaches the page', async () => {
  const analytics = createAnalytics({
    page: appPage, load: async () => { throw new Error('blocked'); },
    view: { location: { hostname: 'app.itfti.org', origin: 'https://app.itfti.org', pathname: '/' }, document: { referrer: '' }, navigator: {} },
  });
  analytics.pageView('/');
  await settle();
});

test('publishing counts after the write succeeds; removals and helper records do not', async () => {
  const steps = [];
  const real = createApi();
  const fail = async () => { throw new Error('refused'); };
  const api = countPublishing({
    ...Object.fromEntries(Object.keys(real).map((name) => [name, async () => name])), createProject: fail,
  }, { step: (name) => steps.push(name) });
  assert.equal(await api.publish(), 'publish');
  await api.unpublish();
  await api.deleteProject();
  await assert.rejects(api.createProject(), /refused/);
  await api.putCertified({}, 'app.certified.actor.profile');
  assert.deepEqual(steps, ['published']);
  await api.putCertified({}, 'app.certified.actor.organization');
  assert.equal(steps.length, 2);
  // Every counted write exists in the app's API.
  const counted = countPublishing(real, { step() {} });
  for (const name of Object.keys(counted)) assert.equal(typeof real[name], 'function', name);
});
