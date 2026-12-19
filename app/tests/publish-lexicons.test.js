import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AUTHORITY, COLLECTION, PUBLISH, compatibility, didFromTxt, loadSchemas, plan, refId, run, schemaRecord,
} from '../scripts/publish-lexicons.mjs';

const DID = 'did:plc:abcdefghijklmnopqrstuvwx';
const OTHER = 'did:plc:zyxwvutsrqponmlkjihgfedc';
const PDS = 'https://pds.example.org';
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const record = (properties, required = []) => ({
  lexicon: 1, id: 'org.itfti.example',
  defs: { main: { type: 'record', key: 'tid', record: { type: 'object', required, properties } } },
});

test('the nine lexicons load, all under org.itfti, work among them', () => {
  const docs = loadSchemas();
  assert.equal(docs.length, PUBLISH.length);
  assert.deepEqual(docs.map((doc) => doc.id), [
    'org.itfti.defs', 'org.itfti.profile', 'org.itfti.project', 'org.itfti.funding',
    'org.itfti.theoryOfChange', 'org.itfti.contribution', 'org.itfti.group', 'org.itfti.supports', 'org.itfti.work',
  ]);
});

test('only org.itfti lexicons are published', () => {
  const read = () => JSON.stringify({ lexicon: 1, id: 'com.atproto.repo.strongRef', defs: { main: { type: 'object', properties: {} } } });
  assert.throws(() => loadSchemas(['x.json'], read), /only org\.itfti/);
});

test('a schema record is the lexicon, typed', () => {
  const doc = record({ a: { type: 'string' } });
  assert.deepEqual(schemaRecord(doc), { $type: COLLECTION, ...doc });
});

test('the TXT record names one account', () => {
  assert.equal(didFromTxt([['did=', DID]]), DID);
  assert.equal(didFromTxt([['v=spf1 -all']]), null);
  assert.throws(() => didFromTxt([[`did=${DID}`], [`did=${OTHER}`]]), /more than one/);
});

test('compatible changes: a new optional field, a looser limit, a new known value', () => {
  const before = record({ a: { type: 'string', maxLength: 10, knownValues: ['x'] } }, ['a']);
  const after = record({ a: { type: 'string', maxLength: 20, knownValues: ['x', 'y'] }, b: { type: 'integer' } }, ['a']);
  assert.deepEqual(compatibility(before, after), []);
});

test('breaking changes are each named', () => {
  const before = record({
    a: { type: 'string', maxLength: 10 }, b: { type: 'string' }, c: { type: 'string', enum: ['x', 'y'] }, d: { type: 'string' },
  });
  const after = record({
    a: { type: 'string', maxLength: 5 }, c: { type: 'string', enum: ['x'] }, d: { type: 'integer' }, e: { type: 'string' },
  }, ['e']);
  assert.deepEqual(compatibility(before, after).sort(), [
    'org.itfti.example.record.a lowered maxLength.',
    'org.itfti.example.record.b was removed.',
    'org.itfti.example.record.c no longer allows "y".',
    'org.itfti.example.record.d changed type from string to integer.',
    'org.itfti.example.record now requires e.',
  ].sort());
});

test('a space may not drop a collection or change its key', () => {
  const space = (key, collections) => ({ lexicon: 1, id: 'org.itfti.work', defs: { main: { type: 'space', key, collections } } });
  assert.deepEqual(compatibility(space('literal:self', ['a', 'b']), space('literal:self', ['a', 'b', 'c'])), []);
  assert.deepEqual(compatibility(space('literal:self', ['a', 'b']), space('any', ['a'])), [
    'org.itfti.work changed its space key.', 'org.itfti.work no longer holds b.',
  ]);
});

