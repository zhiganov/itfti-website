import mapleDesk from './maple-desk.json' with { type: 'json' };

export const owner = 'did:web:maple-desk.example';
export const projectKey = '3mwcj3b6uak2f';
export const projectUrl = `/project/${encodeURIComponent(owner)}/${projectKey}`;
// The same page by handle, as the app links it once the handle is known (#163).
export const handleProjectUrl = `/project/maple-desk.example/${projectKey}`;
export const movedKey = '3mwcj3b6uak2g';
export const recentKey = '3mwcj3b6uak34';
export const inferredTheoryKey = '3mwcj3b6uak35';
export const earlierKeys = ['3mwcj3b6uak33', '3mwcj3b6uak32'];
export const projectCollection = 'org.itfti.project';
export const theoryCollection = 'org.itfti.theoryOfChange';
export const fundingCollection = 'org.itfti.funding';
const cid = mapleDesk.theory.project.cid;
const editedCid = 'bafkreifp4qcqnyxpinrwjzlxyqugcmrjp6i3g7axydamxvyf2ln3kysfqa';
const projectUri = `at://${owner}/${projectCollection}/${projectKey}`;
const records = new Map([
  [recentKey, mapleDesk.theory],
  [earlierKeys[0], { ...mapleDesk.theory, title: 'November theory', createdAt: '2026-11-19T12:00:00Z' }],
  [earlierKeys[1], { ...mapleDesk.theory, title: 'October theory', createdAt: '2026-10-14T12:00:00Z' }],
  [inferredTheoryKey, { ...mapleDesk.theory, view: 'inferred', title: 'Unlisted reading' }],
  ['3mwcj3b6uak36', {
    ...mapleDesk.theory, title: 'Another project’s theory',
    project: { ...mapleDesk.theory.project, uri: `at://${owner}/${projectCollection}/${movedKey}` },
  }],
]);
const authors = ['reader', 'withdrawn', 'unrelated'];
const readingKeys = ['3mwcj3b6uak3a', '3mwcj3b6uak3b', '3mwcj3b6uak3c'];
const readers = authors.map((author, i) => ({
  did: `did:web:${author}.example`,
  key: readingKeys[i],
  title: ['A different way to read the work', '', 'Unrelated reading'][i],
}));
export const contributor = 'did:web:mira.example';
const movedProject = {
  ...mapleDesk.project,
  name: 'Old Maple Desk',
  movedTo: projectUri,
};
const handle = (did) => did.slice('did:web:'.length);
const entry = (did, collection, rkey, value, contentId = cid) => ({
  uri: `at://${did}/${collection}/${rkey}`, cid: contentId, value,
});

