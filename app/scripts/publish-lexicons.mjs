#!/usr/bin/env node
// Publishes ItF's lexicons on the network under itfti.org, as
// https://atproto.com/guides/publishing-lexicons describes: one
// com.atproto.lexicon.schema record per lexicon, keyed by its NSID, in the
// account that the DNS name _lexicon.itfti.org points at.
//
// Usage:
//   npm run lexicons                 checks DNS and the published records; writes nothing
//   npm run lexicons -- --publish --handle lexicons.itfti.org [--pds https://bsky.social]
//     with the schema account's app password in ITFTI_LEXICON_APP_PASSWORD
//
// It never publishes a change that would break records already written
// under an earlier version (see `compatibility`).
import { readFileSync } from 'node:fs';
import { resolveTxt } from 'node:dns/promises';
import { pathToFileURL } from 'node:url';
import { Lexicons } from '@atproto/lexicon';

export const AUTHORITY = '_lexicon.itfti.org';
export const COLLECTION = 'com.atproto.lexicon.schema';
// What goes up, by file. org.itfti.work is still under draft/: group hosts
// need it published to grant the space type. Add others as the app uses them.
export const PUBLISH = [
  'org.itfti.defs.json',
  'org.itfti.profile.json',
  'org.itfti.project.json',
  'org.itfti.funding.json',
  'org.itfti.theoryOfChange.json',
  'org.itfti.contribution.json',
  'org.itfti.group.json',
  'org.itfti.supports.json',
  'draft/org.itfti.work.json',
];
const PLC = 'https://plc.directory';
const LEXICONS = new URL('../lexicons/', import.meta.url);

export function loadSchemas(files = PUBLISH, read = (file) => readFileSync(new URL(file, LEXICONS), 'utf8')) {
  const docs = files.map((file) => JSON.parse(read(file)));
  const lexicons = new Lexicons();
  for (const doc of docs) {
    if (!/^org\.itfti\.[a-zA-Z]+$/.test(doc.id ?? '')) throw new Error(`${doc.id}: only org.itfti.* lexicons are published here.`);
    // Lexicons.add rewrites refs in place ("#x" to "lex:org.itfti.y#x"),
    // which isn't lexicon syntax, so it gets a copy and the files go up as written.
    lexicons.add(structuredClone(doc));
  }
  return docs;
}

// A ref as one string, however it's written: "#x", "org.itfti.y#x" and
// "lex:org.itfti.y#x" are the same ref ("lex:" came from early publishes).
export function refId(ref, id) {
  const bare = String(ref).replace(/^lex:/, '');
  const full = bare.startsWith('#') ? `${id}${bare}` : bare;
  return full.endsWith('#main') ? full.slice(0, -5) : full;
}

// The record for one lexicon: the lexicon itself, typed as a schema record.
export function schemaRecord(doc) {
  return { $type: COLLECTION, ...doc };
}

// The DID a _lexicon TXT record names ("did=did:plc:…"), or null.
export function didFromTxt(records) {
  const found = records.map((parts) => parts.join('')).filter((text) => text.startsWith('did='));
  if (found.length > 1) throw new Error(`${AUTHORITY} names more than one account.`);
  return found.length ? found[0].slice(4) : null;
}

