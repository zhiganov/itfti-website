import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { clientMetadata, DEFAULT_ORIGIN } from './src/config.js';
import { readFileSync } from 'node:fs';
import { appCard, appCardPath } from './share-cards/app-card.mjs';
import { createCardRenderer } from './share-cards/render.mjs';

const origin = process.env.ITF_APP_ORIGIN ||
  (process.env.CONTEXT === 'deploy-preview' && process.env.DEPLOY_PRIME_URL) ||
  DEFAULT_ORIGIN;
const metadata = JSON.stringify(clientMetadata(origin), null, 2);
const schema = readFileSync(new URL('./lexicons/org.itfti.profile.json', import.meta.url));
const seal = readFileSync(new URL('../public/itfti-seal.svg', import.meta.url));
let fallbackImage;
function loadFallbackImage() {
  fallbackImage ??= createCardRenderer(seal).then((renderer) => renderer.render(appCard));
  return fallbackImage;
}
const assets = {
  '/client-metadata.json': { source: metadata, type: 'application/json' },
  '/lexicons/org.itfti.profile.json': { source: schema, type: 'application/json' },
  '/itfti-seal.svg': { source: seal, type: 'image/svg+xml' },
  '/licenses/itfti-profile-app.txt': {
    source: readFileSync(new URL('./LICENSE', import.meta.url)), type: 'text/plain',
  },
  '/licenses/zilla-slab.txt': {
    source: readFileSync(new URL('./node_modules/@fontsource/zilla-slab/LICENSE', import.meta.url)), type: 'text/plain',
  },
  '/licenses/libre-franklin.txt': {
    source: readFileSync(new URL('./node_modules/@fontsource/libre-franklin/LICENSE', import.meta.url)), type: 'text/plain',
  },
};

export default defineConfig({
  define: { 'import.meta.env.VITE_APP_ORIGIN': JSON.stringify(origin) },
  server: { port: 4175, strictPort: true },
  preview: { port: 4175, strictPort: true },
  plugins: [tailwindcss(), {
    name: 'itfti-public-metadata',
    transformIndexHtml(html) {
      return html.replace(`${DEFAULT_ORIGIN}${appCardPath}`, `${origin}${appCardPath}`);
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        // Let Vite transform JSON module imports; only serve the plain public URL.
        if (req.url?.includes('?')) return next();
        if (req.url === appCardPath) {
          loadFallbackImage().then((png) => {
            res.setHeader('Content-Type', 'image/png');
            res.end(png);
          }, next);
          return;
        }
        const asset = assets[req.url?.split('?')[0]];
        if (!asset) return next();
        res.setHeader('Content-Type', asset.type);
        res.end(asset.source);
      });
    },
    async generateBundle() {
      for (const [path, asset] of Object.entries(assets)) {
        this.emitFile({ type: 'asset', fileName: path.slice(1), source: asset.source });
      }
      this.emitFile({ type: 'asset', fileName: appCardPath.slice(1), source: await loadFallbackImage() });
    },
  }],
  build: { sourcemap: false },
});
