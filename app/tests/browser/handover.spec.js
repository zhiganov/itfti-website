import { expect, test as base } from '@playwright/test';
import mapleDesk from '../fixtures/maple-desk.json' with { type: 'json' };
import {
  fundingCollection, inferredTheoryKey, owner, projectCollection, projectKey, recentKey, theoryCollection,
} from '../fixtures/project-requests.js';
import mapleFlywheel from '../fixtures/maple-desk-flywheel.json' with { type: 'json' };
import { contributor, editorProjectUrl, flywheelKey, mockProjectEditorRequests, reader } from '../fixtures/project-editor-requests.js';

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

// The editor's tabs. A tab's name can carry a mark, such as "Theory of change · 1 draft".
const tab = (page, name) => page.getByRole('tab', { name: new RegExp(`^${name}`) });

async function openTab(page, name) {
  await tab(page, name).click();
  await expect(tab(page, name)).toHaveAttribute('aria-selected', 'true');
}

// The theory of change comes across on its own approval, once the page exists.
async function reviewWaitingTheory(page, title) {
  await openTab(page, 'Theory of change');
  const waiting = page.locator('#theory-waiting');
  await expect(waiting).toContainText(`Waiting: ${title}, from your draft`);
  await namedButton(waiting, 'Review and publish').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Preview your theory of change' })).toBeVisible();
}

async function approveAndPublish(page, name) {
  await page.getByRole('checkbox', { name: 'I approve this content for anyone to read.', exact: true }).check();
  await namedButton(page, name).click();
}

test('the holder offers a page to another account, then withdraws the offer', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  const before = account.getRecord(projectCollection, projectKey);
  await page.goto(editorProjectUrl);
  await openTab(page, 'Handover and removal');
  await expect(handover(page).getByRole('heading', { name: 'Hand this page over' })).toBeVisible();

  await handover(page).getByLabel('Their Bluesky account', { exact: true }).fill('@maple-desk.example');
  await namedButton(handover(page), 'Find account').click();
  await expect(handover(page).getByRole('combobox', { name: 'Their Bluesky account', exact: true })).toBeFocused();
  await expect(page.locator('#handover-account-error')).toHaveText('That’s your own account. Enter the account you want to give this page to.');
  await expect(handover(page).getByRole('combobox', { name: 'Their Bluesky account', exact: true })).toHaveAttribute('aria-invalid', 'true');

  // Choosing a suggestion finds the account straight away.
  const accountInput = handover(page).getByRole('combobox', { name: 'Their Bluesky account', exact: true });
  await accountInput.fill('read');
  await expect(handover(page).getByRole('option')).toHaveCount(1);
  await expect(handover(page).getByRole('option')).toContainText('@reader.example');
  await accountInput.press('ArrowDown');
  await accountInput.press('Enter');
  // The question repeats the suggestion: its photo (here the initial) and name.
  await expect(page.locator('#handover-confirm')).toHaveText('Offer this page to R@reader.example?');
  await expect(page.locator('#handover-confirm .account-avatar-initial')).toHaveText('R');
  await expect(page.locator('#handover-confirm')).toBeFocused();
  await expect(handover(page).getByRole('link', { name: 'View profile (opens in a new tab)' })).toHaveAttribute('href', 'https://bsky.app/profile/reader.example');
  // Controls the lookup disabled are usable again, including the reused Funding ones.
  await openTab(page, 'Funding');
  await expect(page.getByRole('button', { name: 'Add funding', exact: true })).toBeEnabled();
  // Switching tabs keeps the confirmation waiting.
  await openTab(page, 'Handover and removal');
  await expect(page.locator('#handover-confirm')).toHaveText('Offer this page to R@reader.example?');
  expect(account.writes).toEqual([]);
  await namedButton(handover(page), 'Offer this page').click();

  await expect(handover(page)).toContainText('Offered to @reader.example. They haven’t started their page yet.');
  await expect(handover(page).getByLabel('Link to send them')).toHaveValue(new RegExp(`/projects/edit/new\\?from=${encodeURIComponent(oldUri).replace(/[.%]/g, '\\$&')}$`));
  // The page redraws in the same tab.
  await expect(tab(page, 'Handover and removal')).toHaveAttribute('aria-selected', 'true');
  expect(account.writes).toHaveLength(1);
  expect(account.writes[0]).toMatchObject({ action: 'putRecord', body: { swapRecord: before.cid, record: { offeredTo: reader } } });
  expect(account.writes[0].body.record.name).toBe(before.value.name);

  await namedButton(handover(page), 'Check again').click();
  await expect(page.getByText('@reader.example hasn’t started their page yet.', { exact: true })).toBeVisible();

  await namedButton(handover(page), 'Withdraw offer').click();
  await expect(page.getByText('Offer withdrawn.', { exact: true })).toBeVisible();
  await expect(handover(page).getByLabel('Their Bluesky account', { exact: true })).toBeVisible();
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
  await expect(prompt).toContainText(`${holderName} offered you this page.`);
  await expect(prompt).toContainText(`Don’t want it? Tell ${holderName}.`);
  await expect(prompt.getByRole('link', { name: 'Start your page from it' })).toHaveAttribute('href', startUrl);
});

