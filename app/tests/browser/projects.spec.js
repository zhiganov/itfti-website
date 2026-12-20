import { expect, test } from '@playwright/test';
import mapleDesk from '../fixtures/maple-desk.json' with { type: 'json' };
import { contributor, handleProjectUrl, mockProjectRequests, mockSession, mockSpaceWrites, owner, projectKey, projectUrl, earlierKeys, inferredTheoryKey, movedKey, recentKey, theoryCollection, projectCollection, fundingCollection } from '../fixtures/project-requests.js';

const mermaidModule = /\/(?:\.vite\/deps\/mermaid\.js|assets\/mermaid\.core-[^/]+\.js)(?:\?|$)/;
const claims = (page) => page.getByRole('list', { name: 'Theory of change in words' });
const statedTheory = (page) => page.locator('section').filter({
  has: page.getByRole('heading', { level: 2, name: 'Theory of change', exact: true }),
});

for (const [width, direction] of [[390, 'TD'], [1280, 'LR']]) {
  test(`Maple Desk renders text first and a ${direction} diagram at ${width}px`, async ({ page }) => {
    const seen = await mockProjectRequests(page);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    let releaseMermaid;
    const ready = new Promise(resolve => { releaseMermaid = resolve; });
    await page.route(mermaidModule, async (route) => {
      await ready;
      await route.continue();
    });
    await page.setViewportSize({ width, height: 900 });
    const stated = statedTheory(page);
    try {
      await page.goto(`/project/maple-desk.example/${projectKey}`, { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('heading', { name: 'Maple Desk', exact: true })).toBeVisible();
      await expect(page.getByText('Named by the project', { exact: true })).toBeVisible();
      await expect(page.getByRole('link', { name: '@mira.example' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Project website', exact: true })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Support this project' })).toBeVisible();
      // The words are folded under the diagram, and still on the page without it.
      await expect(claims(page)).toBeHidden();
      await stated.getByText('All links as text (7)', { exact: true }).click();
      await expect(claims(page).getByRole('listitem')).toHaveCount(7);
      await expect(stated.getByText('7 links. Supported: 1 · Partly supported: 1 · Not enough evidence: 1 · Evidence conflicts: 1 · Not checked yet: 3.')).toBeVisible();
      // Each link is one short line; its full wording and details unfold inside it.
      const first = claims(page).getByRole('listitem').first();
      await expect(first.locator('summary')).toHaveText('Weekly drop-in workshops → Residents get help with council forms · Supported');
      await first.locator('summary').click();
      await expect(first).toContainText('How:');
      await expect(stated.getByText('The author’s judgement, not measurements.', { exact: true })).toBeVisible();
      await expect(stated.getByText(/We do not know whether workshop participants/)).toBeVisible();
      await expect(page.locator('.toc-diagram svg')).toHaveCount(0);
    } finally {
      releaseMermaid();
    }
    const diagram = page.getByRole('region', { name: 'Theory of change diagram' });
    await expect(diagram).toHaveAttribute('data-direction', direction);
    await expect(diagram.locator('svg')).toBeVisible();
    const sizes = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth }));
    expect(sizes.scrollWidth, JSON.stringify(sizes)).toBeLessThanOrEqual(sizes.width);
    expect(seen.every(entry => entry.method === 'GET')).toBe(true);
    expect(errors).toEqual([]);
  });
}

test('a Mermaid load failure keeps the complete text', async ({ page }) => {
  await mockProjectRequests(page);
  await page.route(mermaidModule, route => route.abort());
  await page.goto(projectUrl);
  await expect(page.getByText("The diagram couldn't be drawn. Every link is in words below.", { exact: true })).toBeVisible();
  // The words open by themselves when the diagram can't be drawn.
  await expect(claims(page).getByRole('listitem')).toHaveCount(7);
  await expect(page.locator('.toc-diagram svg')).toHaveCount(0);
});

test('a link’s fold shows its nodes’ notes, and a non-HTTPS source stays as text', async ({ page }) => {
  const links = structuredClone(mapleDesk.theory.links);
  links[0].evidence[1].url = 'http://example.org/maple-desk/workshop-notes';
  await mockProjectRequests(page, { theory: { links } });
  await page.goto(projectUrl);
  await statedTheory(page).getByText('All links as text (7)', { exact: true }).click();
  const first = claims(page).getByRole('listitem').first();
  await first.locator('summary').click();
  await expect(first).toContainText('Weekly drop-in workshops: Residents can bring council forms to a workshop.');
  await expect(first.getByRole('link', { name: 'Attendance log (January to June)', exact: true }))
    .toHaveAttribute('href', 'https://example.org/maple-desk/attendance');
  await expect(first.getByRole('link', { name: 'Workshop notes', exact: true })).toHaveCount(0);
  await expect(first).toContainText('Workshop notes');
});

test('an invalid project shows an explanation', async ({ page }) => {
  await mockProjectRequests(page, { project: { name: null } });
  await page.goto(projectUrl);
  await expect(page.getByRole('heading', { name: "This project record can't be shown" })).toBeVisible();
});

