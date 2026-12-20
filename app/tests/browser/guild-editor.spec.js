import { expect, test as base } from '@playwright/test';
import { handleProjectUrl, owner, projectCollection, projectKey, theoryCollection } from '../fixtures/project-requests.js';
import mapleDraft from '../fixtures/maple-desk-draft.json' with { type: 'json' };
import {
  editorProjectUrl, groupCollection, mockProjectEditorRequests, noGuildScope, reader, supportsCollection,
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

// Removing a guild removes its theories of change with it (itfti-server#103).
const guildTheoryKeys = ['3mwcj3b6uak4a', '3mwcj3b6uak4b'];
const guildTheoryRecord = (account, cid, fields = {}) => ({
  ...mapleDraft.theoryOfChange, $type: theoryCollection, view: 'stated',
  project: { uri: `at://${owner}/${groupCollection}/self`, cid }, createdAt: '2026-12-01T10:00:00.000Z', ...fields,
});

test('removing a guild lists its theories of change first and deletes them before the guild', async ({ page, mockAccount }) => {
  // The project page's own theories stay.
  const account = await mockAccount({ existing: true, withTheories: true });
  const { cid } = account.store(groupCollection, 'self', guildRecord);
  const earlier = account.store(theoryCollection, guildTheoryKeys[0], guildTheoryRecord(account, cid, { title: 'How Lantern Guild began' }));
  const newer = account.store(theoryCollection, guildTheoryKeys[1],
    guildTheoryRecord(account, cid, { title: 'How Lantern Guild keeps going', createdAt: '2026-12-10T10:00:00.000Z' }));
  const projectTheories = account.listRecords(theoryCollection).length - 2;
  await page.goto('/projects/guild');
  await namedButton(page, 'Remove guild').click();
  const question = page.locator('.guild-remove');
  await expect(question.locator('p').first()).toHaveText('This also removes its 2 theories of change and flywheels:');
  await expect(question.locator('li')).toHaveText(['How Lantern Guild keeps going', 'How Lantern Guild began']);
  await expect(question.getByText('Delete your guild page from your account? Its supports stay until you remove them.', { exact: true })).toBeVisible();
  await expect(namedButton(question, 'Remove guild')).toBeFocused();
  expect(account.writes).toEqual([]);
  await namedButton(question, 'Remove guild').click();
  await expect(page).toHaveURL('/projects/edit');
  await expect(guildSection(page).getByText('Removed from your account.', { exact: true })).toBeVisible();
  expect(account.writes).toEqual([
    { action: 'deleteRecord', body: { repo: owner, collection: theoryCollection, rkey: guildTheoryKeys[1], swapRecord: newer.cid } },
    { action: 'deleteRecord', body: { repo: owner, collection: theoryCollection, rkey: guildTheoryKeys[0], swapRecord: earlier.cid } },
    { action: 'deleteRecord', body: { repo: owner, collection: groupCollection, rkey: 'self', swapRecord: cid } },
  ]);
  expect(account.listRecords(theoryCollection)).toHaveLength(projectTheories);
});

test('removing a guild with one theory names it in a sentence, as a flywheel when it is one', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  const { cid } = account.store(groupCollection, 'self', guildRecord);
  account.store(theoryCollection, guildTheoryKeys[0], guildTheoryRecord(account, cid, { title: 'How Lantern Guild began' }));
  await page.goto('/projects/guild');
  await namedButton(page, 'Remove guild').click();
  const question = page.locator('.guild-remove');
  await expect(question.locator('p').first()).toHaveText('This also removes its theory of change: How Lantern Guild began');
  await expect(question.locator('li')).toHaveCount(0);
  await namedButton(question, 'Keep it').click();
  // Asked again, the list is read again.
  account.store(theoryCollection, guildTheoryKeys[0], guildTheoryRecord(account, cid, { title: 'How Lantern Guild turns', focus: 'flywheel' }));
  await namedButton(page, 'Remove guild').click();
  await expect(question.locator('p').first()).toHaveText('This also removes its flywheel: How Lantern Guild turns');
  expect(account.writes).toEqual([]);
});

