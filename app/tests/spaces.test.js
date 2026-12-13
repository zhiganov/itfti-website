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
  const { item, ...line } = sharedItem({ ...base, collection: 'org.itfti.contribution', value: { role: 'one editing pass', kind: 'docs', status: 'done', createdAt: '2026-12-13T10:00:00.000Z' } });
  assert.deepEqual(line, { repo: ALICE, uri: 'u', label: 'Contribution by', date: '2026-12-13T10:00:00.000Z', body: 'one editing pass', details: 'Docs, done' });
  assert.equal(item.uri, 'u');
  assert.equal(sharedItem({ ...base, collection: 'org.itfti.need', value: { summary: 'a venue', status: 'open' } }).details, '', 'open needs carry no status');
  assert.equal(sharedItem({ ...base, collection: 'org.itfti.need', value: { summary: 'a venue', status: 'met' } }).details, 'met');
  assert.equal(sharedItem({ ...base, collection: 'org.itfti.contribution', value: { kind: 'docs' } }), null);
  assert.equal(sharedItem({ ...base, collection: 'org.itfti.decision', value: {} }), null);
});

import { checkSharedRecord, contributionRecord, createSharedItem, defaultUntil, deleteSharedItem, expired, needRecord, updateSharedItem } from '../src/spaces.js';

const NOW = new Date('2026-12-13T12:00:00.000Z');

test('records for a contribution and a need, checked against the lexicons', async () => {
  const contribution = contributionRecord({ role: '  fixed the form ', kind: 'code', status: 'ongoing' }, NOW);
  assert.deepEqual(contribution, { $type: 'org.itfti.contribution', role: 'fixed the form', kind: 'code', status: 'ongoing', createdAt: NOW.toISOString() });
  await checkSharedRecord('org.itfti.contribution', contribution);
  const need = needRecord({ summary: 'a projector', until: '2027-01-31' }, NOW);
  assert.equal(need.validUntil, '2027-01-31T23:59:59.000Z');
  assert.equal(need.status, 'open');
  await checkSharedRecord('org.itfti.need', need);
  assert.equal(defaultUntil(NOW), '2027-03-14', 'a need lasts about three months unless set');
  assert.equal(needRecord({ summary: 'x', until: 'not a date' }, NOW).validUntil, '2027-03-14T23:59:59.000Z');
  await assert.rejects(checkSharedRecord('org.itfti.need', needRecord({ summary: '   ' }, NOW)), (error) => error.code === 'Invalid');
  await assert.rejects(checkSharedRecord('org.itfti.contribution', contributionRecord({ role: 'x'.repeat(200), kind: 'code', status: 'done' }, NOW)), (error) => error.code === 'Invalid');
  await assert.rejects(checkSharedRecord('org.itfti.decision', { $type: 'org.itfti.decision' }), (error) => error.code === 'Failed');
});

test('expired needs are past their Until', () => {
  assert.equal(expired({ validUntil: '2026-12-01T00:00:00.000Z' }, NOW.getTime()), true);
  assert.equal(expired({ validUntil: '2027-01-01T00:00:00.000Z' }, NOW.getTime()), false);
  assert.equal(expired({}, NOW.getTime()), false);
  assert.equal(sharedItem({ repo: ALICE, uri: 'u', collection: 'org.itfti.need', value: { summary: 'old', status: 'open', validUntil: '2020-01-01T00:00:00.000Z' } }), null);
});

test('writes go to the member’s own server, in the group’s space, for their own items only', async () => {
  const calls = [];
  const memberCall = async (path, init) => {
    const body = JSON.parse(init.body);
    calls.push([path, body]);
    if (path.endsWith('deleteRecord')) return json({});
    return json({ uri: `${body.space}/${body.repo}/${body.collection}/${body.rkey || '3n4new'}`, cid: 'bafy' });
  };
  const record = needRecord({ summary: 'a projector', until: '2027-01-31' }, NOW);
  const made = await createSharedItem({ groupDid: GROUP, did: ALICE, memberCall, collection: 'org.itfti.need', record });
  assert.equal(made.uri, `${SPACE}/${ALICE}/org.itfti.need/3n4new`);
  assert.deepEqual(calls[0], ['/xrpc/com.atproto.space.createRecord', { space: SPACE, repo: ALICE, collection: 'org.itfti.need', record }]);
  const met = await updateSharedItem({ groupDid: GROUP, did: ALICE, memberCall, item: made, record: { ...record, status: 'met' } });
  assert.equal(met.value.status, 'met');
  assert.equal(calls[1][0], '/xrpc/com.atproto.space.putRecord');
  assert.equal(calls[1][1].rkey, '3n4new');
  await deleteSharedItem({ groupDid: GROUP, did: ALICE, memberCall, item: made });
  assert.deepEqual(calls[2], ['/xrpc/com.atproto.space.deleteRecord', { space: SPACE, repo: ALICE, collection: 'org.itfti.need', rkey: '3n4new' }]);
  await assert.rejects(deleteSharedItem({ groupDid: GROUP, did: BOB, memberCall, item: made }), (error) => error.code === 'Failed');
  const refused = async () => json({ error: 'InsufficientScope' }, 403);
  await assert.rejects(createSharedItem({ groupDid: GROUP, did: ALICE, memberCall: refused, collection: 'org.itfti.need', record }), (error) => error.code === 'NoPermission');
});
