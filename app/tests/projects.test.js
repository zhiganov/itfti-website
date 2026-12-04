import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import mapleDesk from './fixtures/maple-desk.json' with { type: 'json' };
import { InvalidProjectRecord, PROJECT, THEORY, validateProjectRecord } from '../src/projects.js';
import { tocToMermaid, tocToText } from '../src/toc-mermaid.mjs';

test('the copied generator reproduces the pinned Maple Desk diagram', async () => {
  const expected = await readFile(new URL('./fixtures/maple-desk.mmd', import.meta.url), 'utf8');
  assert.equal(tocToMermaid(mapleDesk.theory), expected);
  assert.match(tocToText(mapleDesk.theory), /Supported\. How: people bring forms and get help on the spot\./);
});

test('project records use the copied lexicons and graphs must connect existing nodes', () => {
  assert.deepEqual(validateProjectRecord(PROJECT, mapleDesk.project), mapleDesk.project);
  assert.deepEqual(validateProjectRecord(THEORY, mapleDesk.theory), mapleDesk.theory);
  assert.throws(() => validateProjectRecord(PROJECT, { ...mapleDesk.project, reports: [{}] }), InvalidProjectRecord);
  const incomplete = { ...mapleDesk.theory, nodes: mapleDesk.theory.nodes.slice(0, 1) };
  assert.throws(() => validateProjectRecord(THEORY, incomplete), InvalidProjectRecord);
});
