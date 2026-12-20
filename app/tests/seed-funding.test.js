import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ACCOUNT, buildRecords, plan, run, seedTid } from '../scripts/seed-funding.mjs';

const PDS = 'https://pds.example.org';
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const sample = () => ({
  statedAt: '2026-12-20T00:00:00.000Z',
  projects: [{ id: 'semble', name: 'Semble', website: 'https://semble.so', summary: 'A research tool.' }],
  entries: [
    { project: 'semble', funder: { name: 'Astera Institute', website: 'https://astera.org' }, programme: 'Two-year grant', year: 2025, kind: 'grant', amount: { value: 500000, currency: 'USD' }, evidence: 'https://example.org/announcement' },
    { project: 'semble', funder: { name: 'Coefficient Giving', website: 'https://www.coefficientgiving.org' }, programme: 'Two-year grant', kind: 'grant', evidence: 'https://example.org/announcement' },
  ],
});

test('seed record keys are valid TIDs and depend only on their text', () => {
  const key = seedTid('project:semble');
  assert.match(key, /^[234567abcdefghij][234567abcdefghijklmnopqrstuvwxyz]{12}$/);
  assert.equal(seedTid('project:semble'), key);
  assert.notEqual(seedTid('project:blacksky'), key);
});

test('the file becomes an unclaimed project page and funding entries pointing at it', () => {
  const records = buildRecords(sample());
  assert.equal(records.length, 3);
  const [project, first, second] = records;
  assert.equal(project.collection, 'org.itfti.project');
  assert.deepEqual(project.record, {
    $type: 'org.itfti.project', name: 'Semble', summary: 'A research tool.',
    links: [{ label: 'Website', url: 'https://semble.so' }], unclaimed: true, createdAt: '2026-12-20T00:00:00.000Z',
  });
  assert.equal(first.record.project, `at://${ACCOUNT.did}/org.itfti.project/${project.rkey}`);
  assert.deepEqual(first.record.amount, { value: 500000, currency: 'USD' });
  assert.equal(second.record.amount, undefined);
  assert.equal(second.record.outcome, 'awarded');
  assert.notEqual(first.rkey, second.rkey);
});

test('rows that would make a bad record are refused, each named', () => {
  const broken = (change) => { const data = sample(); change(data); return () => buildRecords(data); };
  assert.throws(broken((d) => { delete d.entries[0].evidence; }), /Entry 1 .*needs evidence/);
  assert.throws(broken((d) => { d.entries[0].project = 'nope'; }), /no project with id "nope"/);
  assert.throws(broken((d) => { d.entries[1].funder.website = 'https://astera.org'; d.entries[1].year = 2025; }), /appear twice/);
  assert.throws(broken((d) => { d.entries[0].amount.currency = 'usd'; }), /three-letter code/);
  assert.throws(broken((d) => { d.entries[0].funder.website = 'not a url'; }), /website is missing or invalid/);
  assert.throws(broken((d) => { d.projects.push({ ...d.projects[0] }); }), /listed twice/);
  assert.throws(broken((d) => { delete d.statedAt; }), /statedAt/);
});

test('plan sorts records into new, unchanged and changed, and lists what the file left out', () => {
  const records = buildRecords(sample());
  const [project, first] = records;
  const published = new Map([
    [`${project.collection}/${project.rkey}`, { ...project.record, updatedAt: '2027-01-01T00:00:00.000Z' }],
    [`${first.collection}/${first.rkey}`, { ...first.record, year: 2024 }],
    ['org.itfti.funding/3zzzzzzzzzzzz', { $type: 'org.itfti.funding' }],
  ]);
  const { steps, extra } = plan(records, published);
  assert.deepEqual(steps.map((step) => step.status), ['unchanged', 'changed', 'new']);
  assert.deepEqual(extra, ['org.itfti.funding/3zzzzzzzzzzzz']);
});

