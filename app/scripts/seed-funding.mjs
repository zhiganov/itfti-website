#!/usr/bin/env node
// Publishes funding that public sources report, as itfti.org, so "Who funds
// what" (/funding) shows the field and not only what projects published
// themselves. Each project gets an unclaimed page (the account says it
// doesn't run it) and each award a funding entry with its evidence. The
// pages say "Not confirmed by the project"; a project can claim its page.
//
// The rows live in data/funding-seed.json, reviewed in a pull request. The
// first source is Before the Shape Sets (Reason Street, 2026-12-04).
//
// Usage:
//   npm run seed:funding             checks the file and says what would change; writes nothing
//   npm run seed:funding -- --publish   with the itfti.org app password in ITFTI_ACCOUNT_APP_PASSWORD
//
// Record keys come from each row's identity, so running it again changes
// only what changed in the file. It never deletes: rows taken out of the
// file are listed, for removing by hand.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { FUNDING, PROJECT, validateProjectRecord } from '../src/projects.js';

export const ACCOUNT = { did: 'did:plc:yxthgv5wnngoxlyebxdnthoe', handle: 'itfti.org' };
const PLC = 'https://plc.directory';
const SEED = new URL('../data/funding-seed.json', import.meta.url);

// A TID that depends only on the text it's made from: a time within a day of
// the date given, and a clock id, both from the text's hash.
const TID_CHARS = '234567abcdefghijklmnopqrstuvwxyz';
export function seedTid(text, day = '2026-12-04') {
  const hash = createHash('sha256').update(text).digest();
  const offset = hash.readUInt32BE(0) % 86_400_000; // up to a day, in milliseconds
  const micros = BigInt(Date.parse(`${day}T00:00:00Z`) + offset) * 1000n + BigInt(hash.readUInt16BE(4) % 1000);
  let value = (micros << 10n) | BigInt(hash.readUInt16BE(6) % 1024);
  let out = '';
  for (let i = 0; i < 13; i += 1) { out = TID_CHARS[Number(value & 31n)] + out; value >>= 5n; }
  return out;
}

const host = (url) => new URL(url).hostname.toLowerCase().replace(/^www\./, '');

// The records the file describes, keyed by collection and record key. Throws
// on the first row that wouldn't make a valid record.
export function buildRecords(data, did = ACCOUNT.did) {
  const statedAt = data?.statedAt;
  if (!statedAt || Number.isNaN(Date.parse(statedAt))) throw new Error('The file needs statedAt, the date the rows were stated.');
  const records = [];
  const projectKeys = new Map();
  for (const project of data.projects ?? []) {
    if (!/^[a-z0-9-]{1,60}$/.test(project.id ?? '')) throw new Error(`Project id "${project.id}": use lowercase letters, digits and hyphens.`);
    if (projectKeys.has(project.id)) throw new Error(`Project ${project.id} is listed twice.`);
    const rkey = seedTid(`project:${project.id}`);
    projectKeys.set(project.id, rkey);
    const record = {
      $type: PROJECT,
      name: project.name,
      ...(project.summary ? { summary: project.summary } : {}),
      ...(project.website ? { links: [{ label: 'Website', url: project.website }] } : {}),
      unclaimed: true,
      createdAt: statedAt,
    };
    check(PROJECT, record, `Project ${project.id}`);
    records.push({ collection: PROJECT, rkey, record, label: `project ${project.id}` });
  }
  const seen = new Set();
  for (const [index, entry] of (data.entries ?? []).entries()) {
    const where = `Entry ${index + 1} (${entry.funder?.name ?? '?'} to ${entry.project ?? '?'})`;
    const projectKey = projectKeys.get(entry.project);
    if (!projectKey) throw new Error(`${where}: no project with id "${entry.project}".`);
    if (!entry.evidence) throw new Error(`${where}: an unclaimed page needs evidence for every entry.`);
    let funderHost;
    try { funderHost = host(entry.funder.website); } catch { throw new Error(`${where}: the funder's website is missing or invalid.`); }
    const identity = [entry.project, funderHost, entry.programme ?? '', entry.year ?? ''].join('|');
    if (seen.has(identity)) throw new Error(`${where}: the same funder, project, programme and year appear twice.`);
    seen.add(identity);
    const record = {
      $type: FUNDING,
      project: `at://${did}/${PROJECT}/${projectKey}`,
      funder: { name: entry.funder.name, website: entry.funder.website },
      outcome: entry.outcome ?? 'awarded',
      ...(entry.programme ? { programme: entry.programme } : {}),
      ...(entry.year ? { year: entry.year } : {}),
      ...(entry.kind ? { kind: entry.kind } : {}),
      ...(entry.amount ? { amount: { value: entry.amount.value, currency: entry.amount.currency } } : {}),
      evidence: entry.evidence,
      createdAt: statedAt,
    };
    check(FUNDING, record, where);
    records.push({ collection: FUNDING, rkey: seedTid(`funding:${identity}`), record, label: `${entry.funder.name} to ${entry.project}${entry.programme ? `, ${entry.programme}` : ''}` });
  }
  return records;
}

