import assert from 'node:assert/strict';
import test from 'node:test';
import { createApi, hasFundingScope, hasProjectScope, ProjectPermissionError } from '../src/api.js';
import { SCOPE } from '../src/config.js';
import { makeFundingRecord } from '../src/funding-editor.js';
import { parseProjectDraft } from '../src/project-draft.js';
import { FUNDING, fundingForProject, InvalidProjectRecord, PROJECT, sortFunding, validateProjectRecord } from '../src/projects.js';

// Every account, project and funder here is fictional.
const DID = 'did:plc:abcdefghijklmnopqrstuvwx';
const other = 'did:plc:zyxwvutsrqponmlkjihgfedc';
const projectKey = '3mwcj3b6uak2f';
const fundingKey = '3mwcj3b6uak2g';
const projectUri = `at://${DID}/${PROJECT}/${projectKey}`;
const cid = 'bafkreifoetmfh2grx6ewkt4yojsikrgywjy3ruhph3hxf5w3bozatxwg3q';
const grant = {
  $type: FUNDING, project: projectUri,
  funder: { name: 'Riverside Trust', website: 'https://riverside-trust.example' },
  outcome: 'awarded', year: 2025, createdAt: '2026-01-15T10:00:00.000Z',
};
const values = (over = {}) => ({
  funderName: 'Riverside Trust', website: 'https://riverside-trust.example', orgId: '', outcome: 'awarded',
  programme: '', year: '', kind: '', amount: '', currency: '', evidence: '', ...over,
});

test('funding records need https links, a project address and a three-letter currency', () => {
  assert.equal(validateProjectRecord(FUNDING, grant), grant);
  for (const bad of [
    { ...grant, funder: { ...grant.funder, website: 'http://riverside-trust.example' } },
    { ...grant, evidence: 'javascript:alert(1)' },
    { ...grant, project: `at://${DID}/org.itfti.theoryOfChange/${projectKey}` },
    { ...grant, amount: { value: 100, currency: 'gbp' } },
    { ...grant, outcome: undefined },
  ]) assert.throws(() => validateProjectRecord(FUNDING, bad), InvalidProjectRecord);
});

test('a project shows only its own account\'s funding for it, newest first', () => {
  const entries = [
    { key: 'a', record: { ...grant, year: 2023 } },
    { key: 'b', record: { ...grant } },
    { key: 'c', record: { ...grant, project: `at://${DID}/${PROJECT}/3mwcj3b6uak2h` } },
    { key: 'd', record: { ...grant, project: `at://${other}/${PROJECT}/${projectKey}` } },
  ];
  assert.deepEqual(sortFunding(fundingForProject(entries, projectUri)).map(({ key }) => key), ['b', 'a']);
});

test('the funding form builds a record and keeps fields it does not show', () => {
  const record = makeFundingRecord(values({ year: '2025', amount: '12,000', currency: 'gbp', kind: 'grant', programme: ' Open Tools Fund ' }),
    projectUri, null, { now: '2026-02-01T00:00:00.000Z' });
  assert.deepEqual(record, {
    $type: FUNDING, project: projectUri,
    funder: { name: 'Riverside Trust', website: 'https://riverside-trust.example' },
    outcome: 'awarded', createdAt: '2026-02-01T00:00:00.000Z',
    programme: 'Open Tools Fund', year: 2025, kind: 'grant', amount: { value: 12000, currency: 'GBP' },
  });
  const previous = { ...grant, funder: { ...grant.funder, funderFile: 'https://riverside-trust.example/itf-manifest.json' } };
  const edited = makeFundingRecord(values({ outcome: 'pending' }), projectUri, previous, { now: '2026-03-01T00:00:00.000Z' });
  assert.equal(edited.funder.funderFile, previous.funder.funderFile);
  assert.equal(edited.createdAt, grant.createdAt);
  assert.equal(edited.updatedAt, '2026-03-01T00:00:00.000Z');
  assert.throws(() => makeFundingRecord(values({ amount: '500' }), projectUri), /amount and its currency together/);
  assert.throws(() => makeFundingRecord(values({ year: 'last year' }), projectUri), (error) => error.field === 'year' && /whole number/.test(error.message));
  assert.throws(() => makeFundingRecord(values({ outcome: '' }), projectUri), (error) => error.field === 'outcome');
  assert.throws(() => makeFundingRecord(values(), projectUri, null, { unclaimed: true }), (error) => error.field === 'evidence');
  assert.equal(makeFundingRecord(values({ evidence: 'https://riverside-trust.example/grants' }), projectUri, null, { unclaimed: true }).evidence,
    'https://riverside-trust.example/grants');
});

test('drafts can carry funding entries, without a project address or dates', () => {
  const format = 'itf.project-draft/0.1-local';
  const entry = { funder: { name: 'Riverside Trust', website: 'https://riverside-trust.example' }, outcome: 'awarded' };
  assert.equal(parseProjectDraft(JSON.stringify({ format, funding: [entry] })).funding.length, 1);
  assert.throws(() => parseProjectDraft(JSON.stringify({ format, funding: [] })), /at least one entry/);
  assert.throws(() => parseProjectDraft(JSON.stringify({ format, funding: [{ ...entry, project: projectUri }] })), /"project" is not allowed/);
  assert.throws(() => parseProjectDraft(JSON.stringify({ format, funding: [{ funder: entry.funder }] })), /funding 1:/);
  assert.throws(() => parseProjectDraft(JSON.stringify({ format, funding: Array(21).fill(entry) })), /at most 20/);
});

test('funding is a separate approval: older sign-ins keep projects but not funding', async () => {
  const session = (scope) => ({ sub: DID, async getTokenInfo() { return { scope, sub: DID }; } });
  const older = `atproto repo:org.itfti.profile repo:${PROJECT} repo:org.itfti.theoryOfChange`;
  assert.equal(await hasProjectScope(session(older)), true);
  assert.equal(await hasFundingScope(session(older)), false);
  assert.equal(await hasFundingScope(session(SCOPE)), true);
});

test('funding writes check the funding grant and the project\'s account before reaching the PDS', async () => {
  let scope = SCOPE;
  const writes = [];
  const session = {
    sub: DID,
    async getTokenInfo() { return { scope, sub: DID }; },
    async fetchHandler(url, options) {
      const body = JSON.parse(options.body);
      writes.push(body);
      return new Response(JSON.stringify({ uri: `at://${DID}/${body.collection}/${body.rkey}`, cid }), { headers: { 'Content-Type': 'application/json' } });
    },
  };
  const api = createApi();
  assert.deepEqual(await api.createFunding(session, grant, fundingKey), { uri: `at://${DID}/${FUNDING}/${fundingKey}`, cid });
  await assert.rejects(api.createFunding(session, { ...grant, project: `at://${other}/${PROJECT}/${projectKey}` }, fundingKey), InvalidProjectRecord);
  scope = `atproto repo:org.itfti.profile repo:${PROJECT} repo:org.itfti.theoryOfChange`;
  await assert.rejects(api.createFunding(session, grant, fundingKey),
    (error) => error instanceof ProjectPermissionError && /Funding needs a new approval/.test(error.message));
  await assert.rejects(api.deleteFunding(session, fundingKey, cid), ProjectPermissionError);
  assert.deepEqual(writes.map(({ collection, rkey }) => [collection, rkey]), [[FUNDING, fundingKey]]);
});
