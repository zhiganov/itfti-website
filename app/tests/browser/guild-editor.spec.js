import { expect, test as base } from '@playwright/test';
import { owner, projectCollection, projectKey } from '../fixtures/project-requests.js';
import {
  groupCollection, mockProjectEditorRequests, noGuildScope, reader, supportsCollection,
} from '../fixtures/project-editor-requests.js';

// Publishing a guild from Your projects (#162, slice 2).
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

const namedButton = (scope, name) => scope.getByRole('button', { name, exact: true });
const namedLink = (scope, name) => scope.getByRole('link', { name, exact: true });
const h1 = (page, name) => page.getByRole('heading', { level: 1, name, exact: true });
const guildSection = (page) => page.locator('section.guild-own');
const readerKey = '3mwcj3b6uak2k';
const supportKey = '3mwcj3b6uak3k';
const tid = /^[234567abcdefghijklmnopqrstuvwxyz]{13}$/;

const guildRecord = {
  $type: groupCollection, kind: 'guild', name: 'Lantern Guild',
  summary: 'We keep shared meeting methods going.', createdAt: '2026-11-02T10:00:00.000Z',
};
const supportRecord = {
  $type: supportsCollection,
  project: { name: 'Maple Desk', did: owner, uri: `at://${owner}/${projectCollection}/${projectKey}` },
  covers: 'Peer review', periodStart: '2026-03-01T00:00:00.000Z', status: 'ongoing', createdAt: '2026-03-02T10:00:00.000Z',
};

async function approveAndPublish(page, name, account) {
  const publish = namedButton(page, name);
  await expect(publish).toBeDisabled();
  expect(account.writes).toEqual([]);
  await page.getByRole('checkbox', { name: 'I approve this content for anyone to read.', exact: true }).check();
  await publish.click();
}

test('a guild is created from Your projects, then edited, each only after its approval', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  await page.goto('/projects/edit');
  const section = guildSection(page);
  await expect(section.getByRole('heading', { level: 2, name: 'Your guild' })).toBeVisible();
  await expect(section).toContainText('For a group that supports several projects.');
  // Above the account's project pages.
  await expect(page.locator('main h2').first()).toHaveText('Your guild');
  await namedLink(section, 'Create a guild').click();
  await expect(page).toHaveURL('/projects/guild');
  await expect(h1(page, 'New guild')).toBeVisible();
  await page.getByLabel('Name', { exact: true }).fill('Lantern Guild');
  await page.getByLabel('Summary', { exact: true }).fill('We keep shared meeting methods going.');
  await page.getByLabel('Areas of impact', { exact: true }).fill('facilitation');
  await expect(page.getByRole('heading', { level: 2, name: 'Guild links' })).toBeVisible();
  await expect(page.getByLabel('Support link', { exact: true })).toHaveAccessibleDescription('Where you ask for funding, people or advice.');
  await namedButton(page, 'Review before publishing').click();
  await expect(h1(page, 'Preview your guild')).toBeVisible();
  const preview = page.locator('.guild-preview');
  await expect(preview.getByRole('heading', { level: 2, name: 'Lantern Guild' })).toBeVisible();
  await expect(preview).toContainText('Guild by Fictional Neighbours Network (@maple-desk.example).');
  await expect(preview).toContainText('We keep shared meeting methods going.');
  await expect(preview.getByRole('link', { name: 'facilitation' })).toBeVisible();
  await approveAndPublish(page, 'Publish guild', account);
  await expect(page.getByText('Published.', { exact: true })).toBeVisible();
  await expect(namedLink(page.locator('.editor-status'), 'View guild page')).toHaveAttribute('href', '/guild/maple-desk.example');
  await expect(h1(page, 'Edit guild')).toBeVisible();
  expect(account.writes.map(({ action, body }) => [action, body.collection, body.rkey, body.swapRecord])).toEqual([['putRecord', groupCollection, 'self', null]]);
  const created = account.getRecord(groupCollection, 'self').value;
  expect(created).toMatchObject({ $type: groupCollection, kind: 'guild', name: 'Lantern Guild', areas: ['facilitation'] });
  expect(created.updatedAt).toBeUndefined();

  // An edit swaps on the loaded record, keeps createdAt and sets updatedAt.
  const firstCid = account.getRecord(groupCollection, 'self').cid;
  await page.getByLabel('Summary', { exact: true }).fill('We keep shared meeting methods going, together.');
  await namedButton(page, 'Review before publishing').click();
  await approveAndPublish(page, 'Publish changes', { writes: account.writes.slice(1) });
  await expect(page.getByText('Published.', { exact: true })).toBeVisible();
  expect(account.writes[1].body).toMatchObject({ collection: groupCollection, rkey: 'self', swapRecord: firstCid });
  const edited = account.getRecord(groupCollection, 'self').value;
  expect(edited.createdAt).toBe(created.createdAt);
  expect(Date.parse(edited.updatedAt)).not.toBeNaN();

  // Unchanged, it says so and writes nothing.
  await namedButton(page, 'Review before publishing').click();
  await expect(page.getByText('Make a change before publishing.', { exact: true })).toBeVisible();
  expect(account.writes).toHaveLength(2);

  await namedLink(page, 'Back to your projects').click();
  await expect(namedLink(guildSection(page), 'Lantern Guild')).toHaveAttribute('href', '/guild/maple-desk.example');
  await expect(namedLink(guildSection(page), 'Edit guild')).toBeVisible();
  await expect(namedLink(guildSection(page), 'Add a project it supports')).toBeVisible();
});

