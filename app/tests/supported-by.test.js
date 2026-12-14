import assert from 'node:assert/strict';
import test from 'node:test';
import { createApi } from '../src/api.js';
import { clearHandles, knownHandle } from '../src/addresses.js';
import { SUPPORTS, supportedByLine, supportedByText, supporterName } from '../src/guilds.js';
import { suppressedDids } from '../src/moderation.js';

// "Supported by" on a project page (#162, slice 3). Fictional accounts only.
const HOLDER = 'did:plc:zyxwvutsrqponmlkjihgfedc';
const projectUri = `at://${HOLDER}/org.itfti.project/3mwcj3b6uak2f`;
const guildDid = (n) => `did:plc:guild${'abcdefghij'[n].repeat(19)}`;
const record = (fields = {}) => ({
  $type: SUPPORTS, project: { name: 'Maple Desk', did: HOLDER, uri: projectUri }, status: 'ongoing', createdAt: '2026-03-02T10:00:00.000Z', ...fields,
});
const entry = (n, fields = {}, name = `Guild ${n}`) => ({
  uri: `at://${guildDid(n)}/${SUPPORTS}/3mwcj3b6uak3${'abcdefghij'[n]}`, did: guildDid(n), handle: `guild${n}.example`, displayName: '',
  guild: { name, summary: '' }, record: record(fields),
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

test('supportsFor asks the index about one project page, without credentials', async () => {
  const { api, calls } = index(() => json({ supports: [entry(1)] }));
  const guilds = await api.supportsFor(projectUri);
  assert.equal(calls.length, 1);
  const url = new URL(calls[0].url);
  assert.equal(url.origin + url.pathname, 'https://mcp.itfti.org/api/supports');
  assert.equal(url.searchParams.get('project'), projectUri);
  assert.equal(calls[0].options.credentials, 'omit');
  assert.deepEqual(guilds.map(({ did, handle, name }) => ({ did, handle, name })), [{ did: guildDid(1), handle: 'guild1.example', name: 'Guild 1' }]);
  await assert.rejects(api.supportsFor('at://did:plc:x/org.itfti.theoryOfChange/3mwcj3b6uak2f'), /project record address/);
});

test('supportsFor refuses a response of the wrong shape', async () => {
  for (const answer of [() => json({ error: 'InvalidRequest' }, 400), () => json({ supports: {} }), () => json([]), () => new Response('nope')]) {
    await assert.rejects(index(answer).api.supportsFor(projectUri));
  }
});

test('supportsFor checks each record again and drops the ones that fail', async () => {
  const bad = [
    { ...entry(2), record: { ...record(), $type: 'org.itfti.group' } },
    { ...entry(3), record: { ...record(), createdAt: 'yesterday' } },
    { ...entry(4), record: { ...record(), project: { name: ' ', did: HOLDER, uri: projectUri } } },
    { ...entry(5), did: 'not a did' },
    { ...entry(6), uri: `at://${guildDid(7)}/${SUPPORTS}/3mwcj3b6uak3a` },
    null,
  ];
  const { api } = index(() => json({ supports: [entry(1), ...bad] }));
  assert.deepEqual((await api.supportsFor(projectUri)).map(({ did }) => did), [guildDid(1)]);
});

test('supportsFor drops supports of another project page', async () => {
  const other = `at://${HOLDER}/org.itfti.project/3mwcj3b6uak2g`;
  const elsewhere = entry(2, { project: { name: 'Maple Desk', did: HOLDER, uri: other } });
  const wrongDid = entry(3, { project: { name: 'Maple Desk', did: guildDid(9), uri: projectUri } });
  const { api } = index(() => json({ supports: [entry(1), elsewhere, wrongDid] }));
  assert.deepEqual((await api.supportsFor(projectUri)).map(({ did }) => did), [guildDid(1)]);
});

test('supportsFor drops suppressed accounts', async () => {
  suppressedDids.add(guildDid(2));
  try {
    const { api } = index(() => json({ supports: [entry(1), entry(2)] }));
    assert.deepEqual((await api.supportsFor(projectUri)).map(({ did }) => did), [guildDid(1)]);
  } finally {
    suppressedDids.delete(guildDid(2));
  }
});

test('supportsFor keeps only ongoing supports', async () => {
  const now = Date.parse('2026-12-14T12:00:00Z');
  const supports = [
    entry(1),
    entry(2, { status: 'ended', periodEnd: '2026-06-30T23:59:59.999Z' }),
    entry(3, { periodEnd: '2026-11-30T23:59:59.999Z' }),
    entry(4, { periodEnd: '2027-01-31T23:59:59.999Z' }),
  ];
  const { api } = index(() => json({ supports }));
  assert.deepEqual((await api.supportsFor(projectUri, now)).map(({ did }) => did), [guildDid(1), guildDid(4)]);
});

test('supportsFor keeps the index order, once per guild, and never caches its handles', async () => {
  clearHandles();
  const { api } = index(() => json({ supports: [entry(2), entry(1), { ...entry(2), handle: 'Not A Handle' }, { ...entry(3), handle: 'handle.invalid', guild: null }] }));
  const guilds = await api.supportsFor(projectUri);
  assert.deepEqual(guilds.map(({ did, handle, name }) => [did, handle, name]), [
    [guildDid(2), 'guild2.example', 'Guild 2'], [guildDid(1), 'guild1.example', 'Guild 1'], [guildDid(3), '', ''],
  ]);
  assert.equal(knownHandle(guildDid(1)), '');
});

const line = (names, options) => supportedByText(supportedByLine(names.map((name, i) => ({ did: guildDid(i), handle: '', name })), options));

test('the line names up to three guilds, then counts the rest', () => {
  assert.equal(line(['Lantern Guild']), 'Supported by Lantern Guild.');
  assert.equal(line(['Lantern Guild', 'Open Facilitation Library']), 'Supported by Lantern Guild and Open Facilitation Library.');
  assert.equal(line(['A', 'B', 'C']), 'Supported by A, B and C.');
  assert.equal(line(['A', 'B', 'C', 'D']), 'Supported by A, B and 2 other guilds.');
  assert.equal(line(['A', 'B', 'C', 'D', 'E', 'F']), 'Supported by A, B and 4 other guilds.');
  assert.equal(supportedByLine([]), null);
  const parts = supportedByLine([{ did: guildDid(1), name: 'A' }, { did: guildDid(2), name: 'B' }]).parts;
  assert.deepEqual(parts, ['Supported by ', { did: guildDid(1), name: 'A' }, ' and ', { did: guildDid(2), name: 'B' }, '.']);
});

test('a guild without a name is named by its handle, then as an unnamed account', () => {
  assert.equal(supporterName({ name: 'Lantern Guild', handle: 'lantern.example' }), 'Lantern Guild');
  assert.equal(supporterName({ name: '', handle: 'lantern.example' }), '@lantern.example');
  assert.equal(supporterName({ name: '', handle: '' }), 'Unnamed account');
  assert.equal(supporterName({ name: '', handle: 'handle.invalid' }), 'Unnamed account');
});

test('the note is left out only when every guild is the account holding a claimed page', () => {
  const own = { did: HOLDER, name: 'Maple Desk Guild' };
  const other = { did: guildDid(1), name: 'Lantern Guild' };
  assert.equal(supportedByLine([other], { holder: HOLDER, claimed: true }).note, true);
  assert.equal(supportedByLine([own], { holder: HOLDER, claimed: true }).note, false);
  assert.equal(supportedByLine([own, other], { holder: HOLDER, claimed: true }).note, true);
  // On an unclaimed page the holder isn't the project.
  assert.equal(supportedByLine([own], { holder: HOLDER, claimed: false }).note, true);
  assert.equal(supportedByText(supportedByLine([own, other], { holder: HOLDER, claimed: true })), 'Supported by Maple Desk Guild and Lantern Guild.');
});
