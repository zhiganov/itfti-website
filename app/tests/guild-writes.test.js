import assert from 'node:assert/strict';
import test from 'node:test';
import { createApi, hasGuildScope, hasGuildTheoryScope, ProjectPermissionError, ProjectWriteError } from '../src/api.js';
import { InvalidProjectRecord } from '../src/projects.js';
import mapleDesk from './fixtures/maple-desk.json' with { type: 'json' };
import { SCOPE } from '../src/config.js';
import {
  endSupportRecord, GROUP, InvalidGuildRecord, makeGroupRecord, makeSupportRecord, projectLinkTarget,
  resolveSupportProject, SUPPORTS, SupportFieldError, supportEnded,
} from '../src/guilds.js';
import { HandleNotFoundError } from '../src/api.js';

// Publishing a guild (#162, slice 2). Fictional accounts and records only.
const DID = 'did:plc:abcdefghijklmnopqrstuvwx';
const HOLDER = 'did:plc:zyxwvutsrqponmlkjihgfedc';
const CID = 'bafyreie5737gdxlw5i64vzichcalba3z2v5n6icifvx5xytvske7mr3hpm';
const NEW_CID = 'bafkreifp4qcqnyxpinrwjzlxyqugcmrjp6i3g7axydamxvyf2ln3kysfqa';
const KEY = '3mwcj3b6uak3k';
const createdAt = '2026-03-02T10:00:00.000Z';
const NOW = Date.parse('2026-12-14T12:00:00Z');
const projectUri = `at://${HOLDER}/org.itfti.project/3mwcj3b6uak2f`;
const project = { name: 'Maple Desk', did: HOLDER, uri: projectUri };
const group = { $type: GROUP, kind: 'guild', name: 'Lantern Guild', createdAt };
const support = (fields = {}) => ({ $type: SUPPORTS, project, status: 'ongoing', createdAt, ...fields });
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const doc = { id: DID, service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://pds.example.org' }] };
const uriFor = (collection, rkey) => `at://${DID}/${collection}/${rkey}`;
const emptyFields = { name: '', summary: '', areas: '', links: [], reports: [], supportProfile: '' };

// An account server holding records by address, with a session that writes to it.
function account({ scope = SCOPE, reply } = {}) {
  const records = new Map();
  const posts = [];
  const reads = [];
  const api = createApi(async (url) => {
    if (url.includes('plc.directory')) return json(doc);
    const query = new URL(url).searchParams;
    const uri = uriFor(query.get('collection'), query.get('rkey'));
    reads.push(uri);
    const held = records.get(uri);
    return held ? json({ uri, ...held }) : json({ error: 'RecordNotFound' }, 400);
  });
  const session = {
    sub: DID,
    async getTokenInfo() { return { scope, sub: DID }; },
    async fetchHandler(path, options) {
      const body = JSON.parse(options.body);
      const action = path.split('.').at(-1);
      posts.push([action, body]);
      if (reply) return reply(action, body, records);
      const uri = uriFor(body.collection, body.rkey);
      if (action === 'deleteRecord') { records.delete(uri); return json({}); }
      records.set(uri, { cid: NEW_CID, value: body.record });
      return json({ uri, cid: NEW_CID });
    },
  };
  return { api, session, records, posts, reads };
}

test('guild scope needs both collections in full, from the current token', async () => {
  const has = (scope, token = {}) => hasGuildScope({ sub: DID, async getTokenInfo() { return { scope, sub: DID, ...token }; } });
  assert.equal(await has(SCOPE), true);
  assert.match(SCOPE, /repo:org\.itfti\.group repo:org\.itfti\.supports/);
  assert.equal(await has(`atproto repo?collection=${GROUP}&collection=${SUPPORTS}`), true);
  for (const scope of ['atproto repo:org.itfti.project', `atproto repo:${GROUP}`, `atproto repo:${SUPPORTS}`, `atproto repo:${GROUP}?action=create repo:${SUPPORTS}`]) {
    assert.equal(await has(scope), false);
  }
  assert.equal(await has(SCOPE, { expired: true }), false);
});

test('putGroup creates with a null swap, edits on the loaded CID, and reads the record back', async () => {
  const { api, session, posts, reads, records } = account();
  assert.deepEqual(await api.putGroup(session, group), { uri: uriFor(GROUP, 'self'), cid: NEW_CID });
  assert.deepEqual(posts[0], ['putRecord', { repo: DID, collection: GROUP, rkey: 'self', record: group, swapRecord: null }]);
  assert.deepEqual(reads, [uriFor(GROUP, 'self')]);
  const edited = { ...group, summary: 'Keeps methods going.', updatedAt: '2026-12-14T12:00:00.000Z' };
  await api.putGroup(session, edited, { swapCid: NEW_CID });
  assert.equal(posts[1][1].swapRecord, NEW_CID);
  // An edit without updatedAt, or with a bad CID, never reaches the server.
  await assert.rejects(api.putGroup(session, group, { swapCid: NEW_CID }), InvalidGuildRecord);
  await assert.rejects(api.putGroup(session, edited, { swapCid: 'not-a-cid' }), ProjectWriteError);
  await assert.rejects(api.putGroup(session, { ...group, kind: 'club' }), InvalidGuildRecord);
  await assert.rejects(api.putGroup(session, { ...group, links: [{ label: 'x', url: 'http://example.org' }] }), InvalidGuildRecord);
  assert.equal(posts.length, 2);
  assert.deepEqual(await api.deleteGroup(session, NEW_CID), {});
  assert.deepEqual(posts[2], ['deleteRecord', { repo: DID, collection: GROUP, rkey: 'self', swapRecord: NEW_CID }]);
  assert.equal(records.size, 0);
  await assert.rejects(api.deleteGroup(session, undefined), ProjectWriteError);
});

test('supports writes use a TID, validate first and swap on edits and deletes', async () => {
  const { api, session, posts } = account();
  assert.deepEqual(await api.createSupport(session, support(), KEY), { uri: uriFor(SUPPORTS, KEY), cid: NEW_CID });
  assert.deepEqual((await api.readSupport(DID, KEY)).record, support());
  const ended = endSupportRecord(support(), NOW);
  await api.putSupport(session, KEY, ended, NEW_CID);
  await api.deleteSupport(session, KEY, NEW_CID);
  assert.deepEqual(posts.map(([action, body]) => [action, body.rkey, body.swapRecord]), [
    ['createRecord', KEY, undefined], ['putRecord', KEY, NEW_CID], ['deleteRecord', KEY, NEW_CID]]);
  assert.equal(await api.readSupport(DID, KEY), null);
  await assert.rejects(api.createSupport(session, support(), 'self'), InvalidGuildRecord);
  await assert.rejects(api.createSupport(session, support({ project: { name: ' ' } }), KEY), InvalidGuildRecord);
  await assert.rejects(api.createSupport(session, { ...support(), $type: GROUP }, KEY), InvalidGuildRecord);
  await assert.rejects(api.putSupport(session, KEY, support(), NEW_CID), /updatedAt/);
  await assert.rejects(api.putSupport(session, KEY, ended, undefined), ProjectWriteError);
  assert.equal(posts.length, 3);
});

test('an earlier sign-in gets the approval message and nothing is written', async () => {
  const { api, session, posts } = account({ scope: 'atproto repo:org.itfti.profile repo:org.itfti.project' });
  for (const write of [() => api.putGroup(session, group), () => api.createSupport(session, support(), KEY), () => api.deleteSupport(session, KEY, CID)]) {
    await assert.rejects(write, (error) => error instanceof ProjectPermissionError && error.message === 'This needs a new approval.');
  }
  assert.equal(posts.length, 0);
});

test('a lost reply is settled by reading the record back; a mismatch stays uncertain', async () => {
  // The write landed but its reply was lost.
  let state = account({ reply: (action, body, records) => {
    records.set(uriFor(body.collection, body.rkey), { cid: NEW_CID, value: body.record });
    throw new Error('network');
  } });
  assert.deepEqual(await state.api.createSupport(state.session, support(), KEY), { uri: uriFor(SUPPORTS, KEY), cid: NEW_CID });
  // It didn't land: uncertain, and nothing is written again.
  state = account({ reply: () => json({ error: 'InternalError' }, 500) });
  await assert.rejects(state.api.putGroup(state.session, group), (error) => error.code === 'WriteUncertain' && error.uncertain);
  assert.equal(state.posts.length, 1);
  // The server confirms, but holds something else when read back.
  state = account({ reply: (action, body, records) => {
    records.set(uriFor(body.collection, body.rkey), { cid: CID, value: body.record });
    return json({ uri: uriFor(body.collection, body.rkey), cid: NEW_CID });
  } });
  await assert.rejects(state.api.putGroup(state.session, group), (error) => error.code === 'WriteUncertain');
  // A stale swap is a conflict, not uncertainty.
  state = account({ reply: () => json({ error: 'InvalidSwap' }, 400) });
  await assert.rejects(state.api.putSupport(state.session, KEY, endSupportRecord(support(), NOW), CID), (error) => error.code === 'InvalidSwap' && error.mustReload);
  // A delete whose reply was lost counts once the record is gone.
  state = account({ reply: (action, body, records) => { records.delete(uriFor(body.collection, body.rkey)); throw new Error('network'); } });
  assert.deepEqual(await state.api.deleteSupport(state.session, KEY, CID), {});
});

test('the guild record keeps what the form doesn’t show and its createdAt', () => {
  const now = '2026-12-14T12:00:00.000Z';
  const fields = { ...emptyFields, name: ' Lantern Guild ', summary: 'Methods.', areas: 'Facilitation\n\nfacilitation', links: [{ label: ' Site ', url: 'https://example.org/ ' }] };
  const created = makeGroupRecord(fields, null, now);
  assert.deepEqual(created, { $type: GROUP, kind: 'guild', createdAt: now, name: 'Lantern Guild', summary: 'Methods.', areas: ['facilitation'], links: [{ label: 'Site', url: 'https://example.org/' }] });
  const edited = makeGroupRecord({ ...emptyFields, name: 'Lantern' }, { ...created, extra: 'kept' }, '2026-12-15T00:00:00.000Z');
  assert.equal(edited.createdAt, now);
  assert.equal(edited.updatedAt, '2026-12-15T00:00:00.000Z');
  assert.equal(edited.extra, 'kept');
  assert.equal(edited.summary, undefined);
  assert.throws(() => makeGroupRecord({ ...emptyFields, areas: Array.from({ length: 9 }, (_, i) => `area ${i}`).join('\n') }), /Areas of impact/);
});

test('a support is ongoing unless Until is before this month, or it was ended and keeps an Until', () => {
  const make = (values, previous) => makeSupportRecord({ covers: '', since: '', until: '', ...values }, project, previous, NOW);
  assert.equal(make({}).status, 'ongoing');
  const thisMonth = make({ since: '2026-03', until: '2026-12' });
  assert.equal(thisMonth.status, 'ongoing');
  assert.equal(thisMonth.periodStart, '2026-03-01T00:00:00.000Z');
  assert.equal(thisMonth.periodEnd, '2026-12-31T23:59:59.999Z');
  assert.equal(supportEnded(thisMonth, NOW), false);
  const past = make({ until: '2026-11' });
  assert.equal(past.status, 'ended');
  assert.equal(supportEnded(past, NOW), true);
  // Ended with End support: editing keeps it ended, clearing Until resumes it.
  const ended = endSupportRecord(support({ periodStart: '2026-03-01T00:00:00.000Z' }), NOW);
  assert.equal(ended.periodEnd, '2026-12-01T00:00:00.000Z');
  const kept = make({ covers: 'More', since: '2026-03', until: '2026-12' }, ended);
  assert.equal(kept.status, 'ended');
  assert.equal(kept.periodEnd, ended.periodEnd);
  assert.equal(kept.createdAt, createdAt);
  assert.equal(kept.updatedAt, new Date(NOW).toISOString());
  const resumed = make({ since: '2026-03' }, ended);
  assert.equal(resumed.status, 'ongoing');
  assert.equal(resumed.periodEnd, undefined);
  assert.throws(() => make({ since: '2026-05', until: '2026-04' }), (error) => error instanceof SupportFieldError && error.field === 'until');
  assert.throws(() => make({ covers: 'x'.repeat(301) }), (error) => error instanceof SupportFieldError && error.field === 'covers');
  assert.throws(() => make({ since: 'March' }), (error) => error instanceof SupportFieldError && error.field === 'since');
});

test('End support keeps an earlier end date', () => {
  const earlier = endSupportRecord(support({ periodEnd: '2026-06-30T00:00:00.000Z' }), NOW);
  assert.equal(earlier.periodEnd, '2026-06-30T00:00:00.000Z');
  assert.equal(earlier.status, 'ended');
  assert.equal(endSupportRecord(support({ periodEnd: '2027-06-30T00:00:00.000Z' }), NOW).periodEnd, '2026-12-01T00:00:00.000Z');
});

test('a pasted project page link names its account and key, by handle or DID', () => {
  const key = '3mwcj3b6uak2f';
  assert.deepEqual(projectLinkTarget(`https://app.itfti.org/project/maple-desk.example/${key}`), { actor: 'maple-desk.example', key });
  assert.deepEqual(projectLinkTarget(`app.itfti.org/project/${encodeURIComponent(HOLDER)}/${key}/`), { actor: HOLDER, key });
  assert.deepEqual(projectLinkTarget(`https://app.itfti.org/project/${HOLDER}/${key}/toc/${key}`), { actor: HOLDER, key });
  assert.deepEqual(projectLinkTarget(`/project/Maple-Desk.example/${key}`), { actor: 'maple-desk.example', key });
  assert.deepEqual(projectLinkTarget(`http://127.0.0.1:4175/project/maple-desk.example/${key}`, ['http://127.0.0.1:4175']), { actor: 'maple-desk.example', key });
  for (const input of ['', 'Maple Desk', `https://example.org/project/maple-desk.example/${key}`, 'https://app.itfti.org/profile/maple-desk.example', `https://app.itfti.org/project/maple-desk.example`]) {
    assert.equal(projectLinkTarget(input), null);
  }
});

test('a pasted link is resolved and read, and the support stores a DID-based uri', async () => {
  const key = '3mwcj3b6uak2f';
  const calls = [];
  const api = {
    async resolveDid(handle) {
      calls.push(handle);
      if (handle === 'maple-desk.example') return HOLDER;
      throw new HandleNotFoundError('No account has that handle. Check its spelling.');
    },
    async readProject(did, rkey) {
      return did === HOLDER && rkey === key ? { record: { $type: 'org.itfti.project', name: 'Maple Desk', createdAt } } : null;
    },
  };
  const { ref, page } = await resolveSupportProject(api, `https://app.itfti.org/project/maple-desk.example/${key}`);
  assert.deepEqual(ref, { name: 'Maple Desk', did: HOLDER, uri: `at://${HOLDER}/org.itfti.project/${key}` });
  assert.equal(page.record.name, 'Maple Desk');
  assert.deepEqual((await resolveSupportProject(api, `https://app.itfti.org/project/${HOLDER}/${key}`)).ref, ref);
  assert.deepEqual(calls, ['maple-desk.example']);
  const refused = (field, message) => (error) => error instanceof SupportFieldError && error.field === field && message.test(error.message);
  await assert.rejects(resolveSupportProject(api, 'not a link'), refused('projectLink', /incomplete/));
  await assert.rejects(resolveSupportProject(api, `https://app.itfti.org/project/gone.example/${key}`), refused('projectLink', /No account has that handle/));
  await assert.rejects(resolveSupportProject(api, `https://app.itfti.org/project/${HOLDER}/3mwcj3b6uak2g`), refused('projectLink', /No published project/));
});

// A guild's theory of change (#178): a theory record whose subject is the
// account's own guild record, at its current version.
test('a guild theory is written only for the current guild record, as the guild’s own, with the guild and theory approvals', async () => {
  const { api, session, posts, records } = account();
  records.set(uriFor(GROUP, 'self'), { cid: CID, value: group });
  const theory = { ...mapleDesk.theory, project: { uri: uriFor(GROUP, 'self'), cid: CID } };
  delete theory.updatedAt;
  assert.deepEqual(await api.createGuildTheory(session, theory, KEY), { uri: uriFor('org.itfti.theoryOfChange', KEY), cid: NEW_CID });
  assert.deepEqual(posts[0], ['createRecord', { repo: DID, collection: 'org.itfti.theoryOfChange', rkey: KEY, record: theory }]);
  // A changed guild record, a reconstruction, another account's guild, or a
  // project theory through the guild call never reach the server.
  await assert.rejects(api.createGuildTheory(session, { ...theory, project: { ...theory.project, cid: NEW_CID } }, '3mwcj3b6uak3m'),
    (error) => error instanceof ProjectWriteError && error.code === 'InvalidSwap' && error.mustReload);
  await assert.rejects(api.createGuildTheory(session, { ...theory, view: 'inferred' }, '3mwcj3b6uak3m'), InvalidProjectRecord);
  await assert.rejects(api.createGuildTheory(session, { ...theory, project: { uri: `at://${HOLDER}/${GROUP}/self`, cid: CID } }, '3mwcj3b6uak3m'), /guild address is invalid/);
  await assert.rejects(api.createGuildTheory(session, mapleDesk.theory, '3mwcj3b6uak3m'), /guild address is invalid/);
  await assert.rejects(api.createTheory(session, theory, '3mwcj3b6uak3m'), /must point to a project/);
  assert.equal(posts.length, 1);
  await api.deleteGuildTheory(session, KEY, NEW_CID);
  assert.deepEqual(posts[1], ['deleteRecord', { repo: DID, collection: 'org.itfti.theoryOfChange', rkey: KEY, swapRecord: NEW_CID }]);

  // Deleting through the guild call: a project theory's key, a record that
  // changed since it was loaded, or a key with nothing at it is refused
  // before anything is sent.
  const stale = (error) => error instanceof ProjectWriteError && error.code === 'InvalidSwap' && error.mustReload;
  const projectTheoryKey = '3mwcj3b6uak3n';
  records.set(uriFor('org.itfti.theoryOfChange', projectTheoryKey), { cid: CID, value: mapleDesk.theory });
  await assert.rejects(api.deleteGuildTheory(session, projectTheoryKey, CID), stale);
  records.set(uriFor('org.itfti.theoryOfChange', KEY), { cid: NEW_CID, value: theory });
  await assert.rejects(api.deleteGuildTheory(session, KEY, CID), stale);
  records.set(uriFor('org.itfti.theoryOfChange', KEY), { cid: CID, value: { ...theory, project: { uri: `at://${HOLDER}/${GROUP}/self`, cid: CID } } });
  await assert.rejects(api.deleteGuildTheory(session, KEY, CID), stale);
  await assert.rejects(api.deleteGuildTheory(session, '3mwcj3b6uak3p', CID), stale);
  assert.equal(posts.length, 2);
  assert.equal(records.has(uriFor('org.itfti.theoryOfChange', projectTheoryKey)), true);

  // Without the theory collection in the approval, it asks for a new one.
  const noTheory = account({ scope: `atproto repo:${GROUP} repo:${SUPPORTS}` });
  noTheory.records.set(uriFor(GROUP, 'self'), { cid: CID, value: group });
  await assert.rejects(noTheory.api.createGuildTheory(noTheory.session, theory, KEY),
    (error) => error instanceof ProjectPermissionError && error.message === 'This needs a new approval.');
  assert.equal(noTheory.posts.length, 0);
  assert.equal(await hasGuildTheoryScope(session), true);
  assert.match(SCOPE, /repo:org\.itfti\.theoryOfChange/);
});
