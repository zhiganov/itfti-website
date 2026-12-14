import { readFile } from 'node:fs/promises';
import { createApi } from '../../src/api.js';
import { createShareHandler } from '../lib/share-metadata.js';
import { createPublicFetcher } from '../lib/public-fetch.js';
import { appCardPath } from '../../share-cards/app-card.mjs';

const dist = new URL('../../dist/', import.meta.url);
let app;
function loadApp() {
  app ??= Promise.all([
    readFile(new URL('index.html', dist), 'utf8'),
    readFile(new URL('client-metadata.json', dist), 'utf8'),
  ]).then(([html, client]) => ({ html, origin: JSON.parse(client).client_uri }));
  return app;
}

let fallbackImage;
let renderer;

export default createShareHandler({
  loadApp,
  createClient: (signal) => createApi(createPublicFetcher(signal), { reuseDidDocuments: true }),
  loadFallbackImage: () => (fallbackImage ??= readFile(new URL(appCardPath.slice(1), dist))),
  async renderCard(card) {
    renderer ??= Promise.all([
      import('../../share-cards/render.mjs'),
      readFile(new URL('itfti-seal.svg', dist)),
    ]).then(([{ createCardRenderer }, seal]) => createCardRenderer(seal));
    return (await renderer).render(card);
  },
});