test('a theory that can’t be deleted leaves the guild and the rest in place', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  const { cid } = account.store(groupCollection, 'self', guildRecord);
  account.store(theoryCollection, guildTheoryKeys[0], guildTheoryRecord(account, cid, { title: 'How Lantern Guild began' }));
  account.store(theoryCollection, guildTheoryKeys[1],
    guildTheoryRecord(account, cid, { title: 'How Lantern Guild keeps going', createdAt: '2026-12-10T10:00:00.000Z' }));
  await page.goto('/projects/guild');
  await namedButton(page, 'Remove guild').click();
  const question = page.locator('.guild-remove');
  await expect(question.locator('li')).toHaveCount(2);
  // The first one changed elsewhere after the question was asked.
  account.store(theoryCollection, guildTheoryKeys[1], guildTheoryRecord(account, cid, { title: 'Edited elsewhere' }));
  await namedButton(question, 'Remove guild').click();
  await expect(page.getByText('This record changed elsewhere. Reload it before making another change.', { exact: true })).toBeVisible();
  await expect(page).toHaveURL('/projects/guild');
  // The delete reads the theory first and sees the change, so nothing is written.
  expect(account.writes).toEqual([]);
  expect(account.getRecord(groupCollection, 'self')).toBeTruthy();
  expect(account.getRecord(theoryCollection, guildTheoryKeys[0])).toBeTruthy();
  expect(account.getRecord(theoryCollection, guildTheoryKeys[1])).toBeTruthy();
});

test('a guild whose theories can’t be listed isn’t removed', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  const { cid } = account.store(groupCollection, 'self', guildRecord);
  account.store(theoryCollection, guildTheoryKeys[0], guildTheoryRecord(account, cid, { title: 'How Lantern Guild began' }));
  await page.goto('/projects/guild');
  await expect(h1(page, 'Edit guild')).toBeVisible();
  let failing = true;
  await page.route(/\/xrpc\/com\.atproto\.repo\.listRecords\?/, (route) => (failing ? route.abort() : route.fallback()));
  await namedButton(page, 'Remove guild').click();
  const question = page.locator('.guild-remove');
  await expect(question).toContainText('Couldn’t load.');
  await expect(namedButton(question, 'Remove guild')).toHaveCount(0);
  failing = false;
  await namedButton(question, 'Try again').click();
  await expect(question.locator('p').first()).toHaveText('This also removes its theory of change: How Lantern Guild began');
  expect(account.writes).toEqual([]);
});

test('a sign-in without the theory approval is asked for it before a guild with theories is removed', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true, scope: `atproto repo:org.itfti.profile repo:${projectCollection} repo:${groupCollection} repo:${supportsCollection}` });
  const { cid } = account.store(groupCollection, 'self', guildRecord);
  account.store(theoryCollection, guildTheoryKeys[0], guildTheoryRecord(account, cid, { title: 'How Lantern Guild began' }));
  await page.goto('/projects/guild');
  await namedButton(page, 'Remove guild').click();
  await expect(page.getByText('This needs a new approval.', { exact: true })).toBeVisible();
  await expect(namedButton(page, 'Allow access')).toBeVisible();
  expect(account.writes).toEqual([]);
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

// A guild's theory of change (#178): imported from a draft, previewed as the
// guild page will show it, and written only after approval.
const guildUri = `at://${owner}/${groupCollection}/self`;
const guildTheory = { ...mapleDraft.theoryOfChange, title: 'How Lantern Guild keeps open methods going' };
const guildDraft = { format: mapleDraft.format, guildUri, theoryOfChange: guildTheory };
const importForm = (page) => page.locator('.project-draft-import');
const keptDraft = (page) => page.evaluate((name) => localStorage.getItem(name), `itfti.guildTheoryDraft.${owner}`);

