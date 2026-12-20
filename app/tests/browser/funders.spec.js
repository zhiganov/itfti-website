import { expect, test } from '@playwright/test';

// Every account, project and funder here is fictional.
const index = 'https://mcp.itfti.org';
const holder = 'did:web:maple-desk.example';
const entry = (n, over = {}) => ({
  uri: `at://${holder}/org.itfti.funding/3mwcj3b6uak4${n}`, did: holder, handle: 'maple-desk.example',
  project: { uri: `at://${holder}/org.itfti.project/3mwcj3b6uak2f`, key: '3mwcj3b6uak2f', name: 'Maple Desk', unclaimed: false, status: 'active', summary: 'Residents help each other understand council forms.' },
  outcome: 'awarded', programme: 'Open Tools Fund', year: 2025, kind: 'grant', evidence: null, ...over,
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
    : { funder: { host: 'riverside-trust.example', name: 'Riverside Trust', website: 'https://www.riverside-trust.example' }, cursor: 'next', entries: [
      entry(1, { evidence: 'https://riverside-trust.example/grants/maple-desk' }),
      entry(2, { did: 'did:web:tool-library.example', handle: 'tool-library.example',
        project: { uri: 'at://did:web:tool-library.example/org.itfti.project/3mwcj3b6uak2h', key: '3mwcj3b6uak2h', name: 'Tool Library', unclaimed: true },
        evidence: 'https://riverside-trust.example/grants/tools' }),
      entry(4, { did: hidden, project: { ...entry(0).project, name: 'Hidden project' } }),
      entry(5, { project: { key: '../bad', name: 'Bad key' } }),
      entry(6, { project: { ...entry(0).project, key: '3mwcj3b6uak2k', name: 'Unclaimed without evidence', unclaimed: true } }),
      entry(7, { outcome: 'rejected', project: { ...entry(0).project, key: '3mwcj3b6uak2m', name: 'Not awarded' } }),
    ] });
  await page.route('**/src/moderation.js', route => route.fulfill({
    contentType: 'application/javascript', body: `export const suppressedDids = new Set([${JSON.stringify(hidden)}]);
export const contributorHidden = () => false;`,
  }));
  await page.goto('/funder/www.Riverside-Trust.example');
  await expect(page.getByRole('heading', { level: 1, name: 'Riverside Trust', exact: true })).toBeVisible();
  await expect(page).toHaveTitle('Riverside Trust · ItFtI');
  await expect(page.getByText('From what projects say. Not written by the funder.', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Website', exact: true })).toHaveAttribute('href', 'https://www.riverside-trust.example');
  const list = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Projects it funded, as they say', exact: true }) });
  const first = list.locator('li').first();
  await expect(first.getByRole('link', { name: 'Maple Desk', exact: true })).toHaveAttribute('href', `/project/${encodeURIComponent(holder)}/3mwcj3b6uak2f`);
  await expect(first).toContainText('· active');
  await expect(first.locator('.project-list-summary')).toHaveText('Residents help each other understand council forms.');
  await expect(first).toContainText('Funding: Open Tools Fund · 2025 · grant');
  await expect(first).toContainText('Stated by @maple-desk.example.');
  await expect(first.getByRole('link', { name: 'Evidence for Maple Desk', exact: true })).toHaveAttribute('href', 'https://riverside-trust.example/grants/maple-desk');
  await expect(list.locator('li').nth(1)).toContainText('Stated by @tool-library.example');
  await expect(list.locator('li').nth(1).locator('.badge')).toHaveText('Not confirmed by the project');
  for (const name of ['Hidden project', 'Bad key', 'Unclaimed without evidence', 'Not awarded']) await expect(page.getByText(name)).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Publish a funder file', exact: true })).toBeHidden();
  await page.getByText('Something missing or wrong?', { exact: true }).click();
  await expect(page.getByRole('link', { name: 'Publish a funder file', exact: true })).toHaveAttribute('href', 'https://itfti.org/fti/publish');
  await expect(page.getByRole('link', { name: 'Report a mistake', exact: true })).toHaveAttribute('href', /^mailto:/);
  await expect(page.getByRole('link', { name: 'Add funding to your project', exact: true })).toHaveAttribute('href', '/projects/edit');
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await expect(list.locator('li')).toHaveCount(3);
  await expect(list.locator('li').nth(2)).toContainText('Funding: Small Grants · 2023');
  await expect(page.getByRole('button', { name: 'More', exact: true })).toBeHidden();
  expect(requests).toEqual([{ path: '/api/funders/riverside-trust.example', cursor: null }, { path: '/api/funders/riverside-trust.example', cursor: 'next' }]);
});

test('an unknown funder says so, a failing index can be retried, and a bad address never asks the index', async ({ page }) => {
  let failing = true;
  const requests = await mockFunders(page, () => failing ? null : { funder: null, entries: [], cursor: null });
  await page.goto('/funder/hillside.example');
  await expect(page.getByRole('heading', { level: 1, name: 'hillside.example', exact: true })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveText('Couldn’t load.');
  failing = false;
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.getByText('No project has said this funder supported it yet.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'More', exact: true })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Try again', exact: true })).toBeHidden();
  const count = requests.length;
  for (const url of ['/funder', '/funder/', '/funder/not_a_host', '/funder/a/b']) {
    await page.goto(url);
    await expect(page.getByRole('heading', { level: 1, name: 'This funder address isn’t valid', exact: true })).toBeVisible();
  }
  expect(requests).toHaveLength(count);
});

