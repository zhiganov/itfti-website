import { expect, test as base } from '@playwright/test';
import mapleDesk from '../fixtures/maple-desk.json' with { type: 'json' };
import {
  fundingCollection, inferredTheoryKey, owner, projectCollection, projectKey, recentKey, theoryCollection,
} from '../fixtures/project-requests.js';
import { editorProjectUrl, mockProjectEditorRequests, reader } from '../fixtures/project-editor-requests.js';

// Handing a page over: the holder offers it, the offered account starts its
// own page from it, then the holder marks the old page moved. All accounts and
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

const oldUri = `at://${owner}/${projectCollection}/${projectKey}`;
const newKey = '3mwcj3b6uak4a';
const newUri = `at://${reader}/${projectCollection}/${newKey}`;
const startUrl = `/projects/edit/new?from=${encodeURIComponent(oldUri)}`;
const holderName = 'Fictional Neighbours Network';
const namedButton = (page, name) => page.getByRole('button', { name, exact: true });
const handover = (page) => page.locator('#handover');
const grant = {
  $type: fundingCollection, project: oldUri, funder: { name: 'Riverside Trust', website: 'https://riverside-trust.example' },
  outcome: 'awarded', year: 2025, createdAt: '2026-12-01T10:00:00Z',
};

function offerTo(account, did, extra = {}) {
  const old = account.getRecord(projectCollection, projectKey);
  return account.store(projectCollection, projectKey, { ...old.value, offeredTo: did, ...extra });
}

async function approveAndPublish(page, name) {
  await page.getByRole('checkbox', { name: 'I approve this content for anyone to read.', exact: true }).check();
  await namedButton(page, name).click();
}

test('the holder offers a page to another account, then withdraws the offer', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  const before = account.getRecord(projectCollection, projectKey);
  await page.goto(editorProjectUrl);
  await expect(handover(page).getByRole('heading', { name: 'Hand this page over' })).toBeVisible();

  await handover(page).getByLabel('Their handle or DID', { exact: true }).fill('@maple-desk.example');
  await namedButton(handover(page), 'Find account').click();
  await expect(page.getByText('That’s your own account. Enter the account you want to give this page to.')).toBeVisible();

  await handover(page).getByLabel('Their handle or DID', { exact: true }).fill('reader.example');
  await namedButton(handover(page), 'Find account').click();
  await expect(page.locator('#handover-confirm')).toHaveText('Offer this page to @reader.example?');
  await expect(page.locator('#handover-confirm')).toBeFocused();
  expect(account.writes).toEqual([]);
  await namedButton(handover(page), 'Offer this page').click();

  await expect(handover(page)).toContainText('Offered to @reader.example.');
  await expect(handover(page)).toContainText('Waiting for @reader.example to start their page from this one.');
  expect(account.writes).toHaveLength(1);
  expect(account.writes[0]).toMatchObject({ action: 'putRecord', body: { swapRecord: before.cid, record: { offeredTo: reader } } });
  expect(account.writes[0].body.record.name).toBe(before.value.name);

  await namedButton(handover(page), 'Check again').click();
  await expect(page.getByText('@reader.example hasn’t started their page yet.', { exact: true })).toBeVisible();

  await namedButton(handover(page), 'Withdraw the offer').click();
  await expect(page.getByText('Offer withdrawn.', { exact: true })).toBeVisible();
  await expect(handover(page).getByLabel('Their handle or DID', { exact: true })).toBeVisible();
  expect(account.writes).toHaveLength(2);
  expect(account.writes[1].body.record).not.toHaveProperty('offeredTo');
  // The withdrawal swaps against the record the offer wrote, not the original.
  expect(account.writes[1].body.swapRecord).not.toBe(before.cid);
});

