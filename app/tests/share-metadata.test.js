import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createShareHandler } from '../netlify/lib/share-metadata.js';
import { forgetHandle } from '../src/addresses.js';
import { appCard } from '../share-cards/app-card.mjs';
import { createCardRenderer } from '../share-cards/render.mjs';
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
const renderer = await createCardRenderer(readFileSync(new URL('../../public/itfti-seal.svg', import.meta.url)));
const fallback = await renderer.render(appCard);

function handler({ project = maple.project, theory = maple.theory, overrides, hidden, renderCard = renderer.render } = {}) {
  return createShareHandler({
    loadApp: () => ({ html, origin }),
    loadFallbackImage: () => fallback,
    renderCard,
    createClient: () => ({
      resolveDid: async () => did,
      readRecord: async () => ({ record: { summary: 'We help people fill in council forms.' } }),
      readIdentity: async () => ({ did, handle: 'maple-desk.example', displayName: 'Fictional Network' }),
      readProject: async () => ({ record: project }),
      readTheory: async () => ({ record: theory }),
      supportsFor: async () => [],
      listSupports: async () => [],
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
  assert.match(result, /property="og:image" content="https:\/\/app\.itfti\.org\/share-card\/project\//);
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
  assert.match(project, /property="og:title" content="Maple Desk \(unofficial\) · ItFtI"/);
  assert.match(project, /property="og:image:alt" content="Maple Desk \(unofficial\) — Added by @maple-desk\.example"/);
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
    // A guild page draws its theory of change, so it gets the project page's style rule (#178).
    assert.match(response.headers.get('content-security-policy'), /style-src 'self' 'unsafe-inline';/);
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

const imageUrl = (page) => page.match(/property="og:image" content="([^"]+)"/)?.[1];
const pageHtml = async (get, path) => (await get(new Request(`${origin}${path}`))).text();
async function readPng(get, url) {
  const response = await get(new Request(url));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/png');
  const png = Buffer.from(await response.arrayBuffer());
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
  return png;
}

test('a guild theory version names the theory and the guild, with its uncertainty and the handle address', async () => {
  forgetHandle(did);
  const group = { $type: 'org.itfti.group', kind: 'guild', name: 'Lantern <Guild>', summary: 'Keeps open methods going.\nMore detail.', createdAt: '2026-12-01T10:00:00Z' };
  const guildTheory = { ...maple.theory, title: 'How "Lantern" works', project: { ...maple.theory.project, uri: `at://${did}/org.itfti.group/self` } };
  const read = [];
  const overrides = {
    readGroup: async () => ({ record: group, cid: 'guild-cid' }),
    readTheory: async (repo, rkey) => { read.push([repo, rkey]); return { record: guildTheory, cid: 'theory-cid' }; },
  };
  const get = handler({ overrides });
  const guildPage = await pageHtml(get, '/guild/maple-desk.example');
  for (const path of [`/guild/${encodedDid}/toc/${theoryKey}`, `/guild/Maple-Desk.Example/toc/${theoryKey}`]) {
    const response = await get(new Request(`${origin}${path}`));
    const result = await response.text();
    assert.ok(result.includes('<title>How &quot;Lantern&quot; works · Lantern &lt;Guild&gt; · ItFtI</title>'), path);
    assert.ok(result.includes('property="og:title" content="How &quot;Lantern&quot; works · Lantern &lt;Guild&gt; · ItFtI"'));
    assert.ok(result.includes('property="og:description" content="Uncertainty: We do not know whether workshop participants later apply on their own."'));
    assert.ok(result.includes(`<link rel="canonical" href="${origin}/guild/maple-desk.example/toc/${theoryKey}">`));
    assert.ok(result.includes(`<meta property="og:url" content="${origin}/guild/maple-desk.example/toc/${theoryKey}">`));
    // The guild's own card, at the version's address.
    assert.ok(imageUrl(result).startsWith(`${origin}/share-card/guild/maple-desk.example/toc/${theoryKey}.png?v=`));
    assert.equal(result.match(/property="og:image:alt" content="([^"]+)"/)[1], guildPage.match(/property="og:image:alt" content="([^"]+)"/)[1]);
    assert.match(response.headers.get('content-security-policy'), /style-src 'self' 'unsafe-inline';/);
  }
  assert.deepEqual(read, [[did, theoryKey], [did, theoryKey]]);

  // The card image is the guild's.
  const cards = [];
  const images = handler({ overrides, renderCard: async (card) => { cards.push(card); return fallback; } });
  await readPng(images, imageUrl(await pageHtml(images, `/guild/maple-desk.example/toc/${theoryKey}`)));
  await readPng(images, imageUrl(await pageHtml(images, '/guild/maple-desk.example')));
  assert.equal(cards.length, 2);
  assert.equal(cards[0].kind, 'guild');
  assert.deepEqual(cards[0], cards[1]);

  // Without an uncertainty: the guild summary's first line.
  const { uncertainty, ...plain } = guildTheory;
  const summarised = handler({ overrides: { ...overrides, readTheory: async () => ({ record: plain, cid: 'theory-cid' }) } });
  assert.ok((await pageHtml(summarised, `/guild/maple-desk.example/toc/${theoryKey}`))
    .includes('property="og:description" content="Keeps open methods going."'));
});

test('a guild theory address that isn’t one of the guild’s own stated theories keeps the generic share card', async () => {
  const group = { $type: 'org.itfti.group', kind: 'guild', name: 'Lantern Guild', summary: 'Keeps open methods going.', createdAt: '2026-12-01T10:00:00Z' };
  const guildTheory = { ...maple.theory, project: { ...maple.theory.project, uri: `at://${did}/org.itfti.group/self` } };
  const readGroup = async () => ({ record: group });
  let reads = 0;
  const cases = [
    // A project's theory, another account's guild, a reconstruction, an invalid record, none.
    ['project theory', { readGroup, readTheory: async () => ({ record: maple.theory }) }],
    ['another guild', { readGroup, readTheory: async () => ({ record: { ...guildTheory, project: { ...guildTheory.project, uri: 'at://did:web:other.example/org.itfti.group/self' } } }) }],
    ['inferred', { readGroup, readTheory: async () => ({ record: { ...guildTheory, view: 'inferred' } }) }],
    ['invalid', { readGroup, readTheory: async () => ({ record: { ...guildTheory, nodes: 'none' } }) }],
    ['missing', { readGroup, readTheory: async () => null }],
    ['unreadable', { readGroup, readTheory: async () => { throw new Error('Temporarily unavailable'); } }],
    ['no guild', { readGroup: async () => ({ record: null }), readTheory: async () => ({ record: guildTheory }) }],
  ];
  for (const [name, overrides] of cases) {
    assert.equal(await pageHtml(handler({ overrides }), `/guild/maple-desk.example/toc/${theoryKey}`), html, name);
  }
  const hidden = handler({ hidden: new Set([did]), overrides: { readGroup, readTheory: async () => { reads++; return { record: guildTheory }; } } });
  assert.equal(await pageHtml(hidden, `/guild/maple-desk.example/toc/${theoryKey}`), html);
  assert.equal(reads, 0);
  for (const path of [`/guild/maple-desk.example/toc/${theoryKey}/more`, '/guild/maple-desk.example/toc/..', `/guild/maple-desk.example/other/${theoryKey}`]) {
    assert.equal(await pageHtml(handler({ overrides: { readGroup, readTheory: async () => ({ record: guildTheory }) } }), path), html, path);
  }
});

const allRoutes = [
  [profileUrl, 'profile', /Impact profile · @maple-desk\.example/],
  [projectUrl, 'project', /Project by @maple-desk\.example · Supported by Lantern Guild/],
  [theoryUrl, 'theory', /Theory of change for Maple Desk · \d+ links/],
  ['/guild/maple-desk.example', 'guild', /Guild by @maple-desk\.example · Supports 1 project$/],
];
const groupRecord = {
  $type: 'org.itfti.group', name: 'Lantern Guild', summary: 'Keeps open methods going.',
};
const support = {
  project: { uri: `at://${did}/org.itfti.project/${key}`, name: 'Maple Desk' },
  status: 'ongoing',
};

test('unofficial project cards name who added them and keep the supporting guild', async () => {
  for (const [handle, addedBy] of [
    ['maple-desk.example', '@maple-desk.example'],
    ['', 'Fictional Network'],
  ]) {
    let rendered;
    const get = handler({
      project: { ...maple.project, unclaimed: true },
      overrides: {
        readIdentity: async () => ({ did, handle, displayName: 'Fictional Network' }),
        supportsFor: async () => [{ did: 'did:web:lantern.example', name: 'Lantern Guild' }],
      },
      renderCard: (card) => { rendered = card; return renderer.render(card); },
    });
    const page = await pageHtml(get, projectUrl);
    assert.ok(page.includes(`property="og:image:alt" content="Maple Desk (unofficial) — Added by ${addedBy}"`));
    assert.notDeepEqual(await readPng(get, imageUrl(page)), fallback);
    assert.equal(rendered.title, 'Maple Desk');
    assert.equal(rendered.marker, ' (unofficial)');
    assert.equal(rendered.byline, `Added by ${addedBy} · Supported by Lantern Guild`);
  }
});

for (const [path, kind, byline] of allRoutes) {
  test(`${kind} has its own PNG, alt, byline and large share tags`, async () => {
    let rendered;
    const get = handler({
      overrides: {
        readGroup: async () => ({ record: groupRecord }),
        supportsFor: async () => [{ did: 'did:web:lantern.example', name: 'Lantern Guild' }],
        listSupports: async () => [
          { record: support }, { record: support },
          { record: { ...support, status: 'ended' } },
        ],
      },
      renderCard: (card) => { rendered = card; return renderer.render(card); },
    });
    const page = await pageHtml(get, path);
    const url = imageUrl(page);
    assert.ok(url.startsWith(`${origin}/share-card/`));
    assert.match(page, /property="og:image:alt" content="[^"]+"/);
    assert.match(page, /property="og:image:width" content="1200"/);
    assert.match(page, /property="og:image:height" content="630"/);
    assert.match(page, /name="twitter:card" content="summary_large_image"/);
    assert.equal(page.match(/property="og:image"/g).length, 1);
    // Also cover the URL Netlify passes after the rewrite.
    const png = await readPng(get, url.replace(`${origin}/`, `${origin}/.netlify/functions/share-page/`));
    assert.notDeepEqual(png, fallback);
    assert.equal(rendered.kind, kind);
    assert.match(rendered.byline, byline);
    if (kind === 'theory') assert.match(rendered.outcome, /Residents get the support they are entitled to/);
  });
}

test('a long title and summary clip independently and a long unclaimed title keeps its marker', () => {
  const marker = ' (unofficial)';
  const longText = 'Residents complete council applications on their own. '.repeat(20);
  const text = renderer.measure({ title: longText, summary: longText });
  assert.equal(text.titleLines.length, 3);
  assert.ok(text.titleLines.at(-1).endsWith('…'));
  assert.equal(text.summaryLines.length, 2);
  assert.ok(text.summaryLines.at(-1).endsWith('…'));
  const unclaimed = renderer.measure({ title: longText, marker, summary: longText });
  assert.ok(unclaimed.titleLines.join(' ').endsWith(marker));
});

test('the static app card is a local PNG with large-card metadata', async () => {
  assert.equal(imageUrl(html), `${origin}/share-cards/app.png`);
  assert.match(html, /name="twitter:card" content="summary_large_image"/);
  assert.match(html, /property="og:image:alt" content="ItFtI — impact profiles, projects, and theories of change"/);
  assert.deepEqual([fallback.readUInt32BE(16), fallback.readUInt32BE(20)], [1200, 630]);
});

test('a cached card rechecks eligibility; hidden or failed reads and failed draws return the static PNG', async () => {
  let mode = 'ok';
  const hidden = new Set();
  let renders = 0;
  const get = handler({
    hidden,
    overrides: {
      readProject: async () => {
        if (mode === 'unavailable') throw new Error('PDS unavailable');
        return { record: maple.project, cid: mode };
      },
    },
    renderCard: (card) => {
      renders++;
      if (mode === 'draw-failure') throw new Error('Could not draw');
      return renderer.render(card);
    },
  });
  const url = imageUrl(await pageHtml(get, projectUrl));
  const [first, simultaneous] = await Promise.all([readPng(get, url), readPng(get, url)]);
  assert.deepEqual(first, simultaneous);
  assert.notDeepEqual(first, fallback);
  assert.equal(renders, 1);
  mode = 'new-cid';
  const newUrl = imageUrl(await pageHtml(get, projectUrl));
  assert.notEqual(newUrl, url);
  assert.notDeepEqual(await readPng(get, newUrl), fallback);
  assert.equal(renders, 2);
  hidden.add(did);
  assert.equal(imageUrl(await pageHtml(get, projectUrl)), `${origin}/share-cards/app.png`);
  assert.deepEqual(await readPng(get, newUrl), fallback);
  hidden.delete(did);
  mode = 'unavailable';
  assert.equal(imageUrl(await pageHtml(get, projectUrl)), `${origin}/share-cards/app.png`);
  assert.deepEqual(await readPng(get, newUrl), fallback);
  assert.equal(renders, 2);
  mode = 'draw-failure';
  assert.deepEqual(await readPng(get, newUrl), fallback);
  assert.equal(renders, 3);
});

test('every path that draws a theory diagram allows inline styles in all three places', async () => {
  const { readFile } = await import('node:fs/promises');
  const { drawsDiagrams } = await import('../netlify/lib/share-metadata.js');
  const toml = await readFile(new URL('../netlify.toml', import.meta.url), 'utf8');
  const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  for (const prefix of ['/project/', '/guild/']) {
    assert.equal(drawsDiagrams(`${prefix}maple-desk.example`), true);
    const block = toml.split('[[headers]]').find((part) => part.includes(`for = "${prefix}*"`));
    assert.match(block ?? '', /style-src 'self' 'unsafe-inline'/, `netlify.toml relaxes ${prefix}*`);
    assert.ok(main.includes(`path.startsWith('${prefix}')`), `main.js relaxedStyles covers ${prefix}`);
  }
  assert.equal(drawsDiagrams('/profile/maple-desk.example'), false);
});
