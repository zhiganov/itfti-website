import { suppressedDids } from '../../src/moderation.js';
import { parseProfilePath, profilePath } from '../../src/profile.js';
import { rememberHandle } from '../../src/addresses.js';
import { accountName, handleOf, NO_HANDLE } from '../../src/account-names.js';
import { firstLine, guildName, guildPath, parseGuildPath } from '../../src/guilds.js';
import {
  allowsTheoryView, parseProjectPath, PROJECT, projectPageHolder, projectPath, THEORY, validateProjectRecord,
} from '../../src/projects.js';

const clip = (value, limit) => {
  const text = (value || '').replace(/\s+/g, ' ').trim();
  const characters = [...text];
  return characters.length <= limit ? text : `${characters.slice(0, limit - 1).join('').trimEnd()}…`;
};

// The canonical address uses the handle the identity read verified (#163).
function noteHandle(identity) {
  if (identity?.did) rememberHandle(identity.did, identity.handle);
  return identity;
}

async function profileMetadata(path, api, hidden) {
  const address = parseProfilePath(path);
  if (!address) return null;
  // A handle address is resolved first; the hidden check is on the DID.
  const did = address.did || await api.resolveDid(address.handle);
  if (hidden.has(did)) return null;
  const { record } = await api.readRecord(did);
  if (!record) return null;
  const identity = noteHandle(await api.readIdentity(did).catch(() => null));
  // Named as the app names accounts: never by the DID.
  const name = clip(accountName(identity), 100);
  return {
    title: `${name} — impact profile · ItFtI`,
    description: record.summary,
    path: profilePath(did),
  };
}

async function guildMetadata(path, api, hidden) {
  const address = parseGuildPath(path);
  if (!address) return null;
  const did = address.did || await api.resolveDid(address.handle);
  if (hidden.has(did)) return null;
  const identityRead = api.readIdentity(did).then(noteHandle, () => null);
  const { record } = await api.readGroup(did);
  if (!record) return null;
  const identity = await identityRead;
  // Named as the page names it: the guild's name, else the account's handle.
  const name = clip(guildName(record) || handleOf(identity) || NO_HANDLE, 120);
  return {
    title: `${name} · Guild · ItFtI`,
    description: firstLine(record.summary),
    path: guildPath(did),
  };
}

async function projectMetadata(route, api, hidden) {
  const { actor, key, theoryKey } = route;
  const did = await api.resolveDid(actor);
  if (hidden.has(did)) return null;
  // Read alongside the record, for the handle in the canonical address.
  const identityRead = api.readIdentity(did).then(noteHandle, () => null);
  const entry = await api.readProject(did, key);
  if (!entry) return null;
  const project = validateProjectRecord(PROJECT, entry.record);
  if (project.movedTo) return null;

  let theory;
  if (theoryKey) {
    const entry = await api.readTheory(did, theoryKey);
    if (!entry) return null;
    theory = validateProjectRecord(THEORY, entry.record);
    if (theory.project.uri !== `at://${did}/${PROJECT}/${key}` || !allowsTheoryView(theory.view, project)) return null;
  }

  const name = clip(project.name, 120);
  const holder = project.unclaimed && await projectPageHolder(api, did);
  const holderName = holder && clip(holder.label, 90);
  const title = clip(theory?.title, 120) || name;
  const context = theory ? `Theory of change for ${name}.` : '';
  // Provenance travels with the card, title first: many cards show only the title.
  const attribution = holder
    ? theory ? `Theory of change reconstructed by ${holderName}.` : `Page made by ${holderName}, not by ${name}.`
    : '';
  const marker = holder ? theory ? ' (a reconstruction)' : ` (page by ${holder.handle.startsWith('@') ? holder.handle : clip(holder.name, 60)})` : '';
  const summary = theory?.uncertainty ? `Uncertainty: ${theory.uncertainty}` : project.summary;
  await identityRead;
  return {
    title: `${title}${marker} · ItFtI`,
    description: [attribution, context, summary].filter(Boolean).join(' ') || `Read about ${name} on ItFtI.`,
    path: projectPath(did, key, theoryKey),
  };
}

export async function shareMetadata(path, api, hidden = suppressedDids) {
  if (path.startsWith('/profile/')) return profileMetadata(path, api, hidden);
  if (path.startsWith('/guild/')) return guildMetadata(path, api, hidden);
  const route = parseProjectPath(path);
  return route && projectMetadata(route, api, hidden);
}

const escapeHtml = (value) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&#39;');

export function renderShareMetadata(html, origin, metadata) {
  const title = escapeHtml(metadata.title);
  const description = escapeHtml(clip(metadata.description, 240));
  const canonical = escapeHtml(new URL(metadata.path, origin).href);
  return html.replace(/<!-- share-metadata:start -->[\s\S]*?<!-- share-metadata:end -->/, () => `<!-- share-metadata:start -->
    <title>${title}</title>
    <meta name="description" content="${description}">
    <link rel="canonical" href="${canonical}">
    <meta property="og:title" content="${title}">
    <meta property="og:description" content="${description}">
    <meta property="og:url" content="${canonical}">
    <!-- share-metadata:end -->`);
}

function pageHeaders(project) {
  // Netlify's static header rules do not apply to the function response.
  const styles = project ? "'self' 'unsafe-inline'" : "'self'";
  return {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': `default-src 'self'; script-src 'self' https://netlify-rum.netlify.app; style-src ${styles}; font-src 'self'; img-src 'self' https:; connect-src 'self' https:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`,
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  };
}

export function createShareHandler({ loadApp, createClient, hidden = suppressedDids }) {
  return async (request) => {
    const { method } = request;
    if (method !== 'GET' && method !== 'HEAD') return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
    // Netlify may pass the original URL or the rewrite's function URL.
    const path = new URL(request.url).pathname.replace(/^\/\.netlify\/functions\/share-page(?=\/)/, '');
    const headers = pageHeaders(path.startsWith('/project/'));
    if (method === 'HEAD') return new Response(null, { headers });

    const { html, origin } = await loadApp();
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(2400)]);
    try {
      const metadata = await shareMetadata(path, createClient(signal), hidden);
      if (metadata) return new Response(renderShareMetadata(html, origin, metadata), { headers });
    } catch {
      // An unavailable public record must not stop the app from loading.
    }
    return new Response(html, { headers });
  };
}
