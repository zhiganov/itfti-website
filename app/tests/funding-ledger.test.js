import assert from 'node:assert/strict';
import test from 'node:test';
import { createApi, FUNDING_DOWNLOADS } from '../src/api.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

test('who funds what asks the index with its filters and keeps only sound filter values', async () => {
  const urls = [];
  const api = createApi(async (url) => {
    urls.push(new URL(url));
    return json({ entries: [{ uri: 'at://x' }], total: 1, cursor: null, filters: {
      funders: [{ host: 'riverside-trust.example', name: ' Riverside Trust ' }, { host: 'Bad Host!', name: 'x' }, { host: 'hillside.example', name: '' }],
      years: [2025, 'soon', 1800], kinds: ['grant', 'Not A Kind'],
    } });
  });
  const page = await api.fundingLedger({ funder: 'riverside-trust.example', year: '2025', kind: 'grant', cursor: 'abc' });
  assert.equal(urls[0].origin + urls[0].pathname, 'https://mcp.itfti.org/api/funding');
  assert.deepEqual(Object.fromEntries(urls[0].searchParams), { limit: '20', funder: 'riverside-trust.example', year: '2025', kind: 'grant', cursor: 'abc' });
  assert.deepEqual(page.filters, {
    funders: [{ host: 'riverside-trust.example', name: 'Riverside Trust' }, { host: 'hillside.example', name: 'hillside.example' }],
    years: [2025], kinds: ['grant'],
  });
  assert.equal(page.entries.length, 1);
});

test('who funds what refuses a malformed or failed answer', async () => {
  await assert.rejects(createApi(async () => json({ error: 'x' }, 503)).fundingLedger(), /unavailable/);
  await assert.rejects(createApi(async () => json({ entries: 'no', cursor: null })).fundingLedger(), /unavailable/);
  await assert.rejects(createApi(async () => json({ entries: [], cursor: 7 })).fundingLedger(), /unavailable/);
});

test('the downloads point at the index', () => {
  assert.equal(FUNDING_DOWNLOADS.csv, 'https://mcp.itfti.org/api/funding/download.csv');
  assert.equal(FUNDING_DOWNLOADS.json, 'https://mcp.itfti.org/api/funding/download.json');
});