test('loading leaves refs as the files write them', () => {
  const docs = loadSchemas();
  const refs = JSON.stringify(docs).match(/"refs?":\s*("[^"]*"|\[[^\]]*\])/g) ?? [];
  assert.ok(refs.length > 0);
  assert.ok(refs.every((ref) => !ref.includes('lex:')), refs.find((ref) => ref.includes('lex:')));
});

test('a ref is the same ref written short, in full or with lex:', () => {
  assert.equal(refId('#link', 'org.itfti.project'), 'org.itfti.project#link');
  assert.equal(refId('lex:org.itfti.project#link', 'org.itfti.project'), 'org.itfti.project#link');
  assert.equal(refId('lex:com.atproto.repo.strongRef', 'org.itfti.project'), 'com.atproto.repo.strongRef');
  assert.equal(refId('com.atproto.repo.strongRef#main', 'org.itfti.project'), 'com.atproto.repo.strongRef');
});

test('replacing early lex: refs with the file\'s own is compatible', () => {
  const shape = (ref, refs) => ({
    lexicon: 1, id: 'org.itfti.example',
    defs: {
      main: { type: 'record', key: 'tid', record: { type: 'object', properties: {
        links: { type: 'array', items: { type: 'ref', ref } },
        either: { type: 'union', refs },
      } } },
      link: { type: 'object', properties: {} },
    },
  });
  const before = shape('lex:org.itfti.example#link', ['lex:org.itfti.example#link', 'lex:com.atproto.repo.strongRef']);
  const after = shape('#link', ['#link', 'com.atproto.repo.strongRef']);
  assert.deepEqual(compatibility(before, after), []);
  assert.equal(plan([after], new Map([['org.itfti.example', schemaRecord(before)]]))[0].status, 'changed');
  assert.deepEqual(compatibility(before, shape('#other', ['#link'])), [
    'org.itfti.example.record.links.items now refers to #other, not lex:org.itfti.example#link.',
    'org.itfti.example.record.either no longer allows lex:com.atproto.repo.strongRef.',
  ]);
});

test('plan sorts lexicons into new, unchanged, changed and blocked', () => {
  const docs = [
    { ...record({ a: { type: 'string' } }), id: 'org.itfti.one' },
    { ...record({ a: { type: 'string' } }), id: 'org.itfti.two' },
    { ...record({ a: { type: 'string' }, b: { type: 'string' } }), id: 'org.itfti.three' },
    { ...record({ b: { type: 'string' } }), id: 'org.itfti.four' },
  ];
  const published = new Map([
    ['org.itfti.two', schemaRecord(docs[1])],
    ['org.itfti.three', schemaRecord({ ...record({ a: { type: 'string' } }), id: 'org.itfti.three' })],
    ['org.itfti.four', schemaRecord({ ...record({ a: { type: 'string' } }), id: 'org.itfti.four' })],
  ]);
  assert.deepEqual(plan(docs, published).map((step) => step.status), ['new', 'unchanged', 'changed', 'blocked']);
});

function fakeNetwork({ published = [], account = DID, refuse = false } = {}) {
  const writes = [];
  const fetcher = async (url, init = {}) => {
    const u = new URL(url);
    if (u.hostname === 'plc.directory') {
      const did = decodeURIComponent(u.pathname.slice(1));
      return json({ id: did, service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: PDS }] });
    }
    if (u.pathname.endsWith('listRecords')) {
      return json({ records: published.map((doc) => ({ uri: `at://${DID}/${COLLECTION}/${doc.id}`, value: schemaRecord(doc) })) });
    }
    if (u.pathname.endsWith('createSession')) {
      const body = JSON.parse(init.body);
      if (body.password !== 'app-pass') return json({ error: 'AuthenticationRequired' }, 401);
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
const noDns = async () => { const error = new Error('not found'); error.code = 'ENOTFOUND'; throw error; };
const dns = (did) => async (name) => { assert.equal(name, AUTHORITY); return [[`did=${did}`]]; };

test('the default run writes nothing and reports what would go up', async () => {
  const { fetcher, writes } = fakeNetwork();
  const lines = [];
  const code = await run({ args: [], env: {}, fetcher, txt: noDns, out: (line) => lines.push(line) });
  assert.equal(code, 0);
  assert.equal(writes.length, 0);
  assert.match(lines.join('\n'), /isn't set yet[\s\S]*org\.itfti\.work: new/);
});

test('publishing puts each new lexicon at its NSID and says what DNS record to add', async () => {
  const { fetcher, writes } = fakeNetwork();
  const lines = [];
  await run({ args: ['--publish', '--handle', 'lexicons.itfti.org', '--pds', PDS], env: { ITFTI_LEXICON_APP_PASSWORD: 'app-pass' }, fetcher, txt: noDns, out: (line) => lines.push(line) });
  assert.equal(writes.length, PUBLISH.length);
  for (const write of writes) {
    assert.equal(write.repo, DID);
    assert.equal(write.collection, COLLECTION);
    assert.equal(write.rkey, write.record.id);
    assert.equal(write.record.$type, COLLECTION);
  }
  assert.match(lines.join('\n'), new RegExp(`TXT record at ${AUTHORITY} with the value did=${DID}`));
});

test('publishing again writes only what changed', async () => {
  const docs = loadSchemas();
  const { fetcher, writes } = fakeNetwork({ published: docs.filter((doc) => doc.id !== 'org.itfti.work') });
  await run({ args: ['--publish', '--handle', 'h.test', '--pds', PDS], env: { ITFTI_LEXICON_APP_PASSWORD: 'app-pass' }, fetcher, txt: dns(DID), out: () => {} });
  assert.deepEqual(writes.map((write) => write.rkey), ['org.itfti.work']);
});

test('publishing refuses an account DNS does not point at', async () => {
  const { fetcher, writes } = fakeNetwork({ account: OTHER });
  await assert.rejects(
    run({ args: ['--publish', '--handle', 'h.test', '--pds', PDS], env: { ITFTI_LEXICON_APP_PASSWORD: 'app-pass' }, fetcher, txt: dns(DID), out: () => {} }),
    /points at did:plc:abcdefghijklmnopqrstuvwx, not h\.test/,
  );
  assert.equal(writes.length, 0);
});

test('publishing refuses a breaking change and writes nothing', async () => {
  const docs = loadSchemas();
  const work = docs.find((doc) => doc.id === 'org.itfti.work');
  const widened = { ...work, defs: { main: { ...work.defs.main, collections: [...work.defs.main.collections, 'org.itfti.extra'] } } };
  const { fetcher, writes } = fakeNetwork({ published: [widened] });
  await assert.rejects(
    run({ args: ['--publish', '--handle', 'h.test', '--pds', PDS], env: { ITFTI_LEXICON_APP_PASSWORD: 'app-pass' }, fetcher, txt: dns(DID), out: () => {} }),
    /would break records/,
  );
  assert.equal(writes.length, 0);
});

test('publishing needs a handle and an app password, and reports a refused sign-in', async () => {
  const { fetcher } = fakeNetwork();
  await assert.rejects(run({ args: ['--publish'], env: {}, fetcher, txt: noDns, out: () => {} }), /needs --handle/);
  await assert.rejects(
    run({ args: ['--publish', '--handle', 'h.test', '--pds', PDS], env: { ITFTI_LEXICON_APP_PASSWORD: 'wrong' }, fetcher, txt: noDns, out: () => {} }),
    /Sign-in as h\.test was refused/,
  );
});

test('a dry run with a blocked change exits 1', async () => {
  const docs = loadSchemas();
  const work = docs.find((doc) => doc.id === 'org.itfti.work');
  const widened = { ...work, defs: { main: { ...work.defs.main, collections: [...work.defs.main.collections, 'org.itfti.extra'] } } };
  const { fetcher } = fakeNetwork({ published: [widened] });
  const lines = [];
  assert.equal(await run({ args: [], env: {}, fetcher, txt: dns(DID), out: (line) => lines.push(line) }), 1);
  assert.match(lines.join('\n'), /org\.itfti\.work: blocked\n    org\.itfti\.work no longer holds org\.itfti\.extra\./);
});