test('a funder page fits a phone without sideways scrolling', async ({ page }) => {
  await mockFunders(page, () => ({ funder: { host: 'riverside-trust.example', name: 'Riverside Trust' }, entries: [entry(1, { programme: 'A programme with a fairly long name for a small screen',
    did: 'did:plc:abcdefghijklmnopqrstuvwx', handle: '', project: { ...entry(0).project, name: 'Averyveryverylongprojectnamewithoutanyspacesatall' } })], cursor: null }));
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('/funder/riverside-trust.example');
  await expect(page.getByRole('link', { name: 'Averyveryverylongprojectnamewithoutanyspacesatall', exact: true })).toBeVisible();
  const sizes = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(sizes.scrollWidth).toBeLessThanOrEqual(sizes.width);
});

// Who funds what (#220): awarded funding across ItFtI.
const ledgerEntry = (n, over = {}) => ({
  uri: `at://${holder}/org.itfti.funding/3mwcj3b6uak5${n}`, did: holder, handle: 'maple-desk.example',
  funder: { host: 'riverside-trust.example', name: 'Riverside Trust', website: 'https://riverside-trust.example' },
  project: { uri: `at://${holder}/org.itfti.project/3mwcj3b6uak2f`, key: '3mwcj3b6uak2f', name: 'Maple Desk', unclaimed: false },
  programme: 'Open Tools Fund', year: 2025, kind: 'grant', amount: { value: 5000, currency: 'GBP' }, evidence: 'https://riverside-trust.example/g', ...over,
});
const ledgerFilters = {
  funders: [{ host: 'hillside.example', name: 'Hillside Fund' }, { host: 'riverside-trust.example', name: 'Riverside Trust' }],
  years: [2025, 2024], kinds: ['grant', 'in-kind'],
};

async function mockLedger(page, answer) {
  const requests = [];
  await page.route(`${index}/api/funding?*`, async (route) => {
    const url = new URL(route.request().url());
    requests.push(Object.fromEntries(url.searchParams));
    const result = answer(url);
    return route.fulfill({ status: result ? 200 : 503, headers: { 'access-control-allow-origin': '*' }, json: result ?? { error: 'Unavailable' } });
  });
  return requests;
}