test('the offered account starts its own page, then adopts the theory from its tab and brings funding across', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true, withTheories: true, signedInAs: reader });
  offerTo(account, reader);
  account.store(fundingCollection, '3mwcj3b6uak5a', grant);
  await page.goto(startUrl);

  const panel = page.getByRole('region', { name: `Starting from ${mapleDesk.project.name}` });
  await expect(panel).toBeFocused();
  await expect(panel).toContainText('1 funding draft: review it under Funding after publishing.');
  await expect(panel.getByRole('link', { name: 'Read it (opens in a new tab)' })).toHaveAttribute('href', `/project/maple-desk.example/${projectKey}/toc/${recentKey}`);
  await expect(page.getByLabel('Project name', { exact: true })).toHaveValue(mapleDesk.project.name);
  // The old page was the project's own, so the new one is too, unless ticked.
  await expect(page.getByRole('checkbox', { name: "I don't run this project" })).not.toBeChecked();
  await expect(page.getByText('Tick if you don’t run it either.', { exact: false })).toBeVisible();
  await expect(panel.getByRole('radio', { name: /Publish it as your project’s theory of change/ })).toBeChecked();
  // A stated theory can't become someone else's outside reading.
  await expect(panel.getByRole('radio', { name: /Keep it as/ })).toHaveCount(0);
  await expect(panel).toContainText('Also copied (1)');
  await expect(panel).toContainText(`${holderName} (@maple-desk.example) offered you this page.`);
  await expect(panel).toContainText('External Maple reading, by @reader.example');

  // The adopted theory waits in its tab until the page exists.
  await expect(tab(page, 'Theory of change')).toHaveAccessibleName('Theory of change · 1 draft');
  await namedButton(page, 'Review before publishing').click();
  await expect(page.getByText(`It starts from ${mapleDesk.project.name} by ${holderName}. After you publish, they mark that page moved.`)).toBeVisible();
  await expect(page.getByRole('heading', { name: mapleDesk.theory.title, exact: true })).toHaveCount(0);
  await approveAndPublish(page, 'Publish project');

  await expect(page.getByText(`Published to your account. ${holderName} can now mark the old page moved. Review the funding draft under Funding.`)).toBeVisible();
  await expect(page.locator('.origin-note')).toContainText(`${holderName} still needs to mark ${mapleDesk.project.name} moved.`);
  expect(account.writes).toHaveLength(1);
  await reviewWaitingTheory(page, mapleDesk.theory.title);
  await expect(page.getByRole('heading', { name: mapleDesk.theory.title, exact: true })).toBeVisible();
  expect(account.writes).toHaveLength(1);
  await approveAndPublish(page, 'Publish theory of change');
  await expect(page.getByText('Published to your account.', { exact: true })).toBeVisible();
  const [projectWrite, theoryWrite] = account.writes;
  expect(projectWrite).toMatchObject({ action: 'createRecord', body: { repo: reader, collection: projectCollection } });
  expect(projectWrite.body.record).toMatchObject({ name: mapleDesk.project.name, movedFrom: oldUri });
  expect(projectWrite.body.record).not.toHaveProperty('unclaimed');
  expect(projectWrite.body.record).not.toHaveProperty('offeredTo');
  expect(theoryWrite).toMatchObject({ action: 'createRecord', body: { repo: reader, collection: theoryCollection, record: { view: 'stated', title: mapleDesk.theory.title } } });
  expect(theoryWrite.body.record.project.uri).toBe(`at://${reader}/${projectCollection}/${projectWrite.body.rkey}`);
  expect(account.writes).toHaveLength(2);
  await openTab(page, 'Funding · 1 draft');
  await expect(page.locator('section.funding-editor')).toContainText('Riverside Trust');
});

test('an outside reading can stay a reading by the holder when the project takes over', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true, withTheories: true, signedInAs: reader });
  // An unclaimed page whose current theory is the holder's outside reading.
  offerTo(account, reader, { unclaimed: true });
  await page.goto(startUrl);
  const panel = page.locator('#offered');
  await expect(panel).toContainText(`${holderName} wrote it from outside the project, as their view of how it works.`);
  // A hand-over usually goes to the account that runs the project, so the box
  // starts unticked even though the offered page was unclaimed (ItF#217).
  await expect(page.getByRole('checkbox', { name: "I don't run this project" })).not.toBeChecked();
  await expect(panel.getByRole('radio', { name: `Keep it as ${holderName}’s reconstruction` })).toBeChecked();
  await namedButton(page, 'Review before publishing').click();
  await approveAndPublish(page, 'Publish project');
  await expect(page.locator('.origin-note')).toBeVisible();
  expect(account.writes).toHaveLength(1);
  // The new page is the project's own: no unclaimed flag carried over (ItF#217).
  expect(account.writes[0].body.record).not.toHaveProperty('unclaimed');
  // The old page's own readings come across too, then the holder's reading.
  expect(account.writes[0].body.record.readings).toEqual([...mapleDesk.project.readings, {
    uri: `at://${owner}/${theoryCollection}/${inferredTheoryKey}`, cid: account.getRecord(theoryCollection, inferredTheoryKey).cid,
  }]);
});