test('a support is added from the account’s own pages, previewed as the guild page shows it', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  account.store(groupCollection, 'self', guildRecord);
  await page.goto('/projects/edit');
  await namedLink(guildSection(page), 'Add a project it supports').click();
  await expect(h1(page, 'Add a project it supports')).toBeVisible();
  await expect(page.getByLabel('Or paste a project page link', { exact: true })).toHaveAccessibleDescription('Any app.itfti.org project page.');
  await expect(page.getByLabel('Until', { exact: true })).toHaveAccessibleDescription('Leave empty while it continues.');

  // Neither picked nor pasted: the problem shows at the field.
  await namedButton(page, 'Review before publishing').click();
  const select = page.getByLabel('One of your projects', { exact: true });
  await expect(select).toHaveAttribute('aria-invalid', 'true');
  await expect(select).toBeFocused();

  await select.selectOption({ label: 'Maple Desk' });
  await expect(select).not.toHaveAttribute('aria-invalid');
  await page.getByLabel('What the support covers', { exact: true }).fill('Peer review and workshop help');
  await page.getByLabel('Since', { exact: true }).fill('2026-03');
  await namedButton(page, 'Review before publishing').click();
  const preview = page.locator('.support-preview');
  await expect(namedLink(preview, 'Maple Desk')).toBeVisible();
  await expect(preview).toContainText('Covers: Peer review and workshop help');
  await expect(preview).toContainText('Since March 2026');
  await approveAndPublish(page, 'Publish support', account);
  await expect(page.getByText('Published.', { exact: true })).toBeVisible();
  await expect(h1(page, 'Edit support')).toBeVisible();
  expect(account.writes).toHaveLength(1);
  const { action, body } = account.writes[0];
  expect(action).toBe('createRecord');
  expect(body.rkey).toMatch(tid);
  await expect(page).toHaveURL(`/projects/guild/support/${body.rkey}`);
  expect(body.record).toMatchObject({
    $type: supportsCollection, status: 'ongoing', covers: 'Peer review and workshop help', periodStart: '2026-03-01T00:00:00.000Z',
    project: { name: 'Maple Desk', did: owner, uri: `at://${owner}/${projectCollection}/${projectKey}` },
  });
});

test('a support for another account’s page is added by its link, stored by DID', async ({ page, mockAccount }) => {
  const account = await mockAccount();
  account.store(groupCollection, 'self', guildRecord);
  account.store(projectCollection, readerKey, {
    $type: projectCollection, name: 'Reader Commons', summary: 'A fictional reading room.', createdAt: '2026-10-01T10:00:00.000Z',
  }, reader);
  await page.goto('/projects/guild/support/new');
  await expect(h1(page, 'Add a project it supports')).toBeVisible();
  // No pages of its own: only the link field.
  await expect(page.getByLabel('One of your projects', { exact: true })).toHaveCount(0);
  const pasted = page.getByLabel('Or paste a project page link', { exact: true });
  await pasted.fill('https://example.org/project/reader.example/3mwcj3b6uak2k');
  await namedButton(page, 'Review before publishing').click();
  await expect(pasted).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#projectLink-error')).toHaveText('This project address is incomplete.');
  await pasted.fill('https://app.itfti.org/project/reader.example/3mwcj3b6uak2z');
  await namedButton(page, 'Review before publishing').click();
  await expect(page.locator('#projectLink-error')).toHaveText('No published project at this address.');
  await pasted.fill(`https://app.itfti.org/project/reader.example/${readerKey}`);
  await page.getByLabel('Since', { exact: true }).fill('2025-01');
  await page.getByLabel('Until', { exact: true }).fill('2025-06');
  await namedButton(page, 'Review before publishing').click();
  const preview = page.locator('.support-preview');
  await expect(namedLink(preview, 'Reader Commons')).toBeVisible();
  await expect(preview).toContainText('January 2025 to June 2025');
  await expect(preview.locator('.badge')).toHaveText('Ended');
  await approveAndPublish(page, 'Publish support', account);
  await expect(page.getByText('Published.', { exact: true })).toBeVisible();
  expect(account.writes[0].body.record).toMatchObject({
    status: 'ended', periodEnd: '2025-06-30T23:59:59.999Z',
    project: { name: 'Reader Commons', did: reader, uri: `at://${reader}/${projectCollection}/${readerKey}` },
  });
});

