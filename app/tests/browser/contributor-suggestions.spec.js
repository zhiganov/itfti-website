import { expect, test as base } from '@playwright/test';
import mapleDesk from '../fixtures/maple-desk.json' with { type: 'json' };
import { owner, projectCollection, projectKey } from '../fixtures/project-requests.js';
import { contributionCollection, contributor, editorProjectUrl, mockProjectEditorRequests, reader } from '../fixtures/project-editor-requests.js';

// People who say they worked on a page its holder holds (#202): Notifications
// lists them, and the editor offers them under Contributors. All accounts and
// records are fictional.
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

const projectUri = `at://${owner}/${projectCollection}/${projectKey}`;
const name = mapleDesk.project.name;
const claims = (page) => page.getByRole('region', { name: 'People who say they worked on your projects' });
const suggested = (page) => page.getByRole('list', { name: 'Say they worked on this' });

// The reader (and Mira) each publish a part pointing at the holder's page.
async function claimed(mockAccount, options = {}, { mira = false } = {}) {
  const account = await mockAccount({ existing: true, ...options });
  account.store(contributionCollection, '3mwcj3b6uak5a', {
    $type: contributionCollection, project: { name, uri: projectUri }, role: 'One editing pass on the meeting guide',
    kind: 'docs', status: 'done', createdAt: '2026-12-12T10:00:00.000Z',
  }, reader);
  if (mira) {
    account.store(contributionCollection, '3mwcj3b6uak5b', {
      $type: contributionCollection, project: { name, uri: projectUri }, role: 'Ran the spring repair day',
      kind: 'facilitation', status: 'done', createdAt: '2026-12-13T10:00:00.000Z',
    }, contributor);
  }
  return account;
}

