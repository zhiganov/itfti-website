import { expect, test as base } from '@playwright/test';
import mapleDesk from '../fixtures/maple-desk.json' with { type: 'json' };
import { owner, projectCollection, projectKey } from '../fixtures/project-requests.js';
import { mockProjectEditorRequests, reader } from '../fixtures/project-editor-requests.js';

// On phones the header's links fold behind one menu button (#170). All
// accounts and records are fictional.
const test = base.extend({
  mockAccount: async ({ page, baseURL }, use) => {
    let account;
    await use(async options => {
      account = await mockProjectEditorRequests(page, { siteOrigin: baseURL, ...options });
      return account;
    });
    expect(account?.errors).toEqual([]);
    expect(account?.unexpected).toEqual([]);
  },
});

const menu = (page) => page.getByRole('button', { name: 'Menu', exact: true });
const nav = (page) => page.getByRole('navigation', { name: 'Main navigation' });

async function expectNoOverflow(page) {
  await page.evaluate(() => document.fonts.ready);
  const sizes = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(sizes.scrollWidth, JSON.stringify(sizes)).toBeLessThanOrEqual(sizes.width);
}

test.describe('at 390px', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the links fold behind a Menu button that opens, closes with Escape and returns focus', async ({ page }) => {
    await page.goto('/privacy');
    await expect(menu(page)).toBeVisible();
    await expect(menu(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(menu(page)).toHaveAttribute('aria-controls', 'main-nav');
    await expect(page.getByRole('link', { name: 'Your profile', exact: true })).toBeHidden();
    const size = await menu(page).boundingBox();
    expect(size.width).toBeGreaterThanOrEqual(44);
    expect(size.height).toBeGreaterThanOrEqual(44);
    await expectNoOverflow(page);

    await menu(page).click();
    await expect(menu(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(nav(page)).toHaveAttribute('id', 'main-nav');
    for (const name of ['Your profile', 'Your projects', 'About ItFtI']) {
      const anchor = nav(page).getByRole('link', { name, exact: true });
      await expect(anchor).toBeVisible();
      expect((await anchor.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
    await expectNoOverflow(page);

    await page.keyboard.press('Escape');
    await expect(menu(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(menu(page)).toBeFocused();
    await expect(page.getByRole('link', { name: 'Your profile', exact: true })).toBeHidden();

    // The keyboard opens it too, and a click outside closes it.
    await page.keyboard.press('Enter');
    await expect(menu(page)).toHaveAttribute('aria-expanded', 'true');
    await page.getByRole('heading', { level: 1 }).click();
    await expect(menu(page)).toHaveAttribute('aria-expanded', 'false');
  });

  test('choosing a link goes there and closes the menu', async ({ page, mockAccount }) => {
    await mockAccount({ existing: true });
    await page.goto('/privacy');
    await menu(page).click();
    await nav(page).getByRole('link', { name: 'Your projects', exact: true }).click();
    await expect(page).toHaveURL(/\/projects\/edit$/);
    await expect(menu(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(nav(page)).toBeHidden();
  });

  test('the closed button shows the Notifications count', async ({ page, mockAccount }) => {
    const account = await mockAccount({ existing: true });
    const old = account.getRecord(projectCollection, projectKey);
    account.store(projectCollection, projectKey, { ...old.value, offeredTo: reader });
    await page.goto('/notifications');
    await expect(page.getByRole('region', { name: 'Waiting for someone else' })).toBeVisible();
    await expect(menu(page).locator('.notifications-count')).toHaveCount(0);
    account.store(projectCollection, '3mwcj3b6uak4a', {
      $type: projectCollection, name: `${mapleDesk.project.name} (own account)`, movedFrom: `at://${owner}/${projectCollection}/${projectKey}`, createdAt: '2026-12-05T10:00:00Z',
    }, reader);
    await page.goto('/privacy');
    await expect(menu(page).locator('.notifications-count')).toHaveText('1');
    await expect(menu(page)).toHaveAccessibleName('Menu');
    await expectNoOverflow(page);
    await menu(page).click();
    await expect(nav(page).getByRole('link', { name: 'Notifications 1 new', exact: true })).toBeVisible();
    await expect(menu(page).locator('.notifications-count')).toBeHidden();
  });
});

test('at 1280px the links stay in a row and there is no menu button', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/privacy');
  await expect(menu(page)).toBeHidden();
  for (const name of ['Your profile', 'Your projects', 'About ItFtI']) {
    await expect(nav(page).getByRole('link', { name, exact: true })).toBeVisible();
  }
  const tops = await nav(page).getByRole('link').evaluateAll((links) => links.map((a) => Math.round(a.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(1);
});