test('who funds what lists awarded funding with amounts as stated, downloads and filters', async ({ page }) => {
  const requests = await mockLedger(page, (url) => {
    if (url.searchParams.get('funder') === 'hillside.example') return { entries: [], total: 0, cursor: null, filters: ledgerFilters };
    if (url.searchParams.get('cursor')) return { entries: [ledgerEntry(3, { programme: null, year: 2024, kind: 'recoverable-grant', amount: null, evidence: null })], total: 3, cursor: null, filters: ledgerFilters };
    return { entries: [
      ledgerEntry(1),
      ledgerEntry(2, { did: 'did:web:holder.example', handle: 'holder.example', displayName: 'Fictional Holder',
        funder: { host: 'hillside.example', name: 'Hillside Fund' },
        project: { uri: 'at://did:web:holder.example/org.itfti.project/3mwcj3b6uak2h', key: '3mwcj3b6uak2h', name: 'Seed Swap', unclaimed: true },
        programme: null, year: 2024, kind: 'in-kind', amount: null, evidence: 'https://hillside.example/news' }),
      ledgerEntry(4, { project: { ...ledgerEntry(0).project, key: '3mwcj3b6uak2k', name: 'Unclaimed without evidence', unclaimed: true }, evidence: null }),
    ], total: 3, cursor: 'next', filters: ledgerFilters };
  });
  await page.goto('/funding');
  await expect(page).toHaveTitle('Who funds what · ItFtI');
  await expect(page.getByRole('heading', { level: 1, name: 'Who funds what' })).toBeVisible();
  await expect(page.locator('.lede')).toHaveText('Awarded funding, as projects or public sources say. Not written by funders.');
  await expect(page.getByRole('link', { name: 'Download CSV' })).toHaveAttribute('href', `${index}/api/funding/download.csv`);
  await expect(page.getByRole('link', { name: 'Download JSON' })).toHaveAttribute('href', `${index}/api/funding/download.json`);
  const rows = page.locator('.ledger-list > li');
  await expect(rows).toHaveCount(2, { timeout: 10000 });
  await expect(rows.nth(0).locator('.ledger-line')).toHaveText(/^Riverside Trust → +funded Maple Desk$/);
  await expect(rows.nth(0)).toContainText('Open Tools Fund · 2025 · grant · £5,000');
  await expect(rows.nth(0)).toContainText('Stated by @maple-desk.example');
  await expect(rows.nth(0).getByRole('link', { name: 'Riverside Trust' })).toHaveAttribute('href', '/funder/riverside-trust.example');
  await expect(rows.nth(1)).toContainText('Not confirmed by the project');
  await expect(rows.nth(1)).toContainText('2024 · in kind');
  await expect(rows.nth(1)).toContainText('Stated by Fictional Holder (@holder.example)');
  await expect(page.getByText('Unclaimed without evidence')).toHaveCount(0);
  await page.getByRole('button', { name: 'More' }).click();
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(2)).toContainText('2024 · recoverable grant');
  await expect(page.locator('.ledger-note')).toHaveText('Only funding published on ItFtI. Amounts as stated, never added up.');
  await expect(page.locator('body')).not.toContainText('Total');

  await page.getByLabel('Funder').selectOption('hillside.example');
  await expect(page.getByText('No funding matches.')).toBeVisible();
  await expect(page).toHaveURL(/\/funding\?funder=hillside\.example$/);
  expect(requests.at(-1)).toMatchObject({ funder: 'hillside.example' });
  expect(requests.at(-1).cursor).toBeUndefined();
  await expect(page.getByLabel('Kind').locator('option')).toHaveText(['All', 'Grant', 'In kind']);
});

test('who funds what says when it can’t load, and starts from filters in the address', async ({ page }) => {
  let fail = true;
  const requests = await mockLedger(page, () => (fail ? null : { entries: [ledgerEntry(1)], total: 1, cursor: null, filters: ledgerFilters }));
  await page.goto('/funding?year=2025&kind=grant');
  await expect(page.getByText('Couldn’t load.')).toBeVisible();
  expect(requests[0]).toMatchObject({ year: '2025', kind: 'grant' });
  fail = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('.ledger-list > li')).toHaveCount(1);
  await expect(page.getByLabel('Year')).toHaveValue('2025');
});

test('a funder page links to all funding, and the footer to who funds what', async ({ page }) => {
  await mockFunders(page, () => ({ funder: { host: 'riverside-trust.example', name: 'Riverside Trust' }, entries: [entry(1)], cursor: null }));
  await page.goto('/funder/riverside-trust.example');
  await expect(page.getByRole('link', { name: 'All funding' })).toHaveAttribute('href', '/funding');
  await expect(page.locator('footer').getByRole('link', { name: 'Who funds what' })).toHaveAttribute('href', '/funding');
});
