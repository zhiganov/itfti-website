import { expect, test as base } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import alderDraft from '../fixtures/alder-tool-library-draft.json' with { type: 'json' };
import mapleDraft from '../fixtures/maple-desk-draft.json' with { type: 'json' };
import mapleFlywheel from '../fixtures/maple-desk-flywheel.json' with { type: 'json' };
import { earlierKeys, inferredTheoryKey, movedKey, owner, projectCollection, projectKey, recentKey, theoryCollection } from '../fixtures/project-requests.js';
import {
  contributor, editorProjectUrl, mockProjectEditorRequests, oldProjectScope, projectOnlyScope,
  otherProjectTheoryKey, reader, readerTheoryKey,
} from '../fixtures/project-editor-requests.js';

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

const draftFile = fileURLToPath(new URL('../fixtures/maple-desk-draft.json', import.meta.url));
const newEditorUrl = '/projects/edit/new';
const tid = /^[234567abcdefghijklmnopqrstuvwxyz]{13}$/;
const namedButton = (page, name) => page.getByRole('button', { name, exact: true });
const importForm = (page) => page.locator('details.project-draft-import form');
const INFERRED_IN_IMPORT = 'Your page shows your own theory of change. This draft has a theory someone else reconstructed.';
const projectName = (page) => page.getByLabel('Project name', { exact: true });
const summary = (page) => page.getByLabel('Summary', { exact: true });
const publicLink = (page) => page.getByRole('link', { name: 'Open public project', exact: true });
const unclaimedBox = (page) => page.getByRole('checkbox', { name: "I don't run this project", exact: true });

async function review(page) {
  await namedButton(page, 'Review before publishing').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Preview your project' })).toBeVisible();
}

async function approveAndPublish(page, name) {
  const button = namedButton(page, name);
  await expect(button).toBeDisabled();
  await page.getByRole('checkbox', { name: 'I approve this content for anyone to read.', exact: true }).check();
  await button.click();
}

// The editor's tabs. A tab's name can carry a mark, such as "Funding · 2 drafts".
const tab = (page, name) => page.getByRole('tab', { name: new RegExp(`^${name}`) });

async function openTab(page, name) {
  await tab(page, name).click();
  await expect(tab(page, name)).toHaveAttribute('aria-selected', 'true');
}

// The import starts open for a new project and closed for an existing one.
async function openImport(page) {
  const details = page.locator('details.project-draft-import');
  await expect(details).toBeVisible();
  if (!await details.evaluate((element) => element.open)) await details.locator('summary').click();
  await expect(page.getByLabel('Project draft JSON', { exact: true })).toBeVisible();
}

async function pasteDraft(page, draft = mapleDraft) {
  await openImport(page);
  await page.getByLabel('Project draft JSON', { exact: true }).fill(JSON.stringify(draft));
  await namedButton(page, 'Import draft').click();
}

// A waiting theory has its own preview and approval, in its own tab.
async function reviewTheory(page, title, heading = 'Preview your theory of change') {
  await openTab(page, 'Theory of change');
  const waiting = page.locator('#theory-waiting');
  await expect(waiting).toContainText(`Waiting: ${title}, from your draft`);
  await namedButton(waiting, 'Review and publish').click();
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
}