test('the offered account sees the offer on the public page, and nobody else does', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true, signedInAs: reader });
  offerTo(account, reader);
  const publicUrl = `/project/${encodeURIComponent(owner)}/${projectKey}`;
  await page.goto(publicUrl);
  await expect(page.getByRole('heading', { level: 1, name: mapleDesk.project.name })).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Offered to you' })).toHaveCount(0);

  await page.evaluate((did) => localStorage.setItem('itfti.signedInDid', did), reader);
  await page.reload();
  const prompt = page.getByRole('complementary', { name: 'Offered to you' });
  await expect(prompt).toContainText('@maple-desk.example offered this page to your account.');
  await expect(prompt.getByRole('link', { name: 'Start your page from this one' })).toHaveAttribute('href', startUrl);
});

test('the offered account starts its own page, adopting the theory and bringing funding across', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true, withTheories: true, signedInAs: reader });
  offerTo(account, reader);
  account.store(fundingCollection, '3mwcj3b6uak5a', grant);
  await page.goto(startUrl);

  const panel = page.getByRole('region', { name: `Starting from ${mapleDesk.project.name}` });
  await expect(panel).toBeFocused();
  await expect(panel).toContainText(`${holderName} offered you this page.`);
  await expect(panel).toContainText('One funding entry comes across as a draft.');
  await expect(page.getByLabel('Project name', { exact: true })).toHaveValue(mapleDesk.project.name);
  await expect(page.getByRole('checkbox', { name: "I don't run this project" })).not.toBeChecked();
  await expect(panel.getByRole('radio', { name: /Publish it as our theory of change/ })).toBeChecked();
  // A stated theory can't become someone else's outside reading.
  await expect(panel.getByRole('radio', { name: /outside reading/ })).toHaveCount(0);

  await namedButton(page, 'Review before publishing').click();
  await expect(page.getByText(`It starts from ${mapleDesk.project.name} by ${holderName}. After you publish, they mark that page moved.`)).toBeVisible();
  await expect(page.getByRole('heading', { name: mapleDesk.theory.title, exact: true })).toBeVisible();
  await approveAndPublish(page, 'Publish project');

  await expect(page.getByText(`Published to your account. ${holderName} can now mark the old page moved.`)).toBeVisible();
  await expect(page.locator('.origin-note')).toContainText(`Waiting for ${holderName} to mark ${mapleDesk.project.name} moved.`);
  const [projectWrite, theoryWrite] = account.writes;
  expect(projectWrite).toMatchObject({ action: 'createRecord', body: { repo: reader, collection: projectCollection } });
  expect(projectWrite.body.record).toMatchObject({ name: mapleDesk.project.name, movedFrom: oldUri });
  expect(projectWrite.body.record).not.toHaveProperty('unclaimed');
  expect(projectWrite.body.record).not.toHaveProperty('offeredTo');
  expect(theoryWrite).toMatchObject({ action: 'createRecord', body: { repo: reader, collection: theoryCollection, record: { view: 'stated', title: mapleDesk.theory.title } } });
  expect(theoryWrite.body.record.project.uri).toBe(`at://${reader}/${projectCollection}/${projectWrite.body.rkey}`);
  expect(account.writes).toHaveLength(2);
  await expect(page.locator('section.funding-editor')).toContainText('Riverside Trust');
});

test('an outside reading can stay a reading by the holder', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true, withTheories: true, signedInAs: reader });
  // An unclaimed page whose current theory is the holder's outside reading.
  offerTo(account, reader, { unclaimed: true });
  await page.goto(startUrl);
  const panel = page.locator('#offered');
  await expect(panel).toContainText(`${holderName} wrote it as an outside reading.`);
  await expect(panel.getByRole('radio', { name: `Keep it as an outside reading by ${holderName}` })).toBeChecked();
  await namedButton(page, 'Review before publishing').click();
  await approveAndPublish(page, 'Publish project');
  await expect(page.locator('.origin-note')).toBeVisible();
  expect(account.writes).toHaveLength(1);
  // The old page's own readings come across too, then the holder's reading.
  expect(account.writes[0].body.record.readings).toEqual([...mapleDesk.project.readings, {
    uri: `at://${owner}/${theoryCollection}/${inferredTheoryKey}`, cid: account.getRecord(theoryCollection, inferredTheoryKey).cid,
  }]);
});

