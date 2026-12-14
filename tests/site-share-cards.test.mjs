import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createCardRenderer } from '../app/share-cards/render.mjs';
import { siteCardFor, siteCards } from '../src/data/site-share-cards.mjs';

const dist = new URL('../dist/', import.meta.url);
const imageOrigin = process.env.CONTEXT === 'deploy-preview' && process.env.DEPLOY_PRIME_URL || 'https://itfti.org';
const renderer = await createCardRenderer(await readFile(new URL('../public/itfti-seal.svg', import.meta.url)));

for (const path of Object.keys(siteCards)) {
  test(`${path} serves a page-specific 1200 × 630 PNG and matching tags`, async () => {
    const card = siteCardFor(path);
    const image = `share-cards/${card.slug}.png`;
    const file = path === '/' ? 'index.html' : `${path.slice(1)}.html`;
    const html = await readFile(new URL(file, dist), 'utf8');
    assert.ok(html.includes(`<meta property="og:image" content="${imageOrigin}/${image}"`));
    assert.ok(html.includes(`<meta property="og:image:alt" content="${card.title} — `));
    assert.match(html, /property="og:image:width" content="1200"/);
    assert.match(html, /property="og:image:height" content="630"/);
    assert.match(html, /name="twitter:card" content="summary_large_image"/);
    const png = await readFile(new URL(image, dist));
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);

    const longText = 'Work out where your skills are useful and show what difference your work makes. '.repeat(12);
    const layout = renderer.measure({ ...card, title: longText, summary: longText });
    assert.equal(layout.titleLines.length, 3);
    assert.ok(layout.titleLines.at(-1).endsWith('…'));
    assert.equal(layout.summaryLines.length, 2);
    assert.ok(layout.summaryLines.at(-1).endsWith('…'));
  });
}