async function publishWaitingTheory(page, title) {
  await reviewTheory(page, title);
  await approveAndPublish(page, 'Publish theory of change');
  await expect(page.getByText('Published to your account.', { exact: true })).toBeVisible();
  await expect(tab(page, 'Theory of change')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#theory-waiting')).toHaveCount(0);
}

const draftStorageKey = (key = 'new') => `itfti.projectDraft.${owner}.${key}`;
const storedDraft = (page, key) => page.evaluate((name) => JSON.parse(localStorage.getItem(name) || 'null'), draftStorageKey(key));

async function expectNoOverflow(page, width) {
  await page.evaluate(() => document.fonts.ready);
  const sizes = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(sizes.width).toBe(width);
  expect(sizes.scrollWidth, JSON.stringify(sizes)).toBeLessThanOrEqual(sizes.width);
}

async function expectMaplePreview(page, direction) {
  const claims = page.getByRole('list', { name: 'Theory of change in words' });
  const diagram = page.getByRole('region', { name: 'Theory of change diagram' });
  await expect(page.getByRole('heading', { name: mapleDraft.project.name, exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: mapleDraft.theoryOfChange.title, exact: true })).toBeVisible();
  await page.getByText('All links as text (7)', { exact: true }).click();
  await expect(claims.getByRole('listitem')).toHaveCount(7);
  await expect(diagram.locator('svg')).toBeVisible();
  await expect(diagram).toHaveAttribute('data-direction', direction);
  // The diagram leads; the words follow it.
  expect(await claims.evaluate(list => {
    const diagram = document.querySelector('[aria-label="Theory of change diagram"]');
    return Boolean(list.compareDocumentPosition(diagram) & Node.DOCUMENT_POSITION_PRECEDING);
  })).toBe(true);
}

async function publishedKey(page) {
  await expect(publicLink(page)).toBeVisible();
  const href = await publicLink(page).getAttribute('href');
  expect(href).toMatch(/^\/project\/[^/]+\//);
  const key = href.split('/').at(-1);
  expect(key).toMatch(tid);
  return key;
}

function expectWrites(account, ...actions) {
  expect(account.writes.map(({ action, body }) => [action, body.collection])).toEqual(actions);
}

test('an old grant asks for sign-in again without writing; profile editing still opens', async ({ page, mockAccount }) => {
  const account = await mockAccount({ scope: oldProjectScope });
  await page.goto(newEditorUrl);
  await expect(namedButton(page, 'Sign in again')).toBeVisible();
  await expect(page.getByText(/Projects need a new approval/i)).toBeVisible();
  await expect(namedButton(page, 'Publish project')).toHaveCount(0);
  expect(account.writes).toEqual([]);
  await page.getByRole('link', { name: 'Edit your profile', exact: true }).click();
  await expect(page.getByLabel('What are you working on?')).toBeVisible();
  expect(account.writes).toEqual([]);
});

test('a project created from the list publishes only after review and resolves a contributor', async ({ page, mockAccount }) => {
  const account = await mockAccount();
  await page.goto('/projects/edit');
  const newLink = page.getByRole('link', { name: 'New project', exact: true });
  await expect(newLink).toHaveAttribute('href', newEditorUrl);
  await newLink.click();
  await expect(page).toHaveURL(newEditorUrl);
  await projectName(page).fill('Fictional Repair Desk');
  await summary(page).fill('Neighbours learn to repair common household items.');
  const contributors = page.getByRole('combobox', { name: 'Add a contributor', exact: true });
  await expect(contributors).toHaveAccessibleDescription(/Only people who agreed\. Type a name or handle\./);
  await contributors.fill('@mira.example');
  await contributors.press('Enter');
  await expect(page.getByRole('list', { name: 'Contributors' })).toContainText('@mira.example');
  await review(page);
  await expect(page.getByRole('link', { name: '@mira.example', exact: true })).toBeVisible();
  expect(account.writes).toEqual([]);
  await approveAndPublish(page, 'Publish project');
  const key = await publishedKey(page);
  expectWrites(account, ['createRecord', projectCollection]);
  expect(account.writes[0].body).toMatchObject({
    repo: owner,
    record: {
      $type: projectCollection, name: 'Fictional Repair Desk',
      summary: 'Neighbours learn to repair common household items.', contributors: [contributor],
    },
  });
  expect(Date.parse(account.getRecord(projectCollection, key).value.createdAt)).not.toBeNaN();
  await publicLink(page).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Fictional Repair Desk' })).toBeVisible();
  // Editing again lists the contributor by handle, never by DID.
  await page.goto(`/projects/edit/${key}`);
  const listed = page.getByRole('list', { name: 'Contributors' });
  await expect(listed.getByRole('listitem')).toHaveCount(1);
  await expect(listed).toContainText('@mira.example');
  await expect(listed).not.toContainText('did:');
  await listed.getByRole('button', { name: 'Remove @mira.example' }).click();
  await expect(listed.getByRole('listitem')).toHaveCount(0);
});

test('contributors are checked as they are added, and the same person is listed once', async ({ page, mockAccount }) => {
  await mockAccount({ existing: true });
  await page.goto(editorProjectUrl);
  const add = page.getByRole('combobox', { name: 'Add a contributor', exact: true });
  const listed = page.getByRole('list', { name: 'Contributors' });
  // One match: Enter takes it, even before it is highlighted.
  await add.fill('mira');
  await expect(page.locator('.account-option')).toHaveCount(1);
  await add.press('Enter');
  await expect(listed.getByRole('listitem')).toHaveCount(1);
  await expect(listed).toContainText('@mira.example');
  await expect(page.locator('input[name="contributors"]')).toHaveValue(contributor);
  // The same person again, by DID, is not listed twice.
  await add.fill(contributor);
  await add.press('Enter');
  await expect(page.getByText('That account is already listed.')).toBeVisible();
  await expect(listed.getByRole('listitem')).toHaveCount(1);
  // A handle with no account shows its problem on its own row.
  await add.fill('nobody.example');
  await expect(page.locator('#contributor-search-search-status')).toHaveText('No matching accounts. You can still type a full handle.');
  await add.press('Enter');
  await expect(listed.getByRole('listitem').nth(1)).toContainText('No account has that handle.');
  await listed.getByRole('button', { name: 'Remove @nobody.example' }).click();
  await expect(listed.getByRole('listitem')).toHaveCount(1);
  // A typed DID must belong to an account.
  await add.fill('did:web:ghost.example');
  await add.press('Enter');
  await expect(listed.getByRole('listitem').nth(1)).toContainText('No account was found for that DID.');
  await listed.getByRole('button', { name: 'Remove Unknown account' }).click();
  // Enter on a full handle typed over older suggestions adds what was typed.
  await add.fill('mira');
  await expect(page.locator('.account-option')).toHaveCount(1);
  await add.fill('reader.example');
  await add.press('Enter');
  await expect(listed).toContainText('@reader.example');
  await expect(listed.getByRole('listitem')).toHaveCount(2);
  // A partial name is not added as a handle.
  await add.fill('x');
  await add.press('Enter');
  await expect(page.locator('#contributor-search-error')).toHaveText(/x isn’t a full handle/);
  await expect(add).toHaveAttribute('aria-invalid', 'true');
});

test('an edit uses the loaded CID; a conflict requires a fresh read before saving', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  const previous = account.getRecord(projectCollection, projectKey);
  await page.goto(editorProjectUrl);
  await expect(summary(page)).toHaveValue(previous.value.summary);
  await summary(page).fill('This stale edit must not overwrite a newer record.');
  const changed = account.store(projectCollection, projectKey, {
    ...previous.value, summary: 'A fictional update from another tab.',
  });

  await review(page);
  await approveAndPublish(page, 'Publish changes');
  const reload = namedButton(page, 'Try again');
  await expect(reload).toBeVisible();
  expectWrites(account, ['putRecord', projectCollection]);
  expect(account.writes[0].body).toMatchObject({ repo: owner, rkey: projectKey, swapRecord: previous.cid });
  expect(account.getRecord(projectCollection, projectKey)).toEqual(changed);
  await reload.click();
  await expect(summary(page)).toHaveValue(changed.value.summary);
  expect(account.writes).toHaveLength(1);

  await summary(page).fill('A revised summary based on the fresh record.');
  await review(page);
  await approveAndPublish(page, 'Publish changes');
  await expect(publicLink(page)).toBeVisible();
  expectWrites(account, ['putRecord', projectCollection], ['putRecord', projectCollection]);
  expect(account.writes[1].body).toMatchObject({
    repo: owner, rkey: projectKey, swapRecord: changed.cid,
    record: { summary: 'A revised summary based on the fresh record.', createdAt: previous.value.createdAt },
  });
  expect(Date.parse(account.getRecord(projectCollection, projectKey).value.updatedAt)).not.toBeNaN();
});

test('at 390px a Maple file publishes the project, then its theory from its own tab, and a second import creates a new version', async ({ page, mockAccount }) => {
  const account = await mockAccount();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(newEditorUrl);
  await page.getByLabel('Choose a project draft', { exact: true }).setInputFiles(draftFile);
  await namedButton(page, 'Import draft').click();
  await expect(projectName(page)).toHaveValue(mapleDraft.project.name);
  await expect(summary(page)).toHaveValue(mapleDraft.project.summary);
  await expect(page.getByLabel('Project draft JSON', { exact: true })).toBeHidden();
  await expect(page.locator('.project-import-result')).toBeFocused();
  await expectNoOverflow(page, 390);
  await review(page);
  // The project preview shows only the project. The theory has its own approval.
  await expect(page.getByRole('heading', { name: mapleDraft.project.name, exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: mapleDraft.theoryOfChange.title, exact: true })).toHaveCount(0);
  await expect(namedButton(page.locator('.project-preview-intro'), 'Back to editing')).toHaveCount(0);
  await expect(namedButton(page.locator('.publication-confirmation'), 'Back to editing')).toBeVisible();
  await expectNoOverflow(page, 390);
  expect(account.writes).toEqual([]);

  await approveAndPublish(page, 'Publish project');
  const key = await publishedKey(page);
  const project = account.getRecord(projectCollection, key);
  expectWrites(account, ['createRecord', projectCollection]);

  await reviewTheory(page, mapleDraft.theoryOfChange.title);
  await expectMaplePreview(page, 'TD');
  await expectNoOverflow(page, 390);
  expect(account.writes).toHaveLength(1);
  await approveAndPublish(page, 'Publish theory of change');
  await expect(page.getByText('Published to your account.', { exact: true })).toBeVisible();
  await expect(page.locator('#theory-waiting')).toHaveCount(0);
  expectWrites(account, ['createRecord', projectCollection], ['createRecord', theoryCollection]);
  expect(account.writes[1].body).toMatchObject({
    repo: owner,
    record: {
      $type: theoryCollection, title: mapleDraft.theoryOfChange.title,
      project: { uri: project.uri, cid: project.cid },
    },
  });
  const [firstVersion] = account.listRecords(theoryCollection);
  expect(Date.parse(firstVersion.value.createdAt)).not.toBeNaN();

  await page.goto(`/projects/edit/${key}`);
  const newTitle = 'Maple Desk’s second theory';
  await pasteDraft(page, {
    ...mapleDraft, projectUri: project.uri,
    project: { ...mapleDraft.project, summary: 'A newer account of the same fictional project.' },
    theoryOfChange: { ...mapleDraft.theoryOfChange, title: newTitle },
  });
  await expect(summary(page)).toHaveValue('A newer account of the same fictional project.');
  await review(page);
  expect(account.writes).toHaveLength(2);
  await approveAndPublish(page, 'Publish changes');
  await expect(publicLink(page)).toBeVisible();
  expectWrites(account, ['createRecord', projectCollection], ['createRecord', theoryCollection], ['putRecord', projectCollection]);
  await reviewTheory(page, newTitle);
  await expect(page.getByRole('heading', { name: newTitle, exact: true })).toBeVisible();
  expect(account.writes).toHaveLength(3);
  await approveAndPublish(page, 'Publish theory of change');
  await expect(page.getByText('Published to your account.', { exact: true })).toBeVisible();
  await expect(page.locator('#theory-waiting')).toHaveCount(0);
  expectWrites(account, ['createRecord', projectCollection], ['createRecord', theoryCollection],
    ['putRecord', projectCollection], ['createRecord', theoryCollection]);
  const updated = account.getRecord(projectCollection, key);
  expect(account.writes[2].body.swapRecord).toBe(project.cid);
  expect(updated.cid).not.toBe(project.cid);
  expect(account.writes[3].body.record).toMatchObject({
    title: newTitle, project: { uri: updated.uri, cid: updated.cid },
  });
  const versions = account.listRecords(theoryCollection);
  expect(versions).toHaveLength(2);
  expect(versions).toContainEqual(firstVersion);
  await publicLink(page).click();
  await expect(page.getByRole('heading', { name: 'Earlier versions', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: new RegExp(mapleDraft.theoryOfChange.title) })).toBeVisible();
});

test('a theory-only draft is published from its own tab and leaves existing project fields and CID untouched', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  const project = account.getRecord(projectCollection, projectKey);
  await page.goto(editorProjectUrl);
  await pasteDraft(page, {
    format: mapleDraft.format, projectUri: project.uri, theoryOfChange: mapleDraft.theoryOfChange,
  });
  await expect(page.locator('.project-import-result')).toBeFocused();
  await expect(summary(page)).toHaveValue(project.value.summary);
  // Nothing changed in the details, so they have nothing to publish.
  await namedButton(page, 'Review before publishing').click();
  await expect(page.getByRole('alert')).toHaveText('Make a change before publishing.');
  expect(account.writes).toEqual([]);
  await publishWaitingTheory(page, mapleDraft.theoryOfChange.title);
  await expect(tab(page, 'Theory of change')).toHaveAccessibleName('Theory of change');
  expectWrites(account, ['createRecord', theoryCollection]);
  expect(account.getRecord(projectCollection, projectKey)).toEqual(project);
  expect(account.writes[0].body.record.project).toEqual({ uri: project.uri, cid: project.cid });
});

test('"Add a theory of change" lands on a guide to getting a theory, then the import publishes it', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  const project = account.getRecord(projectCollection, projectKey);
  await page.goto(editorProjectUrl);
  await expect(page.getByRole('heading', { name: 'Import a draft from ItF', exact: true })).toBeVisible();
  // An existing project keeps the import closed.
  await expect(page.getByLabel('Project draft JSON', { exact: true })).toBeHidden();
  await expect(tab(page, 'Details')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#add-theory')).toHaveCount(0);

  await page.goto(`${editorProjectUrl}?add=theory`);
  const guide = page.getByRole('region', { name: 'Add a theory of change', exact: true });
  await expect(guide).toBeFocused();
  await expect(tab(page, 'Theory of change')).toHaveAttribute('aria-selected', 'true');
  await expect(guide).toContainText('Write it with ItF, then import it here.');
  await expect(guide).toContainText(`stated theory of change for ${project.value.name}, projectUri ${project.uri}.`);
  await expect(guide.getByRole('link', { name: 'Install ItF', exact: true }))
    .toHaveAttribute('href', 'https://itfti.org/itf#install');
  await expect(guide.getByRole('link', { name: 'Install ItF', exact: true })).toHaveAttribute('target', '_blank');
  await expect(page.getByLabel('Project draft JSON', { exact: true })).toBeVisible();
  await expectNoOverflow(page, 1280);
  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoOverflow(page, 390);

  await pasteDraft(page, { format: mapleDraft.format, projectUri: project.uri, theoryOfChange: mapleDraft.theoryOfChange });
  await expect(page.locator('.project-import-result')).toContainText('Theory of change Waiting Review theory of change');
  await expect(guide).toHaveCount(0);
  await publishWaitingTheory(page, mapleDraft.theoryOfChange.title);
  expectWrites(account, ['createRecord', theoryCollection]);
  expect(account.writes[0].body.record.project).toEqual({ uri: project.uri, cid: project.cid });
});

