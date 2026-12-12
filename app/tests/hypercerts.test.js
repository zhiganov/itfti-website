import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hypercertsAbout, readItem } from '../src/hypercerts.js';

const page = `at://did:plc:${'p'.repeat(24)}/org.itfti.project/3mwcj3b6uak2f`;
const funder = `did:plc:${'f'.repeat(24)}`;
const reviewer = `did:plc:${'r'.repeat(24)}`;
const at = (did, collection, key) => `at://${did}/${collection}/${key}`;
const evaluation = (extra = {}) => ({
  uri: at(funder, 'org.hypercerts.context.evaluation', '3leval'), cid: 'bafy',
  record: { $type: 'org.hypercerts.context.evaluation', subject: { uri: page, cid: 'bafy' }, evaluators: [{ did: reviewer }],
    summary: 'The drop-ins reached the people they set out to reach.', createdAt: '2026-05-01T09:00:00Z', ...extra },
});
const attachment = (extra = {}) => ({
  uri: at(funder, 'org.hypercerts.context.attachment', '3latt'), cid: 'bafy',
  record: { $type: 'org.hypercerts.context.attachment', subjects: [{ uri: page, cid: 'bafy' }], contentType: 'evidence',
    title: 'Site visit notes', content: [{ $type: 'org.hypercerts.defs#uri', uri: 'https://example.org/visit' }], createdAt: '2026-06-01T09:00:00Z', ...extra },
});
const acknowledgement = (extra = {}) => ({
  uri: at(funder, 'org.hypercerts.context.acknowledgement', '3lack'), cid: 'bafy',
  record: { $type: 'org.hypercerts.context.acknowledgement', subject: { uri: page, cid: 'bafy' }, acknowledged: true, createdAt: '2026-04-01T09:00:00Z', ...extra },
});

test('items are read only when they fit the record shape and point at this page', () => {
  assert.deepEqual(readItem('org.hypercerts.context.evaluation', evaluation(), page), {
    kind: 'review', uri: evaluation().uri, publisher: funder, people: [reviewer], date: '2026-05-01T09:00:00Z',
    summary: 'The drop-ins reached the people they set out to reach.',
  });
  assert.equal(readItem('org.hypercerts.context.attachment', attachment(), page).href, 'https://example.org/visit');
  assert.equal(readItem('org.hypercerts.context.acknowledgement', acknowledgement(), page).kind, 'confirmed');
  // Another page, a missing summary, a comment, a declined acknowledgement, a wrong type.
  assert.equal(readItem('org.hypercerts.context.evaluation', evaluation({ subject: { uri: `${page}x` } }), page), null);
  assert.equal(readItem('org.hypercerts.context.evaluation', evaluation({ summary: '' }), page), null);
  assert.equal(readItem('org.hypercerts.context.attachment', attachment({ contentType: 'comment' }), page), null);
  assert.equal(readItem('org.hypercerts.context.acknowledgement', acknowledgement({ acknowledged: false }), page), null);
  assert.equal(readItem('org.hypercerts.context.attachment', evaluation(), page), null);
  assert.equal(readItem('org.hypercerts.context.attachment', attachment({ content: [{ uri: 'javascript:alert(1)' }] }), page).href, '');
  // Each attachment is named by its kind; one with no kind gets no label.
  assert.equal(readItem('org.hypercerts.context.attachment', attachment(), page).label, 'Evidence');
  assert.equal(readItem('org.hypercerts.context.attachment', attachment({ contentType: 'testimonial' }), page).label, 'Testimonial');
  assert.equal(readItem('org.hypercerts.context.attachment', attachment({ contentType: undefined }), page).label, '');
  // The page holder's own records aren't what others say.
  const holder = page.split('/')[2];
  assert.equal(readItem('org.hypercerts.context.acknowledgement', { ...acknowledgement(), uri: at(holder, 'org.hypercerts.context.acknowledgement', '3lown') }, page), null);
});

test('the page asks each list by subject, newest first, and one failed list hides nothing else', async () => {
  const asked = [];
  const fetcher = async (url) => {
    asked.push(new URL(url));
    const method = new URL(url).pathname.split('.').pop();
    if (method === 'listAcknowledgements') return { ok: false, json: async () => ({}) };
    const key = method === 'listEvaluations' ? 'evaluations' : 'attachments';
    return { ok: true, json: async () => ({ [key]: key === 'evaluations' ? [evaluation()] : [attachment(), attachment()] }) };
  };
  const items = await hypercertsAbout(page, fetcher);
  assert.deepEqual(items.map(({ kind }) => kind), ['attachment', 'review']);
  assert.ok(asked.every((url) => url.origin === 'https://api.hypercerts.dev' && url.searchParams.get('subjects') === page));
  await assert.rejects(hypercertsAbout(page, async () => { throw new Error('offline'); }));
});