test('a page can move between two accounts that don’t run the project, and stays unclaimed', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true, withTheories: true, signedInAs: reader });
  offerTo(account, reader, { unclaimed: true });
  await page.goto(startUrl);
  const panel = page.locator('#offered');
  // The box starts unticked (ItF#217); an account that doesn't run the project ticks it.
  await page.getByRole('checkbox', { name: "I don't run this project" }).check();
  await expect(page.getByRole('checkbox', { name: "I don't run this project" })).toBeFocused();
  await expect(panel.getByRole('radio', { name: /Publish it as your reconstruction/ })).toBeChecked();
  await expect(panel.getByRole('radio', { name: /Keep it as/ })).toHaveCount(0);
  await namedButton(page, 'Review before publishing').click();
  await approveAndPublish(page, 'Publish project');
  await expect(page.locator('.origin-note')).toBeVisible();
  expect(account.writes).toHaveLength(1);
  await reviewWaitingTheory(page, 'Inferred Maple theory');
  await expect(page.getByRole('heading', { name: /^Theory of change, reconstructed by / })).toBeVisible();
  await approveAndPublish(page, 'Publish theory of change');
  await expect(page.getByText('Published to your account.', { exact: true })).toBeVisible();
  expect(account.writes).toHaveLength(2);
  const [projectWrite, theoryWrite] = account.writes;
  expect(projectWrite.body.record).toMatchObject({ unclaimed: true, movedFrom: oldUri });
  expect(theoryWrite.body.record).toMatchObject({ view: 'inferred', title: 'Inferred Maple theory' });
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

// Fix E (itfti-server#103): a flywheel comes across by its own choice.
const flywheelGroup = (page) => page.getByRole('group', { name: `Flywheel: ${mapleFlywheel.title}` });
const theoryGroup = (page) => page.getByRole('group', { name: `Theory of change: ${mapleDesk.theory.title}` });

async function reviewWaitingFlywheel(page) {
  await openTab(page, 'Theory of change');
  const waiting = page.locator('#flywheel-waiting');
  await expect(waiting).toContainText(`Waiting: ${mapleFlywheel.title}, from your draft`);
  await namedButton(waiting, 'Review and publish').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Preview your flywheel' })).toBeVisible();
}

test('a page with a theory of change and a flywheel offers each, and adopting both publishes the project, then both', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true, withTheories: true, withFlywheel: true, signedInAs: reader });
  offerTo(account, reader);
  await page.goto(startUrl);

  const panel = page.locator('#offered');
  await expect(panel.locator('fieldset')).toHaveCount(2);
  await expect(theoryGroup(page).getByRole('radio', { name: /Publish it as your project’s theory of change/ })).toBeChecked();
  await expect(theoryGroup(page)).toContainText('You can add a theory of change later.');
  const wheel = flywheelGroup(page);
  await expect(wheel.getByRole('radio', { name: 'Publish it as your project’s flywheel Shows as the project’s own.', exact: true })).toBeChecked();
  await expect(wheel.getByRole('radio', { name: 'Leave it out You can add a flywheel later.', exact: true })).not.toBeChecked();
  await expect(wheel.getByRole('radio', { name: /Keep it as/ })).toHaveCount(0);
  await expect(wheel.getByRole('link', { name: 'Read it (opens in a new tab)' })).toHaveAttribute('href', `/project/maple-desk.example/${projectKey}/toc/${flywheelKey}`);
  await expect(theoryGroup(page).getByRole('link', { name: 'Read it (opens in a new tab)' })).toHaveAttribute('href', `/project/maple-desk.example/${projectKey}/toc/${recentKey}`);

  await expect(tab(page, 'Theory of change')).toHaveAccessibleName('Theory of change · 2 drafts');
  await namedButton(page, 'Review before publishing').click();
  await approveAndPublish(page, 'Publish project');
  await expect(page.locator('.origin-note')).toBeVisible();
  expect(account.writes).toHaveLength(1);
  await expect(tab(page, 'Theory of change')).toHaveAccessibleName('Theory of change · 2 drafts');
  await expect(page.getByRole('status').first()).toContainText('Waiting: your theory of change Waiting: your flywheel');
  const parts = page.locator('.import-parts');
  await expect(parts.getByRole('listitem')).toHaveText([/^Theory of change/, /^Flywheel/]);
  // Each Review opens its own waiting block.
  await parts.getByRole('button', { name: 'Review flywheel', exact: true }).click();
  await expect(page.locator('#flywheel-waiting')).toBeFocused();

  // Each has its own review and approval.
  await reviewWaitingTheory(page, mapleDesk.theory.title);
  await approveAndPublish(page, 'Publish theory of change');
  await expect(page.getByText('Published to your account.', { exact: true })).toBeVisible();
  expect(account.writes).toHaveLength(2);
  await expect(tab(page, 'Theory of change')).toHaveAccessibleName('Theory of change · 1 draft');
  await expect(page.locator('#theory-waiting')).toHaveCount(0);

  await reviewWaitingFlywheel(page);
  await expect(page.getByText('Flywheel', { exact: true }).first()).toBeVisible();
  await approveAndPublish(page, 'Publish flywheel');
  await expect(page.getByText('Published to your account.', { exact: true })).toBeVisible();
  await expect(tab(page, 'Theory of change')).toHaveAccessibleName('Theory of change');
  expect(account.writes.map(({ body }) => body.collection)).toEqual([projectCollection, theoryCollection, theoryCollection]);
  const [projectWrite, theoryWrite, flywheelWrite] = account.writes;
  const projectUri = `at://${reader}/${projectCollection}/${projectWrite.body.rkey}`;
  expect(theoryWrite.body.record).toMatchObject({ view: 'stated', title: mapleDesk.theory.title });
  expect(theoryWrite.body.record.focus ?? 'impact').not.toBe('flywheel');
  expect(flywheelWrite.body.record).toMatchObject({ view: 'stated', focus: 'flywheel', title: mapleFlywheel.title });
  expect(theoryWrite.body.record.project.uri).toBe(projectUri);
  expect(flywheelWrite.body.record.project.uri).toBe(projectUri);
  expect(flywheelWrite.body.rkey).not.toBe(theoryWrite.body.rkey);
});