test('ending a support asks first, then marks it ended in place', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  account.store(groupCollection, 'self', guildRecord);
  const { cid } = account.store(supportsCollection, supportKey, supportRecord);
  await page.goto('/projects/edit');
  const section = guildSection(page);
  const row = section.locator('.guild-support-row');
  await expect(namedLink(row, 'Maple Desk')).toBeVisible();
  await expect(row.locator('.badge')).toHaveCount(0);
  await namedButton(row, 'End support for Maple Desk').click();
  await expect(row).toContainText('End support for Maple Desk? The guild page will show it as ended.');
  await expect(namedButton(row, 'End support')).toBeFocused();
  await namedButton(row, 'Keep it').click();
  await expect(namedButton(row, 'End support for Maple Desk')).toBeFocused();
  expect(account.writes).toEqual([]);
  await namedButton(row, 'End support for Maple Desk').click();
  await namedButton(row, 'End support').click();
  await expect(section.getByText('Support ended.', { exact: true })).toBeVisible();
  await expect(row.locator('.badge')).toHaveText('Ended');
  await expect(namedButton(row, 'End support for Maple Desk')).toHaveCount(0);
  const now = new Date();
  const firstOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  expect(account.writes).toHaveLength(1);
  expect(account.writes[0]).toMatchObject({ action: 'putRecord', body: { collection: supportsCollection, rkey: supportKey, swapRecord: cid } });
  expect(account.writes[0].body.record).toMatchObject({ status: 'ended', periodEnd: firstOfMonth, createdAt: supportRecord.createdAt, covers: 'Peer review' });
  expect(Date.parse(account.writes[0].body.record.updatedAt)).not.toBeNaN();

  // Editing it keeps it ended while Until is set; clearing Until resumes it.
  await namedLink(row, 'Edit Maple Desk').click();
  await expect(h1(page, 'Edit support')).toBeVisible();
  await expect(page.getByLabel('One of your projects', { exact: true })).toHaveValue(projectKey);
  await page.getByLabel('What the support covers', { exact: true }).fill('Peer review, and more');
  await namedButton(page, 'Review before publishing').click();
  await expect(page.locator('.support-preview .badge')).toHaveText('Ended');
  await namedButton(page, 'Back to editing').click();
  await page.getByLabel('Until', { exact: true }).fill('');
  await namedButton(page, 'Review before publishing').click();
  await expect(page.locator('.support-preview .badge')).toHaveCount(0);
  await approveAndPublish(page, 'Publish support', { writes: [] });
  await expect(page.getByText('Published.', { exact: true })).toBeVisible();
  expect(account.writes[1].body.record.status).toBe('ongoing');
  expect(account.writes[1].body.record.periodEnd).toBeUndefined();
});

test('a support row shows the project’s live name, not the copy saved when it was written (#162)', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  account.store(groupCollection, 'self', guildRecord);
  account.store(supportsCollection, supportKey, { ...supportRecord, project: { ...supportRecord.project, name: 'Old Maple name' } });
  await page.goto('/projects/edit');
  const row = guildSection(page).locator('.guild-support-row');
  await expect(namedLink(row, 'Maple Desk')).toBeVisible();
  await expect(row).not.toContainText('Old Maple name');
  expect(account.writes).toEqual([]);
});

test('removing a support asks first and deletes only that record', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  account.store(groupCollection, 'self', guildRecord);
  const { cid } = account.store(supportsCollection, supportKey, supportRecord);
  await page.goto('/projects/edit');
  const section = guildSection(page);
  const row = section.locator('.guild-support-row');
  await namedButton(row, 'Remove Maple Desk').click();
  await expect(row).toContainText('Delete this support from your account?');
  await namedButton(row, 'Keep it').click();
  await expect(namedButton(row, 'Remove Maple Desk')).toBeFocused();
  await namedButton(row, 'Remove Maple Desk').click();
  await namedButton(row, 'Remove').click();
  await expect(section.getByText('Removed from your account.', { exact: true })).toBeVisible();
  await expect(section.locator('.guild-support-row')).toHaveCount(0);
  expect(account.writes).toEqual([{ action: 'deleteRecord', body: { repo: owner, collection: supportsCollection, rkey: supportKey, swapRecord: cid } }]);
  expect(account.getRecord(groupCollection, 'self')).toBeTruthy();
});

