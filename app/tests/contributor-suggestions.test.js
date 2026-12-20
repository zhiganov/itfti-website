import assert from 'node:assert/strict';
import test from 'node:test';
import { createApi } from '../src/api.js';
import { clearHandles, knownHandle } from '../src/addresses.js';
import { hiddenContributors, suppressedDids } from '../src/moderation.js';
import { CONTRIBUTION, PROJECT } from '../src/projects.js';
import { claimKey, notificationEvents } from '../src/notification-events.js';

// People who say they worked on a holder's page (#202). Fictional accounts only.
const HOLDER = 'did:plc:zyxwvutsrqponmlkjihgfedc';
const person = (n) => `did:plc:person${'abcdefghij'[n].repeat(18)}`;
const pageKey = '3mwcj3b6uak2f';
const projectUri = `at://${HOLDER}/${PROJECT}/${pageKey}`;
const CID = 'bafkreifoetmfh2grx6ewkt4yojsikrgywjy3ruhph3hxf5w3bozatxwg3q';
const record = (fields = {}) => ({
  $type: CONTRIBUTION, project: { name: 'Maple Desk', uri: projectUri }, role: 'One editing pass on the meeting guide',
  kind: 'docs', status: 'done', createdAt: '2026-12-01T10:00:00.000Z', ...fields,
});
const entry = (n, fields = {}, extra = {}) => ({
  did: person(n), handle: `person${n}.example`, displayName: `Person ${n}`,
  uri: `at://${person(n)}/${CONTRIBUTION}/3mwcj3b6uak3${'abcdefghij'[n]}`, cid: CID, record: record(fields), ...extra,
});
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

function index(answer) {
  const calls = [];
  const api = createApi(async (url, options) => {
    calls.push({ url, options });
    return answer(new URL(url));
  });
  return { api, calls };
}

test('contributionsFor asks the index about one holder, without credentials', async () => {
  const { api, calls } = index(() => json({ contributions: [entry(1)] }));
  const found = await api.contributionsFor(HOLDER);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `https://mcp.itfti.org/api/contributions?holder=${encodeURIComponent(HOLDER)}`);
  assert.equal(calls[0].options.credentials, 'omit');
  assert.deepEqual(found, [{
    did: person(1), uri: entry(1).uri, cid: CID, projectUri, handle: 'person1.example', displayName: 'Person 1', record: record(),
  }]);
  await assert.rejects(api.contributionsFor('not a did'), /account DID/);
});

test('contributionsFor refuses a response of the wrong shape', async () => {
  for (const answer of [() => json({ contributions: {} }), () => json({}), () => json({ contributions: [] }, 503)]) {
    await assert.rejects(index(answer).api.contributionsFor(HOLDER), /contributions index/);
  }
});

test('contributionsFor checks each entry again and drops the ones that fail', async () => {
  suppressedDids.add(person(8));
  hiddenContributors.set(projectUri, new Set([person(9)]));
  try {
    const { api } = index(() => json({ contributions: [
      entry(1),
      entry(1),
      { ...entry(2), did: 'not a did' },
      { ...entry(3), uri: `at://${person(4)}/${CONTRIBUTION}/3mwcj3b6uak3d` },
      { ...entry(3), uri: `at://${person(3)}/org.itfti.supports/3mwcj3b6uak3d` },
      entry(4, { role: '' }),
      entry(4, { kind: undefined }),
      entry(5, { project: { name: 'Elsewhere', uri: `at://${person(0)}/${PROJECT}/${pageKey}` } }),
      entry(5, { project: { name: 'A theory', uri: `at://${HOLDER}/org.itfti.theoryOfChange/${pageKey}` } }),
      entry(5, { project: { name: 'No address' } }),
      { ...entry(6), did: HOLDER, uri: `at://${HOLDER}/${CONTRIBUTION}/3mwcj3b6uak3g` },
      entry(7, {}, { handle: 'not a handle', displayName: 7, cid: 'nonsense' }),
      entry(8),
      entry(9),
      null,
    ] }));
    const found = await api.contributionsFor(HOLDER);
    assert.deepEqual(found.map(({ did }) => did), [person(1), person(7)]);
    assert.deepEqual(found[1], { did: person(7), uri: entry(7).uri, cid: '', projectUri, handle: '', displayName: '', record: record() });
  } finally {
    suppressedDids.delete(person(8));
    hiddenContributors.delete(projectUri);
  }
});

test('the index’s handle never goes into the handle cache that page addresses use', async () => {
  clearHandles();
  await index(() => json({ contributions: [entry(1)] })).api.contributionsFor(HOLDER);
  assert.equal(knownHandle(person(1)), '');
});