test('a flywheel that fails to publish is retried on its own, and the theory of change is not written twice', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true, withTheories: true, withFlywheel: true, signedInAs: reader });
  offerTo(account, reader);
  await page.goto(startUrl);
  await namedButton(page, 'Review before publishing').click();
  await approveAndPublish(page, 'Publish project');
  await expect(page.locator('.origin-note')).toBeVisible();
  await reviewWaitingTheory(page, mapleDesk.theory.title);
  await approveAndPublish(page, 'Publish theory of change');
  await expect(page.getByText('Published to your account.', { exact: true })).toBeVisible();

  await reviewWaitingFlywheel(page);
  await expect(page.getByText('Flywheel', { exact: true }).first()).toBeVisible();
  // The flywheel's write is lost once.
  let dropped = 0;
  await page.route('**/xrpc/com.atproto.repo.createRecord', async (route) => {
    if (dropped++) return route.fallback();
    return route.abort();
  });
  await approveAndPublish(page, 'Publish flywheel');
  await expect(page.getByRole('heading', { level: 1, name: 'Finish publishing' })).toBeVisible();
  await expect(page.getByText(`Flywheel to publish: ${mapleFlywheel.title}`)).toBeVisible();
  expect(account.writes).toHaveLength(2);
  await expect(namedButton(page, 'Discard the pending flywheel')).toBeVisible();
  await namedButton(page, 'Retry flywheel only').click();
  await expect(page.getByText('Published to your account.', { exact: true })).toBeVisible();
  expect(account.writes.map(({ body }) => body.record.focus === 'flywheel')).toEqual([false, false, true]);
  await expect(tab(page, 'Theory of change')).toHaveAccessibleName('Theory of change');
});

test('leaving the flywheel out publishes the project and one theory', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true, withTheories: true, withFlywheel: true, signedInAs: reader });
  offerTo(account, reader);
  await page.goto(startUrl);
  await flywheelGroup(page).getByRole('radio', { name: /Leave it out/ }).check();
  await expect(theoryGroup(page).getByRole('radio', { name: /Publish it as your project’s theory of change/ })).toBeChecked();
  await expect(tab(page, 'Theory of change')).toHaveAccessibleName('Theory of change · 1 draft');
  await namedButton(page, 'Review before publishing').click();
  await approveAndPublish(page, 'Publish project');
  await expect(page.locator('.origin-note')).toBeVisible();
  await openTab(page, 'Theory of change');
  await expect(page.locator('#flywheel-waiting')).toHaveCount(0);
  await reviewWaitingTheory(page, mapleDesk.theory.title);
  await approveAndPublish(page, 'Publish theory of change');
  await expect(page.getByText('Published to your account.', { exact: true })).toBeVisible();
  await expect(tab(page, 'Theory of change')).toHaveAccessibleName('Theory of change');
  expect(account.writes.map(({ body }) => body.collection)).toEqual([projectCollection, theoryCollection]);
  expect(account.writes[1].body.record.focus).not.toBe('flywheel');
  expect(account.writes[0].body.record.readings).toEqual(mapleDesk.project.readings);
});

