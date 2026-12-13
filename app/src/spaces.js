// Reading a group's shared work: the org.itfti.work space of a project held
// by an Atmosphere group (itfti-website#117).
//
// A member's own server gives a delegation token; the group host swaps it for
// a short-lived space credential bound to a key made here; each read is signed
// with that key (atproto spaces: https://atproto.com/guides/space-sync).
import { Lexicons } from '@atproto/lexicon';
import contributionLexicon from '../lexicons/org.itfti.contribution.json' with { type: 'json' };
import needLexicon from '../lexicons/draft/org.itfti.need.json' with { type: 'json' };
import defsLexicon from '../lexicons/org.itfti.defs.json' with { type: 'json' };
import strongRefLexicon from '../lexicons/com.atproto.repo.strongRef.json' with { type: 'json' };
import { validDid } from './profile.js';

export const WORK_SPACE = 'org.itfti.work';
export const SPACE_SCOPE = `space:${WORK_SPACE}?authority=*`;
export const SHARED_COLLECTIONS = ['org.itfti.contribution', 'org.itfti.need'];
const MAX_WRITERS = 200;
const MAX_RECORDS = 500;

export function workSpaceOf(groupDid) {
  return `at:space/${groupDid}/${WORK_SPACE}/self`;
}

export class SharedWorkError extends Error {
  // code: 'NotMember' (the host answers as if the space didn't exist),
  // 'NoPermission' (the session lacks the space scope), or 'Failed'.
  constructor(code, message) {
    super(message || code);
    this.code = code;
  }
}

// The group host of a group account, or null for any other account. A group's
// DID document names its host as its PDS; the host's own did:web document
// declares it an AtgrpGroupHost. Answers are kept per server.
const hostChecks = new Map();
export async function groupHostFor(doc, fetcher = fetch) {
  const services = Array.isArray(doc?.service) ? doc.service : [];
  const pds = services.find((entry) => entry?.type === 'AtprotoPersonalDataServer'
    && [ '#atproto_pds', `${doc.id}#atproto_pds` ].includes(entry.id) && typeof entry.serviceEndpoint === 'string');
  let origin;
  try {
    const url = new URL(pds?.serviceEndpoint);
    if (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname)) return null;
    origin = url.origin;
  } catch {
    return null;
  }
  if (!hostChecks.has(origin)) {
    hostChecks.set(origin, (async () => {
      try {
        const response = await fetcher(`${origin}/.well-known/did.json`, { cache: 'no-store', credentials: 'omit' });
        if (!response.ok) return false;
        const hostDoc = await response.json();
        return Array.isArray(hostDoc?.service) && hostDoc.service.some((entry) => entry?.type === 'AtgrpGroupHost');
      } catch {
        return false;
      }
    })());
  }
  return (await hostChecks.get(origin)) ? origin : null;
}

// Whether the session was granted the work-space scope. A server grants it
// expanded with the collections the space type declares, so any
// space:org.itfti.work grant for every authority counts.
export async function hasSpaceScope(session) {
  let token;
  try { token = await session?.getTokenInfo(); } catch { return false; }
  if (typeof token?.scope !== 'string' || token.expired || (token.sub && token.sub !== session.sub)) return false;
  return token.scope.split(' ').some((entry) => {
    const match = /^space:([^?]+)\?(.*)$/.exec(entry);
    if (!match || match[1] !== WORK_SPACE) return false;
    return new URLSearchParams(match[2]).get('authority') === '*';
  });
}

async function readJson(response) {
  try { return await response.json(); } catch { return {}; }
}

// Reads every member's contributions and needs in a group's work space.
//   memberCall(path, init): a fetch to the signed-in member's own server.
//   pdsFor(did): the https origin of an account's server.
//   keypair: a P-256 keypair (with did() and sign()).
export async function readSharedWork({ groupDid, host, memberCall, pdsFor, keypair, fetcher = fetch, signHeaders }) {
  if (!validDid(groupDid)) throw new SharedWorkError('Failed', 'Not a group.');
  const space = workSpaceOf(groupDid);
  const sign = signHeaders || (await import('@atproto/space')).createSpaceSigHeaders;

  const delegation = await memberCall(`/xrpc/com.atproto.space.getDelegationToken?${new URLSearchParams({ space })}`, { method: 'GET' });
  const delegationData = await readJson(delegation);
  if (!delegation.ok || typeof delegationData.token !== 'string') {
    if ([401, 403].includes(delegation.status) || /scope/i.test(`${delegationData.error} ${delegationData.message}`)) {
      throw new SharedWorkError('NoPermission');
    }
    throw new SharedWorkError('Failed', `delegation ${delegation.status} ${delegationData.error || ''}`);
  }

  const issued = await fetcher(`${host}/xrpc/com.atproto.space.authorizeSpaceSync`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ space, credentialKey: keypair.did(), delegationToken: delegationData.token }),
  });
  const issuedData = await readJson(issued);
  if (!issued.ok || typeof issuedData.credential !== 'string') {
    if (['SpaceNotFound', 'NotAuthorized', 'Forbidden'].includes(issuedData.error)) throw new SharedWorkError('NotMember');
    throw new SharedWorkError('Failed', `credential ${issued.status} ${issuedData.error || ''}`);
  }
  const authorization = `Atproto-Space-Credential ${issuedData.credential}`;
  const signed = async (url, audience) => {
    const { headers } = await sign({ authorization, audience, keypair });
    const response = await fetcher(url, { headers });
    const data = await readJson(response);
    if (!response.ok) throw new SharedWorkError('Failed', `${new URL(url).pathname} ${response.status} ${data.error || ''}`);
    return data;
  };

  // The writer set: everyone whose writes the space keeps, without those removed.
  const writers = [];
  let cursor;
  do {
    const query = new URLSearchParams({ space, limit: '100' });
    if (cursor) query.set('cursor', cursor);
    const data = await signed(`${host}/xrpc/com.atproto.space.listWriters?${query}`, groupDid);
    for (const entry of data.repos || []) {
      if (entry?.$type === 'com.atproto.space.defs#repoWrite' && validDid(entry.repo) && !writers.includes(entry.repo)) writers.push(entry.repo);
    }
    cursor = data.cursor;
  } while (cursor && writers.length < MAX_WRITERS);

  const items = [];
  await Promise.all(writers.map(async (repo) => {
    const origin = repo === groupDid ? host : await pdsFor(repo);
    for (const collection of SHARED_COLLECTIONS) {
      let next;
      do {
        const query = new URLSearchParams({ space, repo, collection, limit: '100' });
        if (next) query.set('cursor', next);
        const data = await signed(`${origin}/xrpc/com.atproto.space.listRecords?${query}`, repo);
        for (const record of data.records || []) {
          // Space records come as a collection and key, with no address.
          const rkey = record?.rkey;
          if (record?.value?.$type !== collection || typeof rkey !== 'string' || !/^[A-Za-z0-9._:~-]{1,512}$/.test(rkey)) continue;
          items.push({ repo, collection, rkey, uri: `${space}/${repo}/${collection}/${rkey}`, cid: record.cid, value: record.value });
        }
        next = data.cursor;
      } while (next && items.length < MAX_RECORDS);
    }
  }));
  return { space, writers, items: items.slice(0, MAX_RECORDS) };
}