async function importDraft(page, draft, label = 'Guild draft JSON') {
  const form = importForm(page);
  const field = form.getByLabel(label, { exact: true });
  // The section opens itself while no draft waits. Wait for the page to be
  // drawn before deciding: clicking a section that is already open closes it.
  const toggle = form.getByText('Import a draft from ItF', { exact: true });
  await expect(toggle).toBeVisible();
  if (!await field.isVisible()) await toggle.click();
  await field.fill(JSON.stringify(draft));
  await namedButton(form, 'Import draft').click();
}

test('the guild holder imports a guild theory draft, previews it as the guild page will show it, and publishes it only after approval', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true, withTheories: true });
  const { cid: groupCid } = account.store(groupCollection, 'self', guildRecord);
  await page.goto('/projects/edit');
  await namedLink(guildSection(page), 'Add a theory of change').click();
  await expect(page).toHaveURL('/projects/guild/theory');
  await expect(h1(page, 'Theory of change')).toBeVisible();
  await expect(page.getByText('No stated theory of change has been published.', { exact: true })).toBeVisible();
  // The project page's theories aren't the guild's.
  await expect(page.locator('.project-versions')).toHaveCount(0);
  // The guide names the guild and its record, as the project editor's names the project.
  const guide = page.locator('.theory-guide');
  await expect(guide.getByRole('heading', { level: 2, name: 'Add a theory of change' })).toBeVisible();
  await expect(guide.getByText('Write it with ItF, then import it here.', { exact: true })).toBeVisible();
  await expect(guide.locator('.theory-guide-ask')).toHaveText(
    `Prepare an app.itfti.org draft with our stated theory of change for our guild Lantern Guild, guildUri ${guildUri}.`);
  await expect(importForm(page).getByText('Write it with ItF, then import it here.', { exact: true })).toHaveCount(0);
  await expect(importForm(page).getByLabel('Choose a guild draft', { exact: true })).toBeAttached();
  await expect(importForm(page).getByLabel('Project draft JSON', { exact: true })).toHaveCount(0);

  // Only a draft for this account's guild comes in.
  await importDraft(page, { format: mapleDraft.format, theoryOfChange: guildTheory });
  await expect(importForm(page).getByRole('alert')).toHaveText('Couldn’t import. This draft is for a project page. Import a draft with guildUri for your guild.');
  await importDraft(page, { ...guildDraft, guildUri: `at://${reader}/${groupCollection}/self` });
  await expect(importForm(page).getByRole('alert')).toHaveText('Couldn’t import. The draft must point to the guild in your signed-in account.');
  await importDraft(page, { ...guildDraft, theoryOfChange: { ...guildTheory, view: 'inferred' } });
  await expect(importForm(page).getByRole('alert')).toContainText('A guild page shows only the guild’s own theory of change.');

  await importDraft(page, guildDraft);
  await expect(page.locator('.project-import-result')).toContainText('Draft imported. Each part is kept on this device until you publish or discard it.');
  const waiting = page.locator('.theory-waiting');
  await expect(waiting).toContainText(`Waiting: ${guildTheory.title}, from your draft`);
  // Kept on this device until it is published or discarded.
  expect(JSON.parse(await keptDraft(page))).toEqual(guildTheory);
  await page.reload();
  await expect(page.locator('.theory-waiting')).toContainText(guildTheory.title);
  await namedButton(page.locator('.theory-waiting'), 'Review and publish').click();

  await expect(h1(page, 'Preview your theory of change')).toBeVisible();
  const preview = page.locator('.guild-preview');
  await expect(preview.getByRole('heading', { level: 2, name: 'Lantern Guild' })).toBeVisible();
  await expect(preview.getByRole('heading', { level: 2, name: 'Theory of change' })).toBeVisible();
  await expect(preview.getByRole('heading', { level: 3, name: guildTheory.title })).toBeVisible();
  await expect(preview.getByRole('region', { name: 'Theory of change diagram' })).toBeVisible();
  await expect(preview.locator('.toc-guide p').first()).toHaveText(/^It runs from what the guild does to the change it hopes for\. Tap a box to read it in full\./);
  await approveAndPublish(page, 'Publish theory of change', account);
  await expect(page.getByText('Published to your account.', { exact: true })).toBeVisible();
  expect(account.writes).toHaveLength(1);
  const { action, body } = account.writes[0];
  expect(action).toBe('createRecord');
  expect(body.collection).toBe(theoryCollection);
  expect(body.rkey).toMatch(tid);
  // The record is the draft's theory, pointed at the current guild record, and nothing else.
  expect(body.record).toEqual({
    ...guildTheory, $type: theoryCollection, project: { uri: guildUri, cid: groupCid }, createdAt: expect.any(String),
  });
  expect(Number.isNaN(Date.parse(body.record.createdAt))).toBe(false);
  expect(await keptDraft(page)).toBeNull();
  await expect(page.locator('.project-versions').getByRole('link', { name: guildTheory.title }))
    .toHaveAttribute('href', `/guild/maple-desk.example/toc/${body.rkey}`);
  await expect(page.locator('.theory-waiting')).toHaveCount(0);

  // The guild page shows it; the project page's own theory is unaffected.
  await namedLink(page.locator('.editor-status'), 'View guild page').click();
  await expect(page.locator('section.work-section').filter({ has: page.getByRole('heading', { level: 2, name: 'Theory of change', exact: true }) })
    .getByRole('heading', { level: 3, name: guildTheory.title })).toBeVisible();
  await page.goto(handleProjectUrl);
  const projectTheory = page.locator('section.work-section').filter({ has: page.getByRole('heading', { level: 2, name: 'Theory of change', exact: true }) });
  await expect(projectTheory.getByRole('heading', { level: 3, name: 'How Maple Desk helps residents' })).toBeVisible();
  await expect(projectTheory.locator('.toc-guide p').first()).toHaveText(/^It runs from what the project does to the change it hopes for\./);
  await expect(page.locator('main')).not.toContainText(guildTheory.title);

  // The holder removes the version, asked in place, swapping on its CID.
  await page.goto('/projects/guild/theory');
  const versions = page.locator('.project-versions');
  await namedButton(versions, 'Remove version').click();
  await expect(versions.getByText('Delete this version from your account?', { exact: true })).toBeVisible();
  await namedButton(versions, 'Keep this version').click();
  await expect(namedButton(versions, 'Remove version')).toBeFocused();
  await namedButton(versions, 'Remove version').click();
  await namedButton(versions, 'Delete this version').click();
  await expect(page.getByText('Theory version deleted.', { exact: true })).toBeVisible();
  expect(account.writes.slice(1).map(({ action: kind, body: sent }) => [kind, sent.collection, sent.rkey])).toEqual([['deleteRecord', theoryCollection, body.rkey]]);
  expect(account.writes[1].body.swapRecord).toEqual(expect.any(String));
  await expect(page.getByText('No stated theory of change has been published.', { exact: true })).toBeVisible();

  // A discarded draft is gone from this device too, and nothing is written for it.
  await importDraft(page, guildDraft);
  await expect(page.locator('.theory-waiting')).toContainText(guildTheory.title);
  expect(JSON.parse(await keptDraft(page))).toEqual(guildTheory);
  await namedButton(page.locator('.theory-waiting'), 'Discard').click();
  await expect(page.getByText('Theory of change draft discarded.', { exact: true })).toBeVisible();
  await expect(page.locator('.theory-waiting')).toHaveCount(0);
  expect(await keptDraft(page)).toBeNull();
  expect(account.writes).toHaveLength(2);
});

