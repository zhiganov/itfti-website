import assert from 'node:assert/strict';
import test from 'node:test';
import mapleDesk from './fixtures/maple-desk.json' with { type: 'json' };
import { createApi, hasProjectScope, newProjectKey, ProjectPermissionError, ProjectWriteError } from '../src/api.js';
import { COLLECTION, SCOPE } from '../src/config.js';
import { makeRecord, recordUri } from '../src/profile.js';
import { InvalidProjectRecord, PROJECT, THEORY } from '../src/projects.js';
import { boundedFetch, hasLongArray, MAX_ARRAY_ITEMS } from '../src/transport.js';

const DID = 'did:plc:abcdefghijklmnopqrstuvwx';
const other = 'did:plc:zyxwvutsrqponmlkjihgfedc';
const record = makeRecord({ summary: 'Fictional work.', areas: '', reports: [] });
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const doc = { id: DID, alsoKnownAs: ['at://fictional.example.org'], service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://pds.example.org' }] };
function reader(value = { uri: recordUri(DID), cid: 'bafyreitest', value: record }, { identity = doc, reuseDidDocuments } = {}) {
  const calls = [];
  const api = createApi(async (url, options) => {
    calls.push({ url, options });
    if (url.includes('plc.directory')) return json(identity);
    if (url.includes('resolveHandle')) return json({ did: DID });
    return json(value, value.error ? 400 : 200);
  }, { reuseDidDocuments });
  return { api, calls };
}

test('anonymous reads resolve the current PDS and omit credentials and caches', async () => {
  const { api, calls } = reader();
  const loaded = await api.readRecord(DID);
  assert.equal(loaded.cid, 'bafyreitest');
  assert.equal(calls.length, 2);
  assert.match(calls[1].url, /^https:\/\/pds.example.org\/xrpc\/com.atproto.repo.getRecord/);
  assert.ok(calls.every((c) => c.options.credentials === 'omit' && c.options.cache === 'no-store'));
});

test('missing records are distinct from connection errors and wrong identities', async () => {
  assert.equal((await reader({ error: 'RecordNotFound' }).api.readRecord(DID)).record, null);
  await assert.rejects(reader({ error: 'InternalError' }).api.readRecord(DID), /could not be loaded/);
  await assert.rejects(reader({ uri: recordUri(other), cid: 'abc', value: record }).api.readRecord(DID), /different record/);
  await assert.rejects(createApi(async () => json({ ...doc, id: other })).readRecord(DID), /identity could not be verified/);
});

test('handle resolution verifies the reverse DID binding', async () => {
  assert.equal(await reader().api.resolveDid('@fictional.example.org'), DID);
  await assert.rejects(reader().api.resolveDid('unbound.example.org'), /doesn’t point back/);
  await assert.rejects(reader().api.resolveDid('https://example.org'), /Enter a full handle/);
});

test('one preview client reuses its verified DID document while browser reads stay fresh', async () => {
  const handle = 'fictional.example.org';
  const preview = reader(undefined, { reuseDidDocuments: true });
  assert.equal(await preview.api.resolveDid(handle), DID);
  await preview.api.readRecord(DID);
  await preview.api.readRecord(DID);
  assert.equal(preview.calls.filter(({ url }) => url.includes('plc.directory')).length, 1);

  const browser = reader();
  await browser.api.resolveDid(handle);
  await browser.api.readRecord(DID);
  assert.equal(browser.calls.filter(({ url }) => url.includes('plc.directory')).length, 2);
});

test('PDS reads preserve a path prefix and require an endpoint without a query or fragment', async () => {
  const withEndpoint = (serviceEndpoint) => reader(undefined, {
    identity: { ...doc, service: [{ ...doc.service[0], serviceEndpoint }] },
  });
  const prefixed = withEndpoint('https://pds.example.org/atproto/');
  const { source } = await prefixed.api.readRecord(DID);
  const url = new URL(source);
  assert.equal(url.pathname, '/atproto/xrpc/com.atproto.repo.getRecord');
  assert.equal(url.searchParams.get('repo'), DID);
  assert.equal(prefixed.calls[1].url, source);

  for (const suffix of ['?mode=read', '#records', '?', '#']) {
    const invalid = withEndpoint(`https://pds.example.org/atproto/${suffix}`);
    await assert.rejects(invalid.api.readRecord(DID), /address must not contain a query or fragment/);
    assert.equal(invalid.calls.length, 1);
  }
});

test('creates, edits and deletes use the authenticated DID, self key and CAS', async () => {
  const calls = [];
  const session = { sub: DID, fetchHandler: async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body) });
    return json(url.endsWith('putRecord') ? { uri: recordUri(DID), cid: 'new-cid' } : {});
  } };
  const api = createApi();
  await api.publish(session, record, null);
  await api.publish(session, record, 'old-cid');
  await api.unpublish(session, 'new-cid');
  assert.equal(calls[0].body.swapRecord, null);
  assert.equal(calls[1].body.swapRecord, 'old-cid');
  assert.equal(calls[2].body.swapRecord, 'new-cid');
  assert.ok(calls.every((call) => call.body.repo === DID && call.body.rkey === 'self'));
  await assert.rejects(api.publish({ ...session, sub: 'not-a-did' }, record, null), /does not match/);
  await assert.rejects(api.unpublish(session, null), /Load the published record/);
});