test('a moved project only directs people to its replacement', async ({ page }) => {
  // The replacement says it started from the moved page, so the move is real.
  const seen = await mockProjectRequests(page, { project: { movedFrom: `at://${owner}/${projectCollection}/${movedKey}` } });
  await page.goto(`/project/${encodeURIComponent(owner)}/${movedKey}`);
  await expect(page.getByRole('heading', { name: 'This page moved' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Go to Maple Desk' })).toHaveAttribute('href', handleProjectUrl);
  await expect(page.locator('main .lede')).toHaveText('Go to Maple Desk');
  await expect(page.getByText('Now held by @maple-desk.example', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Theory of change', exact: true })).toHaveCount(0);
  expect(seen.some(entry => entry.collection === theoryCollection)).toBe(false);
});

test('a move the new page doesn’t confirm names no page', async ({ page }) => {
  // The page it points at never started from it: any holder can write movedTo.
  await mockProjectRequests(page);
  await page.goto(`/project/${encodeURIComponent(owner)}/${movedKey}`);
  await expect(page.getByRole('heading', { name: 'This page moved' })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Go to / })).toHaveCount(0);
  await expect(page.locator('main .lede')).toHaveCount(0);
});

test('earlier versions and readings belong to the selected project', async ({ page }) => {
  const seen = await mockProjectRequests(page);
  await page.goto(projectUrl);
  await expect(page.getByRole('heading', { name: 'How Maple Desk helps residents' })).toBeVisible();
  const versions = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Earlier versions' }) });
  await expect(versions.getByRole('link')).toHaveText([/November theory/, /October theory/]);
  await expect(page.getByText('Reconstructed by @withdrawn.example (withdrawn by its author)', { exact: true })).toBeVisible();
  await expect(page.getByText('Reconstructed by @unrelated.example', { exact: true })).toHaveCount(0);
  const reading = page.getByText('Reconstructed by @reader.example', { exact: true });
  await reading.click();
  await expect(page.getByRole('heading', { name: 'A different way to read the work' })).toBeVisible();
  const readings = seen.filter(entry => entry.path.endsWith('.getRecord') && entry.collection === theoryCollection);
  expect(readings.map(entry => entry.cid)).toEqual([null, null, null]);
  await versions.getByRole('link', { name: /November theory/ }).click();
  await expect(page).toHaveURL(`${handleProjectUrl}/toc/${earlierKeys[0]}`);
  await expect(statedTheory(page).getByRole('heading', { name: 'November theory', exact: true })).toBeVisible();
  await expect(statedTheory(page).locator('time')).toHaveAttribute('datetime', '2026-11-19T12:00:00Z');
  await expect(page.getByRole('heading', { name: 'How Maple Desk helps residents' })).toHaveCount(0);
});

test('an edited reading shows a change notice without its content', async ({ page }) => {
  await mockProjectRequests(page, { editedReading: true });
  await page.goto(projectUrl);
  const readings = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Reconstructed by others', exact: true }) });
  await expect(readings.locator('.badge')).toHaveText('Not confirmed by Maple Desk');
  await expect(readings.getByText('Reconstructed by @reader.example (changed by its author since the project listed it)', { exact: true })).toBeVisible();
  await expect(readings.getByText('Reconstructed by @reader.example (withdrawn by its author)', { exact: true })).toHaveCount(0);
  await expect(readings.locator('details')).toHaveCount(0);
  await expect(readings.getByText('A revised reading', { exact: true })).toHaveCount(0);
});

test('the current theory opens at its own address with its date', async ({ page }) => {
  await mockProjectRequests(page);
  await page.goto(`${projectUrl}/toc/${recentKey}`);
  const theory = statedTheory(page);
  await expect(theory.getByRole('heading', { name: 'How Maple Desk helps residents', exact: true })).toBeVisible();
  const date = theory.locator('time');
  await expect(date).toBeVisible();
  await expect(date).toHaveAttribute('datetime', '2026-12-04T10:00:00Z');
  await expect(date).toContainText('2026');
});

test('unclaimed pages show the holder’s matching theories and keep the notice on earlier versions', async ({ page }) => {
  await mockProjectRequests(page, { project: { unclaimed: true } });
  await page.goto(projectUrl);
  await expect(page.getByRole('heading', { name: 'Theory of change, reconstructed by Fictional account', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Unlisted reading', exact: true })).toBeVisible();
  const disclosure = page.getByRole('complementary', { name: 'Unclaimed project', exact: true });
  await expect(disclosure).toContainText("Maple Desk hasn't claimed it and didn't write the theory of change below.");
  await expect(page.getByRole('heading', { name: 'Reconstructed by others', exact: true })).toHaveCount(0);
  const versions = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Earlier versions', exact: true }) });
  await expect(versions.getByRole('link')).toHaveText([/How Maple Desk helps residents/, /November theory/, /October theory/]);
  await versions.getByRole('link', { name: /November theory/ }).click();
  await expect(page).toHaveURL(`${handleProjectUrl}/toc/${earlierKeys[0]}`);
  await expect(disclosure).toBeVisible();
  await expect(page.getByRole('heading', { name: 'November theory', exact: true })).toBeVisible();
  await expect(page.locator('main time')).toHaveAttribute('datetime', '2026-11-19T12:00:00Z');
});

test('an ordinary project does not expose the holder’s inferred theory at its own address', async ({ page }) => {
  await mockProjectRequests(page);
  await page.goto(`${projectUrl}/toc/${inferredTheoryKey}`);
  await expect(page.getByText('No stated theory of change at this address.', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Unlisted reading', exact: true })).toHaveCount(0);
  await expect(page.getByRole('complementary', { name: 'Unclaimed project', exact: true })).toHaveCount(0);
});

test('suppressed project owners are hidden before fetching their project', async ({ page }) => {
  const seen = await mockProjectRequests(page);
  await page.route('**/src/moderation.js', route => route.fulfill({
    contentType: 'application/javascript',
    body: `export const suppressedDids = new Set([${JSON.stringify(owner)}]);
export const contributorHidden = () => false;`,
  }));
  await page.goto(projectUrl);
  await expect(page.getByRole('heading', { name: 'This project is unavailable on ItFtI' })).toBeVisible();
  expect(seen).toEqual([]);
});

test('home and profile skip Mermaid and profiles link only current projects', async ({ page }) => {
  await mockProjectRequests(page, { theories: false });
  const mermaidRequests = [];
  page.on('request', request => { if (mermaidModule.test(request.url())) mermaidRequests.push(request.url()); });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.goto(`/profile/${encodeURIComponent(owner)}`);
  const listing = page.getByRole('link', { name: 'Maple Desk', exact: true });
  await expect(listing).toHaveAttribute('href', handleProjectUrl);
  await expect(page.getByRole('link', { name: 'Old Maple Desk' })).toHaveCount(0);
  expect(mermaidRequests).toEqual([]);
  await listing.click();
  await expect(page.getByRole('heading', { name: 'Maple Desk', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Theory of change', exact: true })).toHaveCount(0);
  expect(mermaidRequests).toEqual([]);
});

test('a profile lists the projects that name its owner, and only they see how to be hidden', async ({ page }) => {
  await mockProjectRequests(page, { theories: false });
  const profileUrl = `/profile/${encodeURIComponent(contributor)}`;
  await page.goto(profileUrl);
  const named = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Named as a contributor', exact: true }) });
  await expect(named.getByRole('link', { name: 'Maple Desk', exact: true })).toHaveAttribute('href', projectUrl);
  await expect(named).toContainText('These projects name this person as a contributor. Where they’ve confirmed it, their part is shown.');
  await expect(named).toContainText('Named by the project; not confirmed.');
  // This account has no ItFtI profile, so the page says where the list comes from.
  await expect(named).toContainText('The list comes from other people’s project pages.');
  // A moved page is not listed, and visitors get no prompt.
  await expect(named.getByRole('link', { name: 'Old Maple Desk' })).toHaveCount(0);
  await expect(page.getByRole('complementary', { name: 'For you only' })).toHaveCount(0);
  // The person named, signed in on this device, can ask ItFtI to hide a listing.
  await page.evaluate((did) => localStorage.setItem('itfti.signedInDid', did), contributor);
  await page.reload();
  const prompt = page.getByRole('complementary', { name: 'For you only' });
  await expect(prompt.getByRole('link', { name: 'Confirm your part in Maple Desk' })).toBeVisible();
  const hide = prompt.getByRole('link', { name: 'Ask to hide me on Maple Desk', exact: true });
  const href = await hide.getAttribute('href');
  expect(href).toMatch(/^mailto:hello@citizeninfra\.org\?subject=Hide%20me%20on%20Maple%20Desk%20on%20ItFtI&body=/);
  expect(decodeURIComponent(href)).toContain('My profile: http://127.0.0.1:4175/profile/mira.example');
  // The project's own profile doesn't list its own project here.
  await page.goto(`/profile/${encodeURIComponent(owner)}`);
  await expect(page.getByRole('link', { name: 'Maple Desk', exact: true })).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'Named as a contributor' })).toHaveCount(0);
});

test('a contributor ItFtI hid from one project is shown on neither page', async ({ page }) => {
  await mockProjectRequests(page, { theories: false });
  const uri = `at://${owner}/${projectCollection}/${projectKey}`;
  await page.route('**/src/moderation.js', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: `export const suppressedDids = new Set([]);
export const hiddenContributors = new Map([[${JSON.stringify(uri)}, new Set([${JSON.stringify(contributor)}])]]);
export const contributorHidden = (projectUri, did) => hiddenContributors.get(projectUri)?.has(did) === true;`,
  }));
  await page.goto(projectUrl);
  await expect(page.getByRole('heading', { name: 'Maple Desk', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Contributors', exact: true })).toHaveCount(0);
  await page.goto(`/profile/${encodeURIComponent(contributor)}`);
  await expect(page.getByRole('heading', { name: 'No published impact profile' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Named as a contributor' })).toHaveCount(0);
});

test('if the index fails, Try again loads the list and keeps focus in the section', async ({ page }) => {
  await mockProjectRequests(page, { theories: false });
  let fail = true;
  await page.route('https://mcp.itfti.org/api/projects?*', (route) => (fail ? route.fulfill({ status: 503, json: {} }) : route.fallback()));
  await page.goto(`/profile/${encodeURIComponent(contributor)}`);
  const retry = page.getByRole('button', { name: 'Try again', exact: true });
  await expect(page.getByRole('status').filter({ hasText: 'Couldn’t load contributions.' })).toBeVisible();
  fail = false;
  await retry.focus();
  await page.keyboard.press('Enter');
  const heading = page.getByRole('heading', { name: 'Named as a contributor', exact: true });
  await expect(heading).toBeFocused();
});

test('an unclaimed page says in full who named the person', async ({ page }) => {
  await mockProjectRequests(page, { theories: false, project: { unclaimed: true } });
  await page.goto(`/profile/${encodeURIComponent(contributor)}`);
  await expect(page.locator('.contribution-source'))
    .toHaveText('Named by @maple-desk.example, which made this page. The project hasn’t claimed it.');
  // The holder links to their profile, so readers can check who made the claim.
  const holder = page.locator('.contribution-source').getByRole('link', { name: '@maple-desk.example', exact: true });
  // By DID unless the handle is already known, as area pages link accounts.
  await expect(holder).toHaveAttribute('href', /^\/profile\/(maple-desk\.example|did%3Aweb%3Amaple-desk\.example)$/);
  await holder.click();
  await expect(page).toHaveURL(/\/profile\/(maple-desk\.example|did%3Aweb%3Amaple-desk\.example)$/);
  const projects = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Projects', exact: true }) });
  await expect(projects.getByRole('link', { name: 'Maple Desk', exact: true })).toBeVisible();
});

test('a profile’s Projects and Named as a contributor appear together, behind one Loading…', async ({ page }) => {
  await mockProjectRequests(page, { theories: false });
  // A page by another account that names the project's owner, held back until released.
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  await page.route('https://mcp.itfti.org/api/projects?*', async (route) => {
    await held;
    await route.fulfill({ json: { cursor: null, projects: [{
      uri: `at://${contributor}/${projectCollection}/3mwcj3b6uaaaa`, did: contributor, key: '3mwcj3b6uaaaa', handle: 'mira.example', displayName: '',
      record: { ...mapleDesk.project, name: 'Mira’s Garden', contributors: [owner], movedTo: undefined, movedFrom: undefined },
    }] } });
  });
  const ownProjects = page.waitForResponse((response) => response.url().includes('.listRecords') && response.url().includes(projectCollection)
    && response.url().includes(encodeURIComponent(owner)));
  await page.goto(`/profile/${encodeURIComponent(owner)}`);
  await ownProjects;
  const projectsHeading = page.getByRole('heading', { name: 'Projects', exact: true });
  const namedHeading = page.getByRole('heading', { name: 'Named as a contributor', exact: true });
  const loading = page.getByRole('status').filter({ hasText: 'Loading…' });
  await expect(loading).toBeVisible();
  // Its own projects are read, but they wait for the other list.
  await page.waitForTimeout(200);
  await expect(projectsHeading).toBeHidden();
  await expect(namedHeading).toBeHidden();
  release();
  await expect(namedHeading).toBeVisible();
  await expect(projectsHeading).toBeVisible();
  await expect(loading).toHaveCount(0);
});

test('a slow index doesn’t hold back a profile’s own Projects list (itfti-server#103)', async ({ page }) => {
  await mockProjectRequests(page, { theories: false });
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  await page.route('https://mcp.itfti.org/api/projects?*', async (route) => {
    await held;
    await route.fulfill({ json: { cursor: null, projects: [{
      uri: `at://${contributor}/${projectCollection}/3mwcj3b6uaaaa`, did: contributor, key: '3mwcj3b6uaaaa', handle: 'mira.example', displayName: '',
      record: { ...mapleDesk.project, name: 'Mira’s Garden', contributors: [owner], movedTo: undefined, movedFrom: undefined },
    }] } });
  });
  await page.goto(`/profile/${encodeURIComponent(owner)}`);
  const projectsHeading = page.getByRole('heading', { name: 'Projects', exact: true });
  const namedHeading = page.getByRole('heading', { name: 'Named as a contributor', exact: true });
  // The index never answers, but Projects shows after a short wait.
  await expect(projectsHeading).toBeVisible({ timeout: 6000 });
  await expect(page.getByRole('status').filter({ hasText: 'Loading…' })).toHaveCount(0);
  await expect(namedHeading).toBeHidden();
  // When the index does answer, its section fills in.
  release();
  await expect(namedHeading).toBeVisible();
});

test('a long Named as a contributor list shows 12 at a time, and More moves focus to the first new row', async ({ page }) => {
  await mockProjectRequests(page, { theories: false });
  const keys = Array.from({ length: 15 }, (_, i) => `3mwcj3b6uab${String.fromCharCode(97 + Math.floor(i / 10))}${String.fromCharCode(97 + (i % 10))}`);
  await page.route('https://mcp.itfti.org/api/projects?*', (route) => route.fulfill({ json: { cursor: null, projects: keys.map((key, i) => ({
    uri: `at://${owner}/${projectCollection}/${key}`, did: owner, key, handle: 'maple-desk.example', displayName: '',
    record: { ...mapleDesk.project, name: `Project ${i + 1}`, contributors: [contributor], movedTo: undefined, movedFrom: undefined },
  })) } }));
  await page.goto(`/profile/${encodeURIComponent(contributor)}`);
  const named = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Named as a contributor', exact: true }) });
  const rows = named.locator('.project-list > li');
  await expect(rows).toHaveCount(12);
  const more = named.getByRole('button', { name: 'More', exact: true });
  await more.focus();
  await page.keyboard.press('Enter');
  await expect(rows).toHaveCount(15);
  await expect(named.getByRole('link', { name: 'Project 13', exact: true })).toBeFocused();
  await expect(more).toBeHidden();
});

test('a project run by its holder names the publisher and shows the record source', async ({ page }) => {
  const seen = await mockProjectRequests(page);
  await page.goto(projectUrl);
  const byline = page.locator('.project-byline');
  await expect(byline).toHaveText(/^Published by @maple-desk\.example\. Updated .*2026\.$/);
  await expect(byline.getByRole('link', { name: '@maple-desk.example', exact: true }))
    .toHaveAttribute('href', '/profile/maple-desk.example');
  await expect(byline.locator('time')).toHaveAttribute('datetime', '2026-12-04T12:00:00Z');
  const about = page.locator('section').filter({ has: page.getByRole('heading', { name: 'About this record', exact: true }) });
  await expect(about).toContainText('Published by @maple-desk.example. Not certified by ItFtI.');
  await expect(about.locator('time')).toHaveCount(0);
  const order = await page.locator('main > :is(.work-summary, p.hint)').evaluateAll(nodes => nodes.map(node => node.className));
  expect(order.indexOf('work-summary')).toBeLessThan(order.findIndex((name, i) => name === 'hint' && i > 0));
  await expect(about.getByRole('link', { name: 'Source record', exact: true }))
    .toHaveAttribute('href', /^https:\/\/pds\.example\.org\/xrpc\/com\.atproto\.repo\.getRecord\?.*rkey=3mwcj3b6uak2f/);
  await about.getByText('Record address', { exact: true }).click();
  await expect(about.getByText(`at://${owner}/org.itfti.project/${projectKey}`, { exact: true })).toBeVisible();
  const reads = () => seen.filter(entry => entry.path.endsWith('.getRecord') && entry.collection === 'org.itfti.project').length;
  const before = reads();
  await about.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Maple Desk', exact: true })).toBeVisible();
  await expect(page.locator('.project-byline')).toBeVisible();
  expect(reads()).toBe(before + 1);
});

test('an unclaimed page keeps its notice instead of a publisher line', async ({ page }) => {
  await mockProjectRequests(page, { project: { unclaimed: true } });
  await page.goto(projectUrl);
  await expect(page.getByRole('complementary', { name: 'Unclaimed project', exact: true })).toBeVisible();
  await expect(page.locator('.project-byline')).toHaveCount(0);
  const about = page.locator('section').filter({ has: page.getByRole('heading', { name: 'About this record', exact: true }) });
  await expect(about).toContainText('Published by Fictional account (@maple-desk.example), the account that made this page, not by the project.');
  // The notice names the account by name and a handle that links to its profile.
  const notice = page.getByRole('complementary', { name: 'Unclaimed project', exact: true });
  await expect(notice.getByRole('link', { name: '@maple-desk.example', exact: true })).toHaveAttribute('href', '/profile/maple-desk.example');
  // What the outside account linked is said to be theirs, and its support link isn't shown.
  await expect(page.locator('.linked-by .badge')).toHaveText(['Linked by Fictional account (@maple-desk.example)', 'Linked by Fictional account (@maple-desk.example)']);
  await expect(page.getByRole('link', { name: 'Support this project' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Support', exact: true })).toHaveCount(0);
  await expect(about.locator('time')).toHaveAttribute('datetime', '2026-12-04T12:00:00Z');
  await expect(about.getByRole('button', { name: 'Refresh', exact: true })).toBeVisible();
});

test('a theory address shows neither the publisher line nor the record block', async ({ page }) => {
  await mockProjectRequests(page);
  await page.goto(`${projectUrl}/toc/${recentKey}`);
  await expect(statedTheory(page)).toBeVisible();
  await expect(page.locator('.project-byline')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'About this record', exact: true })).toHaveCount(0);
});

test('a profile lists each project with its status and the first line of its summary', async ({ page }) => {
  await mockProjectRequests(page, { theories: false, project: { summary: '\n  Residents help each other understand council forms.\nA second line stays on the project page.' } });
  await page.goto(`/profile/${encodeURIComponent(owner)}`);
  const item = page.locator('.project-list li').filter({ has: page.getByRole('link', { name: 'Maple Desk', exact: true }) });
  await expect(item.locator('.project-list-status')).toHaveText(' · active');
  await expect(item.locator('.project-list-summary')).toHaveText('Residents help each other understand council forms.');
  await expect(item).not.toContainText('A second line');
  await expect(page.locator('.project-list li')).toHaveCount(1);
});

test('a project without a summary or status is listed by name only', async ({ page }) => {
  await mockProjectRequests(page, { theories: false, project: { summary: undefined, status: undefined } });
  await page.goto(`/profile/${encodeURIComponent(owner)}`);
  const item = page.locator('.project-list li');
  await expect(item.getByRole('link', { name: 'Maple Desk', exact: true })).toBeVisible();
  await expect(item.locator('p, .project-list-status')).toHaveCount(0);
});

const fundingEntry = (key, over = {}) => ({ key, record: {
  $type: fundingCollection, project: `at://${owner}/${projectCollection}/${projectKey}`,
  funder: { name: 'Riverside Trust', website: 'https://riverside-trust.example' },
  outcome: 'awarded', createdAt: '2026-01-15T10:00:00.000Z', ...over,
} });

test('a project page lists its funding, newest first, with other applications apart', async ({ page }) => {
  await mockProjectRequests(page, { funding: [
    fundingEntry('3mwcj3b6uak4a', { year: 2024, programme: 'Small Grants' }),
    fundingEntry('3mwcj3b6uak4b', { year: 2025, programme: 'Open Tools Fund', kind: 'grant', amount: { value: 12000, currency: 'GBP' },
      evidence: 'https://riverside-trust.example/grants/maple-desk' }),
    fundingEntry('3mwcj3b6uak4c', { funder: { name: 'Hillside Fund', website: 'https://hillside.example' }, outcome: 'rejected', year: 2025 }),
    fundingEntry('3mwcj3b6uak4d', { funder: { name: 'Other Project Funder', website: 'https://other.example' },
      project: `at://${owner}/${projectCollection}/${movedKey}` }),
  ] });
  await page.goto(projectUrl);
  const funding = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Funding', exact: true }) });
  await expect(funding.getByText('Stated by the project', { exact: true })).toBeVisible();
  await expect(funding.getByRole('heading', { name: 'Awarded', exact: true })).toBeVisible();
  const awarded = funding.locator('.funding-list').first().locator('li');
  await expect(awarded).toHaveCount(2);
  await expect(awarded.first()).toContainText('Riverside Trust · Open Tools Fund · 2025 · grant · £12,000');
  await expect(awarded.first().getByRole('link', { name: 'Riverside Trust', exact: true })).toHaveAttribute('href', '/funder/riverside-trust.example');
  await expect(awarded.first().getByRole('link', { name: 'Evidence for Riverside Trust, 2025', exact: true })).toHaveAttribute('href', 'https://riverside-trust.example/grants/maple-desk');
  await expect(awarded.nth(1)).toContainText('Small Grants · 2024');
  await expect(funding.getByRole('heading', { name: 'Other applications', exact: true })).toBeVisible();
  await expect(funding.locator('.funding-list').nth(1)).toContainText('Hillside Fund · 2025Not funded');
  await expect(funding.getByRole('link', { name: 'Hillside Fund', exact: true })).toHaveAttribute('href', 'https://hillside.example');
  await expect(page.getByText('Other Project Funder')).toHaveCount(0);
});

test('funding evidence that is a record says what it is, and a missing record says so', async ({ page }) => {
  const post = `at://${contributor}/app.bsky.feed.post/3lpost`;
  await mockProjectRequests(page, {
    funding: [
      fundingEntry('3mwcj3b6uak4a', { year: 2025, programme: 'Open Tools Fund', evidence: post }),
      fundingEntry('3mwcj3b6uak4b', { year: 2024, programme: 'Small Grants', evidence: `at://${contributor}/app.bsky.feed.post/3lgone` }),
    ],
    cited: { [`${contributor}/app.bsky.feed.post/3lpost`]: { $type: 'app.bsky.feed.post', text: 'Riverside Trust is funding Maple Desk.\nMore soon.', createdAt: '2026-03-03T10:00:00Z' } },
  });
  await page.goto(projectUrl);
  const awarded = page.locator('.funding-list').first().locator('li');
  const evidence = awarded.first().getByRole('link', { name: 'Evidence for Riverside Trust, 2025', exact: true });
  await expect(evidence).toHaveAttribute('href', `https://bsky.app/profile/${contributor}/post/3lpost`);
  await expect(awarded.first().locator('.record-preview')).toHaveText('Bluesky post by @mira.example · 3 March 2026');
  await expect(awarded.first().locator('.record-preview time')).toHaveAttribute('datetime', '2026-03-03T10:00:00Z');
  await expect(awarded.first().locator('q.record-preview-detail')).toHaveText('Riverside Trust is funding Maple Desk.');
  await expect(awarded.first()).not.toContainText('More soon.');
  await expect(awarded.nth(1)).toContainText('This record couldn’t be loaded. It may have been deleted.');
});

test('an open dataset cited as a report or as a theory’s evidence says what it is', async ({ page }) => {
  const dataset = `at://${contributor}/cx.vmx.matadisco/3ldata`;
  const record = { $type: 'cx.vmx.matadisco', resource: 'https://data.example.org/dataset/9.jsonld', publishedAt: '2024-08-20T16:00:36Z',
    'ing.dasl.ckan': { title: 'Library visits by branch', organization: 'Riverside Council', license: 'CC-BY-4.0', url: 'https://data.example.org/dataset/library-visits' } };
  const links = structuredClone(mapleDesk.theory.links);
  links[0].evidence = [{ title: 'Branch visit counts', url: dataset }];
  await mockProjectRequests(page, {
    project: { reports: [{ id: 'visits', title: 'Visit data', url: dataset, revision: '1', provenance: 'self-report', state: 'current' }] },
    theory: { links },
    cited: { [`${contributor}/cx.vmx.matadisco/3ldata`]: record },
  });
  await page.goto(projectUrl);
  const report = page.locator('.reports li').first();
  await expect(report.getByRole('link', { name: 'Visit data', exact: true })).toHaveAttribute('href', 'https://data.example.org/dataset/library-visits');
  await expect(report.locator('.record-preview')).toHaveText('Dataset: Library visits by branch · Riverside Council · CC-BY-4.0 · 20 August 2024');
  const stated = statedTheory(page);
  await stated.getByText(/All links as text/).click();
  await claims(page).getByRole('listitem').first().locator('summary').click();
  const evidence = stated.getByRole('link', { name: 'Branch visit counts', exact: true });
  await expect(evidence).toHaveAttribute('href', 'https://data.example.org/dataset/library-visits');
});

test('a report that is a record keeps its title on the link and says what the record is below it', async ({ page }) => {
  const post = `at://${contributor}/app.bsky.feed.post/3lpost`;
  await mockProjectRequests(page, {
    project: { reports: [{ id: 'launch', title: 'Launch post', url: post, revision: '1', provenance: 'self-report', state: 'current' }] },
    cited: { [`${contributor}/app.bsky.feed.post/3lpost`]: { $type: 'app.bsky.feed.post', text: 'We launched.', createdAt: '2026-07-01T10:00:00Z' } },
  });
  await page.goto(projectUrl);
  const report = page.locator('.reports li').first();
  await expect(report.getByRole('link', { name: 'Launch post', exact: true })).toHaveClass(/report-title/);
  await expect(report.locator('.record-preview')).toHaveText('Bluesky post by @mira.example · 1 July 2026');
  expect(await report.locator('.record-preview').evaluate((node) => getComputedStyle(node).fontWeight)).toBe('400');
});

test('a project page run by its holder shows the holder’s organisation profile; an unclaimed page doesn’t', async ({ page }) => {
  const organisation = {
    [`${owner}/app.certified.actor.organization/self`]: { $type: 'app.certified.actor.organization', legalName: 'Maple Desk CIC',
      organizationType: ['social-enterprise'], foundedDate: '2019-04-01T00:00:00Z', createdAt: '2026-01-01T00:00:00Z' },
  };
  await mockProjectRequests(page, { cited: organisation });
  await page.goto(projectUrl);
  await expect(page.locator('.organisation-line')).toHaveText('Organisation: Maple Desk CIC · social enterprise · founded 2019');
  await expect(page.locator('.organisation-source')).toHaveText('From Certified. Not checked by ItFtI.');
  await expect(page.locator('.organisation-source').getByRole('link', { name: 'Certified', exact: true }))
    .toHaveAttribute('href', `https://certified.app/${owner}`);
  await expect(page.locator('.organisation-line time')).toHaveAttribute('datetime', '2019');
  // Grouped with the byline, apart from the summary below it.
  const gap = await page.evaluate(() => {
    const source = document.querySelector('.organisation-source').getBoundingClientRect();
    const next = document.querySelector('.organisation-slot').nextElementSibling.getBoundingClientRect();
    return next.top - source.bottom;
  });
  expect(gap).toBeGreaterThanOrEqual(16);
  await mockProjectRequests(page, { cited: organisation, project: { unclaimed: true } });
  await page.goto(projectUrl);
  await expect(page.getByRole('heading', { name: 'Maple Desk', exact: true })).toBeVisible();
  await expect(page.locator('.organisation-line')).toHaveCount(0);
});

test('a profile page shows the account’s organisation profile in the name column', async ({ page }) => {
  await mockProjectRequests(page, { cited: {
    [`${owner}/app.certified.actor.organization/self`]: { $type: 'app.certified.actor.organization', legalName: 'Maple Desk CIC',
      organizationType: ['cooperative'], createdAt: '2026-01-01T00:00:00Z' },
  } });
  await page.goto(`/profile/${encodeURIComponent(owner)}`);
  await expect(page.locator('.identity .organisation-line')).toHaveText('Organisation: Maple Desk CIC · cooperative');
  await expect(page.locator('.identity .organisation-source')).toContainText('Not checked by ItFtI.');
});

test('what others say on Hypercerts follows Funding, each with its source, and is absent when there is nothing', async ({ page }) => {
  const pageUri = `at://${owner}/${projectCollection}/${projectKey}`;
  const ref = { uri: pageUri, cid: 'bafy' };
  const reader = 'did:web:reader-one.example';
  await mockProjectRequests(page, {
    funding: [fundingEntry('3mwcj3b6uak4a', { year: 2025 })],
    hypercerts: {
      evaluations: [{ uri: `at://${contributor}/org.hypercerts.context.evaluation/3leval`, record: {
        $type: 'org.hypercerts.context.evaluation', subject: ref, evaluators: [{ did: contributor }, { did: reader }],
        summary: 'The drop-ins reached the people they set out to reach.', createdAt: '2026-05-01T09:00:00Z' } }],
      attachments: [
        { uri: `at://${contributor}/org.hypercerts.context.attachment/3latt`, record: {
          $type: 'org.hypercerts.context.attachment', subjects: [ref], contentType: 'testimonial', title: 'What a visitor told us',
          content: [{ uri: 'https://example.org/visit' }], createdAt: '2026-06-01T09:00:00Z' } },
        // The page holder's own record: not what others say.
        { uri: `at://${owner}/org.hypercerts.context.attachment/3lown`, record: {
          $type: 'org.hypercerts.context.attachment', subjects: [ref], contentType: 'evidence', title: 'Our own notes', createdAt: '2026-07-01T09:00:00Z' } },
      ],
      acknowledgements: [{ uri: `at://${contributor}/org.hypercerts.context.acknowledgement/3lack`, record: {
        $type: 'org.hypercerts.context.acknowledgement', subject: ref, acknowledged: true, createdAt: '2026-04-01T09:00:00Z' } }],
    },
  });
  await page.goto(projectUrl);
  const others = page.locator('section').filter({ has: page.getByRole('heading', { name: 'What others say', exact: true }) });
  await expect(others.getByText('Not checked by ItFtI', { exact: true })).toBeVisible();
  const items = others.locator('.hypercerts-list > li');
  await expect(items).toHaveCount(3);
  await expect(others).not.toContainText('Our own notes');
  await expect(items.nth(0).locator('.hypercerts-line')).toHaveText('Testimonial added by @mira.example · 1 June 2026: What a visitor told us');
  await expect(items.nth(0).getByRole('link', { name: 'What a visitor told us', exact: true })).toHaveAttribute('href', 'https://example.org/visit');
  await expect(items.nth(1).locator('.hypercerts-line')).toHaveText('Review published by @mira.example · 1 May 2026 · evaluators named: @reader\u2011one.example');
  await expect(items.nth(1).locator('q')).toHaveText('The drop-ins reached the people they set out to reach.');
  await expect(items.nth(2).locator('.hypercerts-line')).toHaveText('@mira.example acknowledged this page · 1 April 2026');
  await expect(items.nth(2).locator('.hypercerts-source')).toContainText('Published by @mira.example via Hypercerts');
  await expect(items.nth(2).getByRole('link', { name: 'Hypercerts record: acknowledgement by @mira.example, 1 April 2026', exact: true }))
    .toHaveAttribute('href', `https://pdsls.dev/at://${contributor}/org.hypercerts.context.acknowledgement/3lack`);
  // It comes straight after Funding.
  const headings = await page.locator('main h2').allTextContents();
  expect(headings[headings.indexOf('Funding') + 1]).toBe('What others say');
  // Unreachable or empty, the page has no such section.
  await mockProjectRequests(page);
  await page.goto(projectUrl);
  await expect(page.getByRole('heading', { name: 'Maple Desk', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'What others say' })).toHaveCount(0);
});

test('a long list of what others say shows the newest five, then all on request', async ({ page }) => {
  const ref = { uri: `at://${owner}/${projectCollection}/${projectKey}`, cid: 'bafy' };
  const attachments = Array.from({ length: 7 }, (_, index) => ({
    uri: `at://${contributor}/org.hypercerts.context.attachment/3latt${index}`, record: {
      $type: 'org.hypercerts.context.attachment', subjects: [ref], contentType: 'update', title: `Update ${index + 1}`,
      createdAt: `2026-0${index + 1}-01T09:00:00Z` } }));
  await mockProjectRequests(page, { hypercerts: { attachments } });
  await page.goto(projectUrl);
  const items = page.locator('.hypercerts-list > li');
  await expect(items).toHaveCount(5);
  await expect(items.first()).toContainText('Update 7');
  await page.getByRole('button', { name: 'Show all 7', exact: true }).click();
  await expect(items).toHaveCount(7);
  await expect(page.getByRole('button', { name: 'Show all 7' })).toHaveCount(0);
  await expect(items.nth(5).locator('p').first()).toBeFocused();
});

test('an unclaimed page shows only funding with evidence, says who states it, and no funding shows no section', async ({ page }) => {
  await mockProjectRequests(page, { project: { unclaimed: true }, funding: [
    fundingEntry('3mwcj3b6uak4a', { programme: 'Without evidence' }),
    fundingEntry('3mwcj3b6uak4b', { programme: 'With evidence', evidence: 'https://riverside-trust.example/grants/maple-desk' }),
  ] });
  await page.goto(projectUrl);
  const funding = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Funding', exact: true }) });
  await expect(funding).toContainText('Stated by Fictional account. Not confirmed by Maple Desk.');
  await expect(funding).toContainText('With evidence');
  await expect(funding).not.toContainText('Without evidence');
  await mockProjectRequests(page);
  await page.goto(projectUrl);
  await expect(page.getByRole('heading', { name: 'Maple Desk', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Funding', exact: true })).toHaveCount(0);
});

test('without a theory of change, visitors see no theory section and the signed-in owner gets a link to add one', async ({ page }) => {
  await mockProjectRequests(page, { theories: false });
  await page.goto(projectUrl);
  await expect(page.getByRole('heading', { name: 'About this record', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Theory of change', exact: true })).toHaveCount(0);
  await expect(page.getByText(/theory of change has been published/)).toHaveCount(0);

  await page.evaluate(() => localStorage.setItem('itfti.signedInDid', 'did:web:someone-else.example'));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'About this record', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Add a theory of change' })).toHaveCount(0);

  await page.evaluate((did) => localStorage.setItem('itfti.signedInDid', did), owner);
  await page.reload();
  // Owner prompts share one form: a panel only the owner sees, naming the account.
  const panel = page.getByRole('complementary', { name: 'For you only' }).filter({ hasText: 'theory of change' });
  await expect(panel).toContainText('Only you see this. No theory of change yet.');
  await expect(panel).toContainText('You: @maple-desk.example');
  await expect(panel.getByRole('link', { name: 'Add a theory of change', exact: true })).toHaveAttribute('href', `/projects/edit/${projectKey}?add=theory`);
});

test('the owner gets an edit link and a list of what the page lacks; visitors see neither', async ({ page }) => {
  await mockProjectRequests(page, { theories: false, project: { reports: undefined, supportProfile: undefined } });
  await page.goto(projectUrl);
  await expect(page.getByRole('heading', { name: 'About this record', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Edit this project', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Edit', exact: true })).toHaveCount(0);
  await expect(page.getByRole('complementary', { name: 'For you only' })).toHaveCount(0);

  await page.evaluate((did) => localStorage.setItem('itfti.signedInDid', did), owner);
  await page.reload();
  const edit = page.locator('.project-byline').getByRole('link', { name: 'Edit this project', exact: true });
  await expect(edit).toHaveAttribute('href', `/projects/edit/${projectKey}`);
  await expect(edit).toHaveText('Edit');
  const missing = page.getByRole('complementary', { name: 'For you only' }).filter({ has: page.locator('.owner-add') });
  await expect(missing).toContainText('Only you see this.');
  await expect(missing.getByRole('link')).toHaveText(['Add funding', 'Link a report', 'Add a support link']);
  await expect(missing.getByRole('link', { name: 'Add funding', exact: true })).toHaveAttribute('href', `/projects/edit/${projectKey}#funding`);
  await expect(missing.getByRole('link', { name: 'Link a report', exact: true })).toHaveAttribute('href', `/projects/edit/${projectKey}#reports`);
  await expect(missing).not.toContainText('Visitors don’t see empty sections.');
  await expect(missing).toContainText('You: @maple-desk.example');
});

test('an unclaimed page offers its holder a reconstruction, and a theory address still says when nothing is there', async ({ page }) => {
  await mockProjectRequests(page, { theories: false, project: { unclaimed: true } });
  await page.goto(projectUrl);
  await page.evaluate((did) => localStorage.setItem('itfti.signedInDid', did), owner);
  await page.reload();
  await expect(page.getByRole('link', { name: 'Add a reconstructed theory of change', exact: true })).toHaveAttribute('href', `/projects/edit/${projectKey}?add=reading`);
  await expect(page.getByRole('link', { name: 'Edit this page', exact: true })).toHaveAttribute('href', `/projects/edit/${projectKey}`);
  await page.goto(`${projectUrl}/toc/3mwcj3b6uak3z`);
  await expect(page.getByText('No reconstructed theory of change at this address.', { exact: true })).toBeVisible();
});

test('a reconstruction says who wrote it, how it was made, and what the project can do', async ({ page }) => {
  const method = 'Read the project website on 4 December 2026. Drafted by an AI agent with ItF’s reconstruction playbook; checked by a person.';
  await mockProjectRequests(page, { project: { unclaimed: true }, theory: { method } });
  await page.goto(projectUrl);
  const section = page.locator('section.work-section').filter({ has: page.getByRole('heading', { name: 'Theory of change, reconstructed by Fictional account', exact: true }) });
  await expect(section.locator('.toc-byline')).toHaveText('Reconstructed by Fictional account (@maple-desk.example). Not confirmed by Maple Desk.');
  const about = page.getByRole('region', { name: 'About this reconstruction' });
  await expect(about).toContainText('Fictional account wrote it from outside the project.');
  await expect(about).toContainText(method);
  await expect(about).not.toContainText('public sources');
  await expect(about.locator('details')).not.toHaveAttribute('open', '');
  // One line in the notice says how to ask for the page, by email.
  const next = page.getByRole('complementary', { name: 'Unclaimed project', exact: true }).locator('.claim-line');
  await expect(next).toHaveText('Run Maple Desk? Ask for this page to be handed to you. Email us');
  await expect(page.getByText('How accounts work')).toHaveCount(0);
  await expect(next.getByRole('link', { name: 'Email us at hello@citizeninfra.org' })).toHaveAttribute('href',
    `mailto:hello@citizeninfra.org?subject=${encodeURIComponent('Maple Desk on ItFtI')}&body=${encodeURIComponent(`I run Maple Desk. About this page: http://127.0.0.1:4175${handleProjectUrl}`)}`);
  const key = page.getByRole('list', { name: 'Diagram key' });
  await expect(key).toContainText('Impact: where it ends');
  await expect(key).toContainText('Not checked yet, unless the line says otherwise');
  await expect(section.getByText(/^Where it ends: Residents get the support they are entitled to/)).toBeVisible();

  // Boxes open their full text by keyboard as well as by tap.
  const box = section.locator('.toc-diagram g.node[role="button"]').first();
  await box.focus();
  await page.keyboard.press('Enter');
  await expect(section.locator('.toc-node-detail')).toContainText('Activity:');
  // "Show the end" brings the impact into view and names it in full.
  await section.getByRole('button', { name: 'Show the end' }).click();
  await expect(section.locator('.toc-diagram g.node.impact')).toBeFocused();
  await expect(section.locator('.toc-node-detail')).toContainText('Impact: Residents get the support they are entitled to');
});

test('without a method, an assessment says it doesn’t say how it was made', async ({ page }) => {
  await mockProjectRequests(page, { project: { unclaimed: true } });
  await page.goto(projectUrl);
  await expect(page.getByRole('region', { name: 'About this reconstruction' })).toContainText('It doesn’t say how it was made.');
});


test.describe('shared work on a group’s project page', () => {
  const SCOPE = 'atproto space:org.itfti.work?authority=*&collection=org.itfti.contribution&collection=org.itfti.need';
  const items = [
    { repo: 'did:web:mira.example', collection: 'org.itfti.contribution', rkey: '3n4kmolnoss2f',
      value: { role: 'one editing pass on the meeting guide', kind: 'docs', status: 'done', createdAt: '2026-12-13T10:00:00.000Z' } },
    { repo: 'did:web:reader.example', collection: 'org.itfti.need', rkey: '3n4kmolotwc2f',
      value: { summary: 'someone to test the booking form', status: 'open', createdAt: '2026-12-12T10:00:00.000Z' } },
    { repo: 'did:web:reader.example', collection: 'org.itfti.need', rkey: '3n4kmolotwc2g',
      value: { summary: 'a venue for the January meeting', status: 'met', createdAt: '2026-12-02T10:00:00.000Z' } },
  ];
  const section = (page) => page.locator('.shared-work-section');

  test('a signed-out visitor is told who can see it and how', async ({ page }) => {
    await mockSession(page, { signedIn: false });
    await mockProjectRequests(page, { group: { member: true, items } });
    await page.goto(projectUrl);
    await expect(section(page).getByRole('heading', { name: 'Before it goes public' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'For members only' })).toBeVisible();
    await expect(section(page).locator('p')).toHaveText('Members only.');
    await expect(section(page).getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', `/edit?return=${encodeURIComponent(handleProjectUrl)}`);
    await section(page).getByRole('link', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
  });

  test('a member sees members’ contributions and needs, newest first, read with signed requests', async ({ page }) => {
    const requests = [];
    await mockSession(page, { scope: SCOPE });
    await mockProjectRequests(page, { group: { member: true, items, requests } });
    await page.goto(projectUrl);
    await expect(section(page).locator('.hint')).toHaveText('Members only\u00a0· each item stays in its author’s account · not encrypted, so don’t share secrets');
    const lines = section(page).locator('.shared-work-line');
    await expect(lines).toHaveText([
      'What we did · @mira.example · 13 Dec 2026: one editing pass on the meeting guide (Docs, done)',
      'What we need · @reader.example · 12 Dec 2026: someone to test the booking form',
      'What we need · @reader.example · 2 Dec 2026: a venue for the January meeting (met)',
    ].map((line) => line.replaceAll(' · ', ' · ')));
    const credential = requests.find((entry) => entry.method === 'authorizeSpaceSync');
    expect(credential.body.delegationToken).toBe('fixture-delegation');
    expect(credential.body.credentialKey).toMatch(/^did:key:zDn/);
    const reads = requests.filter((entry) => entry.method === 'listRecords');
    expect(reads.length).toBeGreaterThan(0);
    for (const read of reads) {
      expect(read.authorization).toBe('Atproto-Space-Credential fixture-credential');
      expect(read.audience).toBe(read.repo);
      expect(read.signed).toBe(true);
    }
  });

  test('a member with nothing shared sees so', async ({ page }) => {
    await mockSession(page, { scope: SCOPE });
    await mockProjectRequests(page, { group: { member: true, items: [] } });
    await page.goto(projectUrl);
    await expect(section(page)).toContainText('Nothing shared yet.');
  });

  test('a signed-in non-member is told only members can see it', async ({ page }) => {
    await mockSession(page, { scope: SCOPE });
    await mockProjectRequests(page, { group: { member: false, items } });
    await page.goto(projectUrl);
    await expect(section(page).locator('p')).toHaveText('Members only.');
    await expect(section(page).locator('.shared-work-line')).toHaveCount(0);
  });

  test('a session from before shared work asks to sign in again, back to the page', async ({ page }) => {
    await mockSession(page, { scope: 'atproto repo:org.itfti.profile' });
    await mockProjectRequests(page, { group: { member: true, items } });
    await page.goto(projectUrl);
    await section(page).getByRole('button', { name: 'Allow access' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
  });

  test('a member adds a contribution and a need, which show first', async ({ page }) => {
    await mockSession(page, { scope: SCOPE });
    await mockProjectRequests(page, { group: { member: true, items } });
    const writes = await mockSpaceWrites(page);
    await page.goto(projectUrl);
    await section(page).getByRole('button', { name: 'Add what you did' }).click();
    await expect(section(page).getByLabel('What you did')).toBeFocused();
    await section(page).getByLabel('What you did').fill('fixed the booking form');
    await section(page).getByLabel('Kind').selectOption('code');
    await section(page).getByLabel('Status').selectOption('ongoing');
    await section(page).getByRole('button', { name: 'Share' }).click();
    await expect(section(page).locator('.shared-work-line').first()).toContainText('What we did · @mira.example');
    await expect(section(page).locator('.shared-work-line').first()).toContainText('fixed the booking form (Code, ongoing)');
    expect(writes[0]).toMatchObject({ method: 'createRecord', repo: 'did:web:mira.example', collection: 'org.itfti.contribution',
      space: 'at:space/did:web:maple-desk.example/org.itfti.work/self',
      record: { $type: 'org.itfti.contribution', role: 'fixed the booking form', kind: 'code', status: 'ongoing' } });

    await section(page).getByRole('button', { name: 'Add what’s needed' }).click();
    await section(page).getByLabel('What’s needed').fill('a projector for Friday');
    await expect(section(page).getByLabel('Until')).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
    await section(page).getByLabel('Until').fill('2027-01-31');
    await section(page).getByRole('button', { name: 'Share' }).click();
    await expect(section(page).locator('.shared-work-line', { hasText: 'a projector for Friday' })).toBeVisible();
    expect(writes[1]).toMatchObject({ method: 'createRecord', collection: 'org.itfti.need',
      record: { $type: 'org.itfti.need', summary: 'a projector for Friday', status: 'open', validUntil: '2027-01-31T23:59:59.000Z' } });
  });

  test('a member marks their own need met and removes their own item; others’ items have no controls', async ({ page }) => {
    const own = [...items, { repo: 'did:web:mira.example', collection: 'org.itfti.need', rkey: '3n4kmolotwc2h',
      value: { summary: 'chairs for the workshop', status: 'open', validUntil: '2099-01-01T00:00:00.000Z', createdAt: '2026-12-11T10:00:00.000Z' } }];
    await mockSession(page, { scope: SCOPE });
    await mockProjectRequests(page, { group: { member: true, items: own } });
    const writes = await mockSpaceWrites(page);
    await page.goto(projectUrl);
    const theirs = section(page).locator('li', { hasText: 'someone to test the booking form' });
    await expect(theirs.getByRole('button')).toHaveCount(0);
    const chairs = section(page).locator('li', { hasText: 'chairs for the workshop' });
    await chairs.getByRole('button', { name: /^Mark met/ }).click();
    await expect(chairs.locator('.shared-work-line')).toContainText('chairs for the workshop (met)');
    expect(writes[0]).toMatchObject({ method: 'putRecord', rkey: '3n4kmolotwc2h', record: { status: 'met' } });
    const mine = section(page).locator('li', { hasText: 'one editing pass on the meeting guide' });
    await expect(mine.getByRole('button', { name: /^Mark met/ })).toHaveCount(0);
    await mine.getByRole('button', { name: /^Remove/ }).click();
    await section(page).getByRole('button', { name: 'Keep it' }).click();
    await expect(mine).toBeVisible();
    await mine.getByRole('button', { name: /^Remove/ }).click();
    await section(page).getByRole('button', { name: 'Remove', exact: true }).click();
    await expect(section(page).getByText('one editing pass on the meeting guide')).toHaveCount(0);
    expect(writes[1]).toMatchObject({ method: 'deleteRecord', collection: 'org.itfti.contribution', rkey: '3n4kmolnoss2f' });
  });

  test('a failed share keeps the form and offers Try again; expired needs don’t show', async ({ page }) => {
    const withExpired = [...items, { repo: 'did:web:reader.example', collection: 'org.itfti.need', rkey: '3n4kmolotwc2i',
      value: { summary: 'an old request', status: 'open', validUntil: '2020-01-01T00:00:00.000Z', createdAt: '2019-12-01T10:00:00.000Z' } }];
    await mockSession(page, { scope: SCOPE });
    await mockProjectRequests(page, { group: { member: true, items: withExpired } });
    await mockSpaceWrites(page, { fail: true });
    await page.goto(projectUrl);
    await expect(section(page).locator('.shared-work-line')).toHaveCount(3);
    await expect(section(page).getByText('an old request')).toHaveCount(0);
    await section(page).getByRole('button', { name: 'Add what’s needed' }).click();
    await section(page).getByLabel('What’s needed').fill('a projector');
    await section(page).getByRole('button', { name: 'Share' }).click();
    await expect(section(page).getByRole('alert')).toHaveText('Couldn’t share.');
    await expect(section(page).getByRole('alert')).toBeFocused();
    await expect(section(page).getByLabel('What’s needed')).toHaveValue('a projector');
    await expect(section(page).getByRole('button', { name: 'Try again' })).toBeVisible();
  });

  test('a project held by a person shows no shared work', async ({ page }) => {
    await mockSession(page, { scope: SCOPE });
    await mockProjectRequests(page);
    await page.goto(projectUrl);
    await expect(page.getByRole('heading', { level: 1, name: 'Maple Desk', exact: true })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(section(page)).toHaveCount(0);
  });
});

// Handles in page addresses (#163).
test('a project opened by its DID shows the handle address, and keeps a permanent link', async ({ page }) => {
  await mockProjectRequests(page);
  await page.goto(`${projectUrl}?ref=post#funding`);
  await expect(page.getByRole('heading', { name: 'Maple Desk', exact: true })).toBeVisible();
  await expect(page).toHaveURL(`${handleProjectUrl}?ref=post#funding`);
  const about = page.locator('section').filter({ has: page.getByRole('heading', { name: 'About this record', exact: true }) });
  const permanent = about.getByRole('link', { name: 'Permanent link', exact: true });
  await expect(permanent).toHaveAttribute('href', projectUrl);
  await expect(permanent).not.toHaveAttribute('target');
  await expect(permanent).toHaveAccessibleDescription('Keeps working if the handle changes.');
  // Opening it keeps the DID in the address.
  await permanent.click();
  await expect(page.getByRole('heading', { name: 'Maple Desk', exact: true })).toBeVisible();
  await expect(page.locator('.project-byline')).toBeVisible();
  await expect(page).toHaveURL(projectUrl);
  // Going back returns to the handle address without a leave warning.
  await page.goBack();
  await expect(page).toHaveURL(`${handleProjectUrl}?ref=post#funding`);
  await expect(page.locator('.project-byline')).toBeVisible();
  // A theory version, and a handle typed in capitals with an @, end on the same canonical form.
  await page.goto(`${projectUrl}/toc/${earlierKeys[0]}`);
  await expect(page.getByRole('heading', { name: 'November theory', exact: true })).toBeVisible();
  await expect(page).toHaveURL(`${handleProjectUrl}/toc/${earlierKeys[0]}`);
  await page.goto(`/project/@Maple-Desk.Example/${projectKey}`);
  await expect(page.getByRole('heading', { name: 'Maple Desk', exact: true })).toBeVisible();
  await expect(page).toHaveURL(handleProjectUrl);
});

test('a project handle no account has says the link may be out of date', async ({ page }) => {
  await mockProjectRequests(page);
  await page.route('https://public.api.bsky.app/xrpc/com.atproto.identity.resolveHandle?*', (route) => route.fulfill({
    status: 400, json: { error: 'InvalidRequest', message: 'Unable to resolve handle' },
  }));
  await page.goto(`/project/old.example/${projectKey}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Couldn’t load.' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveText('No account has the handle @old.example now. Handles can change, so this link may be out of date. Ask whoever shared it for a new one.');
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  // Other failures keep Try again.
  await page.route('https://public.api.bsky.app/xrpc/com.atproto.identity.resolveHandle?*', (route) => route.fulfill({
    status: 502, json: { error: 'InternalServerError' },
  }));
  await page.goto(`/project/down.example/${projectKey}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Couldn’t load.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
});