test('a guild draft whose handle can’t be looked up says so, not that it is another account’s', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  account.store(groupCollection, 'self', guildRecord);
  await page.goto('/projects/guild/theory');
  await expect(importForm(page).getByLabel('Guild draft JSON', { exact: true })).toBeVisible();
  const byHandle = (handle) => ({ ...guildDraft, guildUri: `at://${handle}/${groupCollection}/self` });
  // The network is down for the handle lookup.
  let down = true;
  await page.route(/\/xrpc\/com\.atproto\.identity\.resolveHandle\?/, (route) => (down ? route.abort() : route.fallback()));
  await importDraft(page, byHandle('maple-desk.example'));
  await expect(importForm(page).getByRole('alert')).toHaveText('Couldn’t import. Couldn’t check the guild address in this draft. Try again.');
  await expect(page.locator('.theory-waiting')).toHaveCount(0);
  down = false;
  // A handle no account has, or another account's, is still the wrong guild.
  await importDraft(page, byHandle('nobody.example'));
  await expect(importForm(page).getByRole('alert')).toHaveText('Couldn’t import. The draft must point to the guild in your signed-in account.');
  await importDraft(page, byHandle('reader.example'));
  await expect(importForm(page).getByRole('alert')).toHaveText('Couldn’t import. The draft must point to the guild in your signed-in account.');
  await importDraft(page, byHandle('maple-desk.example'));
  await expect(page.locator('.theory-waiting')).toContainText(guildTheory.title);
  expect(account.writes).toEqual([]);
});

