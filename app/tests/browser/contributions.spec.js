import { expect, test as base } from '@playwright/test';
import mapleDesk from '../fixtures/maple-desk.json' with { type: 'json' };
import { owner, projectCollection, projectKey, projectUrl } from '../fixtures/project-requests.js';
import { contributionCollection, contributor, mockProjectEditorRequests, noContributionScope, reader } from '../fixtures/project-editor-requests.js';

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
const readerProfile = `/profile/${encodeURIComponent(reader)}`;
const confirmUrl = `/contributions/new?project=${encodeURIComponent(projectUri)}`;

// The project names the reader; the reader is signed in on this device.
async function named(page, mockAccount, options = {}) {
  const account = await mockAccount({ existing: true, signedInAs: reader, ...options });
  const old = account.getRecord(projectCollection, projectKey);
  account.store(projectCollection, projectKey, { ...old.value, contributors: [reader] });
  await page.goto('/');
  await page.evaluate((did) => localStorage.setItem('itfti.signedInDid', did), reader);
  return account;
}

test('a named person confirms their part, and it shows as confirmed on their profile and the project page', async ({ page, mockAccount }) => {
  const account = await named(page, mockAccount);
  await page.goto(readerProfile);
  const section = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Named as a contributor', exact: true }) });
  await expect(section).toContainText('These projects name this person as a contributor. Where they’ve confirmed it, their part is shown.');
  await expect(section).toContainText('Named by the project; not confirmed.');
  await page.getByRole('complementary', { name: 'For you only' }).getByRole('link', { name: `Confirm your part in ${mapleDesk.project.name}` }).click();

  await expect(page).toHaveURL(confirmUrl);
  await expect(page.getByRole('heading', { level: 1, name: `Your part in ${mapleDesk.project.name}` })).toBeVisible();
  await expect(page.locator('.contribution-lede')).toHaveText(`Say what you did for ${mapleDesk.project.name}. Confirmed on the project page`);
  await expect(page.getByRole('heading', { level: 2, name: 'Preview', exact: true })).toBeVisible();
  await page.getByLabel('What you did', { exact: true }).fill('One editing pass on the meeting guide');
  await page.getByLabel('Kind of work').selectOption('docs');
  await page.getByLabel('From').fill('2025-03');
  const preview = page.locator('.contribution-preview');
  await expect(preview).toContainText('Confirmed: One editing pass on the meeting guide');
  await expect(preview).toContainText('Docs · Done · From March 2025');
  await page.getByRole('button', { name: 'Publish your part' }).click();
  await expect(page.getByText('Tick the approval box to publish your part.')).toBeVisible();
  expect(account.writes).toEqual([]);
  await page.getByLabel('I approve this for anyone to read.').check();
  await page.getByRole('button', { name: 'Publish your part' }).click();
  await expect(page.locator('main .badge', { hasText: 'Confirmed' })).toHaveText('Confirmed');
  expect(account.writes).toHaveLength(1);
  expect(account.writes[0]).toMatchObject({ action: 'createRecord', body: { repo: reader, collection: contributionCollection, record: {
    $type: contributionCollection, project: { name: mapleDesk.project.name, uri: projectUri },
    role: 'One editing pass on the meeting guide', kind: 'docs', status: 'done', periodStart: '2025-03-01T00:00:00.000Z',
  } } });

  await page.getByRole('link', { name: 'See on your profile' }).click();
  await expect(section).toContainText('Confirmed: One editing pass on the meeting guide');
  await expect(section).not.toContainText('not confirmed');
  await expect(page.getByRole('complementary', { name: 'For you only' }).getByRole('link', { name: `Remove your part in ${mapleDesk.project.name}` })).toHaveAttribute('href', `${confirmUrl}&remove=1`);
  await expect(section).toContainText('Docs · Done · From March 2025');

  await page.goto(projectUrl);
  const contributors = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Contributors', exact: true }) });
  await expect(contributors.getByRole('listitem')).toContainText('@reader.example');
  await expect(contributors.getByRole('listitem')).toContainText('Confirmed: One editing pass on the meeting guide');
});