test('a page offered with only a flywheel shows only the flywheel choices', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true, withFlywheel: true, signedInAs: reader });
  offerTo(account, reader);
  await page.goto(startUrl);
  const panel = page.locator('#offered');
  await expect(panel.locator('fieldset')).toHaveCount(1);
  await expect(flywheelGroup(page)).toBeVisible();
  await expect(panel).not.toContainText('Theory of change:');
  await expect(panel).not.toContainText('theory of change later');
  await expect(flywheelGroup(page).getByRole('radio', { name: /Publish it as your project’s flywheel/ })).toBeChecked();
  // An account that doesn't run the project either can only reconstruct it.
  await page.getByRole('checkbox', { name: "I don't run this project" }).check();
  await expect(flywheelGroup(page).getByRole('radio', { name: 'Publish it as your reconstruction Shows as your reconstruction.', exact: true })).toBeChecked();
  await expect(flywheelGroup(page).getByRole('radio', { name: /flywheel$/ })).toHaveCount(0);
  await page.getByRole('checkbox', { name: "I don't run this project" }).uncheck();
  await namedButton(page, 'Review before publishing').click();
  await approveAndPublish(page, 'Publish project');
  await expect(page.locator('.origin-note')).toBeVisible();
  await expect(page.getByRole('status').first()).toContainText('Waiting: your flywheel');
  await expect(page.getByRole('status').first()).not.toContainText('theory of change');
  await reviewWaitingFlywheel(page);
  await approveAndPublish(page, 'Publish flywheel');
  await expect(page.getByText('Published to your account.', { exact: true })).toBeVisible();
  expect(account.writes.map(({ body }) => body.collection)).toEqual([projectCollection, theoryCollection]);
  expect(account.writes[1].body.record).toMatchObject({ view: 'stated', focus: 'flywheel', title: mapleFlywheel.title });
});

test('a reconstructed flywheel can stay the holder’s reading, beside their reconstructed theory', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true, withTheories: true, signedInAs: reader });
  const old = account.getRecord(projectCollection, projectKey);
  account.store(theoryCollection, flywheelKey, { ...mapleFlywheel, view: 'inferred', project: { ...mapleFlywheel.project, cid: old.cid } });
  offerTo(account, reader, { unclaimed: true });
  await page.goto(startUrl);
  const wheel = flywheelGroup(page);
  await expect(wheel).toContainText(`${holderName} wrote it from outside the project, as their view of how it works.`);
  await expect(wheel.getByRole('radio', { name: `Keep it as ${holderName}’s reconstruction Stays in ${holderName}’s account.`, exact: true })).toBeChecked();
  await expect(page.locator('#offered').getByRole('radio', { name: /Keep it as/ })).toHaveCount(2);
  await expect(tab(page, 'Theory of change')).toHaveAccessibleName('Theory of change');
  await namedButton(page, 'Review before publishing').click();
  await approveAndPublish(page, 'Publish project');
  await expect(page.locator('.origin-note')).toBeVisible();
  // Both stay in the holder's account; the new page lists them as readings.
  expect(account.writes).toHaveLength(1);
  expect(account.writes[0].body.record.readings).toEqual([...mapleDesk.project.readings,
    { uri: `at://${owner}/${theoryCollection}/${inferredTheoryKey}`, cid: account.getRecord(theoryCollection, inferredTheoryKey).cid },
    { uri: `at://${owner}/${theoryCollection}/${flywheelKey}`, cid: account.getRecord(theoryCollection, flywheelKey).cid },
  ]);
});

test('a page not offered to the account can’t be started from, and a withdrawn offer stops the publish', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true, signedInAs: reader });
  await page.goto(startUrl);
  await expect(page.getByRole('heading', { level: 1, name: 'Can’t start from this page' })).toBeVisible();
  await expect(page.getByText(`You’re signed in as @reader.example. ${holderName} hasn’t offered ${mapleDesk.project.name} to this account.`)).toBeVisible();
  await expect(page.getByRole('link', { name: `Back to ${mapleDesk.project.name}` })).toHaveAttribute('href', `/project/${encodeURIComponent(owner)}/${projectKey}`);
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
  await expect(page.getByRole('heading', { name: 'Reconstructed by others' })).toHaveCount(0);

  await page.goto(editorProjectUrl);
  await openTab(page, 'Handover and removal');
  await expect(handover(page)).toContainText('Offered to @reader.example. They started their page: Maple Desk (own account).');
  await namedButton(handover(page), 'Mark this page moved…').click();
  await expect(page.locator('#move-warning')).toBeFocused();
  await expect(page.locator('#move-warning')).toContainText('You can’t undo this.');
  // Two stated versions can go; the holder's inferred one is kept as their reading.
  const remove = handover(page).getByRole('checkbox', { name: 'Also remove from my account: 2 theory versions' });
  await expect(remove).not.toBeChecked();
  expect(account.writes).toEqual([]);
  await namedButton(handover(page), 'Mark this page moved').click();

  await expect(page.getByRole('heading', { level: 1, name: 'Page moved' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Maple Desk (own account)' })).toHaveAttribute('href', `/project/reader.example/${newKey}`);
  const left = page.locator('#left-behind');
  await expect(left.getByRole('heading', { name: 'Left in your account' })).toBeVisible();
  await expect(left.getByRole('listitem')).toHaveText([/Theory of change: How Maple Desk helps residents/, /Theory of change: Earlier Maple theory/]);
  await left.getByRole('button', { name: 'Remove Theory of change: Earlier Maple theory' }).click();
  await expect(page.getByText('Removed from your account.', { exact: true })).toBeVisible();
  await expect(left.getByRole('listitem')).toHaveCount(1);
  expect(account.writes).toHaveLength(2);
  expect(account.writes[0].body.record).toMatchObject({ movedTo: newUri });
  expect(account.writes[1]).toMatchObject({ action: 'deleteRecord', body: { collection: theoryCollection } });
  expect(account.writes[0].body.record).not.toHaveProperty('offeredTo');

  await page.goto(`/project/${encodeURIComponent(owner)}/${projectKey}`);
  await expect(page.getByRole('heading', { level: 1, name: 'This page moved' })).toBeVisible();
  await page.goto(newPublic);
  await expect(page.locator('.record-origin')).toHaveText(`Moved here from ${mapleDesk.project.name} (${holderName}).`);
  await expect(page.locator('.record-source > h2 + p + .record-origin')).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'Reconstructed by others' })).toBeVisible();
  await expect(page.getByText('Reconstructed by @maple-desk.example', { exact: true })).toBeVisible();
});