test('conflicts, malformed success and uncertain writes lock further changes without replay', async () => {
  for (const response of [() => json({ error: 'InvalidSwap' }, 400), () => json({ uri: 'wrong', cid: 'bad' }), () => { throw new Error('network'); }]) {
    let count = 0;
    const session = { sub: DID, fetchHandler: async () => { count++; return response(); } };
    await assert.rejects(createApi().publish(session, record, null), (error) => error.mustReload === true);
    assert.equal(count, 1);
  }
});

const project = mapleDesk.project;
const projectKey = '3mwcj3b6uak2f';
const theoryKey = '3mwcj3b6uak3a';
const uriFor = (collection, key, did = DID) => `at://${did}/${collection}/${key}`;
const cid = mapleDesk.theory.project.cid;
const theory = { ...mapleDesk.theory, project: { uri: uriFor(PROJECT, projectKey), cid } };
const oldScope = `atproto repo:${COLLECTION}`;

// Theory writes read their project first, to check the theory fits the page.
const projectReader = (value = project) => createApi(async (url) => url.includes('plc.directory') ? json(doc)
  : json({ uri: uriFor(PROJECT, projectKey), cid, value }));

test('project scope uses the current token, and needs full grants for both collections', async () => {
  const has = (scope, token = {}) => hasProjectScope({ sub: DID, async getTokenInfo() { return { scope, sub: DID, ...token }; } });
  assert.equal(await has(SCOPE), true);
  assert.equal(await has(`atproto repo?collection=${PROJECT}&collection=${THEORY}`), true);
  assert.equal(await has(`${oldScope} repo:${PROJECT}?action=create&action=update repo:${PROJECT}?action=delete repo:${THEORY}`), true);
  for (const scope of [oldScope, `${oldScope} repo:${PROJECT}`, `atproto repo:${THEORY}`,
    `atproto repo:${PROJECT}.other repo:${THEORY}`, `atproto repo:${PROJECT}?action=create repo:${THEORY}`,
    `atproto repo:${PROJECT}?unknown=restriction repo:${THEORY}`, ['atproto', `repo:${PROJECT}`, `repo:${THEORY}`]]) {
    assert.equal(await has(scope), false);
  }
  assert.equal(await has(SCOPE, { sub: other }), false);
  assert.equal(await has(SCOPE, { expired: true }), false);
  assert.equal(await hasProjectScope({ async getTokenInfo() { throw new Error('Session not available'); } }), false);
});