test('a guild theory whose guild changed since it was loaded asks for a reload and writes nothing', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  account.store(groupCollection, 'self', guildRecord);
  await page.goto('/projects/guild/theory');
  await importDraft(page, guildDraft);
  await namedButton(page.locator('.theory-waiting'), 'Review and publish').click();
  // Edited elsewhere after the page loaded.
  account.store(groupCollection, 'self', { ...guildRecord, summary: 'Edited elsewhere.', updatedAt: '2026-12-18T10:00:00.000Z' });
  await page.getByRole('checkbox', { name: 'I approve this content for anyone to read.', exact: true }).check();
  await namedButton(page, 'Publish theory of change').click();
  await expect(page.getByText('This record changed elsewhere. Reload it before making another change.', { exact: true })).toBeVisible();
  expect(account.writes).toEqual([]);
  await namedButton(page, 'Try again').click();
  // The draft is still waiting.
  await expect(page.locator('.theory-waiting')).toContainText(guildTheory.title);
});

test('a sign-in from before guilds is asked for a new approval on the guild theory page', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true, scope: noGuildScope });
  account.store(groupCollection, 'self', guildRecord);
  await page.goto('/projects/guild/theory');
  await expect(page.getByText('This needs a new approval.', { exact: true })).toBeVisible();
  await expect(namedButton(page, 'Allow access')).toBeVisible();
  expect(account.writes).toEqual([]);
});

test('the project editor sends a guild theory draft to Your guild', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  account.store(groupCollection, 'self', guildRecord);
  await page.goto(editorProjectUrl);
  await importDraft(page, guildDraft, 'Project draft JSON');
  await expect(importForm(page).getByRole('alert')).toHaveText('Couldn’t import. This draft is for a guild’s theory of change. Import it under “Your guild” on Your projects.');
  expect(account.writes).toEqual([]);
});

test('the guild theory page fits a 390px screen', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  account.store(groupCollection, 'self', guildRecord);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/projects/guild/theory');
  await importDraft(page, guildDraft);
  await namedButton(page.locator('.theory-waiting'), 'Review and publish').click();
  await expect(page.locator('.guild-preview').getByRole('region', { name: 'Theory of change diagram' })).toBeVisible();
  const sizes = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(sizes.scrollWidth, JSON.stringify(sizes)).toBeLessThanOrEqual(sizes.width);
});
