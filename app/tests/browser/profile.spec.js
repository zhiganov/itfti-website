import { test, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

const DID = 'did:plc:abcdefghijklmnopqrstuvwx';
const path = `/profile/${encodeURIComponent(DID)}`;
// The address the app shows once the handle is verified (#163).
const handlePath = '/profile/fictional.example.org';
const initial = {
  $type: 'org.itfti.profile', summary: 'I help a fictional repair group make its guides easier to use.',
  areas: ['Repair & reuse', 'Public-interest technology'],
  reports: [{ id: 'learning', title: 'What we learned from revising the guide', url: 'https://example.org/report', revision: 'v1', provenance: 'self-report', state: 'current' }],
  createdAt: '2026-11-16T12:00:00.000Z',
};

const CERTIFIED_CID = 'bafyreidvfkdmugyk733ggz4cl6mhdmfmnyypjdrlngxepokwtoloqshbim';

async function fixture(page, { published = true, signedIn = true, failSave = false, failRead = false, sdkLifecycle = false, reports, summary, description, certified = {}, certifiedScope = true } = {}) {
  const certifiedWrites = [];
  let record = published ? { ...structuredClone(initial), ...(reports ? { reports } : {}), ...(summary ? { summary } : {}) } : null;
  let writes = 0;
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('https://**/*', async (route) => {
    const url = route.request().url();
    let data;
    let status = 200;
    if (url.startsWith('https://plc.directory/')) data = {
      id: DID, alsoKnownAs: ['at://fictional.example.org'],
      service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://pds.example.org' }],
    };
    else if (url.includes('getProfile')) data = {
      did: DID, displayName: 'Alex Example', handle: 'fictional.example.org',
      description: description || 'Fictional person used only for interface tests.',
    };
    else if (url.includes('resolveHandle')) data = { did: DID };
    else if (url.includes('searchActorsTypeahead')) data = { actors: [
      { did: DID, handle: 'fictional.example.org', displayName: 'Alex Example', avatar: 'https://cdn.example.org/alex.jpg' },
      { did: 'did:plc:unverified', handle: 'handle.invalid', displayName: 'Unverified' },
    ] };
    else if (url === 'https://mcp.itfti.org/api/areas') data = { areas: [] };
    else if (url.includes('listRecords')) data = { records: [] };
    else if (url.includes('getRecord') && new URL(url).searchParams.get('collection')?.startsWith('app.certified.')) {
      // Certified records, by collection and key (#136).
      const query = new URL(url).searchParams;
      const key = `${query.get('collection')}/${query.get('rkey')}`;
      if (certified[key]) data = { uri: `at://${DID}/${key}`, cid: CERTIFIED_CID, value: certified[key] };
      else { data = { error: 'RecordNotFound' }; status = 400; }
    } else if (url.includes('getRecord')) {
      if (failRead) { data = { error: 'InternalError' }; status = 500; }
      else if (!record) { data = { error: 'RecordNotFound' }; status = 400; }
      else data = { uri: `at://${DID}/org.itfti.profile/self`, cid: 'fixture-cid', value: record };
    } else return route.abort();
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
  });
  const sessionSource = `let active = ${signedIn};
    const session = {
      sub: ${JSON.stringify(DID)},
      async fetchHandler(path, options) {
        return fetch('/__test__/write?method=' + path.split('.').pop(), options);
      },
      async signOut() {},
      async getTokenInfo() {
        return { sub: ${JSON.stringify(DID)}, expired: false,
          scope: ${JSON.stringify(`atproto repo:org.itfti.profile${certifiedScope ? ' repo:app.certified.actor.organization repo:app.certified.actor.profile repo:app.certified.location' : ''}`)} };
      }
    };`;
  await page.route('**/src/auth.js', (route) => route.fulfill({
    contentType: 'text/javascript',
    body: sdkLifecycle ? `
    import { createAuth } from '/src/auth.js?callback-lifecycle-fixture';
    ${sessionSource}
    class BrowserOAuthClient {
      constructor(options) { this.options = options; }
      static async load(options) { return new BrowserOAuthClient(options); }
      async init() {
        this.options.onSessionDeleted(session.sub);
        this.options.onSessionUpdated?.(session.sub, {});
        return { session };
      }
    }
    export const auth = createAuth({
      loadSdk: async () => ({ BrowserOAuthClient }),
    });` : `${sessionSource}
    export const auth = {
      async init() { return active ? session : null; },
      async signIn() { throw new Error('Synthetic test: no live OAuth'); },
      async signOut() { active = false; },
      onDeleted() { return () => {}; }
    };`,
  }));
  await page.route('**/__test__/write?*', async (route) => {
    const certifiedBody = route.request().postDataJSON();
    if (certifiedBody?.collection?.startsWith('app.certified.')) {
      if (!certifiedScope) return route.fulfill({ status: 403, headers: { 'www-authenticate': 'DPoP error="insufficient_scope"' }, contentType: 'application/json', body: '{"error":"InsufficientScope"}' });
      certifiedWrites.push({ method: route.request().url().split('method=').pop(), ...certifiedBody });
      certified[`${certifiedBody.collection}/${certifiedBody.rkey}`] = certifiedBody.record;
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ uri: `at://${DID}/${certifiedBody.collection}/${certifiedBody.rkey}`, cid: CERTIFIED_CID }) });
    }
    writes++;
    if (failSave) return route.fulfill({ status: 400, contentType: 'application/json', body: '{"error":"InvalidSwap"}' });
    const body = route.request().postDataJSON();
    expect(body.repo).toBe(DID);
    expect(body.collection).toBe('org.itfti.profile');
    expect(body.rkey).toBe('self');
    const deleting = route.request().url().endsWith('deleteRecord');
    record = deleting ? null : body.record;
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify(deleting ? {} : {
      uri: `at://${DID}/org.itfti.profile/self`, cid: 'fixture-cid',
    }) });
  });
  return { writes: () => writes, errors, record: () => record, certifiedWrites };
}