test('the unclaimed draft publishes the page, then its reconstruction after its own approval', async ({ page, mockAccount }) => {
  const account = await mockAccount();
  await page.goto(newEditorUrl);
  await expect(unclaimedBox(page)).not.toBeChecked();
  await pasteDraft(page, alderDraft);
  await expect(projectName(page)).toHaveValue(alderDraft.project.name);
  await expect(unclaimedBox(page)).toBeChecked();
  await review(page);
  const disclosure = page.getByRole('complementary', { name: 'Unclaimed project', exact: true });
  // The notice names the account by name and handle.
  const attribution = /^Fictional Neighbours Network \(@[^)]+\) made this page\. Alder Tool Library hasn't claimed it and didn't write the theory of change below\.$/;
  const outsideHeading = page.getByRole('heading', { level: 2, name: 'Theory of change, reconstructed by Fictional Neighbours Network' });
  // The page's own preview has no theory, so it doesn't speak of one.
  await expect(disclosure).toContainText("Alder Tool Library hasn't claimed it");
  await expect(disclosure.locator('.project-reading-attribution')).toBeHidden();
  await expect(outsideHeading).toHaveCount(0);
  expect(account.writes).toEqual([]);
  await approveAndPublish(page, 'Publish project');
  const key = await publishedKey(page);
  const stored = account.getRecord(projectCollection, key);
  expectWrites(account, ['createRecord', projectCollection]);
  expect(stored.value.unclaimed).toBe(true);

  await reviewTheory(page, alderDraft.theoryOfChange.title);
  await expect(disclosure.getByText(attribution)).toBeVisible();
  await expect(outsideHeading).toBeVisible();
  expect(account.writes).toHaveLength(1);
  await approveAndPublish(page, 'Publish theory of change');
  await expect(page.getByText('Published to your account.', { exact: true })).toBeVisible();
  await expect(page.locator('#theory-waiting')).toHaveCount(0);
  expectWrites(account, ['createRecord', projectCollection], ['createRecord', theoryCollection]);
  expect(account.writes[1].body.record).toMatchObject({ view: 'inferred', project: { uri: stored.uri, cid: stored.cid } });
  await publicLink(page).click();
  await expect(disclosure.getByText(attribution)).toBeVisible();
  await expect(disclosure).toContainText(`Run ${alderDraft.project.name}? Ask for this page to be handed to you.`);
  await expect(disclosure.getByRole('link', { name: 'Email us at hello@citizeninfra.org', exact: true }))
    .toHaveAttribute('href', new RegExp(`^mailto:hello@citizeninfra\\.org\\?subject=${encodeURIComponent(`${alderDraft.project.name} on ItFtI`)}`));
  await expect(disclosure.getByRole('link', { name: /Bluesky/ })).toHaveCount(0);
  await expect(outsideHeading).toBeVisible();
  await expect(page.locator('main').getByText('false', { exact: true })).toHaveCount(0);

  const diagram = page.getByRole('region', { name: 'Theory of change diagram' });
  const screenshots = process.env.ITF_UNCLAIMED_SCREENSHOTS;
  for (const [width, direction] of [[390, 'TD'], [1280, 'LR']]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(diagram).toHaveAttribute('data-direction', direction);
    await expect(diagram.locator('svg')).toBeVisible();
    await expectNoOverflow(page, width);
    if (screenshots) await page.screenshot({ path: `${screenshots}/project-${width}.png`, fullPage: true });
  }

  await page.goto(`/projects/edit/${key}`);
  await unclaimedBox(page).uncheck();
  await review(page);
  await expect(disclosure).toHaveCount(0);
  await expect(outsideHeading).toHaveCount(0);
  await approveAndPublish(page, 'Publish changes');
  await expect(page.getByRole('status')).toHaveText('Published to your account.');
  expectWrites(account, ['createRecord', projectCollection], ['createRecord', theoryCollection], ['putRecord', projectCollection]);
  expect(account.getRecord(projectCollection, key).value.unclaimed).toBeUndefined();
  await publicLink(page).click();
  await expect(page.getByRole('complementary', { name: 'For you only' }).filter({ hasText: 'theory of change' })).toContainText('No theory of change yet.');
  await expect(disclosure).toHaveCount(0);
});

test('inferred drafts for ordinary projects are refused without changing the editor', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  const project = account.getRecord(projectCollection, projectKey);
  await page.goto(newEditorUrl);
  await projectName(page).fill('Keep this project draft');
  await pasteDraft(page, { ...alderDraft, project: { ...alderDraft.project, unclaimed: false } });
  await expect(importForm(page).getByRole('alert')).toHaveText(`Couldn’t import. ${INFERRED_IN_IMPORT}`);
  await pasteDraft(page, {
    format: alderDraft.format, projectUri: project.uri, theoryOfChange: alderDraft.theoryOfChange,
  });
  await expect(importForm(page).getByRole('alert')).toHaveText(`Couldn’t import. ${INFERRED_IN_IMPORT}`);
  await expect(page).toHaveURL(newEditorUrl);
  await expect(projectName(page)).toHaveValue('Keep this project draft');
  expect(account.writes).toEqual([]);
});

test('an import error shows in the import form, labelled, and takes focus', async ({ page, mockAccount }) => {
  const account = await mockAccount();
  await page.goto(newEditorUrl);
  await openImport(page);
  await page.getByLabel('Project draft JSON', { exact: true }).fill('{ not a draft');
  await page.getByLabel('Choose a project draft', { exact: true }).setInputFiles(draftFile);
  await namedButton(page, 'Import draft').click();
  const alert = importForm(page).getByRole('alert');
  await expect(alert).toHaveText('Couldn’t import. Paste a draft or choose a file. Use one at a time.');
  await expect(alert.locator('strong')).toHaveText('Couldn’t import.');
  await expect(alert).toBeFocused();
  await expect(page.getByRole('alert')).toHaveCount(1);
  await expect(page.locator('.project-editor-status')).toBeEmpty();
  // The error follows the Import draft button.
  expect(await namedButton(page, 'Import draft').evaluate((button, error) =>
    Boolean(button.compareDocumentPosition(error) & Node.DOCUMENT_POSITION_FOLLOWING), await alert.elementHandle())).toBe(true);
  // The chosen file stays chosen.
  expect(await page.getByLabel('Choose a project draft', { exact: true }).evaluate((input) => input.files.length)).toBe(1);
  expect(await alert.evaluate((element) => getComputedStyle(element).borderTopWidth)).toBe('4px');
  expect(account.writes).toEqual([]);
});

test('a chosen file that can no longer be read says to choose it again', async ({ page, mockAccount }) => {
  const account = await mockAccount();
  await page.goto(newEditorUrl);
  await openImport(page);
  await page.getByLabel('Choose a project draft', { exact: true }).setInputFiles(draftFile);
  await page.evaluate(() => {
    File.prototype.text = () => Promise.reject(new DOMException('A requested file or directory could not be found at the time an operation was processed.', 'NotFoundError'));
  });
  await namedButton(page, 'Import draft').click();
  const alert = importForm(page).getByRole('alert');
  await expect(alert).toHaveText('Couldn’t import. This file changed after you chose it. Choose it again, then import.');
  await expect(alert).toBeFocused();
  await expect(projectName(page)).toHaveValue('');
  expect(account.writes).toEqual([]);
});

test('a reconstruction on a page the account runs can be imported without the theory', async ({ page, mockAccount }) => {
  const account = await mockAccount();
  await page.goto(newEditorUrl);
  await pasteDraft(page, { ...alderDraft, project: { ...alderDraft.project, unclaimed: false } });
  const alert = importForm(page).getByRole('alert');
  await expect(alert).toHaveText(`Couldn’t import. ${INFERRED_IN_IMPORT}`);
  await expect(alert).toBeFocused();
  await expect(projectName(page)).toHaveValue('');
  await namedButton(importForm(page), 'Import without the theory').click();
  await expect(projectName(page)).toHaveValue(alderDraft.project.name);
  await expect(summary(page)).toHaveValue(alderDraft.project.summary);
  await expect(unclaimedBox(page)).not.toBeChecked();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('.project-import-result')).toBeFocused();
  await expect(tab(page, 'Theory of change')).toHaveAccessibleName('Theory of change');
  await expect(page.locator('#theory-waiting')).toHaveCount(0);
  expect(account.writes).toEqual([]);
});

test('only a reconstruction on a page the account runs offers to import without the theory', async ({ page, mockAccount }) => {
  await mockAccount();
  await page.goto(newEditorUrl);
  await pasteDraft(page, { ...mapleDraft, project: { ...mapleDraft.project, unclaimed: true } });
  await expect(importForm(page).getByRole('alert')).toContainText('Couldn’t import.');
  await expect(namedButton(page, 'Import without the theory')).toHaveCount(0);
});

test('a draft with only a reconstruction offers nothing to import without it', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  const project = account.getRecord(projectCollection, projectKey);
  await page.goto(editorProjectUrl);
  await pasteDraft(page, { format: alderDraft.format, projectUri: project.uri, theoryOfChange: alderDraft.theoryOfChange });
  await expect(importForm(page).getByRole('alert')).toHaveText(`Couldn’t import. ${INFERRED_IN_IMPORT}`);
  await expect(namedButton(page, 'Import without the theory')).toHaveCount(0);
  expect(account.writes).toEqual([]);
});

