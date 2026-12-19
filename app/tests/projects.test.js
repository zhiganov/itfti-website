import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import mapleDesk from './fixtures/maple-desk.json' with { type: 'json' };
import { allowsNewTheory, allowsTheoryView, InvalidProjectRecord, PROJECT, THEORY, theoriesForPage, validateProjectRecord } from '../src/projects.js';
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
  assert.equal(validateProjectRecord(PROJECT, { ...base, movedFrom: oldUri, unclaimed: true }).unclaimed, true);
  assert.throws(() => validateProjectRecord(PROJECT, { ...base, movedFrom: newUri.replace('org.itfti.project', 'org.itfti.funding') }), /started from is invalid/);
  assert.equal(validateProjectRecord(PROJECT, { ...base, movedFrom: oldUri }).movedFrom, oldUri);
});

test('a contribution record names a public project page by address and says what was done', async () => {
  const { CONTRIBUTION, validateProjectRecord: check } = await import('../src/projects.js');
  const part = {
    $type: CONTRIBUTION, project: { name: 'Maple Desk', uri: 'at://did:web:maple-desk.example/org.itfti.project/3mwcj3b6uak2f' },
    role: 'One editing pass', kind: 'docs', status: 'done', createdAt: '2026-12-12T10:00:00.000Z',
  };
  assert.equal(check(CONTRIBUTION, part), part);
  assert.throws(() => check(CONTRIBUTION, { ...part, role: '   ' }), /Say what you did/);
  assert.throws(() => check(CONTRIBUTION, { ...part, project: { name: 'X', uri: 'at://did:web:x.example/org.itfti.funding/3mwcj3b6uak2f' } }), /project address is invalid/);
  assert.throws(() => check(CONTRIBUTION, { ...part, periodStart: '2026-05-01T00:00:00.000Z', periodEnd: '2026-01-01T00:00:00.000Z' }), /Until must be after From/);
  assert.throws(() => check(CONTRIBUTION, { ...part, links: ['http://example.org'] }), /Link/);
  // A part in a group space can leave the project out.
  const { project, ...inSpace } = part;
  assert.equal(check(CONTRIBUTION, inSpace), inSpace);
});

test('a theory can say its focus: impact (the default) or flywheel, and an unknown value still validates (ttW#210)', () => {
  for (const focus of ['impact', 'flywheel', 'some-later-kind']) {
    const record = { ...mapleDesk.theory, focus };
    assert.deepEqual(validateProjectRecord(THEORY, record), record);
  }
  assert.throws(() => validateProjectRecord(THEORY, { ...mapleDesk.theory, focus: 'x'.repeat(33) }), InvalidProjectRecord);
  assert.throws(() => validateProjectRecord(THEORY, { ...mapleDesk.theory, focus: 3 }), InvalidProjectRecord);
});

// A guild's theory of change points at its guild record (#178).
test('a guild theory points at the guild record at key self and is always the guild’s own', () => {
  const guildRef = { uri: 'at://did:web:lantern-guild.example/org.itfti.group/self', cid: mapleDesk.theory.project.cid };
  const theory = { ...mapleDesk.theory, project: guildRef };
  assert.equal(validateProjectRecord(THEORY, theory), theory);
  assert.equal(validateProjectRecord(THEORY, { ...theory, focus: 'flywheel' }).focus, 'flywheel');
  assert.throws(() => validateProjectRecord(THEORY, { ...theory, view: 'inferred' }),
    (error) => error instanceof InvalidProjectRecord && /guild’s own theory of change/.test(error.message));
  assert.throws(() => validateProjectRecord(THEORY, { ...theory, project: { ...guildRef, uri: guildRef.uri.replace(/self$/, '3mwcj3b6uak2f') } }),
    /The guild address is invalid/);
  // A guild record has no unclaimed flag, so only a stated theory shows or may be added.
  const group = { $type: 'org.itfti.group', kind: 'guild', name: 'Lantern Guild', createdAt: '2026-11-02T10:00:00Z' };
  assert.equal(allowsTheoryView('stated', group), true);
  assert.equal(allowsTheoryView('inferred', group), false);
  assert.equal(allowsNewTheory('stated', group), true);
  assert.equal(allowsNewTheory('inferred', group), false);
  const entries = [{ key: 'a', record: theory }, { key: 'b', record: mapleDesk.theory }];
  assert.deepEqual(theoriesForPage(entries, guildRef.uri).map(({ key }) => key), ['a']);
  // A project's theory is unaffected.
  assert.equal(validateProjectRecord(THEORY, mapleDesk.theory), mapleDesk.theory);
});