// What a new version of a lexicon may not do to an old one, after the
// lexicon style guide: remove a definition, change a type, remove a
// property, add a required property, tighten a limit or drop an allowed
// value. Answers a list of problems; empty means compatible.
export function compatibility(before, after) {
  const problems = [];
  const at = (path) => `${after.id}${path}`;
  const compare = (a, b, path) => {
    if (!a || typeof a !== 'object') return;
    if (!b || typeof b !== 'object') return problems.push(`${at(path)} was removed.`);
    if (a.type !== b.type) return problems.push(`${at(path)} changed type from ${a.type} to ${b.type}.`);
    const ref = (value) => refId(value, after.id);
    if (a.type === 'ref' && ref(a.ref) !== ref(b.ref)) problems.push(`${at(path)} now refers to ${b.ref}, not ${a.ref}.`);
    if (a.type === 'record' && a.key !== b.key) problems.push(`${at(path)} changed its record key from ${a.key} to ${b.key}.`);
    if (a.type === 'record') compare(a.record, b.record, `${path}.record`);
    if (a.type === 'array') compare(a.items, b.items, `${path}.items`);
    if (a.type === 'union') {
      for (const old of a.refs ?? []) if (!(b.refs ?? []).some((value) => ref(value) === ref(old))) problems.push(`${at(path)} no longer allows ${old}.`);
      if (!a.closed && b.closed) problems.push(`${at(path)} was closed.`);
    }
    if (a.type === 'object') {
      for (const [name, value] of Object.entries(a.properties ?? {})) compare(value, b.properties?.[name], `${path}.${name}`);
      for (const name of b.required ?? []) if (!(a.required ?? []).includes(name)) problems.push(`${at(path)} now requires ${name}.`);
      for (const name of a.nullable ?? []) if (!(b.nullable ?? []).includes(name)) problems.push(`${at(path)}.${name} is no longer nullable.`);
    }
    for (const limit of ['maxLength', 'maxGraphemes', 'maximum', 'maxSize']) {
      if (b[limit] !== undefined && (a[limit] === undefined || b[limit] < a[limit])) problems.push(`${at(path)} lowered ${limit}.`);
    }
    for (const limit of ['minLength', 'minGraphemes', 'minimum']) {
      if (b[limit] !== undefined && (a[limit] === undefined || b[limit] > a[limit])) problems.push(`${at(path)} raised ${limit}.`);
    }
    if (a.format !== b.format) problems.push(`${at(path)} changed format.`);
    if (b.enum) for (const value of a.enum ?? []) if (!b.enum.includes(value)) problems.push(`${at(path)} no longer allows "${value}".`);
    if (b.enum && !a.enum) problems.push(`${at(path)} now limits its values.`);
    if (b.const !== undefined && a.const !== b.const) problems.push(`${at(path)} changed its fixed value.`);
    if (a.type === 'space') {
      if (a.key !== b.key) problems.push(`${at(path)} changed its space key.`);
      for (const name of a.collections ?? []) if (!(b.collections ?? []).includes(name)) problems.push(`${at(path)} no longer holds ${name}.`);
    }
  };
  for (const [name, def] of Object.entries(before.defs ?? {})) compare(def, after.defs?.[name], name === 'main' ? '' : `#${name}`);
  return problems;
}

// Sorts each local lexicon into new, unchanged, changed (compatible) or
// blocked, against what's published (a map of NSID to its record).
export function plan(local, published) {
  const same = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
  return local.map((doc) => {
    const current = published.get(doc.id);
    if (!current) return { id: doc.id, status: 'new', doc };
    const { $type, ...before } = current;
    if (same(before, doc)) return { id: doc.id, status: 'unchanged', doc };
    const problems = compatibility(before, doc);
    return { id: doc.id, status: problems.length ? 'blocked' : 'changed', doc, problems };
  });
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
}

async function json(fetcher, url, init) {
  const response = await fetcher(url, init);
  const data = await response.json().catch(() => ({}));
  return { response, data };
}

export async function pdsOf(did, fetcher = fetch) {
  if (!did.startsWith('did:plc:')) throw new Error(`${did}: only did:plc accounts are supported.`);
  const { response, data } = await json(fetcher, `${PLC}/${encodeURIComponent(did)}`);
  if (!response.ok || data.id !== did) throw new Error(`${did} could not be resolved.`);
  const service = (data.service ?? []).find((entry) => entry.id === '#atproto_pds');
  if (!service?.serviceEndpoint?.startsWith('https://')) throw new Error(`${did} has no https account server.`);
  return service.serviceEndpoint.replace(/\/$/, '');
}