test('leaving the theory out writes only the project, with the old page’s readings', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true, withTheories: true, signedInAs: reader });
  offerTo(account, reader);
  await page.goto(startUrl);
  await page.locator('#offered').getByRole('radio', { name: /Leave it out/ }).check();
  await namedButton(page, 'Review before publishing').click();
  await approveAndPublish(page, 'Publish project');
  await expect(page.locator('.origin-note')).toBeVisible();
  expect(account.writes.map(({ body }) => body.collection)).toEqual([projectCollection]);
  expect(account.writes[0].body.record.readings).toEqual(mapleDesk.project.readings);
});

test('a page not offered to the account can’t be started from, and a withdrawn offer stops the publish', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true, signedInAs: reader });
  await page.goto(startUrl);
  await expect(page.getByText('This page isn’t offered to your account. Ask the account that holds it to offer it to you.')).toBeVisible();
  await expect(page.getByLabel('Project name', { exact: true })).toHaveCount(0);

  offerTo(account, reader);
  await page.goto(startUrl);
  await expect(page.getByLabel('Project name', { exact: true })).toHaveValue(mapleDesk.project.name);
  const { offeredTo, ...withdrawn } = account.getRecord(projectCollection, projectKey).value;
  account.store(projectCollection, projectKey, withdrawn);
  await namedButton(page, 'Review before publishing').click();
  await expect(page.getByText(`${holderName} has withdrawn the offer, or the page has moved. Nothing was published.`)).toBeVisible();
  expect(account.writes).toEqual([]);
});

test('the holder marks the page moved, and the new page then says where it started', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true, withTheories: true });
  offerTo(account, reader);
  const reading = account.getRecord(theoryCollection, inferredTheoryKey);
  account.store(projectCollection, newKey, {
    $type: projectCollection, name: 'Maple Desk (own account)', movedFrom: oldUri, createdAt: '2026-12-05T10:00:00Z',
    readings: [{ uri: reading.uri, cid: reading.cid }],
  }, reader);

  // Before the move, the new page doesn't claim the old one or show its readings.
  const newPublic = `/project/${encodeURIComponent(reader)}/${newKey}`;
  await page.goto(newPublic);
  await expect(page.getByRole('heading', { name: 'About this record' })).toBeVisible();
  await expect(page.locator('.record-origin')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Readings' })).toHaveCount(0);

  await page.goto(editorProjectUrl);
  await expect(handover(page)).toContainText('@reader.example started their page: Maple Desk (own account).');
  await namedButton(handover(page), 'Mark this page moved…').click();
  await expect(handover(page)).toContainText('This page will then only lead to theirs.');
  expect(account.writes).toEqual([]);
  await namedButton(handover(page), 'Mark this page moved').click();

  await expect(page.getByRole('heading', { level: 1, name: 'Page moved' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Maple Desk (own account)' })).toHaveAttribute('href', newPublic);
  expect(account.writes).toHaveLength(1);
  expect(account.writes[0].body.record).toMatchObject({ movedTo: newUri });
  expect(account.writes[0].body.record).not.toHaveProperty('offeredTo');

  await page.goto(`/project/${encodeURIComponent(owner)}/${projectKey}`);
  await expect(page.getByRole('heading', { level: 1, name: 'This project moved' })).toBeVisible();
  await page.goto(newPublic);
  await expect(page.locator('.record-origin')).toHaveText('Started from an earlier page by @maple-desk.example, which now leads here.');
  await expect(page.getByRole('heading', { name: 'Readings' })).toBeVisible();
  await expect(page.getByText('A reading by @maple-desk.example')).toBeVisible();
});

test('the holder isn’t offered a page that doesn’t start from theirs', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  offerTo(account, reader);
  account.store(projectCollection, newKey, {
    $type: projectCollection, name: 'Unrelated page', movedFrom: `at://${owner}/${projectCollection}/3mwcj3b6uak2g`, createdAt: '2026-12-05T10:00:00Z',
  }, reader);
  await page.goto(editorProjectUrl);
  await expect(handover(page)).toContainText('Waiting for @reader.example to start their page from this one.');
  await expect(namedButton(handover(page), 'Mark this page moved…')).toHaveCount(0);
});