test('a published part can be removed, asked in place', async ({ page, mockAccount }) => {
  const account = await named(page, mockAccount);
  account.store(contributionCollection, '3mwcj3b6uak5a', {
    $type: contributionCollection, project: { name: mapleDesk.project.name, uri: projectUri },
    role: 'Fixed the printer', kind: 'maintenance', status: 'historical', createdAt: '2026-12-01T10:00:00Z',
  }, reader);
  await page.goto(confirmUrl);
  await expect(page.locator('main')).toContainText('Confirmed: Fixed the printer');
  await expect(page.getByRole('button', { name: 'Publish your part' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  const question = page.getByRole('group', { name: `Remove your part in ${mapleDesk.project.name}?` });
  await expect(question.getByRole('button', { name: 'Remove', exact: true })).toBeFocused();
  await question.getByRole('button', { name: 'Keep', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Remove', exact: true })).toBeFocused();
  expect(account.writes).toEqual([]);
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await question.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(page.getByText(`Removed your part in ${mapleDesk.project.name}.`)).toBeVisible();
  await expect(page.getByRole('link', { name: `Confirm your part in ${mapleDesk.project.name}` })).toHaveAttribute('href', confirmUrl);
  expect(account.writes).toMatchObject([{ action: 'deleteRecord', body: { repo: reader, collection: contributionCollection, rkey: '3mwcj3b6uak5a' } }]);
});

test('a part for a project that doesn’t name them shows under Other contributions', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true, signedInAs: reader });
  account.store(contributionCollection, '3mwcj3b6uak5b', {
    $type: contributionCollection, project: { name: mapleDesk.project.name, uri: projectUri },
    role: 'Ran a repair evening', kind: 'facilitation', status: 'done', createdAt: '2026-12-01T10:00:00Z',
  }, reader);
  await page.goto(readerProfile);
  const other = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Other contributions', exact: true }) });
  await expect(other).toContainText('Ran a repair evening');
  await expect(other).toContainText(`Described by them. ${mapleDesk.project.name} doesn’t list them as a contributor.`);
  await expect(other.getByRole('link', { name: /Remove your part/ })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Named as a contributor' })).toHaveCount(0);
  // The project page lists only people it names.
  await page.goto(projectUrl);
  await expect(page.getByRole('heading', { name: 'Contributors', exact: true })).toHaveCount(0);
});

test('Other contributions shows the project’s live name, not the copy saved in the part (#162)', async ({ page, mockAccount }) => {
  const account = await mockAccount({ existing: true, signedInAs: reader });
  account.store(contributionCollection, '3mwcj3b6uak5b', {
    $type: contributionCollection, project: { name: 'Old Maple name', uri: projectUri },
    role: 'Ran a repair evening', kind: 'facilitation', status: 'done', createdAt: '2026-12-01T10:00:00Z',
  }, reader);
  await page.goto(readerProfile);
  const other = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Other contributions', exact: true }) });
  await expect(other.getByRole('link', { name: mapleDesk.project.name, exact: true })).toBeVisible();
  await expect(other).toContainText(`Described by them. ${mapleDesk.project.name} doesn’t list them as a contributor.`);
  await expect(other).not.toContainText('Old Maple name');
});

test('an earlier sign-in is asked to approve contributions first', async ({ page, mockAccount }) => {
  await named(page, mockAccount, { scope: noContributionScope });
  await page.goto(confirmUrl);
  await expect(page.getByText('This needs a new approval.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Allow access' })).toBeVisible();
});

test('the project page shows only parts that point at it', async ({ page, mockAccount }) => {
  const account = await named(page, mockAccount);
  account.store(contributionCollection, '3mwcj3b6uak5c', {
    $type: contributionCollection, project: { name: 'Elsewhere', uri: `at://${contributor}/${projectCollection}/3mwcj3b6uak5d` },
    role: 'Something else', kind: 'other', status: 'done', createdAt: '2026-12-01T10:00:00Z',
  }, reader);
  await page.goto(projectUrl);
  const contributors = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Contributors', exact: true }) });
  await expect(contributors).toContainText('@reader.example');
  await expect(contributors).not.toContainText('Confirmed');
});

test('a part can be changed, keeping its address, and a link can open removal straight away', async ({ page, mockAccount }) => {
  const account = await named(page, mockAccount);
  account.store(contributionCollection, '3mwcj3b6uak5a', {
    $type: contributionCollection, project: { name: mapleDesk.project.name, uri: projectUri },
    role: 'Fixd the printer', kind: 'maintenance', status: 'historical', createdAt: '2026-12-01T10:00:00Z',
  }, reader);
  await page.goto(`${confirmUrl}&remove=1`);
  await expect(page.getByRole('group', { name: `Remove your part in ${mapleDesk.project.name}?` }).getByRole('button', { name: 'Remove', exact: true })).toBeFocused();
  await page.getByRole('button', { name: 'Keep', exact: true }).click();
  await page.getByRole('button', { name: 'Change', exact: true }).click();
  const role = page.getByLabel('What you did', { exact: true });
  await expect(role).toHaveValue('Fixd the printer');
  await role.fill('');
  await page.getByLabel('I approve this for anyone to read.').check();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(role).toBeFocused();
  await expect(role).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#role-error')).toHaveText('Say what you did.');
  await role.fill('Fixed the printer');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Published to your account.')).toBeVisible();
  expect(account.writes).toHaveLength(1);
  expect(account.writes[0]).toMatchObject({ action: 'putRecord', body: { rkey: '3mwcj3b6uak5a', record: { role: 'Fixed the printer', createdAt: '2026-12-01T10:00:00Z' } } });
  expect(account.writes[0].body.record.updatedAt).toBeTruthy();
});

test('the approval error sits under the box, and Until before From is caught on its field', async ({ page, mockAccount }) => {
  await named(page, mockAccount);
  await page.goto(confirmUrl);
  await page.getByLabel('What you did', { exact: true }).fill('Ran the stall');
  await page.getByLabel('From').fill('2025-06');
  await page.getByLabel('Until').fill('2025-01');
  await page.getByRole('button', { name: 'Publish your part' }).click();
  await expect(page.getByLabel('Until')).toBeFocused();
  await expect(page.locator('#until-error')).toHaveText('Until must be after From.');
  await page.getByLabel('Until').fill('2025-09');
  await page.getByRole('button', { name: 'Publish your part' }).click();
  const box = page.getByLabel('I approve this for anyone to read.');
  await expect(box).toBeFocused();
  await expect(box).toHaveAccessibleDescription('Tick the approval box to publish your part.');
});

test('the preview for a project that doesn’t name you shows it as Other contributions would', async ({ page, mockAccount }) => {
  await mockAccount({ existing: true, signedInAs: reader });
  await page.goto(confirmUrl);
  await expect(page.locator('.contribution-lede')).toHaveText(`${mapleDesk.project.name} doesn’t list you. Your part shows on your profile only.`);
  await page.getByLabel('What you did', { exact: true }).fill('Ran a repair evening');
  const preview = page.locator('.contribution-preview');
  await expect(preview).toContainText(`Described by them. ${mapleDesk.project.name} doesn’t list them as a contributor.`);
  await expect(preview).not.toContainText('Confirmed');
});

test('changing a part keeps fields the form doesn’t show, and a stale removal link says so', async ({ page, mockAccount }) => {
  const account = await named(page, mockAccount);
  account.store(contributionCollection, '3mwcj3b6uak5f', {
    $type: contributionCollection, project: { name: mapleDesk.project.name, uri: projectUri },
    role: 'Ran the stall', kind: 'stewardship', status: 'paused', links: ['https://example.org/stall'], sharedWith: [owner],
    createdAt: '2026-12-01T10:00:00Z',
  }, reader);
  await page.goto(confirmUrl);
  await page.getByRole('button', { name: 'Change', exact: true }).click();
  // Values written elsewhere stay selected.
  await expect(page.getByLabel('Kind of work')).toHaveValue('stewardship');
  await expect(page.getByLabel('Status')).toHaveValue('paused');
  await page.getByLabel('More detail').fill('x'.repeat(501));
  await page.getByLabel('I approve this for anyone to read.').check();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.locator('#summary-error')).toHaveText('Keep more detail to 500 characters.');
  await page.getByLabel('More detail').fill('Every Saturday.');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Published to your account.')).toBeVisible();
  expect(account.writes[0].body.record).toMatchObject({
    role: 'Ran the stall', kind: 'stewardship', status: 'paused', summary: 'Every Saturday.',
    links: ['https://example.org/stall'], sharedWith: [owner],
  });
  // The published view offers both steps.
  await expect(page.getByRole('button', { name: 'Remove', exact: true })).toBeVisible();
  await expect(page.locator('main .badge', { hasText: 'Confirmed' })).toHaveText('Confirmed');
});

test('a removal link for a part already removed says there is none', async ({ page, mockAccount }) => {
  await named(page, mockAccount);
  await page.goto(`${confirmUrl}&remove=1`);
  await expect(page.getByText(`You have no part published in ${mapleDesk.project.name}.`)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Publish your part' })).toBeVisible();
});

test('a moved page sends you to its new page instead of taking a part', async ({ page, mockAccount }) => {
  const account = await named(page, mockAccount);
  const old = account.getRecord(projectCollection, projectKey);
  account.store(projectCollection, projectKey, { ...old.value, contributors: [reader], movedTo: `at://${contributor}/${projectCollection}/3mwcj3b6uak5g` });
  await page.goto(confirmUrl);
  await expect(page.getByText(`${mapleDesk.project.name} moved to a new page.`)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Go to the new page' })).toHaveAttribute('href', `/contributions/new?project=${encodeURIComponent(`at://${contributor}/${projectCollection}/3mwcj3b6uak5g`)}`);
  await expect(page.getByRole('button', { name: 'Publish your part' })).toHaveCount(0);
});