export async function readPublished(did, fetcher = fetch) {
  const pds = await pdsOf(did, fetcher);
  const found = new Map();
  let cursor;
  do {
    const query = new URLSearchParams({ repo: did, collection: COLLECTION, limit: '100' });
    if (cursor) query.set('cursor', cursor);
    const { response, data } = await json(fetcher, `${pds}/xrpc/com.atproto.repo.listRecords?${query}`);
    if (!response.ok) throw new Error(`The schema account's records could not be read (HTTP ${response.status}).`);
    for (const entry of data.records ?? []) {
      const rkey = entry.uri?.split('/').pop();
      if (entry.value?.id === rkey) found.set(rkey, entry.value);
    }
    cursor = data.cursor;
  } while (cursor);
  return found;
}

export function report({ dnsDid, accountDid, steps }) {
  const lines = [];
  lines.push(dnsDid ? `${AUTHORITY} points at ${dnsDid}.` : `${AUTHORITY} isn't set yet.`);
  if (accountDid && dnsDid && accountDid !== dnsDid) lines.push(`That isn't the signed-in account (${accountDid}).`);
  for (const step of steps) {
    lines.push(`- ${step.id}: ${step.status}`);
    for (const problem of step.problems ?? []) lines.push(`    ${problem}`);
  }
  return lines.join('\n');
}

export async function run({ args = process.argv.slice(2), env = process.env, fetcher = fetch, txt = resolveTxt, out = console.log } = {}) {
  const option = (name) => { const at = args.indexOf(name); return at === -1 ? null : args[at + 1]; };
  const publish = args.includes('--publish');
  const local = loadSchemas();
  let dnsDid = null;
  try { dnsDid = didFromTxt(await txt(AUTHORITY)); } catch (error) {
    if (!['ENOTFOUND', 'ENODATA'].includes(error.code)) throw error;
  }

  if (!publish) {
    const published = dnsDid ? await readPublished(dnsDid, fetcher) : new Map();
    const steps = plan(local, published);
    out(report({ dnsDid, steps }));
    return steps.some((step) => step.status === 'blocked') ? 1 : 0;
  }

  const handle = option('--handle');
  const pds = (option('--pds') ?? 'https://bsky.social').replace(/\/$/, '');
  const password = env.ITFTI_LEXICON_APP_PASSWORD;
  if (!handle || !password) throw new Error('Publishing needs --handle and ITFTI_LEXICON_APP_PASSWORD (an app password of the schema account).');
  const session = await json(fetcher, `${pds}/xrpc/com.atproto.server.createSession`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ identifier: handle, password }),
  });
  if (!session.response.ok) throw new Error(`Sign-in as ${handle} was refused (${session.data.error ?? session.response.status}).`);
  const { did, accessJwt } = session.data;
  if (dnsDid && dnsDid !== did) throw new Error(`${AUTHORITY} points at ${dnsDid}, not ${handle} (${did}). Nothing was published.`);

  const steps = plan(local, await readPublished(did, fetcher));
  const blocked = steps.filter((step) => step.status === 'blocked');
  if (blocked.length) {
    out(report({ dnsDid, accountDid: did, steps }));
    throw new Error('Some changes would break records written under the published version. Nothing was published.');
  }
  for (const step of steps.filter((s) => s.status === 'new' || s.status === 'changed')) {
    const { response, data } = await json(fetcher, `${pds}/xrpc/com.atproto.repo.putRecord`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${accessJwt}` },
      body: JSON.stringify({ repo: did, collection: COLLECTION, rkey: step.id, record: schemaRecord(step.doc) }),
    });
    if (!response.ok) throw new Error(`${step.id} was refused (${data.error ?? response.status}): ${data.message ?? ''}`);
    step.status = step.status === 'new' ? 'published' : 'updated';
  }
  out(report({ dnsDid, accountDid: did, steps }));
  if (!dnsDid) out(`\nNext: add a DNS TXT record at ${AUTHORITY} with the value did=${did}`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().then((code) => { process.exitCode = code; }, (error) => { console.error(error.message); process.exitCode = 1; });
}