test('an import problem and its retry go once the draft source changes or another action starts', async ({ page, mockAccount }) => {
  const account = await mockAccount();
  await page.goto(newEditorUrl);
  const alert = importForm(page).getByRole('alert');
  const retry = namedButton(importForm(page), 'Import without the theory');
  const refused = { ...alderDraft, project: { ...alderDraft.project, unclaimed: false } };
  // Editing the pasted text.
  await pasteDraft(page, refused);
  await expect(retry).toBeVisible();
  await page.getByLabel('Project draft JSON', { exact: true }).fill('');
  await expect(alert).toHaveCount(0);
  await expect(retry).toHaveCount(0);
  // Choosing a file.
  await pasteDraft(page, refused);
  await expect(retry).toBeVisible();
  await page.getByLabel('Choose a project draft', { exact: true }).setInputFiles(draftFile);
  await expect(alert).toHaveCount(0);
  await expect(retry).toHaveCount(0);
  // The next import says only its own problem.
  await namedButton(page, 'Import draft').click();
  await expect(alert).toHaveText('Couldn’t import. Paste a draft or choose a file. Use one at a time.');
  await expect(page.getByRole('alert')).toHaveCount(1);
  await expect(retry).toHaveCount(0);
  await expect(projectName(page)).toHaveValue('');
  expect(account.writes).toEqual([]);
});

test('a theory-only import opens an existing unclaimed project and its versions can be removed', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true, withTheories: true });
  const previous = account.getRecord(projectCollection, projectKey);
  const project = account.store(projectCollection, projectKey, { ...previous.value, unclaimed: true });
  const earlier = account.getRecord(theoryCollection, inferredTheoryKey);
  const external = account.getRecord(theoryCollection, readerTheoryKey, reader);
  await page.goto(newEditorUrl);
  await pasteDraft(page, {
    format: alderDraft.format, projectUri: project.uri, theoryOfChange: alderDraft.theoryOfChange,
  });
  await expect(page).toHaveURL(editorProjectUrl);
  await expect(unclaimedBox(page)).toBeChecked();
  // Opening the project moves the waiting theory to that project's draft.
  expect(await storedDraft(page)).toBeNull();
  expect(await storedDraft(page, projectKey)).toEqual({ theory: alderDraft.theoryOfChange });
  await publishWaitingTheory(page, alderDraft.theoryOfChange.title);
  expect(await storedDraft(page, projectKey)).toBeNull();
  await openTab(page, 'Details');
  await expect(unclaimedBox(page)).toBeChecked();
  await openTab(page, 'Theory of change');
  expectWrites(account, ['createRecord', theoryCollection]);
  expect(account.getRecord(projectCollection, projectKey)).toEqual(project);
  expect(account.writes[0].body.record).toMatchObject({ view: 'inferred', project: { uri: project.uri, cid: project.cid } });
  const versions = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Versions of your reconstruction', exact: true }) });
  const row = versions.getByRole('listitem').filter({ hasText: earlier.value.title });
  await namedButton(row, 'Remove version').click();
  await namedButton(page, 'Delete this version').click();
  await expect(row).toHaveCount(0);
  expect(account.writes[1].body).toMatchObject({ rkey: inferredTheoryKey, swapRecord: earlier.cid });

  await openTab(page, 'Handover and removal');
  await namedButton(page, 'Remove project').click();
  await page.getByRole('checkbox', { name: 'Also delete the theory versions for this project' }).check();
  await namedButton(page, 'Delete this project').click();
  await expect(page.getByRole('status')).toHaveText('Project deleted from your account.');
  expect(account.getRecord(projectCollection, projectKey)).toBeUndefined();
  expect(account.listRecords(theoryCollection).map(({ uri }) => uri)).toEqual([account.getRecord(theoryCollection, otherProjectTheoryKey).uri]);
  expect(account.getRecord(theoryCollection, readerTheoryKey, reader)).toEqual(external);
});

test('at 1280px the pasted Maple draft and both previews fit, and the theory waits for its own approval', async ({ page, mockAccount }) => {
  const account = await mockAccount();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(newEditorUrl);
  await pasteDraft(page);
  await expect(projectName(page)).toHaveValue(mapleDraft.project.name);
  const draft = page.getByLabel('Project draft JSON', { exact: true });
  await expect(draft).toBeHidden();
  await page.getByText('Import a draft from ItF', { exact: true }).click();
  await expect(draft).toBeVisible();
  await expectNoOverflow(page, 1280);
  // Before the project exists, its theory waits in its tab.
  await openTab(page, 'Theory of change');
  const waiting = page.locator('#theory-waiting');
  await expect(waiting).toContainText(`Waiting: ${mapleDraft.theoryOfChange.title}, from your draft`);
  await expect(waiting).toContainText('Publish the details first.');
  await expect(namedButton(waiting, 'Review and publish')).toHaveCount(0);
  await expectNoOverflow(page, 1280);
  await openTab(page, 'Details');
  await review(page);
  await expectNoOverflow(page, 1280);
  expect(account.writes).toEqual([]);
  await approveAndPublish(page, 'Publish project');
  await publishedKey(page);
  await reviewTheory(page, mapleDraft.theoryOfChange.title);
  await expectMaplePreview(page, 'LR');
  await expectNoOverflow(page, 1280);
  expectWrites(account, ['createRecord', projectCollection]);
});

test('a draft for a project in another repo is refused without changing the form', async ({ page, mockAccount }) => {
  const account = await mockAccount();
  await page.goto(newEditorUrl);
  await projectName(page).fill('Keep this fictional project');
  await pasteDraft(page, {
    ...mapleDraft, projectUri: `at://${reader}/${projectCollection}/${projectKey}`,
  });
  await expect(page.getByRole('alert')).toContainText(/your signed-in account/i);
  await expect(projectName(page)).toHaveValue('Keep this fictional project');
  expect(account.writes).toEqual([]);
});

test('a failed theory write keeps the project and retry only writes the theory', async ({ page, mockAccount }) => {
  const account = await mockAccount({ failFirstTheory: true });
  await page.goto(newEditorUrl);
  await pasteDraft(page);
  await expect(projectName(page)).toHaveValue(mapleDraft.project.name);
  await review(page);
  await approveAndPublish(page, 'Publish project');
  await publishedKey(page);
  expectWrites(account, ['createRecord', projectCollection]);
  await reviewTheory(page, mapleDraft.theoryOfChange.title);
  await approveAndPublish(page, 'Publish theory of change');
  const retry = namedButton(page, 'Retry theory only');
  await expect(retry).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Finish publishing' })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('The new theory could not be confirmed.');
  await expect(namedButton(page, 'Discard the pending theory')).toBeVisible();
  expectWrites(account, ['createRecord', projectCollection], ['createRecord', theoryCollection]);
  const [project] = account.listRecords(projectCollection);
  expect(account.listRecords(theoryCollection)).toEqual([]);
  expect(account.writes[1].body.record.project).toEqual({ uri: project.uri, cid: project.cid });

  await retry.click();
  await expect(page.getByRole('status')).toHaveText('Published to your account.');
  await expect(publicLink(page)).toBeVisible();
  expectWrites(account, ['createRecord', projectCollection], ['createRecord', theoryCollection], ['createRecord', theoryCollection]);
  expect(account.listRecords(projectCollection)).toEqual([project]);
  expect(account.listRecords(theoryCollection)).toHaveLength(1);
  expect(account.writes[2].body.rkey).toBe(account.writes[1].body.rkey);
  expect(account.writes[2].body.record.project).toEqual({ uri: project.uri, cid: project.cid });
});

test('removing one version uses its CID and preserves the project and other versions', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true, withTheories: true });
  const selected = account.getRecord(theoryCollection, earlierKeys[0]);
  const remaining = account.getRecord(theoryCollection, recentKey);
  const project = account.getRecord(projectCollection, projectKey);
  await page.goto(editorProjectUrl);
  await openTab(page, 'Theory of change');
  await expect(page.getByRole('heading', { name: 'Theory of change versions', exact: true })).toBeVisible();
  const row = page.getByRole('listitem').filter({ hasText: selected.value.title });
  await namedButton(row, 'Remove version').click();
  expect(account.writes).toEqual([]);
  await namedButton(page, 'Delete this version').click();
  await expect(row).toHaveCount(0);
  await expect(page.getByRole('listitem').filter({ hasText: remaining.value.title })).toBeVisible();
  expectWrites(account, ['deleteRecord', theoryCollection]);
  expect(account.writes[0].body).toMatchObject({ repo: owner, rkey: earlierKeys[0], swapRecord: selected.cid });
  expect(account.getRecord(theoryCollection, earlierKeys[0])).toBeUndefined();
  expect(account.getRecord(theoryCollection, recentKey)).toEqual(remaining);
  expect(account.getRecord(projectCollection, projectKey)).toEqual(project);
});

