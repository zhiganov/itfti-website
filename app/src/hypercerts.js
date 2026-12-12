import { el, link } from './dom.js';
import { boundedFetch } from './transport.js';
import { atRecord, httpsUrl, recordWebUrl, validDid } from './profile.js';
import { handleOf, NO_HANDLE } from './account-names.js';
import { longDate } from './evidence.js';
import { suppressedDids } from './moderation.js';

// What people using Hypercerts apps have said about a project page (#140):
// evaluations, attachments and acknowledgements whose subject is the page,
// read from Hypercerts' public API. It's an optional source: if it fails or
// says nothing, the page shows no section. Each item says who published it
// and links to the original record. ItFtI doesn't rank, score or endorse them.

export const HYPERCERTS_API = 'https://api.hypercerts.dev/xrpc';
const EVALUATION = 'org.hypercerts.context.evaluation';
const ATTACHMENT = 'org.hypercerts.context.attachment';
const ACKNOWLEDGEMENT = 'org.hypercerts.context.acknowledgement';
const LISTS = [
  ['listEvaluations', 'evaluations', EVALUATION],
  ['listAttachments', 'attachments', ATTACHMENT],
  ['listAcknowledgements', 'acknowledgements', ACKNOWLEDGEMENT],
];
// Attachments that are evidence or account for the work; comments aren't.
const ATTACHMENT_KINDS = new Set(['evidence', 'report', 'update', 'audit', 'testimonial', 'methodology']);

const text = (value, max) => {
  if (typeof value !== 'string') return '';
  const line = value.trim();
  if (line.length <= max) return line;
  const cut = line.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
};
const dateOf = (value) => (typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : '');
const pointsAt = (ref, uri) => typeof ref?.uri === 'string' && ref.uri === uri;

// One item from the API, checked against the pinned 2.x record shapes, or
// null if it doesn't fit or doesn't point at this page.
export function readItem(collection, item, subjectUri) {
  const ref = atRecord(item?.uri);
  const record = item?.record;
  if (!ref || ref.collection !== collection || !record || record.$type !== collection) return null;
  if (suppressedDids.has(ref.did)) return null;
  const date = dateOf(record.createdAt);
  if (collection === EVALUATION) {
    const summary = text(record.summary, 500);
    const evaluators = (Array.isArray(record.evaluators) ? record.evaluators : [])
      .map((entry) => (typeof entry === 'string' ? entry : entry?.did)).filter(validDid);
    if (!pointsAt(record.subject, subjectUri) || !summary || !evaluators.length) return null;
    return { kind: 'review', uri: item.uri, publisher: ref.did, people: [...new Set(evaluators)].slice(0, 5), date, summary };
  }
  if (collection === ATTACHMENT) {
    const title = text(record.title, 160);
    const subjects = Array.isArray(record.subjects) ? record.subjects : [];
    if (!subjects.some((subject) => pointsAt(subject, subjectUri)) || !title) return null;
    if (record.contentType && !ATTACHMENT_KINDS.has(record.contentType)) return null;
    const href = (Array.isArray(record.content) ? record.content : [])
      .map((entry) => { try { return httpsUrl(entry?.uri); } catch { return ''; } }).find(Boolean) || '';
    return { kind: 'evidence', uri: item.uri, publisher: ref.did, people: [ref.did], date, title, href };
  }
  if (collection === ACKNOWLEDGEMENT) {
    // Only a confirmation shows; a declined acknowledgement says nothing here.
    if (!pointsAt(record.subject, subjectUri) || record.acknowledged !== true) return null;
    return { kind: 'confirmed', uri: item.uri, publisher: ref.did, people: [ref.did], date };
  }
  return null;
}

// Everything the API holds about one page, newest first. Throws only when
// every list failed, so one slow list doesn't hide the others.
export async function hypercertsAbout(subjectUri, fetcher = boundedFetch) {
  const results = await Promise.allSettled(LISTS.map(async ([method, key, collection]) => {
    const query = new URLSearchParams({ subjects: subjectUri, limit: '20' });
    const response = await fetcher(`${HYPERCERTS_API}/org.hypercerts.context.${method}?${query}`, { cache: 'no-store', credentials: 'omit' });
    const data = await response.json();
    if (!response.ok || !Array.isArray(data?.[key])) throw new Error('Hypercerts is unavailable.');
    return data[key].map((item) => readItem(collection, item, subjectUri)).filter(Boolean);
  }));
  if (results.every(({ status }) => status === 'rejected')) throw new Error('Hypercerts is unavailable.');
  const seen = new Set();
  return results.flatMap(({ value = [] }) => value)
    .filter(({ uri }) => !seen.has(uri) && seen.add(uri))
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}

const dated = (date) => date && [' · ', el('time', { datetime: date }, longDate(date))];

function itemView(item, names) {
  const who = (did) => names.get(did) || NO_HANDLE;
  const people = item.people.map(who).join(', ');
  const source = el('p', { className: 'hint' }, `Published by ${who(item.publisher)} via `,
    link(recordWebUrl(item.uri), 'Hypercerts'));
  if (item.kind === 'review') {
    return el('li', {}, el('p', {}, `Review by ${people}`, dated(item.date)),
      el('q', { className: 'record-preview-detail' }, item.summary), source);
  }
  if (item.kind === 'evidence') {
    return el('li', {}, el('p', {}, `Evidence added by ${people}`, dated(item.date), ': ',
      item.href ? link(item.href, item.title) : item.title), source);
  }
  return el('li', {}, el('p', {}, `Confirmed by ${people}`, dated(item.date)), source);
}

// Fills slot with the section, or leaves it empty when there's nothing to
// show or the API can't be read. The rest of the page never waits on it.
export async function showHypercerts(slot, api, subjectUri, fetcher = boundedFetch) {
  let items;
  try { items = await hypercertsAbout(subjectUri, fetcher); } catch { return 0; }
  if (!items.length || !slot.isConnected) return 0;
  const dids = [...new Set(items.flatMap((item) => [item.publisher, ...item.people]))];
  const names = new Map(await Promise.all(dids.map(async (did) => {
    // A DID is never shown in place of an account.
    const identity = await api.readIdentity(did).catch(() => null);
    return [did, handleOf(identity) || identity?.displayName?.trim() || NO_HANDLE];
  })));
  if (!slot.isConnected) return 0;
  slot.replaceChildren(el('section', { className: 'work-section hypercerts-section' },
    el('h2', {}, 'What others say about this project'),
    el('ul', { className: 'plain-links hypercerts-list' }, items.map((item) => itemView(item, names)))));
  return items.length;
}