// Writing shared work: each member writes their own records, in their own
// account, inside the group's space (com.atproto.space.createRecord and
// friends at their own server). Records are checked against ItF's lexicons
// first, since nothing on the way checks them.
let sharedLexicons;
function lexicons() {
  if (!sharedLexicons) {
    sharedLexicons = new Lexicons();
    for (const doc of [contributionLexicon, needLexicon, defsLexicon, strongRefLexicon]) sharedLexicons.add(doc);
  }
  return sharedLexicons;
}

export async function checkSharedRecord(collection, record) {
  if (!SHARED_COLLECTIONS.includes(collection) || record?.$type !== collection) throw new SharedWorkError('Failed', 'Not a shared record.');
  const text = collection === 'org.itfti.need' ? record.summary : record.role;
  if (typeof text !== 'string' || !text.trim()) throw new SharedWorkError('Invalid', 'Empty.');
  try {
    lexicons().assertValidRecord(collection, record);
  } catch (error) {
    throw new SharedWorkError('Invalid', error.message);
  }
  return record;
}

const NEED_DAYS = 91;
export function defaultUntil(now = new Date()) {
  const until = new Date(now.getTime() + NEED_DAYS * 86400000);
  return until.toISOString().slice(0, 10);
}

export function contributionRecord({ role, kind, status }, now = new Date()) {
  return { $type: 'org.itfti.contribution', role: String(role || '').trim(), kind, status, createdAt: now.toISOString() };
}

export function needRecord({ summary, until }, now = new Date()) {
  // "Until" is a day: the need shows through the end of it, UTC.
  const day = /^\d{4}-\d{2}-\d{2}$/.test(until || '') ? until : defaultUntil(now);
  return { $type: 'org.itfti.need', summary: String(summary || '').trim(), status: 'open', validUntil: `${day}T23:59:59.000Z`, createdAt: now.toISOString() };
}

// Whether a need has passed its "Until". Lexicon: stop showing after this.
export function expired(value, now = Date.now()) {
  const until = Date.parse(value?.validUntil);
  return Number.isFinite(until) && until < now;
}

async function spaceWrite(memberCall, method, body) {
  const response = await memberCall(`/xrpc/com.atproto.space.${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await readJson(response);
  if (!response.ok) {
    if ([401, 403].includes(response.status) || /scope/i.test(`${data.error} ${data.message}`)) throw new SharedWorkError('NoPermission');
    throw new SharedWorkError('Failed', `${method} ${response.status} ${data.error || ''}`);
  }
  return data;
}

export async function createSharedItem({ groupDid, did, memberCall, collection, record }) {
  await checkSharedRecord(collection, record);
  const space = workSpaceOf(groupDid);
  const data = await spaceWrite(memberCall, 'createRecord', { space, repo: did, collection, record });
  const rkey = typeof data.uri === 'string' ? data.uri.split('/').pop() : '';
  if (!rkey) throw new SharedWorkError('Failed', 'No record address came back.');
  return { repo: did, collection, rkey, uri: `${space}/${did}/${collection}/${rkey}`, cid: data.cid, value: record };
}

export async function updateSharedItem({ groupDid, did, memberCall, item, record }) {
  await checkSharedRecord(item.collection, record);
  if (item.repo !== did) throw new SharedWorkError('Failed', 'Only your own items.');
  const data = await spaceWrite(memberCall, 'putRecord', { space: workSpaceOf(groupDid), repo: did, collection: item.collection, rkey: item.rkey, record });
  return { ...item, cid: data.cid, value: record };
}

export async function deleteSharedItem({ groupDid, did, memberCall, item }) {
  if (item.repo !== did) throw new SharedWorkError('Failed', 'Only your own items.');
  await spaceWrite(memberCall, 'deleteRecord', { space: workSpaceOf(groupDid), repo: did, collection: item.collection, rkey: item.rkey });
}
