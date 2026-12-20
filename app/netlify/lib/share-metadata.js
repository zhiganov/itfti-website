import { createHash } from 'node:crypto';
import { suppressedDids } from '../../src/moderation.js';
import { parseProfilePath, profilePath } from '../../src/profile.js';
import { rememberHandle } from '../../src/addresses.js';
import { accountName, handleOf, NO_HANDLE } from '../../src/account-names.js';
import {
  firstLine, guildName, guildPath, guildRecordUri, guildTheoryPath, parseGuildPath, parseGuildTheoryPath, supportEnded, supportedPage,
  supporterName,
} from '../../src/guilds.js';
import {
  allowsTheoryView, parseProjectPath, PROJECT, projectPageHolder, projectPath, THEORY, validateProjectRecord,
} from '../../src/projects.js';
import { shortNodeLabel } from '../../src/toc-mermaid.mjs';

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
  const { record, cid } = await api.readRecord(did);
  if (!record) return null;
  const identity = noteHandle(await api.readIdentity(did).catch(() => null));
  // Named as the app names accounts: never by the DID.
  const name = clip(accountName(identity), 100);
  return {
    title: `${name} — impact profile · ItFtI`,
    description: record.summary,
    path: profilePath(did),
    version: [cid],
    card: {
      kind: 'profile', title: name, summary: record.summary,
      byline: ['Impact profile', handleOf(identity)].filter(Boolean).join(' · '),
    },
  };
}

async function guildMetadata(path, api, hidden, forImage) {
  // One version of the guild's theory, at /guild/<actor>/toc/<key> (#178).
  const version = parseGuildTheoryPath(path);
  const address = version || parseGuildPath(path);
  if (!address) return null;
  const did = address.did || await api.resolveDid(address.handle);
  if (hidden.has(did)) return null;
  const identityRead = api.readIdentity(did).then(noteHandle, () => null);
  const [{ record, cid }, supports, theoryEntry] = await Promise.all([
    api.readGroup(did), forImage ? api.listSupports(did) : [], version ? api.readTheory(did, version.theoryKey) : null,
  ]);
  if (!record) return null;
  let theory;
  if (version) {
    // As the page checks it: one of this guild's own stated theories, or the
    // generic metadata.
    if (!theoryEntry) return null;
    theory = validateProjectRecord(THEORY, theoryEntry.record);
    if (theory.project.uri !== guildRecordUri(did) || !allowsTheoryView(theory.view, record)) return null;
  }
  const identity = await identityRead;
  // Named as the page names it: the guild's name, else the account's handle.
  const name = clip(guildName(record) || handleOf(identity) || NO_HANDLE, 120);
  let byline = `Guild by ${handleOf(identity) || accountName(identity)}`;
  if (forImage) {
    const pages = new Set();
    const now = Date.now();
    for (const { record } of supports) {
      const page = supportedPage(record);
      if (page && !hidden.has(page.did) && !supportEnded(record, now)) pages.add(page.uri);
    }
    byline += ` · Supports ${pages.size} ${pages.size === 1 ? 'project' : 'projects'}`;
  }
  // A version page shares the guild's own card image.
  const card = { kind: 'guild', title: name, summary: record.summary, byline };
  if (theory) {
    // Described by its main uncertainty, else the guild's summary.
    const summary = theory.uncertainty ? `Uncertainty: ${theory.uncertainty}` : firstLine(record.summary);
    return {
      title: `${clip(theory.title, 120)} · ${name} · ItFtI`,
      description: summary,
      path: guildTheoryPath(did, version.theoryKey),
      version: [cid, theoryEntry.cid],
      card,
    };
  }
  return {
    title: `${name} · Guild · ItFtI`,
    description: firstLine(record.summary),
    path: guildPath(did),
    version: [cid],
    card,
  };
}

async function projectMetadata(route, api, hidden, forImage) {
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
  let theoryCid;
  if (theoryKey) {
    const entry = await api.readTheory(did, theoryKey);
    if (!entry) return null;
    theoryCid = entry.cid;
    theory = validateProjectRecord(THEORY, entry.record);
    if (theory.project.uri !== `at://${did}/${PROJECT}/${key}` || !allowsTheoryView(theory.view, project)) return null;
  }

  const name = clip(project.name, 120);
  const holder = project.unclaimed && await projectPageHolder(api, did);
  const holderName = holder && clip(holder.label, 90);
  const title = clip(theory?.title, 120) || name;
  const context = theory ? `Theory of change for ${name}.` : '';
  // The title signals that the page is unofficial; the description names who made it.
  const attribution = holder
    ? theory ? `Theory of change reconstructed by ${holderName}.` : `Page made by ${holderName}, not by ${name}.`
    : '';
  const marker = holder ? theory ? ' (a reconstruction)' : ' (unofficial)' : '';
  const summary = theory?.uncertainty ? `Uncertainty: ${theory.uncertainty}` : project.summary;
  const identity = await identityRead;
  const version = [entry.cid, theoryCid];
  const common = { title: `${title}${marker} · ItFtI`, path: projectPath(did, key, theoryKey), version };
  const description = [attribution, context, summary].filter(Boolean).join(' ') || `Read about ${name} on ItFtI.`;
  if (theory) return {
    ...common,
    description,
    card: {
      kind: 'theory', title, marker,
      byline: `Theory of change for ${name} · ${theory.links.length} ${theory.links.length === 1 ? 'link' : 'links'}`,
      outcome: theory.nodes.filter(({ kind }) => kind === 'impact').map(shortNodeLabel).join('; '),
    },
  };
  let byline = holder
    ? `Added by ${holder.handle.startsWith('@') ? holder.handle : clip(holder.name, 60)}`
    : `Project by ${handleOf(identity) || accountName(identity)}`;
  if (forImage) {
    const guilds = await api.supportsFor(`at://${did}/${PROJECT}/${key}`);
    const guild = guilds.find((entry) => !hidden.has(entry.did));
    if (guild) byline += ` · Supported by ${supporterName(guild)}`;
  }
  return {
    ...common,
    description,
    imageRevision: holder ? 3 : undefined,
    card: { kind: 'project', title, marker, summary: project.summary, byline },
  };
}

