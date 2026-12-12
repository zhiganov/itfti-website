import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeRecord, longDate, NOT_FOUND, recordFromWebLink, toEvidence } from '../src/evidence.js';

const alice = `did:plc:${'a'.repeat(24)}`;
const repo = `did:plc:${'r'.repeat(24)}`;
const records = new Map([
  [`${alice}/app.bsky.feed.post/3lpost`, { text: 'We merged the date parser fix.\nThanks all.', createdAt: '2026-03-03T10:00:00Z' }],
  [`${alice}/sh.tangled.repo.pull/3lpull`, { title: 'Fix the date parser', target: { repoDid: repo, branch: 'main' } }],
  [`${alice}/site.standard.document/3ldoc`, { title: 'What we learned', site: 'https://notes.example.org', path: '/learned', publishedAt: '2026-04-01T00:00:00Z' }],
  [`${alice}/community.lexicon.calendar.event/3levent`, { name: 'Repair café', startsAt: '2026-05-09T10:00:00Z', mode: 'community.lexicon.calendar.event#virtual' }],
  [`${alice}/xyz.example.thing/3lother`, { anything: true }],
  [`${alice}/app.bsky.feed.like/3llike`, { subject: {} }],
  [`${alice}/app.bsky.feed.post/3llong`, { text: `${'word '.repeat(40)}end`, createdAt: '2026-03-03T10:00:00Z' }],
]);
let identity = (did) => ({ did, handle: 'alice.example', displayName: 'Alice' });
const api = {
  async resolveDid(actor) {
    if (actor === alice || actor === 'alice.example') return alice;
    throw new Error('No account has that handle.');
  },
  async readRecordAt(did, collection, rkey) {
    const record = records.get(`${did}/${collection}/${rkey}`);
    return record ? { record, cid: 'bafy' } : null;
  },
  async readIdentity(did) { return identity(did); },
};

test('pasted Bluesky post and Smoke Signal event links name their records', () => {
  assert.deepEqual(recordFromWebLink('https://bsky.app/profile/alice.example/post/3lpost'),
    { actor: 'alice.example', collection: 'app.bsky.feed.post', rkey: '3lpost' });
  assert.deepEqual(recordFromWebLink(`https://smokesignal.events/${alice}/3levent`),
    { actor: alice, collection: 'community.lexicon.calendar.event', rkey: '3levent' });
  assert.equal(recordFromWebLink('https://bsky.app/profile/alice.example'), null);
  assert.equal(recordFromWebLink('https://example.org/report'), null);
  assert.equal(recordFromWebLink('http://bsky.app/profile/alice.example/post/3lpost'), null);
});

test('evidence is saved as a web link or the address of a record that exists', async () => {
  assert.equal(await toEvidence('  ', api), '');
  assert.equal(await toEvidence('https://example.org/report', api), 'https://example.org/report');
  assert.equal(await toEvidence('https://bsky.app/profile/alice.example/post/3lpost', api), `at://${alice}/app.bsky.feed.post/3lpost`);
  assert.equal(await toEvidence(`at://alice.example/sh.tangled.repo.pull/3lpull`, api), `at://${alice}/sh.tangled.repo.pull/3lpull`);
  for (const missing of [
    'https://bsky.app/profile/alice.example/post/3lgone',
    'https://bsky.app/profile/nobody.example/post/3lpost',
    `at://${alice}/app.bsky.feed.post`,
    `at://${alice}/app.bsky.feed.like/3llike`, // a record ItFtI can't say anything about
  ]) await assert.rejects(toEvidence(missing, api), { message: NOT_FOUND }, missing);
  await assert.rejects(toEvidence('javascript:alert(1)', api, 'The evidence link'), /HTTPS/);
});

test('previews say what each known record is, and nothing more', async () => {
  const post = await describeRecord(`at://${alice}/app.bsky.feed.post/3lpost`, api);
  assert.equal(post.line, 'Bluesky post by @alice.example');
  assert.equal(post.date, '2026-03-03T10:00:00Z');
  assert.equal(longDate(post.date), '3 March 2026');
  assert.equal(post.detail, 'We merged the date parser fix.');
  assert.equal(post.href, `https://bsky.app/profile/${alice}/post/3lpost`);
  const pull = await describeRecord(`at://${alice}/sh.tangled.repo.pull/3lpull`, api);
  assert.equal(pull.line, 'Pull request on Tangled by @alice.example: Fix the date parser');
  assert.equal(pull.href, `https://tangled.org/${repo}/pulls`);
  const doc = await describeRecord(`at://${alice}/site.standard.document/3ldoc`, api);
  assert.equal(doc.line, 'Post on notes.example.org: What we learned');
  assert.equal(longDate(doc.date), '1 April 2026');
  assert.equal(doc.href, 'https://notes.example.org/learned');
  const event = await describeRecord(`at://${alice}/community.lexicon.calendar.event/3levent`, api);
  assert.equal(event.line, 'Event: Repair café');
  assert.equal(event.after, 'Online');
  const other = await describeRecord(`at://${alice}/xyz.example.thing/3lother`, api);
  assert.equal(other.line, '');
  assert.equal(other.href, `https://pdsls.dev/at://${alice}/xyz.example.thing/3lother`);
  assert.equal(await describeRecord(`at://${alice}/app.bsky.feed.post/3lgone`, api), null);
  const long = await describeRecord(`at://${alice}/app.bsky.feed.post/3llong`, api);
  assert.ok(long.detail.endsWith('word…'), long.detail);
});

test('a DID is never shown in place of an account', async () => {
  const uri = `at://${alice}/app.bsky.feed.post/3lpost`;
  try {
    identity = (did) => ({ did, handle: 'handle.invalid', displayName: 'Alice Example' });
    assert.equal((await describeRecord(uri, api)).line, 'Bluesky post by Alice Example');
    identity = () => { throw new Error('unavailable'); };
    assert.equal((await describeRecord(uri, api)).line, 'Bluesky post by Unnamed account');
  } finally {
    identity = (did) => ({ did, handle: 'alice.example', displayName: 'Alice' });
  }
});
