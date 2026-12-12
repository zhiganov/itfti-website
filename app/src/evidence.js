import { el, link } from './dom.js';
import { atRecord, httpsUrl, recordWebUrl, validDid } from './profile.js';

// Evidence can be a web page or a public ATProto record (#130). People paste
// what their browser shows, so a Bluesky post or Smoke Signal event link is
// saved as the record's at:// address. Other links stay web links.

export const EVIDENCE_HINT = 'Paste a web link or a Bluesky post link. ATProto addresses (at://…) work too.';
export const NOT_FOUND = 'We couldn’t find that record. Check the link and try again.';
export const NOT_LOADED = 'This record couldn’t be loaded. It may have been deleted.';

const POST = 'app.bsky.feed.post';
const EVENT = 'community.lexicon.calendar.event';
const PULL = 'sh.tangled.repo.pull';
const DOCUMENT = 'site.standard.document';
const PUBLICATION = 'site.standard.publication';

// The record a pasted web link names, or null if it names none we know.
// The account can be a handle; it is resolved to a DID before saving.
export function recordFromWebLink(value) {
  let url;
  try { url = new URL(value); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  const parts = url.pathname.split('/').filter(Boolean).map((part) => {
    try { return decodeURIComponent(part); } catch { return ''; }
  });
  const host = url.hostname.toLowerCase();
  if ((host === 'bsky.app' || host === 'www.bsky.app') && parts.length === 4 && parts[0] === 'profile' && parts[2] === 'post') {
    return { actor: parts[1], collection: POST, rkey: parts[3] };
  }
  if (host === 'smokesignal.events' && parts.length === 2 && validDid(parts[0])) {
    return { actor: parts[0], collection: EVENT, rkey: parts[1] };
  }
  return null;
}

// Turns what someone pasted into the value to save, and checks that a record
// address leads to a public record. Empty stays empty.
export async function toEvidence(input, api, label = 'Link') {
  const value = typeof input === 'string' ? input.trim() : '';
  if (!value) return '';
  let named = recordFromWebLink(value);
  if (!named && value.startsWith('at://')) {
    const match = /^at:\/\/([^/]+)\/([^/]+)\/([^/]+)$/.exec(value);
    if (!match) throw new Error(NOT_FOUND);
    named = { actor: match[1], collection: match[2], rkey: match[3] };
  }
  if (!named) return httpsUrl(value, label);
  let did;
  try { did = await api.resolveDid(named.actor); } catch { throw new Error(NOT_FOUND); }
  const uri = `at://${did}/${named.collection}/${named.rkey}`;
  if (!atRecord(uri)) throw new Error(NOT_FOUND);
  const found = await api.readRecordAt(did, named.collection, named.rkey).catch(() => null);
  if (!found) throw new Error(NOT_FOUND);
  return uri;
}

// A link to a piece of evidence. A record links to where it can be read, and
// is marked so previewRecords can say what it is once the page has loaded.
export function evidenceLink(value, text) {
  if (typeof value === 'string' && value.startsWith('at://')) {
    const href = recordWebUrl(value);
    if (!href) return el('span', {}, text);
    return el('span', { className: 'record-evidence', 'data-record': value }, link(href, text));
  }
  try { return link(httpsUrl(value), text); } catch { return el('span', {}, text); }
}

const day = (value) => {
  const time = Date.parse(value);
  return Number.isNaN(time) ? '' : new Date(time).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
};
const plain = (value, max = 140) => {
  if (typeof value !== 'string') return '';
  const line = value.trim().split('\n')[0].trim();
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
};
const joined = (...parts) => parts.filter(Boolean).join(' · ');

// What a record is, in a line, with where to read it. Never more than the
// record says: a merged pull request shows work was done, not its effect.
export async function describeRecord(uri, api) {
  const ref = atRecord(uri);
  if (!ref) return null;
  const found = await api.readRecordAt(ref.did, ref.collection, ref.rkey);
  if (!found) return null;
  const record = found.record || {};
  const identity = await api.readIdentity(ref.did).catch(() => null);
  const who = identity?.handle ? `@${identity.handle}` : (identity?.displayName || ref.did);
  if (ref.collection === POST) {
    return { line: joined(`Bluesky post by ${who}`, day(record.createdAt)), detail: plain(record.text), href: recordWebUrl(uri) };
  }
  if (ref.collection === PULL) {
    const repo = record.target?.repoDid || record.target?.repo;
    const href = validDid(repo) ? `https://tangled.org/${repo}/pulls` : recordWebUrl(uri);
    return { line: `Pull request on Tangled by ${who}${plain(record.title) ? `: ${plain(record.title)}` : ''}`, href };
  }
  if (ref.collection === DOCUMENT) {
    let site = typeof record.site === 'string' ? record.site : '';
    let publication = '';
    if (site.startsWith('at://')) {
      const pub = atRecord(site);
      const read = pub?.collection === PUBLICATION ? await api.readRecordAt(pub.did, pub.collection, pub.rkey).catch(() => null) : null;
      site = typeof read?.record?.url === 'string' ? read.record.url : '';
      publication = plain(read?.record?.name, 80);
    }
    let href = recordWebUrl(uri);
    try {
      const base = new URL(httpsUrl(site));
      href = typeof record.path === 'string' ? new URL(record.path, base).href : base.href;
      publication ||= base.hostname.replace(/^www\./, '');
    } catch { /* No readable site: the record viewer stands in. */ }
    if (!href.startsWith('https://')) href = recordWebUrl(uri);
    const title = plain(record.title, 120);
    return { line: joined(publication ? `Post on ${publication}${title ? `: ${title}` : ''}` : (title || `Post by ${who}`), day(record.publishedAt)), href };
  }
  if (ref.collection === EVENT) {
    const place = Array.isArray(record.locations) ? record.locations.map((entry) => plain(entry?.name, 80)).find(Boolean) : '';
    const online = typeof record.mode === 'string' && record.mode.endsWith('#virtual');
    return { line: joined(`Event: ${plain(record.name, 120) || 'untitled'}`, day(record.startsAt), place || (online ? 'Online' : '')), href: recordWebUrl(uri) };
  }
  return { line: '', href: recordWebUrl(uri) };
}

// Adds a preview under each record link inside root. A record that can't be
// read keeps its link and says so; the rest of the page doesn't wait on it.
export async function previewRecords(root, api) {
  const marked = [...root.querySelectorAll('[data-record]')].filter((node) => !node.dataset.previewed);
  await Promise.all(marked.map(async (node) => {
    node.dataset.previewed = 'true';
    let preview = null;
    try { preview = await describeRecord(node.dataset.record, api); } catch { preview = null; }
    if (!node.isConnected) return;
    if (!preview) {
      node.append(el('span', { className: 'record-preview hint' }, ` ${NOT_LOADED}`));
      return;
    }
    const anchor = node.querySelector('a');
    if (anchor && preview.href) anchor.href = preview.href;
    if (preview.line) node.append(el('span', { className: 'record-preview' }, ` ${preview.line}`));
    if (preview.detail) node.append(el('span', { className: 'record-preview-detail hint' }, ` ${preview.detail}`));
  }));
}