for (const deleteTheories of [false, true]) {
  test(`removing a project ${deleteTheories ? 'with' : 'without'} its theory versions, hidden ones included`, async ({ page, mockAccount }) => {
    const account = await mockAccount({ existing: true, withTheories: true });
    // The fixture's reconstruction doesn't show on this claimed page, but it is still removed with it.
    const stated = [recentKey, earlierKeys[0], inferredTheoryKey];
    const selected = [[projectCollection, projectKey], ...(deleteTheories ? stated.map(key => [theoryCollection, key]) : [])];
    const deletions = selected.map(([collection, rkey]) => ({
      repo: owner, collection, rkey, swapRecord: account.getRecord(collection, rkey).cid,
    }));
    const preserved = [
      [projectCollection, movedKey], [theoryCollection, otherProjectTheoryKey],
      [theoryCollection, readerTheoryKey, reader],
      ...(deleteTheories ? [] : stated.map(key => [theoryCollection, key])),
    ].map(args => ({ args, record: account.getRecord(...args) }));

    await page.goto(editorProjectUrl);
    await openTab(page, 'Handover and removal');
    await namedButton(page, 'Remove project').click();
    const includeTheories = page.getByRole('checkbox', { name: 'Also delete the theory versions for this project', exact: true });
    await expect(includeTheories).not.toBeChecked();
    await expect(page.getByText(/You can’t undo this\. Others’ reconstructions and your funding entries stay\./)).toBeVisible();
    if (deleteTheories) await includeTheories.check();
    expect(account.writes).toEqual([]);
    await namedButton(page, 'Delete this project').click();
    await expect(page.getByRole('heading', { level: 1, name: 'Project removed' })).toBeVisible();
    await page.getByRole('link', { name: 'Back to your projects', exact: true }).click();
    await expect(page).toHaveURL('/projects/edit');
    await expect(page.getByRole('link', { name: 'New project', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Maple Desk', exact: true })).toHaveCount(0);
    expect(account.writes).toHaveLength(deletions.length);
    for (const body of deletions) {
      expect(account.writes).toContainEqual({ action: 'deleteRecord', body: expect.objectContaining(body) });
      expect(account.getRecord(body.collection, body.rkey)).toBeUndefined();
    }
    for (const { args, record } of preserved) {
      expect(account.getRecord(...args)).toEqual(record);
    }
  });
}

const fundingSection = (page) => page.locator('section.funding-editor');
const fundingWrites = (account) => account.writes.filter(({ body }) => body.collection === 'org.itfti.funding');

async function fillFunding(page, { name = 'Riverside Trust', website = 'https://riverside-trust.example', outcome, year, amount, currency } = {}) {
  await page.getByLabel('Funder', { exact: true }).fill(name);
  await page.getByLabel("Funder's website", { exact: true }).fill(website);
  await page.getByLabel('Outcome', { exact: true }).selectOption({ label: outcome ?? 'Awarded' });
  if (year) await page.getByLabel('Year', { exact: true }).fill(year);
  if (amount) await page.getByLabel('Amount', { exact: true }).fill(amount);
  if (currency) await page.getByLabel('Currency', { exact: true }).fill(currency);
}

test('a pasted Bluesky link is checked when the field is left and saved as the record address', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  account.store('app.bsky.feed.post', '3lpost', { $type: 'app.bsky.feed.post', text: 'Riverside Trust funds us.', createdAt: '2026-03-03T10:00:00Z' });
  await page.goto(editorProjectUrl);
  await openTab(page, 'Funding');
  const section = fundingSection(page);
  await section.getByRole('button', { name: 'Add funding', exact: true }).click();
  await fillFunding(page, { year: '2025' });
  await section.getByText('Evidence and funder ID (optional)', { exact: true }).click();
  const evidence = page.getByLabel('Evidence link', { exact: true });
  await evidence.fill(`https://bsky.app/profile/${owner}/post/3lgone`);
  await evidence.blur();
  await expect(section.locator('#funding-evidence-check')).toHaveText('We couldn’t find that record. Check the link and try again.');
  await expect(evidence).toHaveAttribute('aria-invalid', 'true');
  // The preview leaves out a link the check refused.
  await expect(section.locator('.funding-preview')).toContainText('Riverside Trust · 2025');
  await expect(section.locator('.funding-preview').getByRole('link', { name: /Evidence/ })).toHaveCount(0);
  await evidence.fill(`https://bsky.app/profile/${owner}/post/3lpost`);
  await evidence.blur();
  await expect(section.locator('#funding-evidence-check')).toContainText('Bluesky post by');
  await expect(section.locator('#funding-evidence-check')).toContainText('3 March 2026');
  await expect(section.locator('.funding-preview .record-preview')).toContainText('Bluesky post by');
  await section.getByRole('checkbox', { name: 'I approve this entry for anyone to read.', exact: true }).check();
  await section.getByRole('button', { name: 'Publish funding', exact: true }).click();
  await expect(section.getByText('Funding entry published.', { exact: true })).toBeFocused();
  expect(fundingWrites(account)[0].body.record.evidence).toBe(`at://${owner}/app.bsky.feed.post/3lpost`);
  // The owner's own list says what the record is, as the public page does.
  await expect(section.locator('.funding-list .record-preview')).toContainText('Bluesky post by');
});

test('a report link that leads to no record is marked at its field', async ({ page, mockAccount }) => {
  await mockAccount({ existing: true });
  await page.goto(editorProjectUrl);
  await namedButton(page, 'Add a report link').click();
  const added = page.getByRole('group', { name: 'Report 2', exact: true });
  await added.getByLabel('Public report URL', { exact: true }).fill(`at://${owner}/app.bsky.feed.post/3lgone`);
  await added.getByLabel('Report ID', { exact: true }).fill('launch');
  await added.getByLabel('Revision', { exact: true }).fill('1');
  await namedButton(page, 'Review before publishing').click();
  const url = page.getByRole('group', { name: 'Report 2', exact: true }).getByLabel('Public report URL', { exact: true });
  await expect(url).toBeFocused();
  await expect(url).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#reports-1-url-error')).toHaveText('We couldn’t find that record. Check the link and try again.');
});

test('an owner adds, edits and removes funding, each entry approved on its own', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  await page.goto(editorProjectUrl);
  await openTab(page, 'Funding');
  const section = fundingSection(page);
  await expect(section.getByText('No funding yet.', { exact: true })).toBeVisible();
  await section.getByRole('button', { name: 'Add funding', exact: true }).click();
  await fillFunding(page, { year: '2025', amount: '12,000', currency: 'gbp' });
  const publish = section.getByRole('button', { name: 'Publish funding', exact: true });
  await expect(section.locator('.funding-preview')).toContainText('Riverside Trust · 2025 · £12,000');
  await page.getByLabel('Outcome', { exact: true }).selectOption({ label: 'Not funded' });
  await expect(section.getByText('Still public: listed under Other applications on the project page.', { exact: true })).toBeVisible();
  await expect(section.locator('.funding-preview')).toContainText('Not funded');
  await page.getByLabel('Outcome', { exact: true }).selectOption({ label: 'Awarded' });
  await publish.click();
  await expect(section.locator('#funding-approve-error')).toHaveText('Tick the box to approve this entry before publishing.');
  await expect(page.getByLabel('Funder', { exact: true })).toHaveValue('Riverside Trust');
  expect(fundingWrites(account)).toEqual([]);
  await section.getByRole('checkbox', { name: 'I approve this entry for anyone to read.', exact: true }).check();
  await publish.click();
  await expect(section.getByText('Funding entry published.', { exact: true })).toBeFocused();
  await expect(section.getByRole('link', { name: 'See it on the project page', exact: true })).toHaveAttribute('href', `/project/maple-desk.example/${projectKey}`);
  await expect(section.getByRole('heading', { name: 'Awarded', exact: true })).toBeVisible();
  await expect(section.locator('.funding-list li')).toContainText('Riverside Trust · 2025 · £12,000');
  expect(await page.evaluate(() => { let warned = false; const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); warned = e.defaultPrevented; return warned; })).toBe(false);
  const [created] = fundingWrites(account);
  expect(created.action).toBe('createRecord');
  expect(created.body.rkey).toMatch(tid);
  expect(created.body.record).toMatchObject({
    $type: 'org.itfti.funding', project: `at://${owner}/${projectCollection}/${projectKey}`, outcome: 'awarded',
    year: 2025, amount: { value: 12000, currency: 'GBP' },
  });

  await section.getByRole('button', { name: 'Edit Riverside Trust, 2025', exact: true }).click();
  await expect(section.getByRole('heading', { name: 'Edit funding from Riverside Trust, 2025', exact: true })).toBeFocused();
  await page.getByLabel('Outcome', { exact: true }).selectOption({ label: 'Waiting for a decision' });
  await section.getByRole('checkbox', { name: 'I approve this entry for anyone to read.', exact: true }).check();
  await section.getByRole('button', { name: 'Publish changes', exact: true }).click();
  await expect(section.getByText('Funding entry updated.', { exact: true })).toBeVisible();
  const updated = fundingWrites(account)[1];
  expect(updated.action).toBe('putRecord');
  expect(updated.body.swapRecord).toBeTruthy();
  expect(updated.body.record.outcome).toBe('pending');
  expect(updated.body.record.createdAt).toBe(created.body.record.createdAt);

  await expect(section.getByRole('heading', { name: 'Other applications', exact: true })).toBeVisible();
  await section.getByRole('button', { name: 'Remove Riverside Trust, 2025', exact: true }).click();
  await section.getByRole('button', { name: 'Keep entry', exact: true }).click();
  await expect(section.getByRole('button', { name: 'Edit Riverside Trust, 2025', exact: true })).toBeFocused();
  await section.getByRole('button', { name: 'Remove Riverside Trust, 2025', exact: true }).click();
  await section.getByRole('button', { name: 'Remove entry', exact: true }).click();
  await expect(section.getByText('Funding entry removed.', { exact: true })).toBeVisible();
  expect(fundingWrites(account).map(({ action }) => action)).toEqual(['createRecord', 'putRecord', 'deleteRecord']);
  expect(account.listRecords('org.itfti.funding')).toEqual([]);
});