test('successful callback cleanup reaches the editor through the real auth wrapper', async ({ page }) => {
  const state = await fixture(page, { published: false, sdkLifecycle: true });
  await page.goto('/oauth/callback#state=synthetic-state&code=synthetic-code');
  await expect(page.getByLabel('What are you working on?', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/edit$/);
  expect(state.writes()).toBe(0);
  expect(state.errors).toEqual([]);
});

test('anonymous public viewing, refresh, missing record and safe text', async ({ page }) => {
  const state = await fixture(page);
  await page.goto(path);
  await expect(page.getByRole('heading', { name: 'Alex Example' })).toBeVisible();
  await expect(page.getByText(initial.summary)).toBeVisible();
  await expect(page.getByRole('link', { name: '@fictional.example.org' })).toHaveAttribute('href', `https://bsky.app/profile/${encodeURIComponent(DID)}`);
  await expect(page.locator('.record-source')).toContainText('Not certified by ItFtI');
  await page.getByText('About this record', { exact: true }).click();
  await page.getByRole('button', { name: 'Refresh from source' }).click();
  await expect(page.getByText(initial.summary)).toBeVisible();
  expect(state.writes()).toBe(0);
  expect(state.errors).toEqual([]);
});

test('the owner gets an edit link and what the profile lacks; a missing profile offers to create one', async ({ page }) => {
  const state = await fixture(page, { signedIn: false });
  await page.goto(path);
  await expect(page.getByRole('heading', { name: 'Alex Example' })).toBeVisible();
  await expect(page.locator('.record-source time')).toHaveText('16 November 2026');
  await page.getByText('About this record', { exact: true }).click();
  await expect(page.getByText('Published by @fictional.example.org.', { exact: false })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Edit profile', exact: true })).toHaveCount(0);
  await expect(page.getByRole('complementary', { name: 'For you only' })).toHaveCount(0);

  await page.evaluate((did) => localStorage.setItem('itfti.signedInDid', did), DID);
  await page.reload();
  await expect(page.getByRole('link', { name: 'Edit profile', exact: true })).toHaveAttribute('href', '/edit');
  const missing = page.getByRole('complementary', { name: 'For you only' });
  await expect(missing).toContainText('Only you see this.');
  await expect(missing.locator('.owner-add').getByRole('link')).toHaveText(['Add a support link', 'Add a project']);
  await expect(missing.getByRole('link', { name: 'Add a project', exact: true })).toHaveAttribute('href', '/projects/edit/new');
  await expect(missing).toContainText('You: @fictional.example.org');
  expect(state.writes()).toBe(0);
  expect(state.errors).toEqual([]);
});

test('on a missing profile, only its owner is offered to create one', async ({ page }) => {
  const state = await fixture(page, { published: false, signedIn: false });
  await page.goto(path);
  await expect(page.getByRole('heading', { name: 'No published impact profile' })).toBeVisible();
  await expect(page.getByText('No profile published yet.', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'View on Bluesky', exact: true })).toHaveAttribute('href', `https://bsky.app/profile/${encodeURIComponent(DID)}`);
  await expect(page.getByRole('link', { name: 'Find another profile', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Create your profile', exact: true })).toHaveCount(0);
  await page.evaluate((did) => localStorage.setItem('itfti.signedInDid', did), DID);
  await page.reload();
  const panel = page.getByRole('complementary', { name: 'For you only' });
  await expect(panel).toContainText('Only you see this. Not published yet.');
  await expect(panel.getByRole('link', { name: 'Create your profile', exact: true })).toHaveAttribute('href', '/edit');
  await expect(page.getByRole('link', { name: 'Find another profile', exact: true })).toHaveCount(0);
  expect(state.writes()).toBe(0);
});

test('links in the bio and summary are clickable; other text stays plain', async ({ page }) => {
  const state = await fixture(page, {
    description: 'Fictional bio. Guides at example.org/guides, with @friend.example.org. Not a link: javascript:alert(1)',
    summary: 'I help a fictional repair group (https://example.org/repair). Version 0.7.0, e.g. the guide.',
  });
  await page.goto(path);
  const bio = page.locator('.bio');
  const summary = page.locator('.work-summary');
  await expect(bio).toHaveText('Fictional bio. Guides at example.org/guides, with @friend.example.org. Not a link: javascript:alert(1)');
  await expect(bio.getByRole('link')).toHaveCount(2);
  await expect(bio.getByRole('link', { name: 'example.org/guides' })).toHaveAttribute('href', 'https://example.org/guides');
  const mention = bio.getByRole('link', { name: '@friend.example.org' });
  await expect(mention).toHaveAttribute('href', 'https://bsky.app/profile/friend.example.org');
  await expect(mention).toHaveAttribute('rel', 'nofollow noopener noreferrer ugc');
  await expect(mention).toHaveAttribute('target', '_blank');
  await expect(summary.getByRole('link')).toHaveCount(1);
  await expect(summary.getByRole('link', { name: 'https://example.org/repair' })).toHaveAttribute('href', 'https://example.org/repair');
  await expect(page.locator('a[href^="javascript"]')).toHaveCount(0);
  await mkdir('test-results', { recursive: true });
  await page.locator('main').screenshot({ path: 'test-results/profile-text-links.png' });
  expect(state.writes()).toBe(0);
  expect(state.errors).toEqual([]);
});

test('report labels, withdrawn and corrected reports, and the self-declared note', async ({ page }) => {
  const state = await fixture(page, { reports: [
    { id: 'current', title: 'Current fictional report', url: 'https://example.org/current', revision: 'v2', provenance: 'independent-evaluation', state: 'current' },
    { id: 'withdrawn', title: 'Withdrawn fictional report', url: 'https://example.org/withdrawn', revision: 'v1', provenance: 'ai-assisted', state: 'withdrawn', statusUrl: 'https://example.org/withdrawn/status' },
    { id: 'corrected', title: 'Corrected fictional report', url: 'https://example.org/corrected', revision: 'v3', provenance: 'peer-review', state: 'corrected' },
  ] });
  await page.goto(path);
  await expect(page.getByText('Basis set by the author.', { exact: true })).toBeVisible();
  const items = page.locator('.reports > li');
  await expect(items.nth(0)).toContainText('independently evaluated · current · revision v2');
  await expect(items.nth(0).locator('.report-flag')).toHaveCount(0);
  const withdrawn = items.nth(1);
  await expect(withdrawn.locator('.report-flag')).toHaveText('Withdrawn');
  await expect(withdrawn).toContainText('AI-assisted · withdrawn · revision v1');
  const links = withdrawn.getByRole('link');
  await expect(links.nth(0)).toHaveText('Check report status');
  await expect(links.nth(0)).toHaveAttribute('href', 'https://example.org/withdrawn/status');
  await expect(links.nth(1)).toHaveText('Withdrawn fictional report');
  await expect(items.nth(2).locator('.report-flag')).toHaveText('Corrected');
  await expect(items.nth(2)).toContainText('peer-reviewed · corrected · revision v3');
  await mkdir('test-results', { recursive: true });
  await page.screenshot({ path: 'test-results/report-states.png', fullPage: true });
  expect(state.errors).toEqual([]);
});

test('publish requires review and explicit approval; edits, source read-back and unpublish work', async ({ page }) => {
  const state = await fixture(page, { published: false });
  await page.goto('/edit');
  await page.getByLabel('What are you working on?').fill('I maintain a fictional guide. <script>alert("example")</script>');
  await page.getByRole('button', { name: 'Review before publishing' }).click();
  const publish = page.getByRole('button', { name: 'Publish my impact profile', exact: true });
  await expect(publish).toBeDisabled();
  expect(state.writes()).toBe(0);
  await expect(page.getByText('I maintain a fictional guide. <script>alert("example")</script>', { exact: true })).toBeVisible();
  await page.getByLabel('I approve this impact content for anyone to read.').check();
  await publish.click();
  await expect(page.getByRole('status')).toHaveText('Published.');
  await expect(page.locator('.editor-status').getByRole('link', { name: 'View public profile', exact: true })).toHaveAttribute('href', handlePath);
  expect(state.writes()).toBe(1);
  await page.getByLabel('What are you working on?').fill('An updated fictional account.');
  await page.getByRole('button', { name: 'Review before publishing' }).click();
  await page.getByLabel('I approve this impact content for anyone to read.').check();
  await page.getByRole('button', { name: 'Publish these changes' }).click();
  await expect(page.getByRole('status')).toHaveText('Published.');
  expect(state.record().createdAt).toBeTruthy();
  await page.getByRole('button', { name: 'Unpublish…', exact: true }).click();
  expect(state.writes()).toBe(2);
  await page.getByRole('button', { name: 'Delete my impact record' }).click();
  await expect(page.getByRole('status')).toContainText('unpublished');
  await page.goto(path);
  await expect(page.getByRole('heading', { name: 'No published impact profile' })).toBeVisible();
  expect(state.writes()).toBe(3);
  expect(state.errors).toEqual([]);
});

test('failed initial reads cannot become an empty-record overwrite', async ({ page }) => {
  const state = await fixture(page, { failRead: true });
  await page.goto('/edit');
  await expect(page.getByRole('heading', { name: 'Couldn’t load.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Review before publishing' })).toHaveCount(0);
  expect(state.writes()).toBe(0);
});

test('conflicts lock the editor without replaying a write', async ({ page }) => {
  const state = await fixture(page, { failSave: true });
  await page.goto('/edit');
  await page.getByLabel('What are you working on?').fill('A fictional concurrent edit.');
  await page.getByRole('button', { name: 'Review before publishing' }).click();
  await page.getByLabel('I approve this impact content for anyone to read.').check();
  await page.getByRole('button', { name: 'Publish these changes' }).click();
  await expect(page.getByRole('alert')).toContainText('changed elsewhere');
  await expect(page.getByRole('button', { name: 'Reload the source record' })).toBeVisible();
  expect(state.writes()).toBe(1);
});

test('reports preserve contract metadata, unsafe links are rejected, and sign-out clears the editor', async ({ page }) => {
  const state = await fixture(page, { published: false });
  await page.goto('/edit');
  await page.getByLabel('What are you working on?').fill('Fictional work.');
  await page.getByRole('button', { name: 'Add a report link' }).click();
  await page.getByLabel('Report title (optional)').fill('A fictional learning report');
  await page.getByLabel('Public report URL').fill('https://example.org/learning');
  await page.getByLabel('Report ID', { exact: true }).fill('learning');
  await page.getByLabel('Revision', { exact: true }).fill('v1');
  await expect(page.getByLabel('Report basis').locator('option')).toHaveText(['self-reported', 'AI-assisted', 'peer-reviewed', 'independently evaluated']);
  await expect(page.getByLabel('Report status').locator('option')).toHaveText(['current', 'corrected', 'out of date', 'withdrawn']);
  await page.getByLabel('Report basis').selectOption('ai-assisted');
  await page.getByRole('button', { name: 'Review before publishing' }).click();
  await expect(page.getByText('AI-assisted · current · revision v1')).toBeVisible();
  await page.getByRole('button', { name: 'Back to editing' }).click();
  await page.getByLabel('How people can support your work').fill('http://example.org/private');
  await page.getByRole('button', { name: 'Review before publishing' }).click();
  await expect(page.getByRole('alert')).toContainText('The support link must start with https://');
  page.on('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Continue with Bluesky / ATProto' })).toBeVisible();
  await expect(page.getByLabel('What are you working on?')).toHaveCount(0);
  expect(state.writes()).toBe(0);
});

function draftFile(changes) {
  return {
    name: 'profile-draft.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ format: 'itf.profile-draft/0.1-local', changes })),
  };
}

async function delayFileText(page) {
  await page.addInitScript(() => {
    window.__fileReads = 0;
    const original = File.prototype.text;
    File.prototype.text = async function () {
      await new Promise((resolve) => setTimeout(resolve, 250));
      const text = await original.call(this);
      window.__fileReads += 1;
      return text;
    };
  });
}

test('agent draft instructions leave the open editor and its unsaved fields intact', async ({ page, context }) => {
  const state = await fixture(page, { published: false });
  await context.route('https://itfti.org/itf', (route) => route.fulfill({
    contentType: 'text/html',
    body: '<h1 id="profile-draft">Try a fictional profile draft</h1>',
  }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Draft with your agent' })).toHaveAttribute('href', 'https://itfti.org/itf#install');
  await page.getByRole('link', { name: 'Create or edit your profile' }).press('Enter');
  const summary = page.getByLabel('What are you working on?');
  const areas = page.getByLabel('Areas of impact', { exact: true });
  await summary.fill('An unsaved fictional summary.');
  await areas.fill('Repair & reuse');

  const popup = page.waitForEvent('popup');
  await page.getByText('Import an agent draft', { exact: true }).click();
  await page.getByRole('link', { name: 'Draft with your agent (opens in a new tab)' }).press('Enter');
  const instructions = await popup;
  await expect(instructions).toHaveURL('https://itfti.org/itf#profile-draft');
  await instructions.close();
  await page.bringToFront();
  await expect(page).toHaveURL(/\/edit$/);
  await expect(summary).toHaveValue('An unsaved fictional summary.');
  await expect(areas).toHaveValue('Repair & reuse');

  const importedSummary = 'A fictional repair café has held three monthly sessions.';
  await page.getByLabel('Agent-prepared JSON draft (optional)').setInputFiles(draftFile({ summary: importedSummary }));
  page.once('dialog', async (dialog) => {
    expect(dialog.message()).toContain('Replace the fields supplied by this draft?');
    await dialog.accept();
  });
  await page.getByRole('button', { name: 'Import draft', exact: true }).press('Enter');
  await expect(summary).toHaveValue(importedSummary);
  await expect(areas).toHaveValue('Repair & reuse');
  await page.getByRole('button', { name: 'Review before publishing' }).press('Enter');
  await expect(page.getByText(importedSummary, { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Publish my impact profile' })).toBeDisabled();
  expect(state.writes()).toBe(0);
  expect(state.errors).toEqual([]);
});

test('JSON import preserves source fields and publishes only after review and approval', async ({ page }) => {
  const state = await fixture(page);
  state.record().futureField = 'preserve this compatible field';
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/edit');
  await page.getByText('Import an agent draft', { exact: true }).click();
  const importedSummary = 'An agent-prepared fictional summary for keyboard and mobile import.';
  await page.getByLabel('Agent-prepared JSON draft (optional)').setInputFiles(draftFile({
    summary: importedSummary,
    areas: ['Imported area'],
    supportProfile: '',
    reports: [{ id: 'imported', title: 'Imported fictional report', url: 'https://example.org/imported', revision: 'v2', provenance: 'peer-review', state: 'corrected' }],
  }));
  await page.getByRole('button', { name: 'Import draft', exact: true }).press('Enter');
  await expect(page.getByRole('status')).toContainText('Draft imported. Check it, then review.');
  await expect(page.getByRole('status')).toBeFocused();
  await expect(page.getByLabel('What are you working on?')).toHaveValue(importedSummary);
  await expect(page.getByLabel('Areas of impact', { exact: true })).toHaveValue('Imported area');
  await expect(page.getByLabel('How people can support your work')).toHaveValue('');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(state.writes()).toBe(0);
  await page.getByRole('button', { name: 'Review before publishing' }).press('Enter');
  await expect(page.getByText(importedSummary, { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'imported area', exact: true })).toHaveAttribute('href', '/area/imported%20area');
  await expect(page.getByText('Imported fictional report', { exact: true })).toBeVisible();
  await page.getByLabel('I approve this impact content for anyone to read.').focus();
  await page.keyboard.press('Space');
  await page.getByRole('button', { name: 'Publish these changes' }).press('Enter');
  await expect(page.getByRole('status')).toHaveText('Published.');
  expect(state.record().createdAt).toBe(initial.createdAt);
  expect(state.record().futureField).toBe('preserve this compatible field');
  expect(state.record().areas).toEqual(['imported area']);
  expect(state.record().reports[0].id).toBe('imported');
  expect(state.writes()).toBe(1);
  const example = await page.request.get('/examples/profile-draft-fictional.json');
  expect(example.status()).toBe(200);
  expect((await example.json()).format).toBe('itf.profile-draft/0.1-local');
  expect(state.errors).toEqual([]);
});

test('invalid imports keep the editor unchanged and unsafe URLs fail normal review', async ({ page }) => {
  const state = await fixture(page);
  await page.goto('/edit');
  await page.getByText('Import an agent draft', { exact: true }).click();
  const summary = page.getByLabel('What are you working on?');
  const wrongVersion = { name: 'version.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'itf.profile-draft/0.2-local', changes: { summary: 'Wrong format' } })) };
  const oversized = { name: 'large.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'itf.profile-draft/0.1-local', changes: { summary: 'x'.repeat(48000) } })) };
  for (const [file, message] of [
    [{ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{') }, 'not valid JSON'],
    [wrongVersion, 'Unsupported profile draft format'],
    [oversized, 'too large'],
  ]) {
    await page.getByLabel('Agent-prepared JSON draft (optional)').setInputFiles(file);
    await page.getByRole('button', { name: 'Import draft', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText(message);
    await expect(summary).toHaveValue(initial.summary);
  }
  await page.getByLabel('Agent-prepared JSON draft (optional)').setInputFiles(draftFile({ supportProfile: 'http://example.org/insecure' }));
  await page.getByRole('button', { name: 'Import draft', exact: true }).click();
  await page.getByRole('button', { name: 'Review before publishing' }).click();
  await expect(page.getByRole('alert')).toContainText('The support link must start with https://');
  expect(state.writes()).toBe(0);
  expect(state.errors).toEqual([]);
});

test('cancelling an import or navigation preserves the current draft', async ({ page }) => {
  const state = await fixture(page);
  await page.goto('/');
  await page.getByRole('link', { name: 'Your profile', exact: true }).click();
  const summary = page.getByLabel('What are you working on?');
  await summary.fill('An unsaved fictional edit.');
  await page.getByText('Import an agent draft', { exact: true }).click();
  const file = draftFile({ summary: 'The imported replacement.' });
  await page.getByLabel('Agent-prepared JSON draft (optional)').setInputFiles(file);
  page.once('dialog', (dialog) => dialog.dismiss());
  await page.getByRole('button', { name: 'Import draft', exact: true }).click();
  await expect(summary).toHaveValue('An unsaved fictional edit.');
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Import draft', exact: true }).click();
  await expect(summary).toHaveValue('The imported replacement.');
  await summary.fill('An edit made after importing.');
  page.once('dialog', (dialog) => dialog.dismiss());
  await page.goBack();
  await expect(summary).toHaveValue('An edit made after importing.');
  await expect(page).toHaveURL(/\/edit$/);
  expect(state.writes()).toBe(0);
  expect(state.errors).toEqual([]);
});

test('an imported candidate still stops on a source conflict without replay', async ({ page }) => {
  const state = await fixture(page, { failSave: true });
  await page.goto('/edit');
  await page.getByText('Import an agent draft', { exact: true }).click();
  await page.getByLabel('Agent-prepared JSON draft (optional)').setInputFiles(draftFile({ summary: 'A fictional stale-source edit.' }));
  await page.getByRole('button', { name: 'Import draft', exact: true }).click();
  await page.getByRole('button', { name: 'Review before publishing' }).click();
  await page.getByLabel('I approve this impact content for anyone to read.').check();
  await page.getByRole('button', { name: 'Publish these changes' }).click();
  await expect(page.getByRole('alert')).toContainText('changed elsewhere');
  await expect(page.getByRole('button', { name: 'Reload the source record' })).toBeVisible();
  expect(state.writes()).toBe(1);
});

test('review cannot collect disabled fields while a partial import is in flight', async ({ page }) => {
  const state = await fixture(page);
  await delayFileText(page);
  await page.goto('/edit');
  await page.getByText('Import an agent draft', { exact: true }).click();
  await page.getByLabel('Agent-prepared JSON draft (optional)').setInputFiles(draftFile({ summary: 'Only the summary changes.' }));
  await page.getByRole('button', { name: 'Import draft', exact: true }).click();
  const review = page.getByRole('button', { name: 'Review before publishing' });
  await expect(review).toBeDisabled();
  await page.locator('.editor-body form').last().evaluate((form) => form.requestSubmit());
  await expect(page.getByRole('status')).toContainText('Draft imported. Check it, then review.');
  await expect(page.getByLabel('What are you working on?')).toHaveValue('Only the summary changes.');
  await expect(page.getByLabel('Areas of impact', { exact: true })).toHaveValue(initial.areas.join('\n'));
  await expect(page.getByLabel('Report title (optional)')).toHaveValue(initial.reports[0].title);
  await expect(page.getByLabel('Report ID', { exact: true })).toHaveValue(initial.reports[0].id);
  await expect(page.getByLabel('Revision', { exact: true })).toHaveValue(initial.reports[0].revision);
  await review.press('Enter');
  await expect(page.getByText(initial.reports[0].title, { exact: true })).toBeVisible();
  expect(state.writes()).toBe(0);
  expect(state.errors).toEqual([]);
});

test('a replacement editor stays enabled when an earlier import finishes', async ({ page }) => {
  const state = await fixture(page);
  await delayFileText(page);
  await page.goto('/');
  await page.getByRole('link', { name: 'Your profile', exact: true }).click();
  await page.getByText('Import an agent draft', { exact: true }).click();
  await page.getByLabel('Agent-prepared JSON draft (optional)').setInputFiles(draftFile({ summary: 'Stale import result.' }));
  await page.getByRole('button', { name: 'Import draft', exact: true }).click();
  await expect(page.getByLabel('Agent-prepared JSON draft (optional)')).toBeDisabled();
  await page.getByRole('link', { name: 'Your profile', exact: true }).click();
  const summary = page.getByLabel('What are you working on?');
  await expect(summary).toHaveValue(initial.summary);
  await expect.poll(() => page.evaluate(() => window.__fileReads)).toBe(1);
  await expect(summary).toBeEnabled();
  await expect(summary).toHaveValue(initial.summary);
  await expect(page.getByRole('button', { name: 'Review before publishing' })).toBeEnabled();
  await expect(page.locator('.editor-status')).toBeEmpty();
  expect(state.writes()).toBe(0);
  expect(state.errors).toEqual([]);
});

test('official SDK initializes a signed-out loopback session without live account access', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('https://**/*', (route) => route.abort());
  await page.goto('/edit');
  await expect(page.getByRole('button', { name: 'Continue with Bluesky / ATProto' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('account creation offers an official provider handoff and preserves the return form', async ({ page, context }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await context.route('https://**/*', (route) => route.abort());
  const directory = process.env.ITF_SCREENSHOTS;
  if (directory) await mkdir(directory, { recursive: true });
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'New? Create an account', exact: true })).toHaveAttribute('href', '/edit#account-creation');
  await page.getByRole('link', { name: 'New? Create an account', exact: true }).press('Enter');
  const heading = page.locator('#account-creation');
  await expect(heading).toHaveText('Need an account?');
  await expect(heading).toBeFocused();
  await expect(page.getByRole('button', { name: 'Continue with Bluesky / ATProto' })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await page.goForward();
  await expect(heading).toBeVisible();
  for (const [name, width, height] of [['desktop', 1440, 1000], ['mobile', 390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/edit#account-creation');
    await expect(heading).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (directory) {
      // Let the anchor scroll settle, then capture the full page from the top.
      await page.evaluate(async () => {
        await document.fonts.ready;
        window.scrollTo(0, 0);
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
      await page.screenshot({ path: `${directory}/account-creation-${name}.png`, fullPage: true });
    }
  }
  const handle = page.getByLabel('Your Bluesky handle', { exact: true });
  await handle.fill('new-builder.example.org');
  const signup = page.getByRole('link', { name: 'Create an account on Bluesky', exact: true });
  await expect(signup).toHaveAttribute('href', 'https://bsky.app/');
  await expect(signup).toHaveAttribute('target', '_blank');
  await expect(signup).toHaveAttribute('rel', /noopener/);
  await expect(signup).toHaveAttribute('rel', /noreferrer/);
  const popupPromise = page.waitForEvent('popup');
  await signup.press('Enter');
  const popup = await popupPromise;
  await popup.close();
  await expect(handle).toHaveValue('new-builder.example.org');
  await expect(page.getByRole('button', { name: 'Continue with Bluesky / ATProto' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('the account guide heading shows a focus outline only after keyboard navigation', async ({ page }) => {
  const heading = page.locator('#account-creation');
  const outlined = () => heading.evaluate((el) => document.activeElement === el && el.matches(':focus-visible'));

  await page.goto('/');
  await page.getByRole('link', { name: 'New? Create an account', exact: true }).click();
  await expect(heading).toBeFocused();
  expect(await outlined()).toBe(false);

  await page.goto('/');
  await page.getByRole('link', { name: 'New? Create an account', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(heading).toBeFocused();
  expect(await outlined()).toBe(true);

  // A fresh tab arriving straight at the link has no keyboard history.
  const fresh = await page.context().newPage();
  await fresh.goto('/edit#account-creation');
  const freshHeading = fresh.locator('#account-creation');
  await expect(freshHeading).toBeFocused();
  expect(await freshHeading.evaluate((el) => el.matches(':focus-visible'))).toBe(false);
});

test('a failed provider handoff leaves the draft in another tab intact', async ({ page, context }) => {
  // The new tab's first request is routed by the context, not by the guide page.
  await context.route('https://**/*', (route) => route.abort('internetdisconnected'));
  const guide = await context.newPage();
  await guide.goto('/edit#account-creation');
  const signup = guide.getByRole('link', { name: 'Create an account on Bluesky', exact: true });
  await expect(signup).toBeVisible();

  // The guide was already open when the fictional builder signed in in this tab.
  const state = await fixture(page);
  await page.goto('/edit');
  const summary = page.getByLabel('What are you working on?');
  const draft = 'An unsaved editor draft that must survive account guidance.';
  await summary.fill(draft);

  const popupPromise = guide.waitForEvent('popup');
  const failurePromise = context.waitForEvent('requestfailed', {
    predicate: (request) => request.isNavigationRequest() && request.url() === 'https://bsky.app/',
  });
  await signup.press('Enter');
  const [popup, failedRequest] = await Promise.all([popupPromise, failurePromise]);
  expect(failedRequest.failure()?.errorText).toBe('net::ERR_INTERNET_DISCONNECTED');
  await popup.close();
  await expect(guide.getByRole('button', { name: 'Continue with Bluesky / ATProto' })).toBeVisible();
  await guide.close();
  await expect(summary).toHaveValue(draft);
  await expect(page.getByRole('button', { name: 'Review before publishing' })).toBeEnabled();
  expect(state.writes()).toBe(0);
  expect(state.errors).toEqual([]);
});

test('desktop and mobile render the editor, review and public profile without overflow', async ({ page }) => {
  const state = await fixture(page);
  const directory = process.env.ITF_SCREENSHOTS;
  if (directory) await mkdir(directory, { recursive: true });
  for (const [name, width, height] of [['desktop', 1440, 1000], ['mobile', 390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/edit');
    await expect(page.getByLabel('What are you working on?')).toBeVisible();
    await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Code of Conduct', exact: true })).toBeVisible();
    await expect(page.getByRole('contentinfo').getByRole('link', { name: 'App licence', exact: true })).toBeVisible();
    await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Hosted by Netlify', exact: true })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (directory) await page.screenshot({ path: `${directory}/editor-${name}.png`, fullPage: true });
    await page.getByRole('button', { name: 'Review before publishing' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Review your public profile' })).toBeVisible();
    if (directory) await page.screenshot({ path: `${directory}/review-${name}.png`, fullPage: true });
    page.once('dialog', (dialog) => dialog.accept());
    await page.goto(path);
    await expect(page.getByText(initial.summary)).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (directory) await page.screenshot({ path: `${directory}/profile-${name}.png`, fullPage: true });
  }
  expect(state.errors).toEqual([]);
  expect(state.writes()).toBe(0);
});

test('policy links and distributed app licence are available without signing in', async ({ page, request }) => {
  const errors = [];
  const nonReadRequests = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (entry) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(entry.method())) nonReadRequests.push(entry.method());
  });
  await page.route('https://**/*', (route) => route.abort());
  await page.goto('/');
  await page.getByRole('contentinfo').getByRole('link', { name: 'Privacy & publication', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Privacy & publication', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Public indexing', exact: true })).toBeVisible();
  await expect(page.getByText('A small flag remembers if you use a keyboard.', { exact: false })).toBeVisible();
  const agentSection = page.getByText('If you use an agent (MCP)', { exact: true });
  await expect(page.getByRole('heading', { level: 3, name: 'If you connect an agent', exact: true })).toBeHidden();
  await agentSection.click();
  await expect(page.getByRole('heading', { level: 3, name: 'If you connect an agent', exact: true })).toBeVisible();
  const externalSignIn = page.getByRole('heading', { level: 3, name: 'If you sign in to another service through ItFtI', exact: true });
  await expect(externalSignIn).toBeVisible();
  await expect(page.getByText('Your impact record is public. Your sign-in stays in this browser.', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'profile MCP setup guide', exact: true }))
    .toHaveAttribute('href', 'https://github.com/zhiganov/impact-to-funding/blob/main/docs/hosted-profile-mcp.md');
  const projectDisclosure = page.getByText([
    'The MCP can also publish projects and theories of change.',
    'Every project change is approved in your browser on mcp.itfti.org.',
    'Until you decide, the server keeps the pending project and theory of change, encrypted, for up to ten minutes, with your decision or any note you leave for your agent.',
  ].join(' '), { exact: true });
  await expect(projectDisclosure).toBeVisible();
  expect(await projectDisclosure.evaluate(paragraph => paragraph.previousElementSibling?.previousElementSibling?.textContent))
    .toBe('If you connect an agent');
  await expect(page.getByText(/The app and the MCP request access to your ItFtI profile, project, theory-of-change and funding records. The app also asks for your contribution records/)).toBeVisible();
  await expect(page.getByText(/The MCP requests access to your profile, project and theory-of-change records/)).toHaveCount(0);
  await expect(page.getByText(/These stores are encrypted at rest; the running service can use them/)).toBeVisible();
  await expect(page.getByText(/even if their authors never connect an agent/)).toBeVisible();
  await expect(page.getByText(/The server keeps unbound client registrations and a sign-out timestamp/)).toBeVisible();
  await expect(page.getByText(/Chat-publishing drafts are held in server memory/)).toContainText('lost on restart');
  await expect(page.getByText(/To stop chat publishing for this connection/)).toContainText('profile_revoke_publishing');
  await expect(page.getByText(/Browser confirmation is the default for agent writes/)).toContainText('you confirm the exact action on mcp.itfti.org');
  await expect(page.getByText(/At sign-in, Allow this app to publish or remove text-only ItFtI records/)).toContainText('it relies on the client for the approval');
  await expect(page.getByText(/At sign-in, Allow this app to publish or remove text-only ItFtI records/)).toContainText('New theory-of-change diagrams still need your browser');
  await expect(page.getByText(/Allow updates in this connection/)).toHaveCount(0);
  await expect(page.getByText(/First publication and removal require confirmation/)).toHaveCount(0);
  await expect(page.getByText(/each publish or unpublish needs confirmation of the exact action/)).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 2, name: 'Analytics and performance', exact: true })).toBeVisible();
  await expect(page.getByText(/hosting logs to report page views and referral sources/)).toContainText('Real User Monitoring');
  await expect(page.getByRole('link', { name: 'Netlify’s privacy notice', exact: true })).toHaveAttribute('href', 'https://www.netlify.com/privacy/');
  await expect(page.getByText(/PostHog counts page views and four steps/)).toContainText('It doesn’t receive your name, handle, searches or anything you write.');
  await expect(page.getByText(/PostHog uses your IP address/)).toContainText('To opt out, turn on Do Not Track or Global Privacy Control');
  await expect(page.getByRole('link', { name: 'PostHog’s privacy notice', exact: true })).toHaveAttribute('href', 'https://posthog.com/privacy');
  await expect(page.getByText(/We use Axiom to see how often each tool is used/)).toContainText('It doesn’t receive your name, handle, DID, IP address, or anything you send or get back.');
  await expect(page.getByRole('link', { name: 'Axiom’s privacy notice', exact: true })).toHaveAttribute('href', 'https://axiom.co/privacy');
  await expect(page.getByText(/ItFtI adds no analytics/)).toHaveCount(0);
  for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }, { width: 320, height: 720 }]) {
    await page.setViewportSize(viewport);
    await page.evaluate(() => document.fonts.ready);
    await externalSignIn.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole('heading', { name: 'Claims, corrections and takedowns', exact: true }).scrollIntoViewIfNeeded();
    await expect(page.getByRole('link', { name: 'hello@citizeninfra.org', exact: true })).toBeVisible();
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.evaluate(() => { document.documentElement.style.zoom = '2'; });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('link', { name: 'All profiles', exact: true }).scrollIntoViewIfNeeded();
  await expect(page.getByRole('link', { name: 'All profiles', exact: true })).toBeVisible();
  const footer = page.getByRole('contentinfo');
  await expect(footer.getByRole('link', { name: 'Code of Conduct', exact: true })).toHaveAttribute('href', 'https://github.com/zhiganov/itfti-website/blob/main/app/CODE_OF_CONDUCT.md');
  await expect(footer.getByRole('link', { name: 'App licence', exact: true })).toHaveAttribute('target', '_blank');
  await expect(footer.getByRole('link', { name: 'Hosted by Netlify', exact: true })).toHaveAttribute('href', 'https://www.netlify.com/');
  const response = await request.get('/licenses/itfti-profile-app.txt');
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('text/plain');
  expect(await response.text()).toContain('MIT License');
  expect(await response.text()).toContain('It does not relicense profile records');
  expect(errors).toEqual([]);
  expect(nonReadRequests).toEqual([]);
});

test('history cancellation preserves the draft, and cancel-unpublish keeps intervening edits', async ({ page }) => {
  const state = await fixture(page);
  await page.goto('/');
  await page.getByRole('link', { name: 'Your profile', exact: true }).click();
  const summary = page.getByLabel('What are you working on?');
  await summary.fill('An unsaved fictional draft.');
  page.once('dialog', (dialog) => dialog.dismiss());
  await page.goBack();
  await expect(summary).toHaveValue('An unsaved fictional draft.');
  await expect(page).toHaveURL(/\/edit$/);
  await page.getByRole('button', { name: 'Unpublish…', exact: true }).click();
  await page.getByLabel('What are you working on?').fill('Edited while deciding to keep it published.');
  await page.getByRole('button', { name: 'Keep it published' }).click();
  await expect(page.getByLabel('What are you working on?')).toHaveValue('Edited while deciding to keep it published.');
  expect(state.writes()).toBe(0);
});

test('the homepage suggests accounts by name and opens the chosen one', async ({ page }) => {
  await fixture(page);
  await page.goto('/');
  const lookup = page.getByRole('combobox', { name: 'Name or Bluesky handle', exact: true });
  await lookup.fill('Alex');
  const options = page.getByRole('listbox', { name: 'Matching Bluesky accounts' }).getByRole('option');
  // An account whose handle no longer verifies is never offered.
  await expect(options).toHaveCount(1);
  await expect(options.first()).toHaveText('Alex Example@fictional.example.org');
  await expect(lookup).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('.account-search-status')).toHaveText('1 account found. Use the arrow keys to choose.');
  await lookup.press('ArrowDown');
  await expect(options.first()).toHaveAttribute('aria-selected', 'true');
  await expect(lookup).toHaveAttribute('aria-activedescendant', await options.first().getAttribute('id'));
  await lookup.press('Enter');
  await expect(page).toHaveURL(new RegExp(`${handlePath.replace(/[.%]/g, '\\$&')}$`));
  await expect(page.getByRole('heading', { name: 'Alex Example' })).toBeVisible();
  // Only the record's own address, under About this record, carries the DID.
  const shown = await page.locator('main').evaluate((main) => {
    const copy = main.cloneNode(true);
    copy.querySelectorAll('.record-uri').forEach((node) => node.remove());
    return copy.textContent;
  });
  expect(shown).not.toContain('did:');
});

test('Escape closes the suggestions and a typed handle still works', async ({ page }) => {
  await fixture(page);
  await page.goto('/');
  const lookup = page.getByRole('combobox', { name: 'Name or Bluesky handle', exact: true });
  await lookup.fill('fictional.example.org');
  await expect(page.getByRole('option')).toHaveCount(1);
  await lookup.press('Escape');
  await expect(page.getByRole('option')).toHaveCount(0);
  await expect(lookup).toHaveAttribute('aria-expanded', 'false');
  await lookup.press('Enter');
  await expect(page).toHaveURL(new RegExp(`${handlePath.replace(/[.%]/g, '\\$&')}$`));
});

test('a failed homepage lookup shows its error under the field', async ({ page }) => {
  await fixture(page);
  await page.route('**/xrpc/app.bsky.actor.searchActorsTypeahead?*', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ actors: [] }) }));
  await page.goto('/');
  const lookup = page.getByRole('combobox', { name: 'Name or Bluesky handle', exact: true });
  await lookup.fill('alex');
  await expect(page.locator('.account-search-status')).toHaveText(/No matching accounts/);
  await lookup.press('Enter');
  await expect(page.locator('#lookup-error')).toHaveText('Enter a full handle, such as name.bsky.social. Or pick a name from the list.');
  await expect(lookup).toHaveAttribute('aria-invalid', 'true');
  await expect(lookup).toBeFocused();
  await expect(page.locator('main')).not.toContainText('DID');
});

test('a stale account lookup cannot replace a newer page', async ({ page }) => {
  await fixture(page);
  let completeLookup;
  const deferred = new Promise((resolve) => { completeLookup = resolve; });
  await page.route('**/xrpc/com.atproto.identity.resolveHandle?*', async (route) => {
    await deferred;
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ did: DID }) });
  });
  await page.goto('/');
  await page.getByLabel('Name or Bluesky handle', { exact: true }).fill('fictional.example.org');
  // Retain the initiating button even after its page is detached. Its finally
  // handler re-enables it only after resolution and the route decision finish.
  const initiatingButton = await page.getByRole('button', { name: 'Open profile', exact: true }).elementHandle();
  await page.getByRole('button', { name: 'Open profile', exact: true }).click();
  await page.getByRole('link', { name: 'Privacy & publication' }).click();
  completeLookup();
  await expect.poll(() => initiatingButton.evaluate((button) => button.disabled)).toBe(false);
  await expect(page.getByRole('heading', { name: 'Privacy & publication', level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/\/privacy$/);
});

test('an organisation profile saves to Certified’s records after its preview and approval', async ({ page }) => {
  const state = await fixture(page);
  await page.goto('/edit');
  const section = page.locator('#organisation');
  await expect(section.getByRole('heading', { level: 2 })).toHaveText('Organisation Optional');
  await expect(section.getByText('Funders use this to check eligibility.', { exact: true })).toBeVisible();
  await expect(section.getByLabel('Legal name', { exact: true })).toHaveAttribute('aria-required', 'true');
  expect(await section.innerText()).not.toMatch(/\bfalse\b/);
  await section.getByLabel('Legal name', { exact: true }).fill('Alex Example Repairs CIC');
  await section.getByLabel('Type of organisation', { exact: true }).selectOption({ label: 'Social enterprise' });
  await section.getByLabel('Founded', { exact: true }).fill('2019');
  await section.getByLabel('Where it’s based', { exact: true }).selectOption({ label: 'United Kingdom' });
  const preview = section.locator('.organisation-preview');
  await expect(preview.locator('.organisation-line')).toHaveText('Organisation: Alex Example Repairs CIC · social enterprise · United Kingdom · founded 2019');
  await expect(section.locator('.organisation-also')).toHaveText('Also creates your public name on Certified: Alex Example.');
  await expect(preview).not.toContainText('Also creates');
  await section.getByRole('button', { name: 'Save organisation profile', exact: true }).click();
  await expect(section.locator('#organisation-approve-error')).toHaveText('Tick the box to approve this organisation profile before saving.');
  await expect(section.locator('.organisation-status')).toHaveText('');
  expect(state.certifiedWrites).toEqual([]);
  await section.getByRole('checkbox', { name: 'I approve this organisation profile for anyone to read.', exact: true }).check();
  await section.getByRole('button', { name: 'Save organisation profile', exact: true }).click();
  await expect(section.getByText('Organisation profile saved.', { exact: true })).toBeFocused();
  const [location, organisation, profile] = state.certifiedWrites;
  expect(location).toMatchObject({ method: 'createRecord', collection: 'app.certified.location',
    record: { locationType: 'country-code', location: { string: 'GB' }, name: 'United Kingdom' } });
  expect(organisation).toMatchObject({ method: 'putRecord', collection: 'app.certified.actor.organization', rkey: 'self', swapRecord: null,
    record: { legalName: 'Alex Example Repairs CIC', organizationType: ['social-enterprise'], foundedDate: '2019-01-01T00:00:00.000Z',
      location: { uri: `at://${DID}/app.certified.location/${location.rkey}` } } });
  expect(profile).toMatchObject({ method: 'putRecord', collection: 'app.certified.actor.profile', rkey: 'self', swapRecord: null,
    record: { displayName: 'Alex Example' } });
  // Saved once, the public name exists, so the section no longer says it creates one.
  await expect(section.locator('.organisation-also')).toHaveCount(0);
  expect(state.writes()).toBe(0);
  expect(state.errors).toEqual([]);
});

test('saving keeps the organisation fields the form doesn’t show, never rewrites an existing public profile, and can remove the profile', async ({ page }) => {
  const state = await fixture(page, { certified: {
    'app.certified.actor.organization/self': { $type: 'app.certified.actor.organization', legalName: 'Old Name Ltd', organizationType: ['NGO', 'trust'],
      logo: { $type: 'org.hypercerts.defs#uri', uri: 'https://example.org/logo.png' }, foundedDate: '2015-06-01T00:00:00.000Z', createdAt: '2026-01-01T00:00:00.000Z' },
    'app.certified.actor.profile/self': { $type: 'app.certified.actor.profile', displayName: 'Made elsewhere', createdAt: '2026-01-01T00:00:00.000Z' },
  } });
  await page.goto('/edit');
  const section = page.locator('#organisation');
  await expect(section.getByLabel('Legal name', { exact: true })).toHaveValue('Old Name Ltd');
  // A stored "NGO" is the known type, listed once.
  await expect(section.getByLabel('Type of organisation', { exact: true })).toHaveValue('ngo');
  await expect(section.getByLabel('Type of organisation', { exact: true }).locator('option', { hasText: 'NGO' })).toHaveCount(1);
  await expect(section.getByLabel('Founded', { exact: true })).toHaveValue('2015');
  await expect(section.locator('.organisation-also')).toHaveCount(0);
  await section.getByLabel('Legal name', { exact: true }).fill('New Name Ltd');
  await section.getByRole('checkbox', { name: 'I approve this organisation profile for anyone to read.', exact: true }).check();
  await section.getByRole('button', { name: 'Save organisation profile', exact: true }).click();
  await expect(section.getByText('Organisation profile saved.', { exact: true })).toBeVisible();
  expect(state.certifiedWrites).toHaveLength(1);
  expect(state.certifiedWrites[0].swapRecord).toBe(CERTIFIED_CID);
  expect(state.certifiedWrites[0].record).toEqual({ $type: 'app.certified.actor.organization', legalName: 'New Name Ltd', organizationType: ['ngo', 'trust'],
    logo: { $type: 'org.hypercerts.defs#uri', uri: 'https://example.org/logo.png' }, foundedDate: '2015-06-01T00:00:00.000Z', createdAt: '2026-01-01T00:00:00.000Z' });
  await section.getByRole('button', { name: 'Remove organisation profile', exact: true }).click();
  await expect(section.getByText('Remove your organisation profile from your account? It stops showing on ItFtI and on Certified.', { exact: true })).toBeVisible();
  await section.locator('.organisation-remove').getByRole('button', { name: 'Remove organisation profile', exact: true }).click();
  await expect(section.getByText('Organisation profile removed.', { exact: true })).toBeFocused();
  expect(state.certifiedWrites[1]).toMatchObject({ method: 'deleteRecord', collection: 'app.certified.actor.organization', rkey: 'self', swapRecord: CERTIFIED_CID });
  await expect(section.getByLabel('Legal name', { exact: true })).toHaveValue('');
});

test('an organisation profile needs a legal name and a real year, and without the approval only Sign in again is live, keeping what was typed', async ({ page }) => {
  const state = await fixture(page, { certifiedScope: false });
  await page.goto('/edit');
  const section = page.locator('#organisation');
  await section.getByRole('checkbox', { name: 'I approve this organisation profile for anyone to read.', exact: true }).check();
  await section.getByRole('button', { name: 'Save organisation profile', exact: true }).click();
  await expect(section.locator('#organisation-legalName')).toBeFocused();
  await expect(section.locator('#organisation-legalName-error')).toHaveText('Give the legal name to save an organisation profile.');
  await expect(section.locator('.organisation-status')).toHaveText('');
  await section.getByLabel('Legal name', { exact: true }).fill('Alex Example Repairs CIC');
  await section.getByLabel('Founded', { exact: true }).fill('2999');
  await section.getByRole('button', { name: 'Save organisation profile', exact: true }).click();
  await expect(section.locator('#organisation-founded-error')).toContainText('Give a year between 1000 and');
  await section.getByLabel('Founded', { exact: true }).fill('2019');
  await section.getByRole('checkbox', { name: 'I approve this organisation profile for anyone to read.', exact: true }).check();
  await section.getByRole('button', { name: 'Save organisation profile', exact: true }).click();
  await expect(section.getByText('Your organisation profile needs a new approval. Sign in again to save it.', { exact: true })).toBeVisible();
  await expect(section.getByRole('button', { name: 'Save organisation profile', exact: true })).toBeDisabled();
  expect(state.certifiedWrites).toEqual([]);
  await section.getByRole('button', { name: 'Sign in again', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Your impact profile', exact: true })).toBeVisible();
  await expect(page.getByText('Signed in before? Approve the new access.', { exact: true })).toBeVisible();
  // Coming back to the editor, the typed values return and the section has focus.
  await page.goto('/edit');
  await expect(page.locator('#organisation')).toBeFocused();
  await expect(page.locator('#organisation').getByLabel('Legal name', { exact: true })).toHaveValue('Alex Example Repairs CIC');
  await expect(page.locator('#organisation').getByLabel('Founded', { exact: true })).toHaveValue('2019');
});

// Handles in page addresses (#163).
test('a profile opened by handle loads, and a DID address shows the handle', async ({ page }) => {
  const state = await fixture(page);
  await page.goto('/profile/@Fictional.Example.org?from=post#reports');
  await expect(page.getByRole('heading', { name: 'Alex Example' })).toBeVisible();
  await expect(page.getByText(initial.summary)).toBeVisible();
  // The address becomes the canonical handle form, keeping its query and hash.
  await expect(page).toHaveURL(/\/profile\/fictional\.example\.org\?from=post#reports$/);
  await page.goto(path);
  await expect(page.getByRole('heading', { name: 'Alex Example' })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`${handlePath.replace(/[.%]/g, '\\$&')}$`));
  // Refreshing reads the same profile again from its handle address.
  await page.getByText('About this record', { exact: true }).click();
  const permanent = page.getByRole('link', { name: 'Permanent link', exact: true });
  await expect(permanent).toHaveAttribute('href', path);
  await expect(permanent).toHaveAccessibleDescription('Keeps working if the handle changes.');
  await page.getByRole('button', { name: 'Refresh from source' }).click();
  await expect(page.getByText(initial.summary)).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`${handlePath.replace(/[.%]/g, '\\$&')}$`));
  // The permanent link opens in place and keeps the DID it was asked for.
  await page.getByText('About this record', { exact: true }).click();
  await page.getByRole('link', { name: 'Permanent link', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Alex Example' })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`${path.replace(/[.%]/g, '\\$&')}$`));
  expect(state.errors).toEqual([]);
});

test('a profile handle no account has says the link may be out of date', async ({ page }) => {
  const state = await fixture(page);
  await page.route('**/xrpc/com.atproto.identity.resolveHandle?*', (route) => route.fulfill({
    status: 400, contentType: 'application/json', body: JSON.stringify({ error: 'InvalidRequest', message: 'Unable to resolve handle' }),
  }));
  await page.goto('/profile/old.example');
  await expect(page.getByRole('heading', { level: 1, name: 'Couldn’t load.' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveText('No account has the handle @old.example now. Handles can change, so this link may be out of date. Ask whoever shared it for a new one.');
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  await expect(page).toHaveURL(/\/profile\/old\.example$/);
  // A broken address is still incomplete, not a missing handle.
  await page.goto('/profile/not%20a%20handle');
  await expect(page.getByRole('heading', { level: 1, name: 'This profile address is incomplete' })).toBeVisible();
  expect(state.errors).toEqual([]);
});

// #172: the home page's route to ItF in Claude or ChatGPT.
test('the home page shows how to manage pages with Claude or ChatGPT, in tabs', async ({ page, context }) => {
  const state = await fixture(page);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  const section = page.locator('section.use-ai');
  await expect(section.getByRole('heading', { level: 2, name: 'Manage your pages with Claude or ChatGPT' })).toBeVisible();
  await expect(section.locator('.badge')).toHaveText('New: not fully tested');
  await expect(section).toContainText('ItF connects your AI tool to your account. It drafts profile and project changes, and publishes each one after you approve it.');
  await expect(section).toContainText('Nothing is published until you approve it.');
  const tablist = section.getByRole('tablist', { name: 'Manage your pages with Claude or ChatGPT' });
  await expect(tablist.getByRole('tab')).toHaveText(['Claude', 'ChatGPT', 'Terminal agents']);
  const claude = section.getByRole('tab', { name: 'Claude', exact: true });
  const chatgpt = section.getByRole('tab', { name: 'ChatGPT', exact: true });
  const terminal = section.getByRole('tab', { name: 'Terminal agents', exact: true });
  await expect(claude).toHaveAttribute('aria-selected', 'true');

  const claudePanel = section.getByRole('tabpanel', { name: 'Claude' });
  await expect(claudePanel.getByRole('listitem')).toHaveText([
    /^In Claude, open Customize, then Plugins, and add the marketplace zhiganov\/impact-to-funding/,
    'Turn on the ItF profile plugin.',
    'Open Connectors and click Connect next to ItFtI, then sign in with your Bluesky account.',
  ]);
  await expect(claudePanel.locator('.hint')).toContainText('Can’t add plugins? Add a custom connector with this address instead: https://mcp.itfti.org/mcp');
  await expect(claudePanel.locator('code')).toHaveText(['zhiganov/impact-to-funding', 'https://mcp.itfti.org/mcp']);
  const copyMarketplace = claudePanel.getByRole('button', { name: 'Copy', exact: true });
  await copyMarketplace.click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('zhiganov/impact-to-funding');
  await expect(claudePanel.getByRole('button', { name: 'Copy', exact: true })).toBeVisible({ timeout: 4000 });
  const fallback = claudePanel.locator('.hint');
  const copy = fallback.getByRole('button', { name: 'Copy address' });
  await copy.click();
  await expect(fallback.getByRole('button', { name: 'Copied.' })).toBeVisible();
  await expect(fallback.getByRole('status')).toHaveText('Copied.');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('https://mcp.itfti.org/mcp');
  await expect(fallback.getByRole('button', { name: 'Copy address' })).toBeVisible({ timeout: 4000 });

  // Arrow keys, Home and End move between the tabs.
  await claude.focus();
  await page.keyboard.press('ArrowRight');
  await expect(chatgpt).toBeFocused();
  await expect(chatgpt).toHaveAttribute('aria-selected', 'true');
  await expect(claudePanel).toBeHidden();
  const chatgptPanel = section.getByRole('tabpanel', { name: 'ChatGPT' });
  await expect(chatgptPanel.getByRole('link', { name: 'chatgpt.com/plugins (opens in a new tab)' })).toHaveAttribute('href', 'https://chatgpt.com/plugins');
  await expect(chatgptPanel.getByRole('link', { name: /chatgpt\.com\/plugins/ })).toHaveAttribute('target', '_blank');
  await expect(chatgptPanel).toContainText('Use this address: https://mcp.itfti.org/mcp');
  await expect(chatgptPanel).toContainText('Sign in with your Bluesky account when ChatGPT asks.');
  await expect(chatgptPanel.locator('.hint')).toHaveText('On ChatGPT Pro you can read pages. Changing them needs a Business, Enterprise or Edu workspace.');
  await page.keyboard.press('End');
  await expect(terminal).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(claude).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(terminal).toBeFocused();
  await page.keyboard.press('Home');
  await expect(claude).toBeFocused();

  await terminal.click();
  const terminalPanel = section.getByRole('tabpanel', { name: 'Terminal agents' });
  await expect(terminalPanel).toContainText('Claude Code, Codex CLI or OpenCode: install the full ItF skill.');
  const install = terminalPanel.getByRole('link', { name: 'Install ItF (opens in a new tab)' });
  await expect(install).toHaveAttribute('href', 'https://itfti.org/itf#install');
  await expect(install).toHaveAttribute('target', '_blank');
  await chatgpt.click();
  await expect(chatgptPanel).toBeVisible();
  await expect(terminalPanel).toBeHidden();
  expect(state.errors).toEqual([]);
});

test('a failed copy leaves the address to select and says nothing new', async ({ page }) => {
  const state = await fixture(page);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('denied')) } });
  });
  await page.goto('/');
  const panel = page.getByRole('tabpanel', { name: 'Claude' }).locator('.hint');
  await panel.getByRole('button', { name: 'Copy address' }).click();
  await expect(panel.getByRole('button', { name: 'Copy address' })).toBeVisible();
  await expect(panel.getByRole('status')).toHaveText('');
  await expect(panel.locator('code')).toHaveText('https://mcp.itfti.org/mcp');
  expect(state.errors).toEqual([]);
});

test('the profile editor’s "Manage with Claude or ChatGPT" opens the focused home section', async ({ page }) => {
  const state = await fixture(page);
  const heading = page.getByRole('heading', { level: 2, name: 'Manage your pages with Claude or ChatGPT' });
  await page.goto('/edit');
  const manage = page.locator('.editor-context').getByRole('link', { name: 'Manage with Claude or ChatGPT', exact: true });
  await expect(manage).toHaveAttribute('href', '/#use-ai');
  await manage.click();
  await expect(page).toHaveURL('/#use-ai');
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
  expect(await heading.evaluate((el) => el.matches(':focus-visible'))).toBe(false);

  // After keyboard use, the heading shows the focus outline.
  await page.goto('/edit');
  await manage.focus();
  await page.keyboard.press('Enter');
  await expect(heading).toBeFocused();
  expect(await heading.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
  // Back returns to the editor.
  await page.goBack();
  await expect(page).toHaveURL(/\/edit$/);
  await expect(page.getByLabel('What are you working on?')).toBeVisible();
  expect(state.errors).toEqual([]);
});

test('the home section fits at 390px in every tab', async ({ page }) => {
  const state = await fixture(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#use-ai');
  await expect(page.getByRole('heading', { level: 2, name: 'Manage your pages with Claude or ChatGPT' })).toBeFocused();
  await page.evaluate(() => document.fonts.ready);
  for (const name of ['Claude', 'ChatGPT', 'Terminal agents']) {
    await page.getByRole('tab', { name, exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // Tab names never break inside a word.
    for (const tab of await page.getByRole('tab').all()) {
      expect(await tab.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      expect((await tab.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
  }
  expect(state.errors).toEqual([]);
});
