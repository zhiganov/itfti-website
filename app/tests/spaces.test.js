import assert from 'node:assert/strict';
import test from 'node:test';
import { groupHostFor, hasSpaceScope, readSharedWork, SharedWorkError, SPACE_SCOPE, workSpaceOf } from '../src/spaces.js';
import { sharedItem } from '../src/shared-work.js';

const GROUP = 'did:plc:groupgroupgroupgroupgrou';
const ALICE = 'did:plc:aliceealiceealiceealicee';
const BOB = 'did:plc:bobbobbobbobbobbobbobbob';
const HOST = 'https://groups.example.org';
const PDS = 'https://pds.example.org';
const SPACE = `at:space/${GROUP}/org.itfti.work/self`;
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
const doc = (did, endpoint) => ({ id: did, service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: endpoint }] });

test('the work space of a group', () => {
  assert.equal(workSpaceOf(GROUP), SPACE);
  assert.equal(SPACE_SCOPE, 'space:org.itfti.work?authority=*');
});

test('an account is a group when its server says it is a group host', async () => {
  const fetcher = async (url) => {
    if (url === `${HOST}/.well-known/did.json`) return json({ id: 'did:web:groups.example.org', service: [{ id: '#atgrp', type: 'AtgrpGroupHost', serviceEndpoint: HOST }] });
    return json({}, 404);
  };
  assert.equal(await groupHostFor(doc(GROUP, HOST), fetcher), HOST);
  assert.equal(await groupHostFor(doc(ALICE, PDS), fetcher), null);
  assert.equal(await groupHostFor(doc(ALICE, 'http://pds.example.org'), fetcher), null, 'plain http is refused');
  assert.equal(await groupHostFor({ id: ALICE, service: [] }, fetcher), null);
});

test('the space scope counts in the form a server grants it', async () => {
  const session = (scope, extra = {}) => ({ sub: ALICE, async getTokenInfo() { return { sub: ALICE, expired: false, scope, ...extra }; } });
  assert.equal(await hasSpaceScope(session('atproto space:org.itfti.work?authority=*&collection=org.itfti.contribution&collection=org.itfti.need')), true);
  assert.equal(await hasSpaceScope(session(`atproto ${SPACE_SCOPE}`)), true);
  assert.equal(await hasSpaceScope(session('atproto repo:org.itfti.profile')), false);
  assert.equal(await hasSpaceScope(session('atproto space:org.itfti.work?authority=did:plc:other')), false);
  assert.equal(await hasSpaceScope(session(`atproto ${SPACE_SCOPE}`, { expired: true })), false);
  assert.equal(await hasSpaceScope(null), false);
});

function network({ token = 'delegation', issue = { credential: 'cred' }, issueStatus = 200, delegationStatus = 200 } = {}) {
  const calls = [];
  const memberCall = async (path) => {
    calls.push(['member', path]);
    return delegationStatus === 200 ? json({ token }) : json({ error: 'InsufficientScope' }, delegationStatus);
  };
  const fetcher = async (url, init = {}) => {
    const u = new URL(url);
    calls.push([u.origin, u.pathname.split('.').pop(), u.searchParams.get('repo'), init.headers?.audience]);
    if (u.pathname.endsWith('authorizeSpaceSync')) {
      const body = JSON.parse(init.body);
      assert.equal(body.space, SPACE);
      assert.equal(body.delegationToken, token);
      assert.equal(body.credentialKey, 'did:key:zTest');
      return json(issue, issueStatus);
    }
    assert.equal(init.headers.authorization, 'Atproto-Space-Credential cred');
    if (u.pathname.endsWith('listWriters')) {
      assert.equal(u.origin, HOST);
      return json({ repos: [
        { $type: 'com.atproto.space.defs#repoWrite', repo: GROUP },
        { $type: 'com.atproto.space.defs#repoWrite', repo: ALICE },
        { $type: 'com.atproto.space.defs#repoWrite', repo: BOB },
        { $type: 'com.atproto.space.defs#repoRemoved', repo: 'did:plc:removedremovedremovedrem' },
      ] });
    }
    if (u.pathname.endsWith('listRecords')) {
      const repo = u.searchParams.get('repo');
      const collection = u.searchParams.get('collection');
      if (repo === ALICE && collection === 'org.itfti.contribution') {
        assert.equal(u.origin, PDS);
        return json({ records: [
          { collection, rkey: '3n4kmolnoss2f', cid: 'bafy1', value: { $type: collection, role: 'one editing pass', kind: 'docs', status: 'done', createdAt: '2026-12-13T10:00:00.000Z' } },
          { collection, rkey: 'bad key!', cid: 'bafy2', value: { $type: collection, role: 'x' } },
        ] });
      }
      if (repo === BOB && collection === 'org.itfti.need') {
        return json({ records: [{ collection, rkey: '3n4kmolotwc2f', cid: 'bafy3', value: { $type: collection, summary: 'someone to test the form', status: 'open', createdAt: '2026-12-12T10:00:00.000Z' } }] });
      }
      return json({ records: [] });
    }
    throw new Error(`unexpected ${url}`);
  };
  return { calls, memberCall, fetcher };
}
const keypair = { did: () => 'did:key:zTest' };
const signHeaders = async ({ authorization, audience }) => ({ headers: { authorization, audience } });
const pdsFor = async () => PDS;