test('a holder sees who says they worked on their page, and naming them opens the editor with nothing published', async ({ page, mockAccount }) => {
  const account = await claimed(mockAccount);
  await page.goto('/');
  await page.evaluate((did) => localStorage.setItem('itfti.signedInDid', did), owner);
  await page.goto('/privacy');
  await expect(page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Notifications 1 new', exact: true })).toBeVisible();
  await page.goto('/notifications');
  const group = claims(page);
  await expect(group.getByRole('heading', { level: 2 })).toHaveText('People who say they worked on your projects');
  await expect(group.locator('.hint').first()).toHaveText('Each person published this from their own account. Your page doesn’t name them yet.');
  await expect(group.getByRole('listitem')).toHaveCount(1);
  await expect(group.locator('.notification > p').first()).toHaveText(`New Fictional Reader (@reader.example) says they worked on ${name}: One editing pass on the meeting guide.`);
  // The name links to their profile, so a display name alone can't pass for someone else (itfti-server#103).
  await expect(group.getByRole('link', { name: 'Fictional Reader', exact: true })).toHaveAttribute('href', /^\/profile\//);
  await expect(group.getByRole('link', { name, exact: true })).toHaveAttribute('href', new RegExp(`^/project/[^/]+/${projectKey}$`));
  await expect(group.locator('time')).toHaveText('12 December 2026');
  await expect(page.getByText('Nothing needs you right now.')).toHaveCount(0);
  const nameThem = group.getByRole('link', { name: `Name them as a contributor: Fictional Reader (@reader.example) on ${name}`, exact: true });
  await expect(nameThem).toHaveText('Name them as a contributor');
  await nameThem.click();

  // The one-time query is dropped once the person is added, so a reload doesn't add them again.
  await expect(page).toHaveURL(`${editorProjectUrl}#contributors`);
  const listed = page.getByRole('list', { name: 'Contributors' });
  await expect(listed.getByRole('listitem')).toHaveCount(1);
  await expect(listed).toContainText('@reader.example');
  await expect(page.getByText('Added @reader.example.')).toBeVisible();
  await expect(page.locator('input[name="contributors"]')).toHaveValue(reader);
  await expect(page.locator('#contributors')).toBeFocused();
  // Already listed, so not suggested again.
  await expect(suggested(page)).toBeHidden();
  // The change is unsaved until reviewed and published.
  expect(await page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; })).toBe(true);
  expect(account.writes).toEqual([]);
  await page.getByRole('button', { name: 'Review before publishing', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Preview your project' })).toBeVisible();
  expect(account.writes).toEqual([]);
  await page.getByRole('checkbox', { name: 'I approve this content for anyone to read.', exact: true }).check();
  await page.getByRole('button', { name: 'Publish changes', exact: true }).click();
  await expect.poll(() => account.writes.length).toBe(1);
  expect(account.writes[0]).toMatchObject({ action: 'putRecord', body: { collection: projectCollection, rkey: projectKey, record: { contributors: [reader] } } });

  // The page names them now, so Notifications no longer lists them.
  await page.goto('/notifications');
  await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeFocused();
  await expect(claims(page)).toHaveCount(0);
});

test('a person the live page already names isn’t listed, even when the index still has them', async ({ page, mockAccount }) => {
  const account = await claimed(mockAccount);
  // The index lags: it still serves the part, but the page names them now.
  const [part] = account.listRecords(contributionCollection, reader);
  await page.route('https://mcp.itfti.org/api/contributions?*', (route) => route.fulfill({
    headers: { 'access-control-allow-origin': '*' },
    json: { contributions: [{ did: reader, handle: 'reader.example', displayName: 'Fictional Reader', uri: part.uri, cid: part.cid, record: part.value }] },
  }));
  const old = account.getRecord(projectCollection, projectKey);
  account.store(projectCollection, projectKey, { ...old.value, contributors: [reader] });
  await page.goto('/notifications');
  await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeFocused();
  await expect(claims(page)).toHaveCount(0);
});

test('Dismiss hides a row on this device, says so, and it stays hidden after a reload', async ({ page, mockAccount }) => {
  const account = await claimed(mockAccount, {}, { mira: true });
  await page.goto('/notifications');
  const group = claims(page);
  await expect(group.getByRole('listitem')).toHaveCount(2);
  await group.getByRole('button', { name: `Dismiss Fictional Reader (@reader.example) on ${name}`, exact: true }).click();
  const said = group.getByRole('status');
  await expect(said).toHaveText('Dismissed. You can still name them from the editor.');
  await expect(said).toBeFocused();
  await expect(group).not.toContainText('Fictional Reader (@reader.example) says');
  await page.reload();
  await expect(claims(page).getByRole('listitem')).toHaveCount(1);
  await expect(claims(page)).toContainText(`@mira.example says they worked on ${name}: Ran the spring repair day.`);
  await expect(claims(page)).not.toContainText('Fictional Reader');
  // Dismissed people are still offered in the editor.
  await page.goto(editorProjectUrl);
  await expect(suggested(page).getByRole('listitem')).toHaveCount(2);
  expect(account.writes).toEqual([]);
});

test('the editor lists people who say they worked on the page, and Add names them as the search does', async ({ page, mockAccount }) => {
  const account = await claimed(mockAccount, {}, { mira: true });
  await page.goto(editorProjectUrl);
  const list = suggested(page);
  await expect(page.getByText('Say they worked on this', { exact: true })).toBeVisible();
  await expect(list.getByRole('listitem')).toHaveCount(2);
  await expect(list.getByRole('listitem').nth(0)).toHaveText(/@mira\.example: Ran the spring repair day/);
  await expect(list.getByRole('listitem').nth(1)).toHaveText(/Fictional Reader \(@reader\.example\): One editing pass on the meeting guide/);
  await list.getByRole('button', { name: 'Add Fictional Reader', exact: true }).click();
  const listed = page.getByRole('list', { name: 'Contributors' });
  await expect(listed.getByRole('listitem')).toHaveCount(1);
  await expect(page.getByText('Added @reader.example.')).toBeVisible();
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect(list.getByRole('button', { name: 'Add @mira.example', exact: true })).toBeFocused();
  // Removing them offers them again.
  await listed.getByRole('button', { name: 'Remove @reader.example' }).click();
  await expect(list.getByRole('listitem')).toHaveCount(2);
  await list.getByRole('button', { name: 'Add @mira.example', exact: true }).click();
  await list.getByRole('button', { name: 'Add Fictional Reader', exact: true }).click();
  await expect(listed.getByRole('listitem')).toHaveCount(2);
  await expect(list).toBeHidden();
  await expect(page.getByText('Say they worked on this', { exact: true })).toBeHidden();
  await expect(page.locator('input[name="contributors"]')).toHaveValue(`${contributor}\n${reader}`);
  expect(account.writes).toEqual([]);
});

test('with nobody to suggest, the editor shows no list', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  await page.goto(editorProjectUrl);
  await expect(page.getByRole('combobox', { name: 'Add a contributor', exact: true })).toBeVisible();
  await expect.poll(() => account.contributionReads).toEqual([owner]);
  await expect(page.getByText('Say they worked on this', { exact: true })).toBeHidden();
});

test('an unreadable index says it couldn’t load on Notifications, with Try again, and the editor shows no list', async ({ page, mockAccount }) => {
  const account = await claimed(mockAccount, { contributionsIndex: 'fail' });
  await page.goto('/notifications');
  // A failed read isn't "nobody" (itfti-server#103).
  await expect(page.getByText('Nothing needs you right now.')).toHaveCount(0);
  await expect(claims(page)).toHaveCount(0);
  const failed = page.getByRole('status').filter({ hasText: 'Couldn’t load people who say they worked on your projects.' });
  await expect(failed).toBeVisible();
  const reads = account.contributionReads.length;
  await failed.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect.poll(() => account.contributionReads.length).toBeGreaterThan(reads);
  await expect(failed).toBeVisible();
  await page.goto(editorProjectUrl);
  await expect(page.getByRole('combobox', { name: 'Add a contributor', exact: true })).toBeVisible();
  await expect.poll(() => account.contributionReads.length).toBeGreaterThan(1);
  await expect(page.getByText('Say they worked on this', { exact: true })).toBeHidden();
  await expect(page.locator('.notice-error, [role="alert"]')).toHaveCount(0);
});

test('a link can pre-add only someone who says they worked on the page, and only on the Details tab (itfti-server#103)', async ({ page, mockAccount }) => {
  const account = await claimed(mockAccount);
  const stranger = 'did:plc:zzzzzzzzzzzzzzzzzzzzzzzz';
  // Someone who never said they worked on this page is not added.
  await page.goto(`${editorProjectUrl}?contributor=${encodeURIComponent(stranger)}#contributors`);
  await expect(page.locator('#contributors')).toBeFocused();
  await expect(page.locator('input[name="contributors"]')).toHaveValue('');
  await expect(page).toHaveURL(`${editorProjectUrl}#contributors`);
  expect(await page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; })).toBe(false);
  // A real claimant is not added behind another tab.
  await page.goto(`${editorProjectUrl}?contributor=${encodeURIComponent(reader)}#funding`);
  await expect(page.locator('#funding')).toBeFocused();
  await expect(page.locator('input[name="contributors"]')).toHaveValue('');
  await expect(page).toHaveURL(`${editorProjectUrl}#funding`);
  expect(account.writes).toEqual([]);
});

test('someone you dismissed doesn’t come back by publishing their part again (itfti-server#103)', async ({ page, mockAccount }) => {
  const account = await claimed(mockAccount);
  await page.goto('/notifications');
  await claims(page).getByRole('button', { name: `Dismiss Fictional Reader (@reader.example) on ${name}`, exact: true }).click();
  // The same person publishes a new record for the same page.
  const [part] = account.listRecords(contributionCollection, reader);
  account.store(contributionCollection, '3mwcj3b6uak9z', { ...part.value, role: 'Back again', createdAt: '2026-12-19T10:00:00Z' }, reader);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeFocused();
  await expect(claims(page)).toHaveCount(0);
});