test('removing the guild asks first; Your projects then offers a new one and keeps its supports', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  const { cid } = account.store(groupCollection, 'self', guildRecord);
  account.store(supportsCollection, supportKey, supportRecord);
  await page.goto('/projects/guild');
  await expect(h1(page, 'Edit guild')).toBeVisible();
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Lantern Guild');
  await namedButton(page, 'Remove guild').click();
  await expect(page.getByText('Delete your guild page from your account? Its supports stay until you remove them.', { exact: true })).toBeVisible();
  await namedButton(page, 'Keep it').click();
  await expect(namedButton(page, 'Remove guild')).toBeFocused();
  expect(account.writes).toEqual([]);
  await namedButton(page, 'Remove guild').click();
  await page.locator('.guild-remove').getByRole('button', { name: 'Remove guild', exact: true }).click();
  await expect(page).toHaveURL('/projects/edit');
  const section = guildSection(page);
  await expect(section.getByText('Removed from your account.', { exact: true })).toBeVisible();
  await expect(namedLink(section, 'Create a guild')).toBeVisible();
  await expect(namedLink(section.locator('.guild-support-row'), 'Maple Desk')).toBeVisible();
  expect(account.writes).toEqual([{ action: 'deleteRecord', body: { repo: owner, collection: groupCollection, rkey: 'self', swapRecord: cid } }]);
  expect(account.getRecord(supportsCollection, supportKey)).toBeTruthy();
});

test('an earlier sign-in is asked for a new approval before the guild or a support can be edited', async ({ page, mockAccount }) => {
  const account = await mockAccount({ scope: noGuildScope, existing: true });
  account.store(groupCollection, 'self', guildRecord);
  await page.goto('/projects/guild');
  await expect(h1(page, 'Edit guild')).toBeVisible();
  await expect(page.getByText('This needs a new approval.', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Name', { exact: true })).toHaveCount(0);
  await page.goto('/projects/guild/support/new');
  await expect(h1(page, 'Add a project it supports')).toBeVisible();
  await expect(page.getByText('This needs a new approval.', { exact: true })).toBeVisible();
  await namedButton(page, 'Allow access').click();
  await expect(namedButton(page, 'Continue with Bluesky / ATProto')).toBeVisible();
  // The sign-in comes back to the same page.
  await page.getByLabel('Your Bluesky handle', { exact: true }).fill('maple-desk.example');
  await namedButton(page, 'Continue with Bluesky / ATProto').click();
  expect(await page.evaluate(() => sessionStorage.getItem('itfti:oauth-project-return'))).toBe('/projects/guild/support/new');

  // Your projects still lists the guild, and a write there asks for the approval.
  account.store(supportsCollection, supportKey, supportRecord);
  await page.goto('/projects/edit');
  const row = guildSection(page).locator('.guild-support-row');
  await namedButton(row, 'Remove Maple Desk').click();
  await namedButton(row, 'Remove').click();
  await expect(guildSection(page).getByText('This needs a new approval.', { exact: true })).toBeVisible();
  await expect(namedButton(guildSection(page), 'Allow access')).toBeVisible();
  expect(account.writes).toEqual([]);
});

test('unsaved guild and support forms warn before leaving, as the project editor does', async ({ page, mockAccount }) => {
  await mockAccount({ existing: true });
  await page.goto('/projects/guild');
  await page.getByLabel('Name', { exact: true }).fill('Lantern Guild');
  const messages = [];
  page.once('dialog', (dialog) => { messages.push(dialog.message()); void dialog.dismiss(); });
  await namedLink(page, 'Back to your projects').click();
  await expect(h1(page, 'New guild')).toBeVisible();
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Lantern Guild');
  expect(messages).toEqual(['Leave without saving your draft?']);
  page.once('dialog', (dialog) => void dialog.accept());
  await namedLink(page, 'Back to your projects').click();
  await expect(page).toHaveURL('/projects/edit');

  await page.goto('/projects/guild/support/new');
  await page.getByLabel('What the support covers', { exact: true }).fill('Peer review');
  page.once('dialog', (dialog) => { messages.push(dialog.message()); void dialog.dismiss(); });
  await namedLink(page, 'Back to your projects').click();
  await expect(page.getByLabel('What the support covers', { exact: true })).toHaveValue('Peer review');
  expect(messages).toHaveLength(2);
});
