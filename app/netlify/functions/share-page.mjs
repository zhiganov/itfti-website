import { readFile } from 'node:fs/promises';
import { createApi } from '../../src/api.js';
import { createShareHandler } from '../lib/share-metadata.js';
import { createPublicFetcher } from '../lib/public-fetch.js';

const dist = new URL('../../dist/', import.meta.url);
let app;
function loadApp() {
  app ??= Promise.all([
    readFile(new URL('index.html', dist), 'utf8'),
    readFile(new URL('client-metadata.json', dist), 'utf8'),
  ]).then(([html, client]) => ({ html, origin: JSON.parse(client).client_uri }));
  return app;
}

export default createShareHandler({
  loadApp,
  createClient: (signal) => createApi(createPublicFetcher(signal), { reuseDidDocuments: true }),
});
