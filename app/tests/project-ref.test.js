import { test } from 'node:test';
import assert from 'node:assert/strict';
import { liveProjectName, projectNames } from '../src/project-ref.js';

// A projectRef keeps a saved copy of the project's name; views show the live
// page's name and fall back to the copy (itfti-website#162).
const uri = 'at://did:plc:abc/org.itfti.project/3mwcj3b6uak2k';
const ref = { name: 'OFL evals and rubrics', uri };

test('the live page name wins over the saved copy', () => {
  assert.equal(liveProjectName(ref, { name: 'Facilitation evals and rubrics' }), 'Facilitation evals and rubrics');
  assert.equal(liveProjectName(ref, { name: '  ' }), 'OFL evals and rubrics');
  assert.equal(liveProjectName(ref, null), 'OFL evals and rubrics');
  assert.equal(liveProjectName(null, null), '');
});

test('the resolver reads each page once and falls back when it is gone or unreadable', async () => {
  const reads = [];
  let page = { record: { name: 'Facilitation evals and rubrics' } };
  const api = { readProject: async (did, key) => { reads.push([did, key]); return page; } };
  const nameOf = projectNames(api);
  assert.equal(await nameOf(ref), 'Facilitation evals and rubrics');
  assert.equal(await nameOf({ ...ref, name: 'Another copy' }), 'Facilitation evals and rubrics');
  assert.deepEqual(reads, [['did:plc:abc', '3mwcj3b6uak2k']]);

  page = null; // deleted
  assert.equal(await projectNames(api)(ref), 'OFL evals and rubrics');
  const failing = { readProject: async () => { throw new Error('offline'); } };
  assert.equal(await projectNames(failing)(ref), 'OFL evals and rubrics');
});

test('a ref with no page link uses its saved name without reading', async () => {
  const api = { readProject: async () => assert.fail('no read expected') };
  assert.equal(await projectNames(api)({ name: 'Paper only' }), 'Paper only');
  assert.equal(await projectNames(api)({ name: 'Bad link', uri: 'https://example.org' }), 'Bad link');
});
