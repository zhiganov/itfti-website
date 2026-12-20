import { expect, test as base } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import {
  areaPath, indexOrigin, mockAreaRequests, profilePath, profileSupport, projectSupport, repairArea, suggestedArea,
} from '../fixtures/areas-requests.js';
import { editorProjectUrl } from '../fixtures/project-editor-requests.js';
import { owner, projectUrl } from '../fixtures/project-requests.js';

const test = base.extend({
  mockAreas: async ({ page, baseURL }, use) => {
    let state;
    await use(async options => {
      state = await mockAreaRequests(page, { siteOrigin: baseURL, ...options });
      return state;
    });
    expect(state?.errors).toEqual([]);
    expect(state?.unexpected).toEqual([]);
    expect(state?.writes).toEqual([]);
  },
});

const editors = [
  { url: '/edit', label: 'How people can support your work', href: profileSupport, preview: 'Review your public profile' },
  { url: editorProjectUrl, label: 'How people can support this project', href: projectSupport, preview: 'Preview your project' },
];
const supportHint = 'Where you ask for funding, people or advice.';
const screenshotDir = process.env.ITF_AREA_SCREENSHOTS;
const areasInput = page => page.getByLabel('Areas of impact', { exact: true });
const tags = page => page.getByRole('list', { name: 'Areas of impact', exact: true });
const suggestions = page => page.getByRole('group', { name: 'Suggested areas of impact', exact: true });
const button = (page, name) => page.getByRole('button', { name, exact: true });
const heading = (page, name) => page.getByRole('heading', { name, level: 1, exact: true });

async function expectNoOverflow(page, width) {
  await page.evaluate(() => document.fonts.ready);
  const sizes = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(sizes.width).toBe(width);
  expect(sizes.scrollWidth, JSON.stringify(sizes)).toBeLessThanOrEqual(sizes.width);
}

test('public project and profile show support links and route old tags to their normalised area', async ({ page, mockAreas }) => {
  const state = await mockAreas();
  await page.goto(projectUrl);
  await expect(page.getByRole('link', { name: 'Support this project', exact: true })).toHaveAttribute('href', projectSupport);
  const projectTag = tags(page).getByRole('link', { name: /^repair & reuse$/i });
  await expect(projectTag).toHaveAttribute('href', areaPath(repairArea));
  const freshDocument = page.waitForRequest(request => request.isNavigationRequest()
    && new URL(request.url()).pathname === areaPath(repairArea));
  await projectTag.click();
  await freshDocument;
  await expect(page).toHaveURL(areaPath(repairArea));
  await expect(heading(page, repairArea)).toBeVisible();
  const profileLink = page.getByRole('link', { name: state.indexedProfile.displayName, exact: true });
  await expect(profileLink).toHaveAttribute('href', profilePath(owner));
  expect(state.searchRequests).toEqual([{ area: repairArea, cursor: null }]);
  await profileLink.click();
  await expect(page.getByRole('link', { name: 'How to support my work', exact: true })).toHaveAttribute('href', profileSupport);
  // The link goes by DID; once the account is read, the page shows its handle
  // address (#163). Checking the DID address raced that switch.
  await expect(page).toHaveURL('/profile/maple-desk.example');
  await expect(tags(page).getByRole('link', { name: /^repair & reuse$/i })).toHaveAttribute('href', areaPath(repairArea));
});