test('what stays behind counts a flywheel the new page adopted, and skips one it keeps as a reading', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true, withTheories: true, withFlywheel: true });
  offerTo(account, reader);
  const reading = account.getRecord(theoryCollection, inferredTheoryKey);
  const wheel = account.getRecord(theoryCollection, flywheelKey);
  const theirs = { $type: projectCollection, name: 'Maple Desk (own account)', movedFrom: oldUri, createdAt: '2026-12-05T10:00:00Z' };
  // Their page keeps both as the holder's reconstructions.
  account.store(projectCollection, newKey, { ...theirs, readings: [{ uri: reading.uri, cid: reading.cid }, { uri: wheel.uri, cid: wheel.cid }] }, reader);
  await page.goto(editorProjectUrl);
  await openTab(page, 'Handover and removal');
  await namedButton(handover(page), 'Mark this page moved…').click();
  await expect(handover(page).getByRole('checkbox', { name: 'Also remove from my account: 2 theory versions' })).toBeVisible();
  await namedButton(handover(page), 'Not yet').click();

  // Their page adopted the flywheel as its own, so the holder's copy stays behind.
  account.store(projectCollection, newKey, { ...theirs, readings: [{ uri: reading.uri, cid: reading.cid }] }, reader);
  await namedButton(handover(page), 'Mark this page moved…').click();
  await expect(handover(page).getByRole('checkbox', { name: 'Also remove from my account: 3 theory versions' })).toBeVisible();
  await namedButton(handover(page), 'Mark this page moved').click();
  const left = page.locator('#left-behind');
  await expect(left.getByRole('listitem')).toHaveCount(3);
  await left.getByRole('button', { name: `Remove Flywheel: ${mapleFlywheel.title}` }).click();
  await expect(page.getByText('Removed from your account.', { exact: true })).toBeVisible();
  await expect(left.getByRole('listitem')).toHaveCount(2);
  expect(account.writes[1]).toMatchObject({ action: 'deleteRecord', body: { collection: theoryCollection, rkey: flywheelKey } });
});

test('the holder isn’t offered a page that doesn’t start from theirs', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  offerTo(account, reader);
  account.store(projectCollection, newKey, {
    $type: projectCollection, name: 'Unrelated page', movedFrom: `at://${owner}/${projectCollection}/3mwcj3b6uak2g`, createdAt: '2026-12-05T10:00:00Z',
  }, reader);
  await page.goto(editorProjectUrl);
  await expect(handover(page)).toContainText('Offered to @reader.example. They haven’t started their page yet.');
  await expect(namedButton(handover(page), 'Mark this page moved…')).toHaveCount(0);
});