export async function mockProjectRequests(page, { project = {}, theories = true, extraTheories = [], siteOrigin, editedReading = false, funding = [], theory = {}, parts = [], cited = {}, hypercerts = null, group = null, supports = null } = {}) {
  // Extra fields for every theory version served, such as method.
  const withTheory = (record) => ({ ...record, ...theory });
  // More theory versions for this page, such as flywheels: [key, record] pairs.
  const served = new Map([...records, ...extraTheories]);
  const seen = [];
  const projectRecord = {
    ...mapleDesk.project,
    contributors: [contributor],
    readings: readers.map(({ did, key }) => ({ uri: `at://${did}/${theoryCollection}/${key}`, cid })),
    ...project,
  };
  await page.route('https://**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === siteOrigin) return route.continue();
    seen.push({ method: request.method(), path: url.pathname, collection: url.searchParams.get('collection'), cid: url.searchParams.get('cid') });
    const query = url.searchParams;
    // A group's shared work (#117): the holder's server is a group host, and
    // its org.itfti.work space answers members with a credential.
    if (group && url.origin === 'https://pds.example.org') {
      if (url.pathname === '/.well-known/did.json') {
        return route.fulfill({ json: { id: 'did:web:pds.example.org', service: [{ id: '#atgrp', type: 'AtgrpGroupHost', serviceEndpoint: 'https://pds.example.org' }] } });
      }
      if (url.pathname.endsWith('.authorizeSpaceSync')) {
        group.requests?.push({ method: 'authorizeSpaceSync', body: request.postDataJSON() });
        if (!group.member) return route.fulfill({ status: 400, json: { error: 'SpaceNotFound', message: 'space not found' } });
        return route.fulfill({ json: { credential: 'fixture-credential' } });
      }
      if (url.pathname.endsWith('.listWriters') || (url.pathname.endsWith('.listRecords') && query.get('space'))) {
        const headers = request.headers();
        group.requests?.push({ method: url.pathname.split('.').pop(), repo: query.get('repo'), audience: headers['atproto-space-audience'], authorization: headers.authorization, signed: Boolean(headers.signature) });
        if (url.pathname.endsWith('.listWriters')) {
          return route.fulfill({ json: { repos: [...new Set((group.items || []).map(({ repo }) => repo))].map((repo) => ({ $type: 'com.atproto.space.defs#repoWrite', repo })) } });
        }
        const collection = query.get('collection');
        return route.fulfill({ json: { records: (group.items || []).filter((item) => item.repo === query.get('repo') && item.collection === collection)
          .map(({ rkey, value }) => ({ collection, rkey, cid: 'bafyshared', value: { $type: collection, ...value } })) } });
      }
    }
    if (request.method() !== 'GET') return route.abort();
    // Hypercerts' public API: lists by subject. Unset, it's unreachable.
    if (url.origin === 'https://api.hypercerts.dev') {
      if (!hypercerts) return route.abort();
      const key = { listEvaluations: 'evaluations', listAttachments: 'attachments', listAcknowledgements: 'acknowledgements' }[url.pathname.split('.').pop()];
      return route.fulfill({ json: { [key]: (hypercerts[key] || []).filter(() => query.get('subjects')) } });
    }
    // Guilds that say they support a page (#162): a list of entries, 'error'
    // for a failing index, or unset for an unreachable one.
    if (url.origin === 'https://mcp.itfti.org' && url.pathname === '/api/supports') {
      if (!supports) return route.abort();
      if (supports === 'error') return route.fulfill({ status: 500, json: { error: 'InternalServerError' } });
      return route.fulfill({ json: { supports } });
    }
    if (url.origin === 'https://mcp.itfti.org' && url.pathname === '/api/projects') {
      // The index: pages that name an account as a contributor, moved ones included.
      const named = query.get('contributor');
      const projects = [[projectKey, projectRecord], [movedKey, movedProject]]
        .filter(([, value]) => named && (value.contributors || projectRecord.contributors).includes(named))
        .map(([key, value]) => ({ uri: `at://${owner}/${projectCollection}/${key}`, did: owner, key, handle: handle(owner), displayName: '', record: { ...value, contributors: projectRecord.contributors }, cid }));
      return route.fulfill({ json: { projects, cursor: null } });
    }
    let status = 200;
    let data;
    if (url.pathname === '/.well-known/did.json' && [owner, contributor, ...readers.map(({ did }) => did)].map(handle).includes(url.hostname)) {
      data = {
        id: `did:web:${url.hostname}`,
        alsoKnownAs: [`at://${url.hostname}`],
        service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://pds.example.org' }],
      };
    } else if (url.origin === 'https://public.api.bsky.app' && url.pathname.endsWith('.resolveHandle')) {
      data = { did: `did:web:${query.get('handle')}` };
    } else if (url.origin === 'https://public.api.bsky.app' && url.pathname.endsWith('.getProfile')) {
      const did = query.get('actor');
      data = { did, handle: handle(did), displayName: 'Fictional account' };
    } else if (url.origin === 'https://pds.example.org' && url.pathname.endsWith('.listRecords')) {
      const collection = query.get('collection');
      if (collection === projectCollection) {
        data = { records: [
          entry(owner, collection, projectKey, projectRecord),
          entry(owner, collection, movedKey, movedProject),
        ] };
      } else if (collection === 'org.itfti.contribution') {
        // Each person's own parts, from their own account.
        data = { records: parts.filter(({ repo }) => repo === query.get('repo')).map(({ key, record, repo }) => entry(repo, collection, key, record)) };
      } else if (collection === fundingCollection) {
        data = { records: funding.map(({ key, record, repo = owner }) => entry(repo, collection, key, record)) };
      } else if (collection === theoryCollection) {
        if (!theories) data = { records: [] };
        else {
          const entries = [...served].map(([key, record]) => entry(owner, collection, key, withTheory(record)));
          // The newest stated theory is in a subsequent page.
          data = query.has('cursor') ? { records: entries.slice(0, 2) } : { records: entries.slice(2), cursor: 'page-two' };
        }
      }
    } else if (url.origin === 'https://pds.example.org' && url.pathname.endsWith('.getRecord')) {
      const did = query.get('repo');
      const collection = query.get('collection');
      const key = query.get('rkey');
      // Records cited as evidence, keyed by repo/collection/rkey.
      if (cited[`${did}/${collection}/${key}`]) {
        data = entry(did, collection, key, cited[`${did}/${collection}/${key}`]);
      } else if (did === owner && collection === projectCollection) {
        data = entry(owner, collection, key, key === movedKey ? movedProject : projectRecord, 'updated-project-cid');
      } else if (did === owner && collection === theoryCollection && served.has(key)) {
        data = entry(owner, collection, key, withTheory(served.get(key)));
      } else if (did === owner && collection === 'org.itfti.profile') {
        data = entry(owner, collection, key, {
          $type: collection, summary: 'A fictional profile for browser tests.', createdAt: '2026-12-04T10:00:00Z',
        });
      } else if (collection === theoryCollection) {
        const reader = readers.find(author => author.did === did && author.key === key);
        const changed = editedReading && reader === readers[0];
        const currentCid = changed ? editedCid : cid;
        if (reader?.title && (!query.has('cid') || query.get('cid') === currentCid)) {
          data = entry(did, collection, key, {
            ...mapleDesk.theory, view: 'inferred', title: changed ? 'A revised reading' : reader.title,
            project: reader === readers[2] ? { ...mapleDesk.theory.project, uri: `at://${owner}/${projectCollection}/${movedKey}` } : mapleDesk.theory.project,
          }, currentCid);
        }
      }
      if (!data) { status = 400; data = { error: 'RecordNotFound' }; }
    }
    if (!data) return route.abort();
    await route.fulfill({ status, json: data });
  });
  return seen;
}