test('reading shared work: credential, writer set, then each writer’s records', async () => {
  const { calls, memberCall, fetcher } = network();
  const result = await readSharedWork({ groupDid: GROUP, host: HOST, memberCall, pdsFor, keypair, fetcher, signHeaders });
  assert.deepEqual(result.writers, [GROUP, ALICE, BOB], 'removed writers are left out');
  assert.deepEqual(result.items.map((item) => item.uri).sort(), [
    `${SPACE}/${ALICE}/org.itfti.contribution/3n4kmolnoss2f`,
    `${SPACE}/${BOB}/org.itfti.need/3n4kmolotwc2f`,
  ]);
  assert.match(calls[0][1], /getDelegationToken\?space=at%3Aspace/);
  // Each read is signed for the repo it reads; the group's own repo is read at the host.
  const reads = calls.filter((call) => call[1] === 'listRecords');
  assert.ok(reads.every(([origin, , repo, audience]) => audience === repo && origin === (repo === GROUP ? HOST : PDS)));
  assert.equal(calls.find((call) => call[1] === 'listWriters')[3], GROUP);
});

test('a non-member is told so, a missing scope asks for approval, anything else fails', async () => {
  const notMember = network({ issue: { error: 'SpaceNotFound' }, issueStatus: 400 });
  await assert.rejects(readSharedWork({ groupDid: GROUP, host: HOST, memberCall: notMember.memberCall, pdsFor, keypair, fetcher: notMember.fetcher, signHeaders }),
    (error) => error instanceof SharedWorkError && error.code === 'NotMember');
  const noScope = network({ delegationStatus: 403 });
  await assert.rejects(readSharedWork({ groupDid: GROUP, host: HOST, memberCall: noScope.memberCall, pdsFor, keypair, fetcher: noScope.fetcher, signHeaders }),
    (error) => error.code === 'NoPermission');
  const broken = network({ issue: { error: 'InternalServerError' }, issueStatus: 500 });
  await assert.rejects(readSharedWork({ groupDid: GROUP, host: HOST, memberCall: broken.memberCall, pdsFor, keypair, fetcher: broken.fetcher, signHeaders }),
    (error) => error.code === 'Failed');
});

test('shared items read as lines; incomplete records are left out', () => {
  const base = { repo: ALICE, uri: 'u' };
  assert.deepEqual(sharedItem({ ...base, collection: 'org.itfti.contribution', value: { role: 'one editing pass', kind: 'docs', status: 'done', createdAt: '2026-12-13T10:00:00.000Z' } }),
    { repo: ALICE, uri: 'u', label: 'Contribution by', date: '2026-12-13T10:00:00.000Z', body: 'one editing pass', details: 'Docs, done' });
  assert.equal(sharedItem({ ...base, collection: 'org.itfti.need', value: { summary: 'a venue', status: 'open' } }).details, '', 'open needs carry no status');
  assert.equal(sharedItem({ ...base, collection: 'org.itfti.need', value: { summary: 'a venue', status: 'met' } }).details, 'met');
  assert.equal(sharedItem({ ...base, collection: 'org.itfti.contribution', value: { kind: 'docs' } }), null);
  assert.equal(sharedItem({ ...base, collection: 'org.itfti.decision', value: {} }), null);
});
