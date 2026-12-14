import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createShareHandler } from '../netlify/lib/share-metadata.js';
import { forgetHandle } from '../src/addresses.js';
import maple from './fixtures/maple-desk.json' with { type: 'json' };

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const origin = 'https://app.itfti.org';
const did = 'did:web:maple-desk.example';
const encodedDid = encodeURIComponent(did);
const key = '3mwcj3b6uak2f';
const theoryKey = '3mwcj3b6uak34';
const projectUrl = `/project/${encodedDid}/${key}`;
const theoryUrl = `${projectUrl}/toc/${theoryKey}`;
const profileUrl = `/profile/${encodedDid}`;
// Canonical addresses use the handle the identity read verified (#163).
const handleProjectUrl = `/project/maple-desk.example/${key}`;
const handleTheoryUrl = `${handleProjectUrl}/toc/${theoryKey}`;
const handleProfileUrl = '/profile/maple-desk.example';

function handler({ project = maple.project, theory = maple.theory, overrides, hidden } = {}) {
  return createShareHandler({
    loadApp: () => ({ html, origin }),
    createClient: () => ({
      resolveDid: async () => did,
      readRecord: async () => ({ record: { summary: 'We help people fill in council forms.' } }),
      readIdentity: async () => ({ did, handle: 'maple-desk.example', displayName: 'Fictional Network' }),
      readProject: async () => ({ record: project }),
      readTheory: async () => ({ record: theory }),
      ...overrides,
    }),
    hidden,
  });
}