test('an earlier sign-in can still edit projects but is asked to approve funding first', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true, scope: projectOnlyScope });
  await page.goto(editorProjectUrl);
  await expect(projectName(page)).toBeVisible();
  await openTab(page, 'Funding');
  const section = fundingSection(page);
  await section.getByRole('button', { name: 'Add funding', exact: true }).click();
  await expect(section.getByRole('alert')).toHaveText('Funding needs a new approval. Sign in again to add or change funding.');
  await expect(section.getByRole('button', { name: 'Sign in again', exact: true })).toBeVisible();
  await expect(page.getByLabel('Funder', { exact: true })).toHaveCount(0);
  expect(fundingWrites(account)).toEqual([]);
});

test('funding in a draft waits for the project, then each entry is reviewed before publishing', async ({ page, mockAccount }) => {
  const account = await mockAccount();
  await page.goto(newEditorUrl);
  await pasteDraft(page, { ...mapleDraft, theoryOfChange: undefined, funding: [
    { funder: { name: 'Riverside Trust', website: 'https://riverside-trust.example' }, outcome: 'awarded', year: 2025 },
    { funder: { name: 'Hillside Fund', website: 'https://hillside.example' }, outcome: 'rejected' },
  ] });
  await expect(page.locator('.project-import-result')).toContainText('2 funding entries Waiting Review funding');
  await openTab(page, 'Funding · 2 drafts');
  const section = fundingSection(page);
  await expect(section.getByRole('heading', { name: 'Waiting from your draft (2)', exact: true })).toBeVisible();
  await expect(section.locator('.funding-drafts li')).toHaveCount(2);
  await expect(section.locator('.funding-drafts li').first()).toContainText('Riverside Trust');
  // Each draft says whether it has evidence.
  await expect(section.locator('.funding-drafts li').first()).toContainText('No evidence link yet.');
  await expect(section).toContainText('Publish the project details first. Your funding entries wait here until then.');
  // Before the project exists, a draft can only be discarded, not reviewed.
  await expect(section.getByRole('button')).toHaveText(['Discard Riverside Trust', 'Discard Hillside Fund']);
  await openTab(page, 'Details');
  await review(page);
  await approveAndPublish(page, 'Publish project');
  await publishedKey(page);
  expectWrites(account, ['createRecord', projectCollection]);
  await openTab(page, 'Funding · 2 drafts');
  await expect(section.getByRole('heading', { name: 'Waiting from your draft (2)', exact: true })).toBeVisible();
  await section.getByRole('button', { name: 'Review and publish', exact: true }).first().click();
  await expect(page.getByLabel('Funder', { exact: true })).toHaveValue('Riverside Trust');
  await expect(page.getByLabel('Year', { exact: true })).toHaveValue('2025');
  await section.getByRole('checkbox', { name: 'I approve this entry for anyone to read.', exact: true }).check();
  await section.getByRole('button', { name: 'Publish funding', exact: true }).click();
  // The next draft is one step away, said in the same line.
  await expect(section.locator('.funding-next')).toHaveText('Funding entry published. Next waiting: Hillside Fund · Review');
  await expect(section.locator('.funding-next').getByRole('button', { name: 'Review', exact: true })).toBeFocused();
  await expect(tab(page, 'Funding')).toHaveAccessibleName('Funding · 1 draft');
  await section.getByRole('button', { name: 'Discard', exact: true }).click();
  await expect(section.getByRole('heading', { name: /^Waiting from your draft/ })).toHaveCount(0);
  await expect(tab(page, 'Funding')).toHaveAccessibleName('Funding');
  const [written] = fundingWrites(account);
  const projectWrite = account.writes.find(({ body }) => body.collection === projectCollection);
  expect(written.body.record.project).toBe(`at://${owner}/${projectCollection}/${projectWrite.body.rkey}`);
  expect(fundingWrites(account)).toHaveLength(1);
});

test('draft funding shows above an open form, is kept on this device, and the import says where everything went', async ({ page, mockAccount, context }) => {
  const account = await mockAccount({ existing: true });
  const project = account.getRecord(projectCollection, projectKey);
  await page.goto(editorProjectUrl);
  await openTab(page, 'Funding');
  const section = fundingSection(page);
  // The owner had opened Add funding before importing.
  await section.getByRole('button', { name: 'Add funding', exact: true }).click();
  // What is typed in the open form stays when the import adds a draft entry.
  await page.getByLabel('Funder', { exact: true }).fill('Typed before the import');
  await openTab(page, 'Details');
  await pasteDraft(page, { format: mapleDraft.format, projectUri: project.uri, funding: [
    { funder: { name: 'Riverside Trust', website: 'https://riverside-trust.example' }, outcome: 'awarded', year: 2025 },
  ] });
  const result = page.locator('.project-import-result');
  await expect(result.getByRole('heading', { name: 'What your draft brought', exact: true })).toBeVisible();
  await expect(result.getByRole('listitem')).toHaveText(['1 funding entry Waiting Review funding']);
  await expect(page.getByText('Draft imported. Each part is kept on this device until you publish or discard it.', { exact: true })).toBeVisible();
  await result.getByRole('button', { name: 'Review funding', exact: true }).click();
  await expect(tab(page, 'Funding')).toHaveAttribute('aria-selected', 'true');
  await expect(section).toBeFocused();
  await expect(section.getByRole('heading', { name: 'Waiting from your draft (1)', exact: true })).toBeVisible();
  await expect(section.locator('.funding-drafts li')).toContainText('Riverside Trust');
  await expect(section.getByText('On this device', { exact: true })).toBeVisible();
  await expect(section.getByLabel('Funder', { exact: true })).toHaveValue('Typed before the import');

  // A new tab on the same device still has it.
  const again = await context.newPage();
  await mockProjectEditorRequests(again, { siteOrigin: new URL(page.url()).origin, existing: true });
  await again.goto(editorProjectUrl);
  await expect(tab(again, 'Funding')).toHaveAccessibleName('Funding · 1 draft');
  await openTab(again, 'Funding');
  await expect(fundingSection(again).getByRole('heading', { name: 'Waiting from your draft (1)', exact: true })).toBeVisible();
  await fundingSection(again).getByRole('button', { name: 'Discard', exact: true }).click();
  await expect(fundingSection(again).getByRole('heading', { name: /^Waiting from your draft/ })).toHaveCount(0);
  expect(await again.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('itfti.fundingDrafts.')))).toEqual([]);
  expect(fundingWrites(account)).toEqual([]);
});

test('on a page for a project the account doesn\'t run, funding needs an evidence link', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  const project = account.getRecord(projectCollection, projectKey);
  account.store(projectCollection, projectKey, { ...project.value, unclaimed: true });
  await page.goto(editorProjectUrl);
  await openTab(page, 'Funding');
  const section = fundingSection(page);
  await expect(section).toContainText('Each entry needs public evidence.');
  await section.getByRole('button', { name: 'Add funding', exact: true }).click();
  await fillFunding(page);
  await expect(page.getByLabel('Evidence link', { exact: true })).toHaveAttribute('required', '');
  await expect(section.locator('.funding-preview')).toContainText('and an evidence link to see the entry');
  await page.getByLabel('Evidence link', { exact: true }).fill('https://riverside-trust.example/grants/maple-desk');
  await expect(section.locator('.funding-preview')).toContainText('Stated by Fictional Neighbours Network. Not confirmed by Maple Desk.');
  await expect(section.locator('.funding-preview')).toContainText('Riverside Trust');
  await section.getByRole('checkbox', { name: 'I approve this entry for anyone to read.', exact: true }).check();
  await section.getByRole('button', { name: 'Publish funding', exact: true }).click();
  await expect(section.getByText('Funding entry published.', { exact: true })).toBeVisible();
  expect(fundingWrites(account)[0].body.record.evidence).toBe('https://riverside-trust.example/grants/maple-desk');
});

test('the tabs keep typed text when switching, move with the arrow keys, and #handover opens its tab', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  await page.goto(editorProjectUrl);
  const tabs = page.getByRole('tablist', { name: 'Parts of this project' }).getByRole('tab');
  await expect(tabs).toHaveText(['Details', 'Theory of change', 'Funding', 'Handover and removal']);
  await expect(tab(page, 'Details')).toHaveAttribute('aria-selected', 'true');
  // Links and the account line sit outside the tabs.
  await expect(page.getByRole('link', { name: 'Back to your projects', exact: true })).toBeVisible();
  await expect(publicLink(page)).toBeVisible();
  await expect(page.locator('footer.editor-account')).toContainText('Public once published.');
  await expect(page.locator('footer.editor-account')).toContainText('Signed in as @maple-desk.example');

  // Typed text survives a trip to another tab, in both forms.
  await summary(page).fill('Typed before switching tabs.');
  await openTab(page, 'Funding');
  await expect(summary(page)).toBeHidden();
  await fundingSection(page).getByRole('button', { name: 'Add funding', exact: true }).click();
  await page.getByLabel('Funder', { exact: true }).fill('Riverside Trust');
  await openTab(page, 'Details');
  await expect(summary(page)).toHaveValue('Typed before switching tabs.');
  await expect(page.getByLabel('Funder', { exact: true })).toBeHidden();
  await openTab(page, 'Funding');
  await expect(page.getByLabel('Funder', { exact: true })).toHaveValue('Riverside Trust');

  // Arrow keys move between tabs and wrap; Home and End go to either end.
  await tab(page, 'Details').click();
  await tab(page, 'Details').press('ArrowRight');
  await expect(tab(page, 'Theory of change')).toBeFocused();
  await expect(tab(page, 'Theory of change')).toHaveAttribute('aria-selected', 'true');
  await expect(tab(page, 'Theory of change')).toHaveAttribute('tabindex', '0');
  await expect(tab(page, 'Details')).toHaveAttribute('tabindex', '-1');
  await expect(page.getByRole('tabpanel', { name: 'Theory of change' })).toBeVisible();
  await expect(summary(page)).toBeHidden();
  await page.keyboard.press('ArrowLeft');
  await expect(tab(page, 'Details')).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(tab(page, 'Handover and removal')).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Hand this page over', exact: true })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(tab(page, 'Details')).toBeFocused();
  await page.keyboard.press('End');
  await expect(tab(page, 'Handover and removal')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Home');
  await expect(tab(page, 'Details')).toHaveAttribute('aria-selected', 'true');
  await expect(summary(page)).toHaveValue('Typed before switching tabs.');

  // A link to the handover step opens that tab, with its heading focused.
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto(`${editorProjectUrl}#handover`);
  await expect(tab(page, 'Handover and removal')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: 'Hand this page over', exact: true })).toBeFocused();

  // A new project has no handover yet.
  await page.goto(newEditorUrl);
  await expect(tabs).toHaveText(['Details', 'Theory of change', 'Funding']);
  expect(account.writes).toEqual([]);
});