test('the holder can remove what stays behind, and finds the page under Moved', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true, withTheories: true });
  offerTo(account, reader);
  account.store(fundingCollection, '3mwcj3b6uak5a', grant);
  account.store(projectCollection, newKey, {
    $type: projectCollection, name: 'Maple Desk (own account)', movedFrom: oldUri, createdAt: '2026-12-05T10:00:00Z',
  }, reader);
  await page.goto(editorProjectUrl);
  await openTab(page, 'Handover and removal');
  await namedButton(handover(page), 'Mark this page moved…').click();
  // The page's hidden reconstruction is left behind too, so it can be removed.
  await handover(page).getByRole('checkbox', { name: 'Also remove from my account: 3 theory versions and 1 funding entry' }).check();
  await namedButton(handover(page), 'Mark this page moved').click();
  await expect(page.getByText('What it left in your account was removed.')).toBeVisible();
  await expect(page.locator('#left-behind')).toHaveCount(0);
  expect(account.writes.map(({ action, body }) => `${action} ${body.collection}`)).toEqual([
    `putRecord ${projectCollection}`, `deleteRecord ${theoryCollection}`, `deleteRecord ${theoryCollection}`, `deleteRecord ${theoryCollection}`, `deleteRecord ${fundingCollection}`,
  ]);
  // The page's hidden reconstruction went with it; other accounts' records stay.
  expect(account.getRecord(theoryCollection, inferredTheoryKey)).toBeUndefined();

  await page.getByRole('link', { name: 'Back to your projects' }).click();
  const moved = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Moved', exact: true }) });
  await expect(moved.getByRole('link', { name: mapleDesk.project.name })).toHaveAttribute('href', editorProjectUrl);
  await moved.getByRole('link', { name: mapleDesk.project.name }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Page moved' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Maple Desk (own account)' })).toHaveAttribute('href', `/project/reader.example/${newKey}`);
  await expect(page.locator('#left-behind')).toHaveCount(0);
});

test('withdrawing after their page exists asks first, and their editor then says so', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  offerTo(account, reader);
  account.store(projectCollection, newKey, {
    $type: projectCollection, name: 'Maple Desk (own account)', movedFrom: oldUri, createdAt: '2026-12-05T10:00:00Z',
  }, reader);
  await page.goto(editorProjectUrl);
  await openTab(page, 'Handover and removal');
  await namedButton(handover(page), 'Withdraw offer').click();
  await expect(page.locator('#withdraw-warning')).toBeFocused();
  await expect(page.locator('#withdraw-warning')).toHaveText('@reader.example has already published a page from this one. If you withdraw, their page stays, but this page won’t link to it.');
  expect(account.writes).toEqual([]);
  await namedButton(handover(page), 'Withdraw offer').click();
  await expect(page.getByText('Offer withdrawn.', { exact: true })).toBeVisible();
  expect(account.writes[0].body.record).not.toHaveProperty('offeredTo');
});

test('the new owner learns when the offer was withdrawn', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true, signedInAs: reader });
  account.store(projectCollection, newKey, {
    $type: projectCollection, name: 'Maple Desk (own account)', movedFrom: oldUri, createdAt: '2026-12-05T10:00:00Z',
  }, reader);
  await page.goto(`/projects/edit/${newKey}`);
  await expect(page.locator('.origin-note')).toHaveText(`${holderName} withdrew the offer of ${mapleDesk.project.name}. Your page stands on its own.`);
});


test('Your projects lists pages offered to you, then says when you have started your page', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true, signedInAs: reader });
  offerTo(account, reader);
  await page.goto('/projects/edit');
  const offered = page.getByRole('region', { name: 'Offered to you' });
  await expect(offered).toContainText(`${mapleDesk.project.name}, offered by ${holderName}.`);
  await expect(offered.getByRole('link', { name: `Start your page from ${mapleDesk.project.name}` })).toHaveAttribute('href', startUrl);
  await expect(page.locator('main')).not.toContainText('false');

  account.store(projectCollection, newKey, {
    $type: projectCollection, name: 'Maple Desk (own account)', movedFrom: oldUri, createdAt: '2026-12-05T10:00:00Z',
  }, reader);
  await page.reload();
  await expect(offered).toContainText(`Waiting for ${holderName}`);
  await expect(offered.getByRole('link', { name: 'Open your page' })).toHaveAttribute('href', `/projects/edit/${newKey}`);
  expect(account.writes).toEqual([]);
});

test('Your projects tells the holder a page is waiting to be marked moved, and the link opens that step', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  offerTo(account, reader);
  account.store(projectCollection, newKey, {
    $type: projectCollection, name: 'Maple Desk (own account)', movedFrom: oldUri, createdAt: '2026-12-05T10:00:00Z',
  }, reader);
  await page.goto('/projects/edit');
  const waiting = page.getByRole('region', { name: 'Waiting for you' });
  await expect(waiting).toContainText(`@reader.example started their page from ${mapleDesk.project.name}: Maple Desk (own account).`);
  await expect(page.getByRole('region', { name: 'Offered to you' })).toHaveCount(0);
  await waiting.getByRole('link', { name: `Mark ${mapleDesk.project.name} moved` }).click();
  await expect(page).toHaveURL(`${editorProjectUrl}#handover`);
  await expect(tab(page, 'Handover and removal')).toHaveAttribute('aria-selected', 'true');
  await expect(handover(page).getByRole('heading', { name: 'Hand this page over' })).toBeFocused();
  await expect(handover(page)).toContainText('They started their page');
});

test('the holder’s offer says where the other account will see it', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  offerTo(account, reader);
  await page.goto(editorProjectUrl);
  await expect(handover(page)).toContainText('They’ll see it when they sign in. We don’t email them: send this link.');
});

