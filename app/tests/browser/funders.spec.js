import { expect, test } from '@playwright/test';

// Every account, project and funder here is fictional.
const index = 'https://mcp.itfti.org';
const holder = 'did:web:maple-desk.example';
const entry = (n, over = {}) => ({
  uri: `at://${holder}/org.itfti.funding/3mwcj3b6uak4${n}`, did: holder, handle: 'maple-desk.example',
  project: { uri: `at://${holder}/org.itfti.project/3mwcj3b6uak2f`, key: '3mwcj3b6uak2f', name: 'Maple Desk', unclaimed: false },
  programme: 'Open Tools Fund', year: 2025, kind: 'grant', evidence: null, ...over,
});

async function mockFunders(page, pages) {
  const requests = [];
  await page.route(`${index}/api/funders/**`, async (route) => {
    const url = new URL(route.request().url());
    requests.push({ path: url.pathname, cursor: url.searchParams.get('cursor') });
    const result = pages(url);
    return route.fulfill({
      status: result ? 200 : 503, headers: { 'access-control-allow-origin': '*' },
      json: result ?? { error: 'Unavailable' },
    });
  });
  return requests;
}

test('a funder page lists the projects that say it funded them, with a notice and the funder\'s site', async ({ page }) => {
  const hidden = 'did:web:hidden.example';
  const requests = await mockFunders(page, (url) => url.searchParams.get('cursor')
    ? { funder: { host: 'riverside-trust.example', name: 'Riverside Trust' }, entries: [entry(3, { programme: 'Small Grants', year: 2023, kind: null })], cursor: null }
    : { funder: { host: 'riverside-trust.example', name: 'Riverside Trust' }, cursor: 'next', entries: [
      entry(1, { evidence: 'https://riverside-trust.example/grants/maple-desk' }),
      entry(2, { did: 'did:web:tool-library.example', handle: 'tool-library.example',
        project: { uri: 'at://did:web:tool-library.example/org.itfti.project/3mwcj3b6uak2h', key: '3mwcj3b6uak2h', name: 'Tool Library', unclaimed: true },
        evidence: 'https://riverside-trust.example/grants/tools' }),
      entry(4, { did: hidden, project: { ...entry(0).project, name: 'Hidden project' } }),
      entry(5, { project: { key: '../bad', name: 'Bad key' } }),
    ] });
  await page.route('**/src/moderation.js', route => route.fulfill({
    contentType: 'application/javascript', body: `export const suppressedDids = new Set([${JSON.stringify(hidden)}]);`,
  }));
  await page.goto('/funder/www.Riverside-Trust.example');
  await expect(page.getByRole('heading', { level: 1, name: 'Riverside Trust', exact: true })).toBeVisible();
  await expect(page).toHaveTitle('Riverside Trust · ItFtI');
  await expect(page.getByText('ItFtI built this page from what projects say. The funder didn’t write it.', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Funder’s website', exact: true })).toHaveAttribute('href', 'https://riverside-trust.example');
  const list = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Projects that say this funder supported them', exact: true }) });
  const first = list.locator('li').first();
  await expect(first.getByRole('link', { name: 'Maple Desk', exact: true })).toHaveAttribute('href', `/project/${encodeURIComponent(holder)}/3mwcj3b6uak2f`);
  await expect(first).toContainText('Open Tools Fund · 2025 · grant');
  await expect(first).toContainText('Stated by @maple-desk.example.');
  await expect(first.getByRole('link', { name: 'Evidence for Maple Desk', exact: true })).toHaveAttribute('href', 'https://riverside-trust.example/grants/maple-desk');
  await expect(list.locator('li').nth(1)).toContainText('Stated by @tool-library.example, which made the page, not by the project.');
  for (const name of ['Hidden project', 'Bad key']) await expect(page.getByText(name)).toHaveCount(0);
  await page.getByRole('button', { name: 'Load more projects', exact: true }).click();
  await expect(list.locator('li')).toHaveCount(3);
  await expect(list.locator('li').nth(2)).toContainText('Small Grants · 2023');
  expect(requests).toEqual([{ path: '/api/funders/riverside-trust.example', cursor: null }, { path: '/api/funders/riverside-trust.example', cursor: 'next' }]);
});

test('an unknown funder says so, a failing index can be retried, and a bad address never asks the index', async ({ page }) => {
  let failing = true;
  const requests = await mockFunders(page, () => failing ? null : { funder: null, entries: [], cursor: null });
  await page.goto('/funder/hillside.example');
  await expect(page.getByRole('heading', { level: 1, name: 'hillside.example', exact: true })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveText('The funding index is unavailable. Try again.');
  failing = false;
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.getByText('No project has said this funder supported it yet.', { exact: true })).toBeVisible();
  const count = requests.length;
  for (const url of ['/funder', '/funder/', '/funder/not_a_host', '/funder/a/b']) {
    await page.goto(url);
    await expect(page.getByRole('heading', { level: 1, name: 'This funder address is incomplete', exact: true })).toBeVisible();
  }
  expect(requests).toHaveLength(count);
});

test('a funder page fits a phone without sideways scrolling', async ({ page }) => {
  await mockFunders(page, () => ({ funder: { host: 'riverside-trust.example', name: 'Riverside Trust' }, entries: [entry(1, { programme: 'A programme with a fairly long name for a small screen' })], cursor: null }));
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('/funder/riverside-trust.example');
  await expect(page.getByRole('link', { name: 'Maple Desk', exact: true })).toBeVisible();
  const sizes = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(sizes.scrollWidth).toBeLessThanOrEqual(sizes.width);
});