test('raw project HTML names the project and keeps the app script and project CSP', async () => {
  // Exercise the function URL shape as well as the original path used below.
  const response = await handler()(new Request(`https://preview.example/.netlify/functions/share-page/project/maple-desk.example/${key}?campaign=example`));
  const result = await response.text();
  assert.equal(response.status, 200);
  assert.match(result, /<title>Maple Desk · ItFtI<\/title>/);
  assert.match(result, /property="og:description" content="Residents help each other understand council forms\."/);
  assert.ok(result.includes(`<link rel="canonical" href="${origin}${handleProjectUrl}">`));
  assert.ok(result.includes(`<meta property="og:url" content="${origin}${handleProjectUrl}">`));
  assert.match(result, /property="og:image" content="https:\/\/itfti\.org\/og-seal\.png"/);
  assert.equal(result.match(/property="og:title"/g).length, 1);
  assert.ok(result.includes('<div id="app"></div>'));
  assert.ok(result.includes('<script type="module" src="/src/main.js"></script>'));
  assert.match(response.headers.get('content-security-policy'), /script-src 'self' https:\/\/netlify-rum\.netlify\.app; style-src 'self' 'unsafe-inline';/);
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('unclaimed project and theory HTML identify the outside account', async () => {
  const get = handler({ project: { ...maple.project, unclaimed: true }, theory: { ...maple.theory, view: 'inferred' } });
  const project = await (await get(new Request(`${origin}${projectUrl}`))).text();
  const theory = await (await get(new Request(`${origin}${theoryUrl}`))).text();
  // Named by name and handle, and the title carries the provenance too.
  assert.match(project, /property="og:title" content="Maple Desk \(page by @[^)]+\) · ItFtI"/);
  assert.match(project, /property="og:description" content="Page made by Fictional Network \(@[^)]+\), not by Maple Desk\./);
  assert.match(theory, /property="og:title" content="How Maple Desk helps residents \(a reconstruction\) · ItFtI"/);
  assert.match(theory, /property="og:description" content="Theory of change reconstructed by Fictional Network \(@[^)]+\)\./);
  assert.ok(theory.includes(`<meta property="og:url" content="${origin}${handleTheoryUrl}">`));
});

test('profile HTML escapes the name and public summary and keeps strict styles', async () => {
  const get = handler({ overrides: {
    readRecord: async () => ({ record: { summary: 'Repair & reuse for everyone.' } }),
    readIdentity: async () => ({ did, handle: 'maple-desk.example', displayName: 'R&D <Team> "Desk"' }),
  } });
  const response = await get(new Request(`${origin}${profileUrl}`));
  const result = await response.text();
  assert.match(result, /property="og:title" content="R&amp;D &lt;Team&gt; &quot;Desk&quot; — impact profile · ItFtI"/);
  assert.match(result, /property="og:description" content="Repair &amp; reuse for everyone\."/);
  assert.ok(result.includes(`<meta property="og:url" content="${origin}${handleProfileUrl}">`));
  assert.doesNotMatch(response.headers.get('content-security-policy'), /unsafe-inline/);
});

test('a public profile is never named by its DID, even when identity details are unavailable', async () => {
  // No verified handle, so the canonical address keeps the DID.
  forgetHandle(did);
  const get = handler({ overrides: {
    readIdentity: async () => { throw new Error('Bluesky details unavailable'); },
  } });
  const response = await get(new Request(`${origin}${profileUrl}`));
  const result = await response.text();
  assert.ok(result.includes('<title>Unnamed account — impact profile · ItFtI</title>'));
  assert.ok(!result.includes(`<title>${did}`));
  assert.ok(result.includes(`<link rel="canonical" href="${origin}${profileUrl}">`));
});

test('a profile address with a handle is resolved, then read and checked by DID', async () => {
  forgetHandle(did);
  const resolved = [];
  const get = handler({ overrides: { resolveDid: async (handle) => { resolved.push(handle); return did; } } });
  const result = await (await get(new Request(`${origin}/profile/Maple-Desk.Example`))).text();
  assert.deepEqual(resolved, ['maple-desk.example']);
  assert.match(result, /<title>Fictional Network — impact profile · ItFtI<\/title>/);
  assert.ok(result.includes(`<link rel="canonical" href="${origin}${handleProfileUrl}">`));

  // A hidden account stays hidden behind its handle; a handle no account has gets the plain page.
  let reads = 0;
  const hidden = handler({ hidden: new Set([did]), overrides: { readRecord: async () => { reads++; return { record: {} }; } } });
  assert.equal(await (await hidden(new Request(`${origin}${handleProfileUrl}`))).text(), html);
  assert.equal(reads, 0);
  const gone = handler({ overrides: { resolveDid: async () => { throw new Error('No account has that handle.'); } } });
  assert.equal(await (await gone(new Request(`${origin}/profile/old.example`))).text(), html);
});

test('missing, moved, mismatched, and ineligible records keep the generic share card', async () => {
  const cases = [
    [profileUrl, { overrides: { async readRecord() { return { record: null }; } } }],
    [projectUrl, { overrides: { async readProject() { return null; } } }],
    [projectUrl, { overrides: { async readProject() { throw new Error('Temporarily unavailable'); } } }],
    [projectUrl, { project: { ...maple.project, movedTo: `at://${did}/org.itfti.project/elsewhere` } }],
    [theoryUrl, { theory: { ...maple.theory, view: 'inferred' } }],
    [theoryUrl, { theory: { ...maple.theory, project: { ...maple.theory.project, uri: `at://${did}/org.itfti.project/elsewhere` } } }],
  ];
  for (const [path, options] of cases) {
    const response = await handler(options)(new Request(`${origin}${path}`));
    assert.equal(await response.text(), html);
  }
});

test('suppressed records and private routes never supply public metadata', async () => {
  let reads = 0;
  const noRead = async () => { reads++; throw new Error('Unexpected read'); };
  const get = handler({ hidden: new Set([did]), overrides: {
    readProject: noRead, readRecord: noRead, readIdentity: noRead, readTheory: noRead,
  } });
  for (const path of [projectUrl, theoryUrl, profileUrl, '/edit', '/projects/edit/new', '/oauth/callback', '/profile/%zz']) {
    assert.equal(await (await get(new Request(`${origin}${path}`))).text(), html);
  }
  assert.equal(reads, 0);
});

test('HEAD and unsupported methods do not start a record lookup', async () => {
  const get = createShareHandler({
    loadApp() { assert.fail('Unexpected file read'); },
    createClient() { assert.fail('Unexpected public read'); },
  });
  const head = await get(new Request(`${origin}${projectUrl}`, { method: 'HEAD' }));
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  const post = await get(new Request(`${origin}${projectUrl}`, { method: 'POST' }));
  assert.equal(post.status, 405);
  assert.equal(post.headers.get('allow'), 'GET, HEAD');
});

test('guild HTML names the guild, gives its summary’s first line and a canonical address with the handle', async () => {
  forgetHandle(did);
  const resolved = [];
  const group = { $type: 'org.itfti.group', kind: 'guild', name: 'Lantern <Guild>', summary: 'Keeps open methods going.\nMore detail.', createdAt: '2026-12-01T10:00:00Z' };
  const get = handler({ overrides: {
    resolveDid: async (handle) => { resolved.push(handle); return did; },
    readGroup: async () => ({ record: group }),
  } });
  for (const path of [`/guild/${encodedDid}`, '/guild/Maple-Desk.Example']) {
    const response = await get(new Request(`${origin}${path}`));
    const result = await response.text();
    assert.ok(result.includes('<title>Lantern &lt;Guild&gt; · Guild · ItFtI</title>'));
    assert.match(result, /property="og:description" content="Keeps open methods going\."/);
    assert.ok(result.includes(`<link rel="canonical" href="${origin}/guild/maple-desk.example">`));
    assert.doesNotMatch(response.headers.get('content-security-policy'), /unsafe-inline/);
  }
  assert.deepEqual(resolved, ['maple-desk.example']);

  // No name: the handle, as on the page.
  const unnamed = handler({ overrides: { readGroup: async () => ({ record: { ...group, name: '' } }) } });
  assert.match(await (await unnamed(new Request(`${origin}/guild/${encodedDid}`))).text(), /<title>@maple-desk\.example · Guild · ItFtI<\/title>/);
});

test('a guild address without a guild, hidden or unreadable keeps the generic share card', async () => {
  let reads = 0;
  const cases = [
    ['/guild/maple-desk.example', { overrides: { readGroup: async () => ({ record: null }) } }],
    ['/guild/maple-desk.example', { overrides: { readGroup: async () => { throw new Error('Temporarily unavailable'); } } }],
    ['/guild/old.example', { overrides: { resolveDid: async () => { throw new Error('No account has that handle.'); } } }],
    ['/guild/maple-desk.example', { hidden: new Set([did]), overrides: { readGroup: async () => { reads++; return { record: {} }; } } }],
    ['/guild/%zz', {}],
    ['/guild/', {}],
  ];
  for (const [path, options] of cases) {
    assert.equal(await (await handler(options)(new Request(`${origin}${path}`))).text(), html, path);
  }
  assert.equal(reads, 0);
});