test('project and theory writes use exact generated keys, owner, collections, CAS and strong refs', async () => {
  const keys = Array.from({ length: 25 }, () => newProjectKey());
  assert.ok(keys.every(key => /^[234567abcdefghij][234567abcdefghijklmnopqrstuvwxyz]{12}$/.test(key)));
  assert.equal(new Set(keys).size, keys.length);
  assert.deepEqual(keys, [...keys].sort());

  const api = projectReader();
  const events = [];
  const session = {
    sub: DID,
    async getTokenInfo() {
      events.push('token');
      return { scope: SCOPE, sub: DID };
    },
    async fetchHandler(url, options) {
      assert.equal(options.method, 'POST');
      const body = JSON.parse(options.body);
      events.push([url, body]);
      return json(url.endsWith('deleteRecord') ? {} :
        { uri: uriFor(body.collection, body.rkey), cid, validationStatus: 'unknown' });
    },
  };
  const created = await api.createProject(session, project, projectKey);
  assert.deepEqual(created, { uri: uriFor(PROJECT, projectKey), cid });
  const publishedTheory = { ...theory, project: created };
  assert.deepEqual(await api.createTheory(session, publishedTheory, theoryKey), { uri: uriFor(THEORY, theoryKey), cid });
  assert.deepEqual(await api.updateProject(session, 'existing-key', project, cid), { uri: uriFor(PROJECT, 'existing-key'), cid });
  assert.deepEqual(await api.deleteTheory(session, theoryKey, cid), {});
  assert.deepEqual(await api.deleteProject(session, 'existing-key', cid), {});
  assert.deepEqual(events, [
    'token',
    ['/xrpc/com.atproto.repo.createRecord', { repo: DID, collection: PROJECT, rkey: projectKey, record: project }],
    'token',
    ['/xrpc/com.atproto.repo.createRecord', { repo: DID, collection: THEORY, rkey: theoryKey, record: publishedTheory }],
    'token',
    ['/xrpc/com.atproto.repo.putRecord', { repo: DID, collection: PROJECT, rkey: 'existing-key', record: project, swapRecord: cid }],
    'token',
    ['/xrpc/com.atproto.repo.deleteRecord', { repo: DID, collection: THEORY, rkey: theoryKey, swapRecord: cid }],
    'token',
    ['/xrpc/com.atproto.repo.deleteRecord', { repo: DID, collection: PROJECT, rkey: 'existing-key', swapRecord: cid }],
  ]);
});

test('each project write checks granted scope again and the old grant still publishes profiles', async () => {
  let checks = 0;
  let scope = SCOPE;
  const writes = [];
  const session = {
    sub: DID,
    async getTokenInfo() { checks++; return { scope }; },
    async fetchHandler(url, options) {
      const body = JSON.parse(options.body);
      writes.push(body);
      return json({ uri: uriFor(body.collection, body.rkey), cid });
    },
  };
  const api = projectReader();
  await api.createProject(session, project, projectKey);
  scope = oldScope;
  for (const write of [
    () => api.createProject(session, project, projectKey),
    () => api.updateProject(session, projectKey, project, cid),
    () => api.createTheory(session, theory, theoryKey),
    () => api.deleteProject(session, projectKey, cid),
    () => api.deleteTheory(session, theoryKey, cid),
  ]) {
    await assert.rejects(write, error => error instanceof ProjectPermissionError && !error.mustReload && !error.uncertain);
  }
  await api.publish(session, record, null);
  assert.equal(checks, 6);
  assert.deepEqual(writes.map(({ collection }) => collection), [PROJECT, COLLECTION]);
});

test('invalid authoring records, keys, ownership and CAS never reach the PDS', async () => {
  const api = projectReader();
  const session = {
    sub: DID,
    async getTokenInfo() { return { scope: SCOPE }; },
    async fetchHandler() { assert.fail('Unexpected write'); },
  };
  await assert.rejects(api.createProject(session, project, 'kmwcj3b6uak2f'), InvalidProjectRecord);
  await assert.rejects(api.createProject(session, { ...project, createdAt: undefined }, projectKey), InvalidProjectRecord);
  await assert.rejects(api.updateProject(session, projectKey, { ...project, updatedAt: undefined }, cid), InvalidProjectRecord);
  await assert.rejects(api.deleteProject(session, '../wrong', cid), InvalidProjectRecord);
  await assert.rejects(api.deleteTheory(session, theoryKey, undefined), ProjectWriteError);
  await assert.rejects(api.updateProject(session, projectKey, project, 'not-a-cid'), ProjectWriteError);
  await assert.rejects(api.createTheory(session, { ...theory, view: 'unsupported' }, theoryKey), InvalidProjectRecord);
  await assert.rejects(api.createTheory(session, { ...theory, nodes: [] }, theoryKey), InvalidProjectRecord);
  for (const uri of [uriFor(PROJECT, projectKey, other), uriFor(THEORY, theoryKey)]) {
    await assert.rejects(api.createTheory(session, { ...theory, project: { uri, cid } }, theoryKey), InvalidProjectRecord);
  }
});