test('area results append the next page and hide a suppressed DID', async ({ page, mockAreas }) => {
  const hiddenDid = 'did:web:hidden-repair.example';
  const nextDid = 'did:web:repair-library.example';
  const nextCursor = 'next+repair/=';
  const state = await mockAreas({
    searchProfiles({ cursor }, first) {
      if (cursor === null) return {
        profiles: [first, { ...first, did: hiddenDid, handle: 'hidden-repair.example', displayName: 'Hidden repair group' }],
        cursor: nextCursor,
      };
      return {
        profiles: [{ ...first, did: nextDid, handle: 'repair-library.example', displayName: 'Repair Library' }],
        cursor: null,
      };
    },
  });
  await page.route('**/src/moderation.js', route => route.fulfill({
    contentType: 'application/javascript',
    body: `export const suppressedDids = new Set([${JSON.stringify(hiddenDid)}]);
export const contributorHidden = () => false;`,
  }));
  await page.goto(areaPath(repairArea));
  await expect(heading(page, repairArea)).toBeVisible();
  await expect(page.getByText('Projects will appear here once they are indexed.', { exact: true })).toHaveCount(0);
  const first = page.getByRole('link', { name: state.indexedProfile.displayName, exact: true });
  await expect(first).toHaveAttribute('href', profilePath(owner));
  await expect(page.getByText('Hidden repair group', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Repair Library', exact: true })).toHaveCount(0);
  const more = button(page, 'More');
  await expect(more).toBeVisible();
  await more.click();
  await expect(page.getByRole('link', { name: 'Repair Library', exact: true })).toHaveAttribute('href', profilePath(nextDid));
  await expect(first).toBeVisible();
  await expect(more).toBeHidden();
  expect(state.searchRequests).toEqual([{ area: repairArea, cursor: null }, { area: repairArea, cursor: nextCursor }]);
});

test('an area without matching profiles shows the empty state', async ({ page, mockAreas }) => {
  const state = await mockAreas();
  const area = 'wildflower walks';
  await page.goto(areaPath(area));
  await expect(heading(page, area)).toBeVisible();
  await expect(page.getByText('No published profiles use this area yet.', { exact: true })).toBeVisible();
  await expect(button(page, 'More')).toBeHidden();
  expect(state.searchRequests).toEqual([{ area, cursor: null }]);
});

test('an unavailable index can be retried from the area page', async ({ page, mockAreas }) => {
  let unavailable = true;
  const state = await mockAreas({
    searchProfiles: (_, first) => unavailable ? null : { profiles: [first], cursor: null },
  });
  await page.goto(areaPath(repairArea));
  await expect(heading(page, repairArea)).toBeVisible();
  const alert = page.getByRole('alert');
  await expect(alert).toHaveText('Couldn’t load.');
  await expect(page.getByRole('link', { name: 'All profiles', exact: true })).toHaveAttribute('href', '/');
  unavailable = false;
  await button(page, 'Try again').click();
  await expect(page.getByRole('link', { name: state.indexedProfile.displayName, exact: true })).toBeVisible();
  await expect(alert).toHaveCount(0);
  const query = { area: repairArea, cursor: null };
  expect(state.searchRequests).toEqual([query, query]);
});

test('empty, whitespace and malformed area paths never search the index', async ({ page, mockAreas }) => {
  const state = await mockAreas();
  const malformed = '/area/%E0%A4%A';
  // The dev server skips its HTML fallback for malformed escapes. Serve the same
  // app shell while keeping the bad address so the browser exercises the app route.
  const shell = await page.request.get('/');
  expect(shell.status()).toBe(200);
  const html = await shell.text();
  await page.route(url => url.pathname === malformed, route => route.fulfill({ contentType: 'text/html', body: html }));

  for (const url of ['/area', '/area/', '/area/%20%09%C2%A0', '/area/repair/reuse', malformed]) {
    await page.goto(url);
    await expect(heading(page, 'Area not found')).toBeVisible();
    await expect(page.getByRole('link', { name: 'All profiles', exact: true })).toHaveAttribute('href', '/');
    expect(state.searchRequests, url).toEqual([]);
    expect(state.projectRequests, url).toEqual([]);
  }
});

test('suggestion failures are silent and both editors can still review manually entered tags', async ({ page, mockAreas }) => {
  const state = await mockAreas({ suggestionsStatus: 503 });
  for (const editor of editors) {
    const failed = page.waitForEvent('response', {
      predicate: response => response.url() === `${indexOrigin}/api/areas` && response.status() === 503,
    });
    await page.goto(editor.url);
    await failed;
    await expect(areasInput(page)).toBeEditable();
    await expect(suggestions(page)).toBeHidden();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByRole('status')).toHaveCount(0);
    await areasInput(page).fill('Local Tool Libraries');
    await button(page, 'Review before publishing').click();
    await expect(heading(page, editor.preview)).toBeVisible();
    await expect(tags(page).getByRole('link', { name: 'local tool libraries', exact: true })).toHaveAttribute('href', areaPath('local tool libraries'));
    page.once('dialog', dialog => dialog.accept());
  }
  expect(state.suggestionRequests).toEqual(['', '']);
});

for (const [width, height] of [[390, 844], [1280, 900]]) {
  test(`both editors and an area page fit at ${width}px`, async ({ page, mockAreas }) => {
    let releaseSuggestions;
    const suggestionsReady = new Promise(resolve => { releaseSuggestions = resolve; });
    const state = await mockAreas({ suggestionsReady });
    await page.setViewportSize({ width, height });
    if (screenshotDir) await mkdir(screenshotDir, { recursive: true });

    for (const [visit, editor] of editors.entries()) {
      const input = areasInput(page);
      const draft = 'Repair   &   REUSE\n\nFood  SHARING\nFOOD sharing';
      const support = page.getByLabel(editor.label, { exact: true });
      try {
        await page.goto(editor.url, { waitUntil: 'domcontentloaded' });
        await expect(input).toBeEditable();
        await input.fill(draft);
      } finally {
        releaseSuggestions();
      }
      const add = button(suggestions(page), suggestedArea);
      await expect(add).toBeVisible();
      await expect(input).toHaveValue(draft);
      await expect(support).toHaveValue(editor.href);
      await expect(support).toHaveAccessibleDescription(supportHint);
      await expectNoOverflow(page, width);
      if (screenshotDir && visit === 0) await page.screenshot({ path: `${screenshotDir}/areas-form-${width}.png`, fullPage: true });

      await add.click();
      await expect(input).toHaveValue(`${draft}\n${suggestedArea}`);
      await support.fill('http://example.org/support');
      await button(page, 'Review before publishing').click();
      await expect(page.getByRole('alert')).toHaveText('The support link must start with https://');
      await support.fill(editor.href);
      await button(page, 'Review before publishing').click();
      await expect(heading(page, editor.preview)).toBeVisible();
      await expect(tags(page).getByRole('link')).toHaveText([repairArea, 'food sharing', suggestedArea]);
      await button(page, 'Back to editing').first().click();
      await expect(button(suggestions(page), 'public-interest technology')).toBeVisible();
      expect(state.suggestionRequests).toHaveLength(visit + 1);
      page.once('dialog', dialog => dialog.accept());
    }

    await page.goto(areaPath(repairArea));
    await expect(heading(page, repairArea)).toBeVisible();
    await expect(page.getByRole('link', { name: state.indexedProfile.displayName, exact: true })).toBeVisible();
    await expectNoOverflow(page, width);
    if (screenshotDir) await page.screenshot({ path: `${screenshotDir}/area-page-${width}.png`, fullPage: true });
  });
}

test('an area page lists its projects, including those held by accounts without a profile', async ({ page, mockAreas }) => {
  const noProfileDid = 'did:web:tool-library.example';
  const hiddenDid = 'did:web:hidden-repair.example';
  const state = await mockAreas({
    searchProfiles: () => ({ profiles: [], cursor: null }),
    searchProjects({ cursor }, first) {
      if (cursor === null) return {
        projects: [
          first,
          { ...first, did: noProfileDid, key: '3mwcj3b6uak2h', handle: 'tool-library.example', displayName: '',
            record: { ...first.record, name: 'Tool Library', status: 'paused', summary: 'Lend tools.\nSecond line.', unclaimed: true } },
          { ...first, did: hiddenDid, key: '3mwcj3b6uak2i', record: { ...first.record, name: 'Hidden project' } },
          { ...first, key: '3mwcj3b6uak2j', record: { ...first.record, name: 'Moved project', movedTo: first.uri } },
          { ...first, key: '3mwcj3b6uak2k', record: { ...first.record, name: '' } },
        ],
        cursor: 'next',
      };
      return { projects: [first, { ...first, key: '3mwcj3b6uak2m', record: { ...first.record, name: 'Repair Café' } }], cursor: null };
    },
  });
  await page.route('**/src/moderation.js', route => route.fulfill({
    contentType: 'application/javascript',
    body: `export const suppressedDids = new Set([${JSON.stringify(hiddenDid)}]);
export const contributorHidden = () => false;`,
  }));
  await page.goto(areaPath(repairArea));
  const projects = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Published projects', exact: true }) });
  await expect(projects.getByRole('link', { name: 'Maple Desk', exact: true })).toHaveAttribute('href', projectUrl);
  const toolLibrary = projects.locator('li').filter({ has: page.getByRole('link', { name: 'Tool Library', exact: true }) });
  await expect(toolLibrary.getByRole('link')).toHaveAttribute('href', `/project/${encodeURIComponent(noProfileDid)}/3mwcj3b6uak2h`);
  await expect(toolLibrary).toContainText('· paused');
  await expect(toolLibrary.locator('.project-list-summary')).toHaveText('Lend tools.');
  await expect(toolLibrary).toContainText('By @tool-library.example');
  await expect(toolLibrary.locator('.badge')).toHaveText('Not by the project');
  await expect(projects.locator('li').first()).toContainText('By Maple Desk volunteers (@maple-desk.example)');
  await expect(projects.locator('li').first().locator('.badge')).toHaveCount(0);
  for (const name of ['Hidden project', 'Moved project']) await expect(page.getByText(name)).toHaveCount(0);
  await expect(projects.locator('li')).toHaveCount(2);
  await expect(page.getByText('No published profiles use this area yet.', { exact: true })).toBeVisible();
  await button(page, 'More').click();
  await expect(projects.getByRole('link', { name: 'Repair Café', exact: true })).toBeVisible();
  await expect(projects.locator('li')).toHaveCount(3);
  await expect(button(page, 'More')).toBeHidden();
  expect(state.projectRequests).toEqual([{ area: repairArea, cursor: null }, { area: repairArea, cursor: 'next' }]);
});

test('an area without projects says so, and a project index failure leaves profiles working', async ({ page, mockAreas }) => {
  let unavailable = true;
  const state = await mockAreas({ searchProjects: ({ area }, first) => unavailable ? null : { projects: area === repairArea ? [first] : [], cursor: null } });
  await page.goto(areaPath(repairArea));
  await expect(page.getByRole('alert')).toHaveText('Couldn’t load.');
  await expect(page.getByRole('link', { name: state.indexedProfile.displayName, exact: true })).toBeVisible();
  unavailable = false;
  await button(page, 'Try again').click();
  await expect(page.getByRole('link', { name: 'Maple Desk', exact: true })).toBeVisible();
  await page.goto(areaPath('wildflower walks'));
  await expect(page.getByText('No published projects use this area yet.', { exact: true })).toBeVisible();
  await expect(button(page, 'More')).toBeHidden();
});
