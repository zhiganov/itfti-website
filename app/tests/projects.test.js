import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import mapleDesk from './fixtures/maple-desk.json' with { type: 'json' };
import { InvalidProjectRecord, PROJECT, THEORY, validateProjectRecord } from '../src/projects.js';
import { tocLinks, tocToMermaid, tocToText } from '../src/toc-mermaid.mjs';

test('the copied generator reproduces the pinned Maple Desk diagram', async () => {
  const expected = await readFile(new URL('./fixtures/maple-desk.mmd', import.meta.url), 'utf8');
  assert.equal(tocToMermaid(mapleDesk.theory), expected);
  assert.match(tocToText(mapleDesk.theory), /Supported\. How: people bring forms and get help on the spot\./);
});

test('each node note goes with the first link that mentions its node', () => {
  const links = tocLinks(mapleDesk.theory);
  assert.deepEqual(links[0].notes, [{ label: 'Weekly drop-in workshops', note: 'Residents can bring council forms to a workshop.' }]);
  assert.ok(links.slice(1).every(({ notes }) => notes.length === 0));
});

test('project records use the copied lexicons and graphs must connect existing nodes', () => {
  assert.deepEqual(validateProjectRecord(PROJECT, mapleDesk.project), mapleDesk.project);
  assert.deepEqual(validateProjectRecord(THEORY, mapleDesk.theory), mapleDesk.theory);
  assert.throws(() => validateProjectRecord(PROJECT, { ...mapleDesk.project, reports: [{}] }), InvalidProjectRecord);
  const incomplete = { ...mapleDesk.theory, nodes: mapleDesk.theory.nodes.slice(0, 1) };
  assert.throws(() => validateProjectRecord(THEORY, incomplete), InvalidProjectRecord);
});

test('a handover counts only when the offer, the new page and the move agree', async () => {
  const { handoverAgrees, validateProjectRecord, PROJECT } = await import('../src/projects.js');
  const oldUri = 'at://did:plc:fictionalneighbours00000000/org.itfti.project/3mwcj3b6uak2f';
  const newUri = 'at://did:plc:fictionalaldertools000000/org.itfti.project/3mwcj3b6uak3a';
  const offeredOld = { offeredTo: 'did:plc:fictionalaldertools000000' };
  const newPage = { movedFrom: oldUri };
  assert.equal(handoverAgrees(oldUri, offeredOld, newUri, newPage, { confirmed: false }), true);
  assert.equal(handoverAgrees(oldUri, offeredOld, newUri, newPage), false);
  assert.equal(handoverAgrees(oldUri, { movedTo: newUri }, newUri, newPage), true);
  assert.equal(handoverAgrees(oldUri, { offeredTo: 'did:plc:someoneelse0000000000000' }, newUri, newPage, { confirmed: false }), false);
  assert.equal(handoverAgrees(oldUri, offeredOld, newUri, { movedFrom: newUri }, { confirmed: false }), false);
  assert.equal(handoverAgrees(oldUri, { ...offeredOld, movedTo: newUri }, newUri, newPage, { confirmed: false }), false);
  const base = { $type: PROJECT, name: 'Alder Tool Library', createdAt: '2026-12-05T10:00:00Z' };
  assert.throws(() => validateProjectRecord(PROJECT, { ...base, movedFrom: oldUri, unclaimed: true }), /belongs to the project/);
  assert.throws(() => validateProjectRecord(PROJECT, { ...base, movedFrom: newUri.replace('org.itfti.project', 'org.itfti.funding') }), /started from is invalid/);
  assert.equal(validateProjectRecord(PROJECT, { ...base, movedFrom: oldUri }).movedFrom, oldUri);
});