test('publishing an inferred theory requires the current unclaimed project in the same account', async () => {
  const uri = uriFor(PROJECT, projectKey);
  let source = { uri, cid, value: project };
  const calls = [];
  const sourceApi = createApi(async (url, options) => {
    if (url.includes('plc.directory')) return json(doc);
    calls.push({ url, options });
    return json(source);
  });
  const writes = [];
  const session = {
    sub: DID,
    getTokenInfo: async () => ({ scope: SCOPE }),
    fetchHandler: async (url, options) => {
      writes.push([url, JSON.parse(options.body)]);
      return json({ uri: uriFor(THEORY, theoryKey), cid });
    },
  };
  const inferred = { ...theory, view: 'inferred', project: { uri, cid } };
  await assert.rejects(sourceApi.createTheory(session, {
    ...inferred, project: { uri: uriFor(PROJECT, projectKey, other), cid },
  }, theoryKey), /must point to a project in your account/);
  assert.equal(calls.length, 0);
  await assert.rejects(sourceApi.createTheory(session, inferred, theoryKey), /Use a stated theory of change/);
  source.value = { ...project, unclaimed: false };
  await assert.rejects(sourceApi.createTheory(session, inferred, theoryKey), /Use a stated theory of change/);
  // The project's own theory can't go on a page for a project the account doesn't run.
  source.value = { ...project, unclaimed: true };
  await assert.rejects(sourceApi.createTheory(session, theory, theoryKey), /must be your reconstruction/);
  source = { ...source, cid: 'different-cid', value: { ...project, unclaimed: true } };
  await assert.rejects(sourceApi.createTheory(session, inferred, theoryKey), { mustReload: true });
  assert.equal(writes.length, 0);

  source.cid = cid;
  assert.deepEqual(await sourceApi.createTheory(session, inferred, theoryKey), { uri: uriFor(THEORY, theoryKey), cid });
  assert.deepEqual(writes, [['/xrpc/com.atproto.repo.createRecord',
    { repo: DID, collection: THEORY, rkey: theoryKey, record: inferred }]]);
  assert.ok(calls.every(({ url, options }) => new URL(url).searchParams.get('repo') === DID && options.cache === 'no-store'));
});

test('project writes distinguish a refused change, stale CAS and an uncertain outcome without replay', async () => {
  const uri = uriFor(PROJECT, projectKey);
  for (const [reply, code, mustReload, uncertain] of [
    [() => json({ error: 'InvalidSwap' }, 400), 'InvalidSwap', true, false],
    [() => json({ error: 'InvalidRequest' }, 400), 'WriteRefused', false, false],
    [() => new Response('Forbidden', { status: 403, headers: { 'WWW-Authenticate': 'DPoP error="insufficient_scope"' } }), 'ProjectPermissionRequired', false, false],
    [() => new Response('Refused', { status: 400 }), 'WriteRefused', false, false],
    [() => json({ error: 'InternalError' }, 500), 'WriteUncertain', true, true],
    [() => json({ uri: uriFor(PROJECT, projectKey, other), cid }), 'WriteUncertain', true, true],
    [() => json({ uri, cid: 'not-a-cid' }), 'WriteUncertain', true, true],
    [() => new Response('Unreadable'), 'WriteUncertain', true, true],
    [() => { throw new Error('network'); }, 'WriteUncertain', true, true],
  ]) {
    let calls = 0;
    const session = { sub: DID, getTokenInfo: async () => ({ scope: SCOPE }), fetchHandler: async () => { calls++; return reply(); } };
    await assert.rejects(createApi().updateProject(session, projectKey, project, cid), error =>
      error instanceof ProjectWriteError && error.code === code && error.mustReload === mustReload && error.uncertain === uncertain);
    assert.equal(calls, 1);
  }
});