test('tab marks say what a draft brought, the import result opens each tab, and Discard drops each part', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  const project = account.getRecord(projectCollection, projectKey);
  await page.goto(editorProjectUrl);
  await expect(page.getByLabel('Project draft JSON', { exact: true })).toBeHidden();
  await pasteDraft(page, {
    ...mapleDraft, projectUri: project.uri,
    project: { ...mapleDraft.project, summary: 'A drafted summary for the fictional desk.' },
    funding: [{ funder: { name: 'Riverside Trust', website: 'https://riverside-trust.example' }, outcome: 'awarded', year: 2025 }],
  });
  await expect(tab(page, 'Details')).toHaveAccessibleName('Details · from your draft');
  await expect(tab(page, 'Theory of change')).toHaveAccessibleName('Theory of change · 1 draft');
  await expect(tab(page, 'Funding')).toHaveAccessibleName('Funding · 1 draft');
  await expect(tab(page, 'Handover and removal')).toHaveAccessibleName('Handover and removal');
  const result = page.locator('.project-import-result');
  await expect(result).toBeFocused();
  await expect(result.getByRole('listitem')).toHaveText([
    'Project details Updated Review project detailsDiscard the draft details',
    'Theory of change Waiting Review theory of change',
    '1 funding entry Waiting Review funding',
  ]);

  await result.getByRole('button', { name: 'Review theory of change', exact: true }).click();
  await expect(tab(page, 'Theory of change')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#theory-waiting')).toBeFocused();
  await expect(page.locator('#theory-waiting')).toContainText(`Waiting: ${mapleDraft.theoryOfChange.title}, from your draft`);
  await result.getByRole('button', { name: 'Review funding', exact: true }).click();
  await expect(tab(page, 'Funding')).toHaveAttribute('aria-selected', 'true');
  await expect(fundingSection(page)).toBeFocused();
  await result.getByRole('button', { name: 'Review project details', exact: true }).click();
  await expect(tab(page, 'Details')).toHaveAttribute('aria-selected', 'true');
  await expect(projectName(page)).toBeFocused();
  await expect(summary(page)).toHaveValue('A drafted summary for the fictional desk.');
  expect(await storedDraft(page, projectKey)).toMatchObject({
    fields: { summary: 'A drafted summary for the fictional desk.' }, theory: { title: mapleDraft.theoryOfChange.title },
  });

  // Discarding the details puts back the published ones and leaves the theory waiting.
  await namedButton(result, 'Discard the draft details').click();
  await expect(page.locator('.project-import-result .notice')).toHaveText('Draft details discarded.');
  await expect(summary(page)).toHaveValue(project.value.summary);
  await expect(tab(page, 'Details')).toHaveAccessibleName('Details');
  await expect(result.getByRole('listitem')).toHaveCount(2);
  expect(await storedDraft(page, projectKey)).toEqual({ theory: mapleDraft.theoryOfChange });

  await openTab(page, 'Theory of change');
  await namedButton(page.locator('#theory-waiting'), 'Discard').click();
  await expect(page.locator('.tab-notice .notice')).toHaveText('Theory of change draft discarded.');
  await expect(page.locator('#theory-waiting')).toHaveCount(0);
  await expect(tab(page, 'Theory of change')).toHaveAccessibleName('Theory of change');
  await expect(result.getByRole('listitem')).toHaveText(['1 funding entry Waiting Review funding']);
  expect(await storedDraft(page, projectKey)).toBeNull();
  expect(account.writes).toEqual([]);
});

test('a new project keeps its draft details, theory and funding on this device after a reload, until each is discarded', async ({ page, mockAccount }) => {
  const account = await mockAccount();
  await page.goto(newEditorUrl);
  await pasteDraft(page, {
    ...mapleDraft,
    funding: [{ funder: { name: 'Riverside Trust', website: 'https://riverside-trust.example' }, outcome: 'awarded', year: 2025 }],
  });
  await expect(page.getByText('Draft imported. Each part is kept on this device until you publish or discard it.', { exact: true })).toBeVisible();
  // A change to imported details is kept with the draft.
  await projectName(page).fill('Maple Desk, renamed in the draft');
  expect(await storedDraft(page)).toMatchObject({
    fields: { name: 'Maple Desk, renamed in the draft', summary: mapleDraft.project.summary },
    theory: { title: mapleDraft.theoryOfChange.title },
    funding: [{ funder: { name: 'Riverside Trust' } }],
  });

  page.on('dialog', (dialog) => dialog.accept());
  await page.reload();
  await expect(projectName(page)).toHaveValue('Maple Desk, renamed in the draft');
  await expect(summary(page)).toHaveValue(mapleDraft.project.summary);
  await expect(tab(page, 'Details')).toHaveAccessibleName('Details · from your draft');
  await expect(tab(page, 'Theory of change')).toHaveAccessibleName('Theory of change · 1 draft');
  await expect(tab(page, 'Funding')).toHaveAccessibleName('Funding · 1 draft');
  await openTab(page, 'Theory of change');
  await expect(page.locator('#theory-waiting')).toContainText(`Waiting: ${mapleDraft.theoryOfChange.title}, from your draft`);
  await openTab(page, 'Funding');
  await expect(fundingSection(page).getByRole('heading', { name: 'Waiting from your draft (1)', exact: true })).toBeVisible();
  await expect(fundingSection(page).locator('.funding-drafts li')).toContainText('Riverside Trust');

  const result = page.locator('.project-import-result');
  await namedButton(result, 'Discard the draft details').click();
  await expect(projectName(page)).toHaveValue('');
  await openTab(page, 'Theory of change');
  await namedButton(page.locator('#theory-waiting'), 'Discard').click();
  await expect(page.locator('#theory-waiting')).toHaveCount(0);
  // The funding waits until the project exists.
  expect(await storedDraft(page)).toEqual({ funding: [expect.objectContaining({ funder: expect.objectContaining({ name: 'Riverside Trust' }) })] });

  await page.reload();
  await expect(projectName(page)).toHaveValue('');
  await expect(tab(page, 'Details')).toHaveAccessibleName('Details');
  await expect(tab(page, 'Theory of change')).toHaveAccessibleName('Theory of change');
  await expect(tab(page, 'Funding')).toHaveAccessibleName('Funding · 1 draft');
  expect(account.writes).toEqual([]);
});

test('a reconstruction waiting for a project the account now runs says so in its tab and is refused there', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  const previous = account.getRecord(projectCollection, projectKey);
  const project = account.store(projectCollection, projectKey, { ...previous.value, unclaimed: true });
  await page.goto(editorProjectUrl);
  await pasteDraft(page, { format: alderDraft.format, projectUri: project.uri, theoryOfChange: alderDraft.theoryOfChange });
  await expect(tab(page, 'Theory of change')).toHaveAccessibleName('Theory of change · 1 draft');
  // Each tab publishes only its own record: the details still publish.
  await unclaimedBox(page).uncheck();
  await review(page);
  await expect(page.locator('.project-preview-intro')).toContainText('Details only. Other drafts publish from their tabs.');
  await approveAndPublish(page, 'Publish changes');
  await expect(page.getByRole('status').first()).toHaveText('Published. Waiting: your theory of change');
  expectWrites(account, ['putRecord', projectCollection]);
  await openTab(page, 'Theory of change');
  await expect(page.locator('#theory-waiting')).toContainText('Use a stated theory of change');
  await namedButton(page.locator('#theory-waiting'), 'Review and publish').click();
  await expect(page.getByRole('alert')).toHaveText(/Use a stated theory of change/);
  await expect(page.getByRole('heading', { level: 1, name: 'Preview your theory of change' })).toHaveCount(0);
  expectWrites(account, ['putRecord', projectCollection]);
});

