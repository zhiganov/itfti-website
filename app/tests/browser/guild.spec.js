import { expect, test } from '@playwright/test';
import { goneHandle, groupRecord, guild, guildUrl, handleGuildUrl, mapleKey, mockGuildRequests, noGuild } from '../fixtures/guild-requests.js';

const escaped = (path) => new RegExp(`${path.replace(/[.%]/g, '\\$&')}$`);
const supportsList = (page) => page.locator('.guild-supports');

test('a guild page shows the guild and the projects it says it supports', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const seen = await mockGuildRequests(page);
  await page.goto(handleGuildUrl);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Lantern Guild');
  await expect(page).toHaveTitle('Lantern Guild · Guild · ItFtI');
  await expect(page.locator('.project-byline')).toHaveText('Guild by Lantern Guild members (@lantern-guild.example). Updated 14 December 2026.');
  await expect(page.locator('.project-byline a')).toHaveAttribute('href', '/profile/lantern-guild.example');
  await expect(page.locator('.work-summary')).toContainText('We keep a shared set of open meeting methods going');
  await expect(page.getByRole('list', { name: 'Areas of impact' }).getByRole('link')).toHaveText(['facilitation', 'open methods']);
  await expect(page.getByRole('heading', { level: 2, name: 'Guild links' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Guild website' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Reports & learning' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Support this guild' })).toHaveAttribute('href', groupRecord.supportProfile);

  const section = page.locator('section').filter({ has: page.getByRole('heading', { level: 2, name: 'Projects it supports' }) });
  await expect(section.getByText('The guild says it supports these. The projects haven’t confirmed it.', { exact: true })).toBeVisible();
  const rows = supportsList(page).locator(':scope > li');
  await expect(rows).toHaveCount(3);
  // Ongoing first, newest first; then ended.
  await expect(rows.nth(0).getByRole('link', { name: 'Maple Desk' })).toHaveAttribute('href', new RegExp(`/project/(maple-desk\\.example|did%3Aweb%3Amaple-desk\\.example)/${mapleKey}$`));
  await expect(rows.nth(0)).toContainText('· active');
  await expect(rows.nth(0)).toContainText('Residents help each other understand council forms.');
  await expect(rows.nth(0).getByText('Covers: Peer review and help with workshop materials', { exact: true })).toBeVisible();
  await expect(rows.nth(0).getByText('Since March 2026', { exact: true })).toBeVisible();
  await expect(rows.nth(0).getByText('Ended', { exact: true })).toHaveCount(0);

  await expect(rows.nth(1).getByText('Riverside Repair Café', { exact: true })).toBeVisible();
  await expect(rows.nth(1).getByRole('link')).toHaveCount(0);
  await expect(rows.nth(1).getByText('Page not found.', { exact: true })).toBeVisible();

  await expect(rows.nth(2).getByRole('link', { name: 'Alder Tool Library' })).toBeVisible();
  await expect(rows.nth(2).locator('.support-period')).toHaveText('September 2025 to June 2026 Ended');
  await expect(rows.nth(2).locator('.badge')).toHaveText('Ended');

  // One-sided wording only.
  await expect(page.locator('main')).not.toContainText(/part of|member of|approved by/i);
  const colophon = page.locator('.record-source');
  await expect(colophon.getByText('Published by Lantern Guild members (@lantern-guild.example). Not certified by ItFtI.', { exact: true })).toBeVisible();
  await expect(colophon.getByRole('link', { name: 'Source record' })).toHaveAttribute('href', /getRecord\?repo=did%3Aweb%3Alantern-guild\.example&collection=org\.itfti\.group&rkey=self$/);
  await expect(colophon.getByRole('link', { name: 'Permanent link' })).toHaveAttribute('href', guildUrl);
  await expect(colophon.getByText('Keeps working if the handle changes.', { exact: true })).toBeVisible();
  await expect(colophon.getByRole('button', { name: 'Refresh' })).toBeVisible();
  // The guild shares the project layout but keeps its own view class.
  await expect(page.locator('main.project-view')).toHaveCount(0);
  expect(seen.every((entry) => entry.method === 'GET')).toBe(true);
  expect(errors).toEqual([]);
});

test('a DID address switches to the handle, and the permanent link keeps the DID', async ({ page }) => {
  await mockGuildRequests(page);
  await page.goto(guildUrl);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Lantern Guild');
  await expect(page).toHaveURL(escaped(handleGuildUrl));
  await page.getByRole('link', { name: 'Permanent link', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Lantern Guild');
  await expect(page).toHaveURL(escaped(guildUrl));
});

test('a guild without a name is titled by its handle', async ({ page }) => {
  await mockGuildRequests(page, { group: { ...groupRecord, name: undefined } });
  await page.goto(handleGuildUrl);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('@lantern-guild.example');
  await expect(page).toHaveTitle('@lantern-guild.example · Guild · ItFtI');
});

test('an account without a guild record, and a handle no account has', async ({ page }) => {
  await mockGuildRequests(page);
  await page.goto(`/guild/${encodeURIComponent(noGuild)}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('No guild here');
  await expect(page.getByText('This account hasn’t published a guild page.', { exact: true })).toBeVisible();

  await page.goto(`/guild/${goneHandle}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Couldn’t load.');
  await expect(page.getByRole('alert')).toHaveText(`No account has the handle @${goneHandle} now. Handles can change, so this link may be out of date. Ask whoever shared it for a new one.`);
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);

  await page.goto('/guild/not%20an%20address');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
});

test('supports that can’t be listed say so with Try again', async ({ page }) => {
  await mockGuildRequests(page, { failSupports: true });
  await page.goto(handleGuildUrl);
  const section = page.locator('section').filter({ has: page.getByRole('heading', { level: 2, name: 'Projects it supports' }) });
  await expect(section.getByText('Couldn’t load.')).toBeVisible();
  await expect(section.getByRole('button', { name: 'Try again' })).toBeVisible();
});

test('no horizontal overflow at 390px', async ({ page }) => {
  await mockGuildRequests(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(handleGuildUrl);
  await expect(supportsList(page).locator(':scope > li')).toHaveCount(3);
  const sizes = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(sizes.scrollWidth, JSON.stringify(sizes)).toBeLessThanOrEqual(sizes.width);
});

test('the guild record and its supports are read from the guild’s own account server', async ({ page }) => {
  const seen = await mockGuildRequests(page);
  await page.goto(handleGuildUrl);
  await expect(supportsList(page).locator(':scope > li')).toHaveCount(3);
  expect(seen.some(({ collection, repo }) => collection === 'org.itfti.group' && repo === guild)).toBe(true);
  expect(seen.some(({ collection, repo }) => collection === 'org.itfti.supports' && repo === guild)).toBe(true);
});