export async function shareMetadata(path, api, hidden = suppressedDids, { forImage = false } = {}) {
  if (path.startsWith('/profile/')) return profileMetadata(path, api, hidden);
  if (path.startsWith('/guild/')) return guildMetadata(path, api, hidden, forImage);
  const route = parseProjectPath(path);
  return route && projectMetadata(route, api, hidden, forImage);
}

const escapeHtml = (value) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&#39;');

const cardDigest = (...fields) => createHash('sha256').update(JSON.stringify(fields)).digest('hex').slice(0, 24);

export function renderShareMetadata(html, origin, metadata) {
  const title = escapeHtml(metadata.title);
  const description = escapeHtml(clip(metadata.description, 240));
  const canonical = escapeHtml(new URL(metadata.path, origin).href);
  const page = html.replace(/<!-- share-metadata:start -->[\s\S]*?<!-- share-metadata:end -->/, () => `<!-- share-metadata:start -->
    <title>${title}</title>
    <meta name="description" content="${description}">
    <link rel="canonical" href="${canonical}">
    <meta property="og:title" content="${title}">
    <meta property="og:description" content="${description}">
    <meta property="og:url" content="${canonical}">
    <!-- share-metadata:end -->`);
  const version = cardDigest(metadata.imageRevision ?? 2, metadata.version, metadata.card);
  const image = escapeHtml(new URL(`/share-card${metadata.path}.png?v=${version}`, origin).href);
  const { card } = metadata;
  const alt = escapeHtml(`${card.title}${card.marker || ''} — ${card.byline}`);
  return page.replace(/<!-- share-image:start -->[\s\S]*?<!-- share-image:end -->/, () => `<!-- share-image:start -->
    <meta property="og:image" content="${image}">
    <meta property="og:image:alt" content="${alt}">
    <!-- share-image:end -->`);
}

// Pages that draw a theory of change: Mermaid needs inline styles for its
// diagram. Guild pages show one since #178. Keep in step with relaxedStyles in
// src/main.js and the header rules in netlify.toml.
export const drawsDiagrams = (path) => path.startsWith('/project/') || path.startsWith('/guild/');

function pageHeaders(diagrams) {
  // Netlify's static header rules do not apply to the function response.
  const styles = diagrams ? "'self' 'unsafe-inline'" : "'self'";
  return {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': `default-src 'self'; script-src 'self' https://netlify-rum.netlify.app; style-src ${styles}; font-src 'self'; img-src 'self' https:; connect-src 'self' https:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`,
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  };
}

export function createShareHandler({ loadApp, loadFallbackImage, renderCard, createClient, hidden = suppressedDids }) {
  // Always resolve current eligibility before reusing a PNG. The bounded cache
  // only saves rendering; its keys include content and record versions.
  const images = new Map();
  async function renderImage(path, api) {
    const metadata = path && await shareMetadata(path, api, hidden, { forImage: true });
    if (!metadata) return null;
    const card = { ...metadata.card, site: 'app.itfti.org' };
    const key = cardDigest(metadata.version, card);
    let image = images.get(key);
    images.delete(key);
    image ??= Promise.resolve().then(() => renderCard(card));
    images.set(key, image);
    if (images.size > 24) images.delete(images.keys().next().value);
    try {
      return await image;
    } catch (error) {
      if (images.get(key) === image) images.delete(key);
      throw error;
    }
  }

  return async (request) => {
    const { method } = request;
    if (method !== 'GET' && method !== 'HEAD') return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
    // Netlify may pass the original URL or the rewrite's function URL.
    const path = new URL(request.url).pathname.replace(/^\/\.netlify\/functions\/share-page(?=\/)/, '');
    const imageRequest = path.startsWith('/share-card/');
    // Image requests may also read the current supports list. Page HTML keeps
    // its original deadline and never waits for the image's extra reads.
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(imageRequest ? 4800 : 2400)]);
    if (imageRequest) {
      const headers = { 'Content-Type': 'image/png', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
      if (method === 'HEAD') return new Response(null, { headers });
      const recordPath = path.endsWith('.png') ? path.slice('/share-card'.length, -4) : null;
      let png;
      try {
        png = await renderImage(recordPath, createClient(signal));
      } catch {
        // Crawler-facing failures still return a PNG, with no negative cache.
      }
      return new Response(png ?? await loadFallbackImage(), { headers });
    }
    const headers = pageHeaders(drawsDiagrams(path));
    if (method === 'HEAD') return new Response(null, { headers });

    const { html, origin } = await loadApp();
    try {
      const metadata = await shareMetadata(path, createClient(signal), hidden);
      if (metadata) return new Response(renderShareMetadata(html, origin, metadata), { headers });
    } catch {
      // An unavailable public record must not stop the app from loading.
    }
    return new Response(html, { headers });
  };
}