test('Notifications groups what needs the account by what it asks, and marks only unseen events new', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true, signedInAs: reader });
  offerTo(account, reader, { updatedAt: '2026-12-06T10:00:00Z' });
  // Another account's page names the reader as a contributor.
  account.store(projectCollection, '3mwcj3b6uak4c', {
    $type: projectCollection, name: 'Repair Café', contributors: [reader], createdAt: '2026-12-08T10:00:00Z',
  }, contributor);
  await page.goto('/notifications');
  await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeFocused();
  const step = page.getByRole('region', { name: 'Waiting for you' });
  await expect(step.getByRole('listitem')).toHaveCount(1);
  await expect(step).toContainText(`New ${mapleDesk.project.name}, offered by ${holderName}.`);
  await expect(step.locator('time')).toHaveText('6 December 2026');
  await expect(step.getByRole('link', { name: `Start your page from ${mapleDesk.project.name}` })).toHaveAttribute('href', startUrl);
  const named = page.getByRole('region', { name: 'Projects that name you' });
  await expect(named).toContainText('New Repair Café names you as a contributor.');
  await expect(named.getByRole('link', { name: 'Your profile', exact: true })).toHaveAttribute('href', /^\/profile\//);
  await expect(named.getByRole('link', { name: 'Confirm your part in Repair Café' })).toHaveAttribute('href', /^\/contributions\/new\?project=/);
  await expect(page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Notifications', exact: true })).toBeVisible();
  // An edit to a page already seen doesn't make it new again.
  account.store(projectCollection, '3mwcj3b6uak4c', {
    $type: projectCollection, name: 'Repair Café', contributors: [reader], createdAt: '2026-12-08T10:00:00Z', updatedAt: '2026-12-10T10:00:00Z',
  }, contributor);
  await page.reload();
  await expect(named).toContainText('Repair Café names you as a contributor.');
  await expect(page.locator('main .notification .badge')).toHaveCount(0);
  // Once they've started their page, the offer waits on the holder instead.
  account.store(projectCollection, newKey, {
    $type: projectCollection, name: 'Maple Desk (own account)', movedFrom: oldUri, createdAt: '2026-12-09T10:00:00Z',
  }, reader);
  await page.reload();
  await expect(page.getByRole('region', { name: 'Waiting for you' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Waiting for someone else' })).toContainText(`Waiting for ${holderName}`);
  expect(account.writes).toEqual([]);
});

test('the navigation counts what is new, and the holder sees offers still waiting on the other account', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  offerTo(account, reader);
  await page.goto('/notifications');
  await expect(page.getByRole('region', { name: 'Waiting for someone else' })).toContainText(`${mapleDesk.project.name} Offered to @reader.example: not started`);
  account.store(projectCollection, newKey, {
    $type: projectCollection, name: 'Maple Desk (own account)', movedFrom: oldUri, createdAt: '2026-12-05T10:00:00Z',
  }, reader);
  // A write elsewhere in the app would clear the cached count; a new page load does too.
  await page.goto('/privacy');
  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  await expect(nav.getByRole('link', { name: 'Notifications 1 new', exact: true })).toBeVisible();
  await nav.getByRole('link', { name: 'Notifications 1 new', exact: true }).click();
  const step = page.getByRole('region', { name: 'Waiting for you' });
  await expect(step).toContainText(`New @reader.example started their page from ${mapleDesk.project.name}: Maple Desk (own account).`);
  await expect(step.getByRole('link', { name: `Mark ${mapleDesk.project.name} moved` })).toHaveAttribute('href', `${editorProjectUrl}#handover`);
  await expect(nav.getByRole('link', { name: 'Notifications', exact: true })).toBeVisible();
});

test('Notifications says when nothing needs you', async ({ page, mockAccount }) => {
  await mockAccount({ existing: true });
  await page.goto('/notifications');
  await expect(page.getByText('Nothing needs you right now.')).toBeVisible();
  await expect(page.locator('main')).not.toContainText('false');
});

test('Notifications lists projects that show your reconstruction, and the navigation marks the page', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true, signedInAs: reader });
  account.store(theoryCollection, '3mwcj3b6uak4d', { ...mapleDesk.theory, view: 'inferred', title: 'How the desk helps' }, reader);
  account.store(projectCollection, '3mwcj3b6uak4e', {
    $type: projectCollection, name: 'Repair Café', createdAt: '2026-12-08T10:00:00Z',
    readings: [{ uri: `at://${reader}/${theoryCollection}/3mwcj3b6uak4d`, cid: 'bafyreading' }],
  }, contributor);
  await page.goto('/notifications');
  const listed = page.getByRole('region', { name: 'Projects that list your reconstruction' });
  await expect(listed).toContainText('New Repair Café lists your reconstruction “How the desk helps”.');
  await expect(listed.getByRole('button')).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Notifications', exact: true })).toHaveAttribute('aria-current', 'page');
  await page.goto('/projects/edit');
  await expect(page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Your projects', exact: true })).toHaveAttribute('aria-current', 'page');
});
