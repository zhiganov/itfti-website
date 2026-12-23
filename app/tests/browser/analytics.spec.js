import { gunzipSync } from 'node:zlib';
import { expect, test } from '@playwright/test';
import { mockProjectEditorRequests } from '../fixtures/project-editor-requests.js';

// What PostHog receives (#39), on the live address served from this build.
// PostHog itself is never contacted. All accounts and records are fictional.
const LIVE = 'https://app.itfti.org';

async function openLive(page, baseURL, { optOut = false } = {}) {
  const bodies = [];
  // posthog-js ignores automated browsers, so this one says it isn't.
  await page.addInitScript((optedOut) => {
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
    Object.defineProperty(Navigator.prototype, 'userAgentData', { get: () => undefined });
    if (optedOut) Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true });
  }, optOut);
  const account = await mockProjectEditorRequests(page, { siteOrigin: LIVE });
  await page.route(`${LIVE}/**`, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.includes('oauth-client-browser')) return route.fallback();
    return route.fulfill({ response: await route.fetch({ url: baseURL + url.pathname + url.search }) });
  });
  await page.route('https://us.i.posthog.com/**', async (route) => {
    const body = route.request().postDataBuffer();
    bodies.push((body[0] === 0x1f ? gunzipSync(body) : body).toString());
    await route.fulfill({ json: { status: 'Ok' }, headers: { 'access-control-allow-origin': '*' } });
  });
  return { account, bodies, events: () => bodies.flatMap((body) => JSON.parse(body).batch).map(({ event, properties }) => [event, properties.$pathname]) };
}

test.use({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36' });

test('publishing a project sends page types and steps, and nothing about the person or project', async ({ page, baseURL }) => {
  const { account, bodies, events } = await openLive(page, baseURL);
  await page.goto(`${LIVE}/projects/edit/new`);
  await page.getByLabel('Project name', { exact: true }).fill('Fictional Repair Desk');
  await page.getByLabel('Summary', { exact: true }).fill('Neighbours learn to repair common household items.');
  await page.getByRole('button', { name: 'Review before publishing', exact: true }).click();
  await page.getByRole('checkbox', { name: 'I approve this content for anyone to read.', exact: true }).check();
  await page.getByRole('button', { name: 'Publish project', exact: true }).click();
  const publicLink = page.getByRole('link', { name: 'Open public project', exact: true });
  await expect(publicLink).toBeVisible();
  await publicLink.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Fictional Repair Desk' })).toBeVisible();
  await expect.poll(events).toEqual([
    ['$pageview', '/projects/edit/new'], ['editor opened', '/projects/edit/new'],
    ['published', '/projects/edit/new'], ['$pageview', '/project/:project'],
  ]);
  expect(account.writes).toHaveLength(1);
  const sent = bodies.join('\n');
  for (const secret of ['Repair', 'Neighbours', 'did:', 'neighbours', account.writes[0].body.rkey]) expect(sent).not.toContain(secret);
  expect(await page.evaluate(() => [document.cookie, Object.keys(localStorage).filter((key) => /ph_|posthog/.test(key))])).toEqual(['', []]);
  expect(account.errors).toEqual([]);
});

test('Global Privacy Control turns it off', async ({ page, baseURL }) => {
  const { bodies } = await openLive(page, baseURL, { optOut: true });
  await page.goto(`${LIVE}/privacy`);
  await expect(page.getByRole('heading', { level: 1, name: 'Privacy & publication' })).toBeVisible();
  await page.waitForTimeout(1000);
  expect(bodies).toEqual([]);
});