test('a new project’s funding drafts can be discarded before the project exists', async ({ page, mockAccount }) => {
  const account = await mockAccount();
  await page.goto(newEditorUrl);
  await pasteDraft(page, { format: alderDraft.format, project: alderDraft.project, funding: [
    { funder: { name: 'Riverside Trust', website: 'https://riverside-trust.example' }, outcome: 'awarded' },
  ] });
  await expect(tab(page, 'Funding')).toHaveAccessibleName('Funding · 1 draft');
  await openTab(page, 'Funding');
  await page.getByRole('button', { name: 'Discard Riverside Trust', exact: true }).click();
  await expect(page.locator('.tab-notice .notice')).toHaveText('Draft entry discarded.');
  await expect(tab(page, 'Funding')).toHaveAccessibleName('Funding');
  expect(account.writes).toEqual([]);
});

test('a public page’s owner links open the editor on the right tab', async ({ page, mockAccount }) => {
  await mockAccount({ existing: true });
  await page.goto(`${editorProjectUrl}#funding`);
  await expect(tab(page, 'Funding')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#funding')).toBeFocused();
  await page.goto(`${editorProjectUrl}#details`);
  await expect(tab(page, 'Details')).toHaveAttribute('aria-selected', 'true');
  await expect(projectName(page)).toBeFocused();
  await page.goto(`${editorProjectUrl}#support`);
  await expect(page.getByLabel('How people can support this project', { exact: true })).toBeFocused();
  await page.goto(`${editorProjectUrl}#reports`);
  await expect(page.locator('#reports')).toBeFocused();
});

test('a reconstruction a claimed page doesn’t show is still listed, marked, and can be removed', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true, withTheories: true });
  await page.goto(editorProjectUrl);
  await openTab(page, 'Theory of change');
  const row = page.locator('.project-versions li').filter({ hasText: 'Inferred Maple theory' });
  await expect(row.locator('.badge', { hasText: 'Hidden' })).toHaveAttribute('title', 'Not shown on the page while it says your account runs the project.');
  await expect(page.locator('.project-versions li').filter({ hasText: 'Earlier Maple theory' }).locator('.badge')).toHaveCount(0);
  await namedButton(row, 'Remove version').click();
  await namedButton(page, 'Delete this version').click();
  await expect(page.getByRole('status').first()).toHaveText('Theory version deleted.');
  expect(account.getRecord(theoryCollection, inferredTheoryKey)).toBeUndefined();
});

test('saying you run a page warns that its reconstructions will stop showing', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true, withTheories: true });
  const previous = account.getRecord(projectCollection, projectKey);
  account.store(projectCollection, projectKey, { ...previous.value, unclaimed: true });
  await page.goto(editorProjectUrl);
  await unclaimedBox(page).uncheck();
  await review(page);
  await expect(page.locator('.project-preview-intro')).toContainText('This hides 1 theory version.');
  expect(account.writes).toEqual([]);
});

test('a stated theory is refused for a page whose account doesn’t run the project', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  const previous = account.getRecord(projectCollection, projectKey);
  const project = account.store(projectCollection, projectKey, { ...previous.value, unclaimed: true });
  await page.goto(editorProjectUrl);
  await openImport(page);
  await page.getByLabel('Project draft JSON', { exact: true }).fill(JSON.stringify({
    format: alderDraft.format, projectUri: project.uri, theoryOfChange: { ...alderDraft.theoryOfChange, view: 'stated' },
  }));
  await namedButton(page, 'Import draft').click();
  await expect(importForm(page).getByRole('alert')).toHaveText('Couldn’t import. This page says you don’t run the project, so its theory of change must be your reconstruction. This draft says it’s the project’s own.');
  expect(account.writes).toEqual([]);
});

test('ticking "I don’t run this project" says the page won’t show a support link', async ({ page, mockAccount }) => {
  await mockAccount({ existing: true });
  await page.goto(editorProjectUrl);
  const note = page.getByText('Pages for projects you don’t run don’t show a support link.', { exact: true });
  await expect(note).toBeHidden();
  await unclaimedBox(page).check();
  await expect(note).toBeVisible();
  await expect(page.getByText('The page says you made it, and your theory shows as a reconstruction. Funding needs evidence links.', { exact: true })).toBeVisible();
  await unclaimedBox(page).uncheck();
  await expect(note).toBeHidden();
});

test('flywheel versions are listed apart from the theory of change', async ({ page, mockAccount }) => {
  await mockAccount({ existing: true, withTheories: true, withFlywheel: true });
  await page.goto(editorProjectUrl);
  await openTab(page, 'Theory of change');
  const theories = page.locator('section.editor-section').filter({ has: page.getByRole('heading', { name: 'Theory of change versions', exact: true }) });
  const flywheels = page.locator('section.editor-section').filter({ has: page.getByRole('heading', { name: 'Flywheel versions', exact: true }) });
  await expect(flywheels.getByRole('link')).toHaveText([mapleFlywheel.title]);
  await expect(theories.getByRole('link', { name: mapleFlywheel.title })).toHaveCount(0);
  await expect(theories.getByRole('link', { name: 'How Maple Desk helps residents' })).toBeVisible();
  // The headings come in that order.
  const headings = await page.locator('section.editor-section h2').allTextContents();
  expect(headings.indexOf('Theory of change versions')).toBeLessThan(headings.indexOf('Flywheel versions'));
});

test('a page without a flywheel lists no flywheel versions', async ({ page, mockAccount }) => {
  await mockAccount({ existing: true, withTheories: true });
  await page.goto(editorProjectUrl);
  await openTab(page, 'Theory of change');
  await expect(page.getByRole('heading', { name: 'Theory of change versions', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Flywheel versions', exact: true })).toHaveCount(0);
});

test('a flywheel draft previews with a Flywheel badge and publishes a flywheel', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  const project = account.getRecord(projectCollection, projectKey);
  const { $type, project: _project, createdAt, updatedAt, ...theoryOfChange } = mapleFlywheel;
  await page.goto(editorProjectUrl);
  await pasteDraft(page, { format: mapleDraft.format, projectUri: project.uri, theoryOfChange });
  // What waits is named as a flywheel wherever it shows.
  await expect(page.locator('.import-parts')).toContainText('Flywheel');
  await expect(page.locator('.import-parts').getByRole('button', { name: 'Review flywheel', exact: true })).toBeVisible();
  await expect(page.locator('.import-parts')).not.toContainText('Theory of change');
  await reviewTheory(page, mapleFlywheel.title, 'Preview your flywheel');
  await expect(page.locator('.project-preview-intro .badge')).toHaveText(['Preview', 'Flywheel']);
  const preview = page.locator('.project-preview');
  await expect(preview.getByRole('heading', { level: 2, name: 'Flywheel: how each turn reinforces the next', exact: true })).toBeVisible();
  await expect(preview.getByRole('region', { name: 'Flywheel diagram' }).locator('svg.toc-loop')).toBeVisible();
  await approveAndPublish(page, 'Publish flywheel');
  await expect(page.getByText('Published to your account.', { exact: true })).toBeVisible();
  expectWrites(account, ['createRecord', theoryCollection]);
  expect(account.writes[0].body.record.focus).toBe('flywheel');
  await expect(page.getByRole('heading', { name: 'Flywheel versions', exact: true })).toBeVisible();
});

test('the details preview shows the theory of change and the flywheel, as the public page does', async ({ page, mockAccount }) => {
  await mockAccount({ existing: true, withTheories: true, withFlywheel: true });
  await page.goto(editorProjectUrl);
  await summary(page).fill('A new summary.');
  await review(page);
  const preview = page.locator('.project-preview');
  await expect(preview.locator('.toc-section > h2')).toHaveText(['Theory of change', 'Flywheel: how each turn reinforces the next']);
  await expect(preview.getByRole('heading', { level: 3 }).filter({ hasText: mapleFlywheel.title })).toBeVisible();
  await expect(preview.getByRole('region', { name: 'Flywheel diagram' }).locator('svg.toc-loop')).toBeVisible();
});

test('the details preview of a page with only a flywheel shows it', async ({ page, mockAccount }) => {
  await mockAccount({ existing: true, withFlywheel: true });
  await page.goto(editorProjectUrl);
  await summary(page).fill('A new summary.');
  await review(page);
  const preview = page.locator('.project-preview');
  await expect(preview.locator('.toc-section > h2')).toHaveText(['Flywheel: how each turn reinforces the next']);
  await expect(preview.getByRole('heading', { level: 3, name: mapleFlywheel.title, exact: true })).toBeVisible();
  await expect(preview.getByRole('region', { name: 'Flywheel diagram' }).locator('svg.toc-loop')).toBeVisible();
});

test('a theory of change draft previews without a Flywheel badge', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true });
  const project = account.getRecord(projectCollection, projectKey);
  await page.goto(editorProjectUrl);
  await pasteDraft(page, { format: mapleDraft.format, projectUri: project.uri, theoryOfChange: mapleDraft.theoryOfChange });
  await reviewTheory(page, mapleDraft.theoryOfChange.title);
  await expect(page.locator('.project-preview-intro .badge')).toHaveText(['Preview']);
});

test('Your projects offers "Manage with Claude or ChatGPT", which opens the focused home section', async ({ page, mockAccount }) => {
  await mockAccount();
  await page.goto('/projects/edit');
  await expect(page.getByRole('link', { name: 'New project', exact: true })).toBeVisible();
  const manage = page.getByRole('link', { name: 'Manage with Claude or ChatGPT', exact: true });
  await expect(manage).toHaveAttribute('href', '/#use-ai');
  await manage.click();
  await expect(page).toHaveURL('/#use-ai');
  const heading = page.getByRole('heading', { level: 2, name: 'Manage your pages with Claude or ChatGPT' });
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
  expect(await heading.evaluate((el) => el.matches(':focus-visible'))).toBe(false);
});
