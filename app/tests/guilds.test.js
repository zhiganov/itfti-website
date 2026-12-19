import assert from 'node:assert/strict';
import test from 'node:test';
import { createApi, MAX_SUPPORTS } from '../src/api.js';
import { clearHandles, rememberHandle } from '../src/addresses.js';
import {
  firstLine, GROUP, guildName, guildPath, guildTheoryPath, InvalidGuildRecord, MAX_GROUP_CHARS, parseGuildPath, parseGuildTheoryPath, permanentGuildPath,
  sortSupports, SUPPORTS, supportEnded, supportedPage, supportPeriod, validateGroupRecord, validateSupportsRecord,
} from '../src/guilds.js';

// Fictional accounts and records only.
const DID = 'did:plc:abcdefghijklmnopqrstuvwx';
const HOLDER = 'did:plc:zyxwvutsrqponmlkjihgfedc';
const createdAt = '2026-03-02T10:00:00.000Z';
const group = {
  $type: GROUP, kind: 'guild', name: 'Lantern Guild', summary: 'Keeps open meeting methods going.\nSecond line.',
  areas: ['facilitation'], links: [{ url: 'https://example.org/lantern', label: 'Website' }],
  supportProfile: 'https://example.org/lantern/itf-manifest.json', createdAt,
};
const projectUri = `at://${HOLDER}/org.itfti.project/3mwcj3b6uak2f`;
const support = (fields = {}) => ({ $type: SUPPORTS, project: { name: 'Maple Desk', did: HOLDER, uri: projectUri }, status: 'ongoing', createdAt, ...fields });
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const doc = { id: DID, service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://pds.example.org' }] };

function server(answer) {
  const calls = [];
  const api = createApi(async (url) => {
    calls.push(url);
    if (url.includes('plc.directory')) return json(doc);
    return answer(new URL(url));
  });
  return { api, calls };
}

// Valid TIDs: 13 base32-sortable characters.
const B32 = '234567abcdefghijklmnopqrstuvwxyz';
const tid = (n) => `3mwcj3b6${[4, 3, 2, 1, 0].map((i) => B32[Math.floor(n / 32 ** i) % 32]).join('')}`;

test('readGroup reads org.itfti.group/self from the account server and validates it', async () => {
  const { api, calls } = server(() => json({ uri: `at://${DID}/${GROUP}/self`, cid: 'bafyreie5737gdxlw5i64vzichcalba3z2v5n6icifvx5xytvske7mr3hpm', value: group }));
  const { record, source } = await api.readGroup(DID);
  assert.equal(record.name, 'Lantern Guild');
  assert.match(source, /^https:\/\/pds\.example\.org\/xrpc\/com\.atproto\.repo\.getRecord\?repo=did%3Aplc%3A[a-z]+&collection=org\.itfti\.group&rkey=self$/);
  assert.equal(calls.length, 2);
});

test('readGroup says when there is no guild, and refuses a wrong or invalid record', async () => {
  const cid = 'bafyreie5737gdxlw5i64vzichcalba3z2v5n6icifvx5xytvske7mr3hpm';
  assert.equal((await server(() => json({ error: 'RecordNotFound' }, 400)).api.readGroup(DID)).record, null);
  await assert.rejects(server(() => json({ error: 'InternalServerError' }, 500)).api.readGroup(DID), /could not load/);
  await assert.rejects(server(() => json({ uri: `at://${HOLDER}/${GROUP}/self`, cid, value: group })).api.readGroup(DID), InvalidGuildRecord);
  await assert.rejects(server(() => json({ uri: `at://${DID}/${GROUP}/self`, cid, value: { ...group, kind: 'project' } })).api.readGroup(DID), InvalidGuildRecord);
  await assert.rejects(server(() => json({ uri: `at://${DID}/${GROUP}/self`, cid, value: { ...group, supportProfile: 'http://example.org/' } })).api.readGroup(DID), InvalidGuildRecord);
});

test('validation bounds a record before the schema validator reads it', () => {
  assert.throws(() => validateGroupRecord({ ...group, padding: 'x'.repeat(MAX_GROUP_CHARS) }), /too large/);
  assert.throws(() => validateSupportsRecord(support({ padding: 'x'.repeat(20000) })), /too large/);
  assert.throws(() => validateSupportsRecord(support({ project: { name: '  ' } })), InvalidGuildRecord);
  assert.throws(() => validateSupportsRecord({ ...support(), $type: GROUP }), InvalidGuildRecord);
  assert.doesNotThrow(() => validateSupportsRecord(support({ project: { name: 'Untracked project' } })));
});

test('listSupports keeps valid records from this account and skips the rest', async () => {
  const { api } = server(() => json({ records: [
    { uri: `at://${DID}/${SUPPORTS}/${tid(1)}`, cid: 'bad', value: support() },
    { uri: `at://${DID}/${SUPPORTS}/${tid(2)}`, value: { ...support(), project: HOLDER } },
    { uri: `at://${DID}/${SUPPORTS}/${tid(3)}`, value: support({ status: 'x'.repeat(40) }) },
    { uri: `at://${HOLDER}/${SUPPORTS}/${tid(4)}`, value: support() },
    { uri: `at://${DID}/${SUPPORTS}/not-a-tid`, value: support() },
    { uri: `at://${DID}/${SUPPORTS}/${tid(1)}`, value: support({ covers: 'duplicate' }) },
  ] }));
  const entries = await api.listSupports(DID);
  assert.deepEqual(entries.map(({ key }) => key), [tid(1)]);
  assert.equal(entries[0].cid, null);
  assert.equal(entries[0].record.covers, undefined);
});

test('listSupports asks for 100 at a time and follows the cursor up to the cap', async () => {
  let page = 0;
  const { api, calls } = server((url) => {
    const start = page++ * 100;
    assert.equal(url.searchParams.get('limit'), '100');
    assert.equal(url.searchParams.get('cursor'), start ? `c${start}` : null);
    return json({ records: Array.from({ length: 100 }, (_, i) => ({ uri: `at://${DID}/${SUPPORTS}/${tid(start + i)}`, value: support() })), cursor: `c${start + 100}` });
  });
  const entries = await api.listSupports(DID);
  assert.equal(MAX_SUPPORTS, 300);
  assert.equal(entries.length, MAX_SUPPORTS);
  assert.equal(calls.filter((url) => url.includes('listRecords')).length, 3);
});

test('listSupports stops at a repeated cursor and fails on an unreadable list', async () => {
  const { api } = server(() => json({ records: [{ uri: `at://${DID}/${SUPPORTS}/${tid(1)}`, value: support() }], cursor: 'same' }));
  assert.equal((await api.listSupports(DID)).length, 1);
  await assert.rejects(server(() => json({ error: 'InternalServerError' }, 500)).api.listSupports(DID), /could not list/);
});

test('a support names a project page only by an org.itfti.project URI held by its DID', () => {
  assert.deepEqual(supportedPage(support()), { did: HOLDER, key: '3mwcj3b6uak2f', uri: projectUri });
  assert.deepEqual(supportedPage(support({ project: { name: 'Maple Desk', uri: projectUri } })), { did: HOLDER, key: '3mwcj3b6uak2f', uri: projectUri });
  assert.equal(supportedPage(support({ project: { name: 'Maple Desk', did: DID, uri: projectUri } })), null);
  assert.equal(supportedPage(support({ project: { name: 'Maple Desk', uri: `at://${HOLDER}/org.itfti.profile/self` } })), null);
  assert.equal(supportedPage(support({ project: { name: 'Maple Desk', uri: 'at://maple.example/org.itfti.project/3mwcj3b6uak2f' } })), null);
  assert.equal(supportedPage(support({ project: { name: 'Maple Desk', uri: 'https://example.org/maple' } })), null);
  assert.equal(supportedPage(support({ project: { name: 'Maple Desk' } })), null);
});

test('a support has ended when it says so or its period is over; ongoing ones come first, newest first', () => {
  const now = Date.parse('2026-12-14T12:00:00Z');
  assert.equal(supportEnded(support(), now), false);
  assert.equal(supportEnded(support({ status: 'ended' }), now), true);
  assert.equal(supportEnded(support({ periodEnd: '2026-06-30T00:00:00Z' }), now), true);
  assert.equal(supportEnded(support({ periodEnd: '2027-06-30T00:00:00Z' }), now), false);
  const entry = (key, fields) => ({ key, record: support(fields) });
  const sorted = sortSupports([
    entry('a', { createdAt: '2026-01-01T00:00:00Z', status: 'ended' }),
    entry('b', { createdAt: '2026-02-01T00:00:00Z' }),
    entry('c', { createdAt: '2026-05-01T00:00:00Z', periodEnd: '2026-06-01T00:00:00Z' }),
    entry('d', { createdAt: '2026-04-01T00:00:00Z' }),
  ], now);
  assert.deepEqual(sorted.map(({ key }) => key), ['d', 'b', 'c', 'a']);
});

test('a period is a month and year: since a start, or from a start to an end', () => {
  assert.equal(supportPeriod(support({ periodStart: '2026-03-01T00:00:00Z' })), 'Since March 2026');
  assert.equal(supportPeriod(support({ periodStart: '2026-03-01T00:00:00Z', periodEnd: '2026-06-30T00:00:00Z' })), 'March 2026 to June 2026');
  assert.equal(supportPeriod(support()), '');
  assert.equal(supportPeriod(support({ periodEnd: '2026-06-30T00:00:00Z' })), '');
});

test('guild names and summary lines', () => {
  assert.equal(guildName(group), 'Lantern Guild');
  assert.equal(guildName({ ...group, name: '   ' }), '');
  assert.equal(guildName({ kind: 'guild' }), '');
  assert.equal(firstLine(group.summary), 'Keeps open meeting methods going.');
  assert.equal(firstLine('\n  \n  Later  '), 'Later');
  assert.equal(firstLine(undefined), '');
});

test('guild addresses use the handle when known, and the DID form is permanent', () => {
  clearHandles();
  assert.equal(guildPath(DID), `/guild/${encodeURIComponent(DID)}`);
  rememberHandle(DID, 'Lantern-Guild.example');
  assert.equal(guildPath(DID), '/guild/lantern-guild.example');
  assert.equal(guildPath('@Lantern-Guild.example'), '/guild/lantern-guild.example');
  assert.equal(permanentGuildPath(DID), `/guild/${encodeURIComponent(DID)}`);
  assert.throws(() => permanentGuildPath('lantern-guild.example'));
  assert.throws(() => guildPath('not a handle'));
  clearHandles();

  assert.deepEqual(parseGuildPath(`/guild/${encodeURIComponent(DID)}`), { did: DID });
  assert.deepEqual(parseGuildPath('/guild/Lantern-Guild.example'), { handle: 'lantern-guild.example' });
  for (const path of ['/guild/', '/guild/%zz', '/guild/lantern-guild.example/extra', '/guild/handle.invalid', '/profile/lantern-guild.example', null]) {
    assert.equal(parseGuildPath(path), null, String(path));
  }
});

test('a guild theory version has its own address under the guild (#178)', () => {
  clearHandles();
  assert.equal(guildTheoryPath(DID, '3mwcj3b6uak2f'), `/guild/${encodeURIComponent(DID)}/toc/3mwcj3b6uak2f`);
  assert.deepEqual(parseGuildTheoryPath(`/guild/${encodeURIComponent(DID)}/toc/3mwcj3b6uak2f`), { did: DID, theoryKey: '3mwcj3b6uak2f' });
  assert.deepEqual(parseGuildTheoryPath('/guild/Lantern-Guild.example/toc/3mwcj3b6uak2f'), { handle: 'lantern-guild.example', theoryKey: '3mwcj3b6uak2f' });
  for (const path of ['/guild/lantern-guild.example', '/guild/lantern-guild.example/toc', '/guild/lantern-guild.example/x/3mwcj3b6uak2f',
    '/guild/lantern-guild.example/toc/a/b', '/guild/not%20a%20handle/toc/3mwcj3b6uak2f', '/project/x/toc/3mwcj3b6uak2f']) {
    assert.equal(parseGuildTheoryPath(path), null, path);
  }
  // The guild page's own address is unchanged.
  assert.equal(parseGuildPath('/guild/lantern-guild.example/toc/3mwcj3b6uak2f'), null);
});