function fakeNetwork({ published = [], account = ACCOUNT.did, refuse = false } = {}) {
  const writes = [];
  const fetcher = async (url, init = {}) => {
    const u = new URL(url);
    if (u.hostname === 'plc.directory') return json({ id: ACCOUNT.did, service: [{ id: '#atproto_pds', serviceEndpoint: PDS }] });
    if (u.pathname.endsWith('listRecords')) {
      const collection = u.searchParams.get('collection');
      return json({ records: published.filter((item) => item.collection === collection).map((item) => ({ uri: `at://${ACCOUNT.did}/${item.collection}/${item.rkey}`, value: item.record })) });
    }
    if (u.pathname.endsWith('createSession')) {
      if (JSON.parse(init.body).password !== 'app-pass') return json({ error: 'AuthenticationRequired' }, 401);
      return json({ did: account, accessJwt: 'jwt' });
    }
    if (u.pathname.endsWith('putRecord')) {
      if (refuse) return json({ error: 'InvalidRecord', message: 'nope' }, 400);
      writes.push(JSON.parse(init.body));
      return json({ uri: 'at://x', cid: 'bafy' });
    }
    throw new Error(`unexpected ${url}`);
  };
  return { fetcher, writes };
}
const read = () => JSON.stringify(sample());

test('the default run writes nothing and says what would change', async () => {
  const { fetcher, writes } = fakeNetwork();
  const lines = [];
  assert.equal(await run({ args: [], fetcher, read, out: (line) => lines.push(line) }), 0);
  assert.equal(writes.length, 0);
  assert.match(lines.join('\n'), /3 records: 3 new\./);
});

test('publishing writes projects first, then only what changed', async () => {
  const { fetcher, writes } = fakeNetwork();
  await run({ args: ['--publish'], env: { ITFTI_ACCOUNT_APP_PASSWORD: 'app-pass' }, fetcher, read, out: () => {} });
  assert.deepEqual(writes.map((w) => w.collection), ['org.itfti.project', 'org.itfti.funding', 'org.itfti.funding']);
  assert.ok(writes.every((w) => w.repo === ACCOUNT.did));

  const published = buildRecords(sample());
  published[1] = { ...published[1], record: { ...published[1].record, year: 2024 } };
  const again = fakeNetwork({ published });
  await run({ args: ['--publish'], env: { ITFTI_ACCOUNT_APP_PASSWORD: 'app-pass' }, fetcher: again.fetcher, read, out: () => {}, now: () => '2027-01-02T00:00:00.000Z' });
  assert.equal(again.writes.length, 1);
  assert.equal(again.writes[0].record.year, 2025);
  assert.equal(again.writes[0].record.updatedAt, '2027-01-02T00:00:00.000Z');
});

test('publishing needs the password, the right account and a valid file', async () => {
  const quiet = { read, out: () => {} };
  await assert.rejects(run({ args: ['--publish'], env: {}, fetcher: fakeNetwork().fetcher, ...quiet }), /ITFTI_ACCOUNT_APP_PASSWORD/);
  await assert.rejects(run({ args: ['--publish'], env: { ITFTI_ACCOUNT_APP_PASSWORD: 'wrong' }, fetcher: fakeNetwork().fetcher, ...quiet }), /refused \(AuthenticationRequired\)/);
  const other = fakeNetwork({ account: 'did:plc:zyxwvutsrqponmlkjihgfedc' });
  await assert.rejects(run({ args: ['--publish'], env: { ITFTI_ACCOUNT_APP_PASSWORD: 'app-pass' }, fetcher: other.fetcher, ...quiet }), /Nothing was published/);
  assert.equal(other.writes.length, 0);
  const bad = JSON.stringify({ ...sample(), entries: [{ ...sample().entries[0], evidence: undefined }] });
  await assert.rejects(run({ args: [], fetcher: fakeNetwork().fetcher, read: () => bad, out: () => {} }), /needs evidence/);
});

test('the seed file in the repository makes valid records', () => {
  const data = JSON.parse(readFileSync(new URL('../data/funding-seed.json', import.meta.url), 'utf8'));
  const records = buildRecords(data);
  assert.ok(records.length > 0);
  for (const { record } of records.filter((r) => r.collection === 'org.itfti.funding')) {
    assert.match(record.evidence, /^https:\/\//);
  }
});
