import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

// Reproduce the deploy function's lack of useful system fallback fonts.
process.env.DISABLE_SYSTEM_FONTS_LOAD = '1';
const { createCardRenderer } = await import('../share-cards/render.mjs');
const seal = await readFile(new URL('../../public/itfti-seal.svg', import.meta.url));
const renderer = await createCardRenderer(seal);
const profile = { kind: 'profile', byline: 'Impact profile · @example.org', site: 'app.itfti.org' };

test('bundled faces draw distinct emoji and Cyrillic glyphs without system fonts', async () => {
  const accordion = { ...profile, title: 'Артём 🪗' };
  const drum = { ...profile, title: 'Артём 🪘' };
  const differentName = { ...profile, title: 'Олегъ 🪗' };
  assert.deepEqual(renderer.measure(accordion).titleLines, ['Артём 🪗']);
  const [first, second, third] = await Promise.all([accordion, drum, differentName].map(renderer.render));
  assert.notDeepEqual(first, second, 'The two emoji must not collapse to the same missing glyph.');
  assert.notDeepEqual(first, third, 'Different Cyrillic names must not collapse to the same missing glyphs.');
});

test('Greek, Chinese, Japanese and Korean stay readable in share-card text', async () => {
  const original = { ...profile, title: 'Ελένη', summary: '中文 日本語 こんにちは 한글' };
  const different = { ...original, summary: '文章 日本語 ありがとう 한국' };
  const measured = renderer.measure(original);
  assert.deepEqual(measured.titleLines, [original.title]);
  assert.deepEqual(measured.summaryLines, [original.summary]);
  assert.notDeepEqual(await renderer.render(original), await renderer.render(different));
});

test('unsupported characters are skipped and a fully unsupported name uses a plain label', () => {
  assert.deepEqual(renderer.measure({ ...profile, title: 'Alex \uE000 Example' }).titleLines, ['Alex Example']);
  assert.deepEqual(renderer.measure({ ...profile, title: '\uE000' }).titleLines, ['Unnamed account']);
  assert.deepEqual(renderer.measure({ ...profile, summary: 'First line.\nSecond line.' }).summaryLines,
    ['First line. Second line.']);
});