function check(collection, record, where) {
  try { validateProjectRecord(collection, record); } catch (error) { throw new Error(`${where}: ${error.message}`); }
}

const canonical = (value) => {
  if (Array.isArray(value)) return value.map(canonical);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().filter((key) => key !== 'updatedAt').map((key) => [key, canonical(value[key])]));
};
const same = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

// What publishing would do: each record new, unchanged or changed against
// what the account holds; and what the account holds that the file doesn't.
export function plan(records, published) {
  const steps = records.map((item) => {
    const current = published.get(`${item.collection}/${item.rkey}`);
    return { ...item, status: !current ? 'new' : same(current, item.record) ? 'unchanged' : 'changed' };
  });
  const wanted = new Set(records.map((item) => `${item.collection}/${item.rkey}`));
  const extra = [...published.keys()].filter((key) => !wanted.has(key));
  return { steps, extra };
}

async function json(fetcher, url, init) {
  const response = await fetcher(url, init);
  const data = await response.json().catch(() => ({}));
  return { response, data };
}

export async function pdsOf(did, fetcher = fetch) {
  const { response, data } = await json(fetcher, `${PLC}/${encodeURIComponent(did)}`);
  if (!response.ok || data.id !== did) throw new Error(`${did} could not be resolved.`);
  const service = (data.service ?? []).find((entry) => entry.id === '#atproto_pds');
  if (!service?.serviceEndpoint?.startsWith('https://')) throw new Error(`${did} has no https account server.`);
  return service.serviceEndpoint.replace(/\/$/, '');
}

// The account's project and funding records, keyed "collection/rkey".
export async function readPublished(did, fetcher = fetch) {
  const pds = await pdsOf(did, fetcher);
  const found = new Map();
  for (const collection of [PROJECT, FUNDING]) {
    let cursor;
    do {
      const query = new URLSearchParams({ repo: did, collection, limit: '100' });
      if (cursor) query.set('cursor', cursor);
      const { response, data } = await json(fetcher, `${pds}/xrpc/com.atproto.repo.listRecords?${query}`);
      if (!response.ok) throw new Error(`${collection} records could not be read (HTTP ${response.status}).`);
      for (const entry of data.records ?? []) found.set(`${collection}/${entry.uri.split('/').pop()}`, entry.value);
      cursor = data.cursor;
    } while (cursor);
  }
  return { pds, found };
}

export function report({ steps, extra }) {
  const counts = new Map();
  for (const step of steps) counts.set(step.status, (counts.get(step.status) ?? 0) + 1);
  const lines = [`${steps.length} records: ${[...counts].map(([status, n]) => `${n} ${status}`).join(', ') || 'none'}.`];
  for (const step of steps.filter((s) => s.status !== 'unchanged')) lines.push(`- ${step.status}: ${step.label}`);
  if (extra.length) {
    lines.push(`${extra.length} records in the account aren't in the file (left as they are):`);
    for (const key of extra) lines.push(`- ${key}`);
  }
  return lines.join('\n');
}

export async function run({ args = process.argv.slice(2), env = process.env, fetcher = fetch, read = () => readFileSync(SEED, 'utf8'), out = console.log, now = () => new Date().toISOString() } = {}) {
  const records = buildRecords(JSON.parse(read()));
  const { pds: readPds, found } = await readPublished(ACCOUNT.did, fetcher);
  const result = plan(records, found);
  if (!args.includes('--publish')) {
    out(report(result));
    return 0;
  }

  const password = env.ITFTI_ACCOUNT_APP_PASSWORD;
  if (!password) throw new Error('Publishing needs ITFTI_ACCOUNT_APP_PASSWORD, an app password of the itfti.org account.');
  const session = await json(fetcher, `${readPds}/xrpc/com.atproto.server.createSession`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ identifier: ACCOUNT.handle, password }),
  });
  if (!session.response.ok) throw new Error(`Sign-in as ${ACCOUNT.handle} was refused (${session.data.error ?? session.response.status}).`);
  if (session.data.did !== ACCOUNT.did) throw new Error(`Signed in as ${session.data.did}, not ${ACCOUNT.handle} (${ACCOUNT.did}). Nothing was published.`);

  // Projects first, so no funding entry points at a page that isn't there yet.
  for (const step of result.steps.filter((s) => s.status !== 'unchanged')) {
    const record = step.status === 'changed' ? { ...step.record, updatedAt: now() } : step.record;
    const { response, data } = await json(fetcher, `${readPds}/xrpc/com.atproto.repo.putRecord`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${session.data.accessJwt}` },
      body: JSON.stringify({ repo: ACCOUNT.did, collection: step.collection, rkey: step.rkey, record }),
    });
    if (!response.ok) throw new Error(`${step.label} was refused (${data.error ?? response.status}): ${data.message ?? ''}`);
    step.status = step.status === 'new' ? 'published' : 'updated';
  }
  out(report(result));
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().then((code) => { process.exitCode = code; }, (error) => { console.error(error.message); process.exitCode = 1; });
}