// A fake api for the notifications data: the holder's pages and the index.
function fakeApi({ pages = [{ key: pageKey, record: { name: 'Maple Desk' } }], claims = [], failing = false } = {}) {
  const asked = [];
  return {
    asked,
    listProjects: async () => pages,
    projectsWhere: async () => [],
    listTheories: async () => [],
    listContributions: async () => [],
    contributionsFor: async (did) => {
      asked.push(did);
      if (failing) throw new Error('The contributions index is unavailable.');
      return claims.map((claim) => ({ ...claim, projectUri: claim.record.project.uri }));
    },
  };
}

test('notificationEvents lists people who say they worked on a page you hold, as plain data', async () => {
  const api = fakeApi({ claims: [entry(1)] });
  const events = await notificationEvents(api, HOLDER);
  assert.deepEqual(api.asked, [HOLDER]);
  assert.deepEqual(events, [{
    type: 'claim', group: 'claims', key: `claim:${projectUri}:${person(1)}`, at: Date.parse('2026-12-01T10:00:00.000Z'),
    person: { did: person(1), handle: 'person1.example', displayName: 'Person 1' },
    project: { did: HOLDER, key: pageKey, uri: projectUri, record: { name: 'Maple Desk' } },
    contribution: { uri: entry(1).uri, record: record() },
  }]);
  // Plain data only, so the server can read the same list.
  assert.doesNotThrow(() => JSON.stringify(events));
  assert.equal(claimKey(projectUri, person(1)), events[0].key);
});

test('notificationEvents re-checks the live page and leaves out what it names, moved pages and dismissed rows', async () => {
  const claims = [entry(1), entry(2), entry(3, { project: { name: 'Gone', uri: `at://${HOLDER}/${PROJECT}/3mwcj3b6uak2z` } })];
  const named = await notificationEvents(fakeApi({ claims, pages: [{ key: pageKey, record: { name: 'Maple Desk', contributors: [person(1)] } }] }), HOLDER);
  assert.deepEqual(named.map(({ person: { did } }) => did), [person(2)]);
  const moved = await notificationEvents(fakeApi({ claims, pages: [{ key: pageKey, record: { name: 'Maple Desk', movedTo: `at://${person(0)}/${PROJECT}/${pageKey}` } }] }), HOLDER);
  assert.deepEqual(moved, []);
  const dismissed = await notificationEvents(fakeApi({ claims }), HOLDER, { dismissed: new Set([claimKey(projectUri, person(2))]) });
  assert.deepEqual(dismissed.map(({ person: { did } }) => did), [person(1)]);
});

test('notificationEvents doesn’t ask the index without a page, and an index failure leaves the rest', async () => {
  const none = fakeApi({ pages: [], claims: [entry(1)] });
  assert.deepEqual(await notificationEvents(none, HOLDER), []);
  assert.deepEqual(none.asked, []);
  const failed = await notificationEvents(fakeApi({ failing: true }), HOLDER);
  assert.deepEqual([...failed], []);
  // A failed read isn't "nobody": the caller can say so.
  assert.equal(failed.claimsUnavailable, true);
  assert.equal((await notificationEvents(fakeApi({ claims: [entry(1)] }), HOLDER)).claimsUnavailable, undefined);
});

test('notificationEvents keeps the keys and groups of the other events', async () => {
  const otherPage = { did: person(0), key: pageKey, uri: `at://${person(0)}/${PROJECT}/${pageKey}`, handle: 'person0.example', displayName: '' };
  const theoryUri = `at://${HOLDER}/org.itfti.theoryOfChange/3mwcj3b6uak2g`;
  const api = {
    ...fakeApi({ pages: [] }),
    projectsWhere: async (filters) => (filters.contributor ? [{ ...otherPage, record: { name: 'Lantern', updatedAt: '2026-12-02T00:00:00.000Z' } }]
      : filters.readingsBy ? [{ ...otherPage, record: { name: 'Lantern', readings: [{ uri: theoryUri, cid: CID }], updatedAt: '2026-12-01T00:00:00.000Z' } }] : []),
    listTheories: async () => [{ key: '3mwcj3b6uak2g', record: { title: 'Lantern reading' } }],
    listContributions: async () => [{ record: { project: { name: 'Lantern', uri: otherPage.uri } } }],
  };
  const events = await notificationEvents(api, HOLDER);
  assert.deepEqual(events.map(({ type, group, key }) => ({ type, group, key })), [
    { type: 'named', group: 'named', key: `named:${otherPage.uri}` },
    { type: 'listed', group: 'listed', key: `listed:${otherPage.uri}:${theoryUri}` },
  ]);
  assert.equal(events[0].confirmed, true);
  assert.deepEqual(events[1].reconstruction, { uri: theoryUri, title: 'Lantern reading' });
});