test('public project and theory lists retain validated records and expose CAS CIDs when present', async () => {
  const api = createApi(async (url) => {
    if (url.includes('plc.directory')) return json(doc);
    const query = new URL(url).searchParams;
    const collection = query.get('collection');
    const value = collection === PROJECT ? project : theory;
    const key = collection === PROJECT ? projectKey : theoryKey;
    if (!query.has('cursor')) return json({ records: [
      { uri: uriFor(collection, key), cid, value },
      { uri: uriFor(collection, 'wrong-did', other), cid, value },
      { uri: uriFor(collection, 'wrong-record-type'), cid, value: {} },
    ], cursor: 'next' });
    return json({ records: [
      { uri: uriFor(collection, key), cid, value },
      { uri: uriFor(collection, 'old-key'), value },
      { uri: uriFor(collection, 'malformed-cid'), cid: 'not-a-cid', value },
    ] });
  });
  assert.deepEqual(await api.listProjects(DID), [
    { key: projectKey, cid, record: project },
    { key: 'old-key', cid: null, record: project },
    { key: 'malformed-cid', cid: null, record: project },
  ]);
  assert.deepEqual(await api.listTheories(DID), [
    { key: theoryKey, cid, record: theory },
    { key: 'old-key', cid: null, record: theory },
    { key: 'malformed-cid', cid: null, record: theory },
  ]);
});

test('bounded transport rejects declared and streamed oversize bodies and preserves discovery URLs', async () => {
  await assert.rejects(boundedFetch('https://example.org', {}, async () => new Response('x', { headers: { 'content-length': '524289' } })), /too large/);
  await assert.rejects(boundedFetch('https://example.org', {}, async () => new Response('x'.repeat(524289))), /too large/);
  const source = json({ okay: true });
  Object.defineProperties(source, { url: { value: 'https://final.example.org/metadata' }, redirected: { value: true } });
  const bounded = await boundedFetch('https://example.org', {}, async () => source);
  assert.equal(bounded.url, source.url);
  assert.equal(bounded.redirected, true);
  assert.deepEqual(await bounded.json(), { okay: true });
});

test('bounded transport rejects JSON with a list longer than the limit, at any depth', async () => {
  const list = (n) => Array(n).fill({});
  const fetchJson = (value, prefix = '') => boundedFetch('https://example.org', {}, async () => new Response(prefix + JSON.stringify(value)));
  await assert.rejects(fetchJson({ id: 'did:web:example.org', service: list(MAX_ARRAY_ITEMS + 1) }), /unexpectedly long list/);
  await assert.rejects(fetchJson({ a: { b: [[0], list(MAX_ARRAY_ITEMS + 1)] } }), /unexpectedly long list/);
  await assert.rejects(fetchJson(Array(MAX_ARRAY_ITEMS + 1).fill(1)), /unexpectedly long list/);
  const allowed = { service: list(MAX_ARRAY_ITEMS) };
  assert.deepEqual(await (await fetchJson(allowed)).json(), allowed);
  assert.deepEqual(await (await fetchJson(allowed, '\uFEFF\n')).json(), allowed);
  await assert.rejects(fetchJson({ service: list(MAX_ARRAY_ITEMS + 1) }, '\uFEFF\n'), /unexpectedly long list/);
  // Non-JSON and malformed bodies pass through unchanged for the caller to handle.
  assert.equal(await (await boundedFetch('https://example.org', {}, async () => new Response('[not json'))).text(), '[not json');
  assert.equal(await (await boundedFetch('https://example.org', {}, async () => new Response('plain text'))).text(), 'plain text');
  assert.equal(hasLongArray({ deep: [[[Array(3).fill(0)]]] }, 2), true);
  assert.equal(hasLongArray({ deep: [[[Array(2).fill(0)]]] }, 2), false);
});