// A signed-in session for project pages, or none. scope is what the token
// was granted; delegation answers getDelegationToken at the member's server.
export async function mockSession(page, { did = 'did:web:mira.example', scope = 'atproto', signedIn = true } = {}) {
  // Space writes at the member's own server go through /__test__/space, so a
  // test can read and refuse them.
  await page.route('**/src/auth.js', (route) => route.fulfill({
    contentType: 'text/javascript',
    body: `const session = {
      sub: ${JSON.stringify(did)},
      async fetchHandler(path, init = {}) {
        if (path.includes('getDelegationToken')) return new Response(JSON.stringify({ token: 'fixture-delegation' }), { headers: { 'content-type': 'application/json' } });
        if (path.startsWith('/xrpc/com.atproto.space.')) return fetch('/__test__/space?method=' + path.split('.').pop(), init);
        return new Response('{"error":"Unexpected"}', { status: 400 });
      },
      async signOut() {},
      async getTokenInfo() { return { sub: ${JSON.stringify(did)}, expired: false, scope: ${JSON.stringify(scope)} }; },
    };
    export const auth = {
      async init() { return ${signedIn ? 'session' : 'null'}; },
      async signIn() { throw new Error('Synthetic test: no live OAuth'); },
      async signOut() {},
      onDeleted() { return () => {}; },
    };`,
  }));
}

// The member's space writes: each is kept, and refused when fail is set.
export async function mockSpaceWrites(page, { fail = false } = {}) {
  const writes = [];
  await page.route('**/__test__/space?*', async (route) => {
    const method = new URL(route.request().url()).searchParams.get('method');
    const body = route.request().postDataJSON();
    writes.push({ method, ...body });
    if (fail) return route.fulfill({ status: 500, json: { error: 'InternalServerError' } });
    if (method === 'deleteRecord') return route.fulfill({ json: {} });
    const rkey = body.rkey || '3n4newnewnew2';
    return route.fulfill({ json: { uri: `${body.space}/${body.repo}/${body.collection}/${rkey}`, cid: 'bafynew' } });
  });
  return writes;
}
