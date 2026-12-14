import { expect, test } from '@playwright/test';
import { mockProjectRequests, owner, projectCollection, projectKey, projectUrl } from '../fixtures/project-requests.js';
import { guild } from '../fixtures/guild-requests.js';

// "Supported by" on a project page (#162, slice 3), from the index's
// /api/supports. Fictional guilds only.
const library = 'did:web:open-facilitation.example';
const projectUri = `at://${owner}/${projectCollection}/${projectKey}`;
const support = (did, key, name, fields = {}) => ({
  uri: `at://${did}/org.itfti.supports/${key}`, did, handle: did.slice('did:web:'.length), displayName: '',
  guild: { name, summary: '' },
  record: {
    $type: 'org.itfti.supports', project: { name: 'Maple Desk', did: owner, uri: projectUri },
    status: 'ongoing', createdAt: '2026-11-02T10:00:00Z', ...fields,
  },
});
const lantern = support(guild, '3mwcj3b6uak3b', 'Lantern Guild');
const openLibrary = support(library, '3mwcj3b6uak3e', 'Open Facilitation Library');
const ended = support('did:web:old-guild.example', '3mwcj3b6uak3f', 'Old Guild', { status: 'ended', periodEnd: '2026-06-30T23:59:59.999Z' });
const line = (page) => page.locator('.supported-by');

test('the line names each guild with a link to its page, then says the project hasn’t confirmed it', async ({ page }) => {
  await mockProjectRequests(page, { supports: [lantern, openLibrary] });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(projectUrl);
  await expect(line(page)).toHaveText('Supported by Lantern Guild and Open Facilitation Library. The project hasn’t confirmed this.');
  await expect(line(page).getByRole('link', { name: 'Lantern Guild' })).toHaveAttribute('href', `/guild/${encodeURIComponent(guild)}`);
  await expect(line(page).getByRole('link', { name: 'Open Facilitation Library' })).toHaveAttribute('href', `/guild/${encodeURIComponent(library)}`);
  // Under the status, before the areas.
  await expect(page.locator('p.hint', { hasText: 'Status:' }).locator('+ .supported-by')).toHaveCount(1);
  // The late line takes no focus.
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  expect(errors).toEqual([]);
});

test('the page’s own account as its guild is named without the note', async ({ page }) => {
  await mockProjectRequests(page, { supports: [support(owner, '3mwcj3b6uak3g', 'Maple Desk Friends')] });
  await page.goto(projectUrl);
  await expect(line(page)).toHaveText('Supported by Maple Desk Friends.');
  await expect(line(page).getByRole('link', { name: 'Maple Desk Friends' })).toHaveAttribute('href', /^\/guild\//);
});

test('the note stays when an outside guild is named with the page’s own account', async ({ page }) => {
  await mockProjectRequests(page, { supports: [support(owner, '3mwcj3b6uak3g', 'Maple Desk Friends'), lantern] });
  await page.goto(projectUrl);
  await expect(line(page)).toHaveText('Supported by Maple Desk Friends and Lantern Guild. The project hasn’t confirmed this.');
});

for (const [label, supports] of [['an unreachable index', null], ['a failing index', 'error']]) {
  test(`${label} shows no line and no error`, async ({ page }) => {
    await mockProjectRequests(page, { supports });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(projectUrl);
    await expect(page.getByRole('link', { name: 'Support this project' })).toBeVisible();
    await expect(line(page)).toBeHidden();
    await expect(page.getByText('Supported by')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test('an ended support isn’t shown', async ({ page }) => {
  await mockProjectRequests(page, { supports: [lantern, ended] });
  await page.goto(projectUrl);
  await expect(line(page)).toHaveText('Supported by Lantern Guild. The project hasn’t confirmed this.');
  await expect(page.getByText('Old Guild')).toHaveCount(0);
});

test('only ended supports show no line', async ({ page }) => {
  await mockProjectRequests(page, { supports: [ended] });
  await page.goto(projectUrl);
  await expect(page.getByRole('link', { name: 'Support this project' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(line(page)).toBeHidden();
});

test('more than three guilds: two are named and the rest counted, without overflow at 390px', async ({ page }) => {
  const long = support('did:web:long-name.example', '3mwcj3b6uak3h', 'The Extraordinarily Long-Named Neighbourhood Facilitation and Open Methods Cooperative');
  await mockProjectRequests(page, { supports: [long, lantern, openLibrary, support('did:web:fourth.example', '3mwcj3b6uak3i', '')] });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(projectUrl);
  await expect(line(page)).toHaveText('Supported by The Extraordinarily Long-Named Neighbourhood Facilitation and Open Methods Cooperative, Lantern Guild and 2 other guilds. The project hasn’t confirmed this.');
  const widths = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, view: window.innerWidth, line: document.querySelector('.supported-by').getBoundingClientRect().right }));
  expect(widths.page).toBeLessThanOrEqual(widths.view);
  expect(widths.line).toBeLessThanOrEqual(widths.view);
});

test('a guild without a name is named by its handle', async ({ page }) => {
  await mockProjectRequests(page, { supports: [support(library, '3mwcj3b6uak3e', '')] });
  await page.goto(projectUrl);
  await expect(line(page)).toHaveText('Supported by @open-facilitation.example. The project hasn’t confirmed this.');
});

test('a theory version page has no line', async ({ page }) => {
  const seen = await mockProjectRequests(page, { supports: [lantern] });
  await page.goto(`${projectUrl}/toc/3mwcj3b6uak34`);
  await expect(page.getByRole('link', { name: 'Back to the project' })).toBeVisible();
  await expect(line(page)).toHaveCount(0);
  expect(seen.some(({ path }) => path === '/api/supports')).toBe(false);
});
