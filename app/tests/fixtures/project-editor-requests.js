import mapleDesk from './maple-desk.json' with { type: 'json' };
import mapleFlywheel from './maple-desk-flywheel.json' with { type: 'json' };
import { earlierKeys, fundingCollection, inferredTheoryKey, movedKey, owner, projectCollection, projectKey, recentKey, theoryCollection } from './project-requests.js';

export const oldProjectScope = 'atproto repo:org.itfti.profile';
export const editorProjectUrl = `/projects/edit/${projectKey}`;
export const otherProjectTheoryKey = '3mwcj3b6uak36';
export const reader = 'did:web:reader.example';
export const readerTheoryKey = '3mwcj3b6uak3a';
export const flywheelKey = '3mwcj3b6uak3f';
export const contributor = 'did:web:mira.example';

const pds = 'https://pds.example.org';
const appView = 'https://public.api.bsky.app';
export const contributionCollection = 'org.itfti.contribution';
export const groupCollection = 'org.itfti.group';
export const supportsCollection = 'org.itfti.supports';
const collections = [projectCollection, theoryCollection, fundingCollection, contributionCollection, groupCollection, supportsCollection];
export const projectOnlyScope = `${oldProjectScope} repo:${projectCollection} repo:${theoryCollection}`;
export const noContributionScope = `${projectOnlyScope} repo:${fundingCollection}`;
// A sign-in from before guilds (#162): everything but the guild's records.
export const noGuildScope = `${noContributionScope} repo:${contributionCollection}`;
const fullScope = `${noGuildScope} repo:${groupCollection} repo:${supportsCollection}`;
const sdkModule = /\/(?:\.vite\/deps\/@atproto_oauth-client-browser|assets\/dist-[\w-]+)\.js$/;
const fixtureCid = mapleDesk.theory.project.cid;
const base32 = 'abcdefghijklmnopqrstuvwxyz234567';
const uriFor = (repo, collection, rkey) => `at://${repo}/${collection}/${rkey}`;
const identities = new Map([owner, contributor, reader].map(did => [did.substring('did:web:'.length), did]));

export async function mockProjectEditorRequests(page, {
  siteOrigin = 'http://127.0.0.1:4175',
  oauthModule = sdkModule,
  scope = fullScope,
  existing = false,
  withTheories = false,
  // A flywheel version for the page as well (ttW#211).
  withFlywheel = false,
  failFirstTheory = false,
  signedInAs = owner,
  // 'fail' makes the contributions index unreachable.
  contributionsIndex = null,
} = {}) {
  const records = new Map();
  const writes = [];
  const errors = [];
  const unexpected = [];
  const contributionReads = [];
  let sequence = 0;
  let theoryWillFail = failFirstTheory;
  const getRecord = (collection, rkey, repo = owner) => records.get(uriFor(repo, collection, rkey));
  const listRecords = (collection, repo = owner) => {
    const prefix = uriFor(repo, collection, '');
    return [...records.values()].filter(entry => entry.uri.startsWith(prefix));
  };

  function store(collection, rkey, value, repo = owner) {
    const uri = uriFor(repo, collection, rkey);
    // Distinct, well-formed fictional CIDs so that a stale swap fails.
    const cid = `${fixtureCid.slice(0, -3)}${base32[(sequence >> 5) & 31]}${base32[sequence & 31]}q`;
    sequence++;
    const entry = { uri, cid, value };
    records.set(uri, entry);
    return entry;
  }

  if (existing) {
    const { cid } = store(projectCollection, projectKey, {
      ...mapleDesk.project, contributors: [],
      readings: withTheories ? mapleDesk.project.readings : [],
    });
    if (withTheories) {
      const theory = { ...mapleDesk.theory, project: { ...mapleDesk.theory.project, cid } };
      store(theoryCollection, recentKey, theory);
      store(theoryCollection, earlierKeys[0], {
        ...theory, title: 'Earlier Maple theory', createdAt: '2026-11-19T12:00:00Z',
      });
      store(theoryCollection, inferredTheoryKey, { ...theory, view: 'inferred', title: 'Inferred Maple theory' });
      const other = store(projectCollection, movedKey, { ...mapleDesk.project, name: 'Other project', readings: [] });
      store(theoryCollection, otherProjectTheoryKey, {
        ...theory, title: 'Other project theory', project: { uri: other.uri, cid: other.cid },
      });
      store(theoryCollection, readerTheoryKey, { ...theory, view: 'inferred', title: 'External Maple reading' }, reader);
    }
    if (withFlywheel) store(theoryCollection, flywheelKey, { ...mapleFlywheel, project: { ...mapleFlywheel.project, cid } });
  }

  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === siteOrigin) return route.continue();

    const method = request.method();
    const headers = {
      'access-control-allow-origin': siteOrigin,
      'access-control-allow-methods': 'GET, POST, OPTIONS',
      'access-control-allow-headers': 'content-type',
    };
    const reply = (json, status = 200) => route.fulfill({ status, headers, json });
    const query = url.searchParams;
    const action = url.pathname.split('.').at(-1);
    const did = identities.get(url.hostname);
    if (method === 'GET' && url.href === 'https://mcp.itfti.org/api/areas') return reply({ areas: [] });
    // The public index, worked out from the records held here.
    if (method === 'GET' && url.origin === 'https://mcp.itfti.org' && url.pathname === '/api/projects') {
      const offeredTo = query.get('offeredTo');
      const movedFrom = query.get('movedFrom');
      const contributor = query.get('contributor');
      const readingsBy = query.get('readingsBy');
      const projects = [...records.values()].filter(({ uri: address }) => address.split('/')[3] === projectCollection)
        .filter(({ value }) => !value.movedTo
          && (!offeredTo || value.offeredTo === offeredTo)
          && (!movedFrom || value.movedFrom === movedFrom)
          && (!contributor || value.contributors?.includes(contributor))
          && (!readingsBy || value.readings?.some((ref) => ref.uri.startsWith(`at://${readingsBy}/${theoryCollection}/`))))
        .map(({ uri: address, cid, value }) => {
          const [, , repo, , rkey] = address.split('/');
          const handle = [...identities].find(([, identity]) => identity === repo)?.[0] ?? repo;
          return { uri: address, did: repo, key: rkey, handle, displayName: repo === owner ? 'Fictional Neighbours Network' : '', record: value, cid };
        });
      return reply({ projects, cursor: null });
    }
    // People who say they worked on a holder's pages, as the index serves them (#202).
    if (method === 'GET' && url.origin === 'https://mcp.itfti.org' && url.pathname === '/api/contributions') {
      contributionReads.push(query.get('holder'));
      if (contributionsIndex === 'fail') return reply({ error: 'Unavailable' }, 503);
      const holder = query.get('holder');
      const contributions = [...records.values()]
        .filter(({ uri: address, value }) => address.split('/')[3] === contributionCollection && address.split('/')[2] !== holder
          && value.project?.uri?.startsWith(`at://${holder}/${projectCollection}/`)
          && !records.get(value.project.uri)?.value.contributors?.includes(address.split('/')[2]))
        .map(({ uri: address, cid, value }) => {
          const repo = address.split('/')[2];
          const handle = [...identities].find(([, identity]) => identity === repo)?.[0] ?? '';
          return { did: repo, handle, displayName: repo === reader ? 'Fictional Reader' : '', uri: address, cid, record: value };
        })
        .reverse();
      return reply({ contributions });
    }
    if (method === 'GET' && did && url.pathname === '/.well-known/did.json') {
      return reply({
        id: did, alsoKnownAs: [`at://${url.hostname}`],
        service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: pds }],
      });
    }
    if (method === 'GET' && url.origin === appView) {
      if (action === 'resolveHandle') {
        const resolved = identities.get(query.get('handle'));
        return resolved ? reply({ did: resolved }) : reply({ error: 'HandleNotFound' }, 400);
      }
      if (action === 'searchActorsTypeahead') {
        // Matches by handle, plus one account whose handle no longer verifies.
        const q = (query.get('q') || '').toLowerCase();
        const actors = [...identities].filter(([handle]) => handle.includes(q))
          .map(([handle, actor]) => ({ did: actor, handle, displayName: actor === owner ? 'Fictional Neighbours Network' : '' }));
        return reply({ actors: [...actors, { did: 'did:plc:unverified', handle: 'handle.invalid', displayName: 'Unverified' }] });
      }
      if (action === 'getProfile') {
        const actor = query.get('actor');
        const handle = [...identities].find(([, identity]) => actor === identity)?.[0];
        return handle ? reply({ did: actor, handle, displayName: actor === owner ? 'Fictional Neighbours Network' : '' })
          : reply({ error: 'ProfileNotFound' }, 400);
      }
    }
    if (url.origin === pds) {
      if (method === 'OPTIONS') return route.fulfill({ status: 204, headers });
      if (method === 'GET' && action === 'listRecords') {
        return reply({ records: listRecords(query.get('collection'), query.get('repo')) });
      }
      if (method === 'GET' && action === 'getRecord') {
        const entry = getRecord(query.get('collection'), query.get('rkey'), query.get('repo'));
        return entry ? reply(entry) : reply({ error: 'RecordNotFound' }, 400);
      }
      if (method === 'POST' && ['createRecord', 'putRecord', 'deleteRecord'].includes(action)) {
        const body = request.postDataJSON();
        const { collection, repo, rkey, record, swapRecord } = body;
        writes.push({ action, body });
        if (repo !== signedInAs || !collections.includes(collection) || !rkey) return reply({ error: 'InvalidRequest' }, 400);
        const previous = getRecord(collection, rkey, repo);
        if (swapRecord !== undefined && swapRecord !== (previous?.cid ?? null)) {
          return reply({ error: 'InvalidSwap' }, 400);
        }
        if (action === 'deleteRecord') {
          if (!previous) return reply({ error: 'RecordNotFound' }, 400);
          records.delete(previous.uri);
          return reply({});
        }
        if (action === 'createRecord' && previous) return reply({ error: 'RecordAlreadyExists' }, 400);
        if (action === 'createRecord' && collection === theoryCollection && theoryWillFail) {
          theoryWillFail = false;
          return reply({ error: 'InvalidRequest', message: 'Fictional failure before saving the theory.' }, 400);
        }
        const { uri, cid } = store(collection, rkey, record, repo);
        return reply({ uri, cid });
      }
    }
    // Project pages ask the index which guilds support them (#162); here none do.
    if (request.method() === 'GET' && url.origin === 'https://mcp.itfti.org' && url.pathname === '/api/supports') return route.fulfill({ json: { supports: [] } });
    // Project pages ask Hypercerts' public API what others say (#140); here it's unreachable.
    if (url.origin === 'https://api.hypercerts.dev') return route.abort();
    // A project page asks the holder's server whether it's a group host (#117).
    if (url.pathname === '/.well-known/did.json' && url.hostname.startsWith('pds.')) return route.abort();
    unexpected.push(`${method} ${url.origin}${url.pathname}`);
    return route.abort();
  });
  // Replace Vite's OAuth SDK module; leave the app's auth wrapper and routing in use.
  await page.route(url => oauthModule.test(url.pathname), route => route.fulfill({
    contentType: 'text/javascript',
    body: `
      let signedIn = true;
      const session = {
        sub: ${JSON.stringify(signedInAs)},
        async getTokenInfo() { return { scope: ${JSON.stringify(scope)} }; },
        async fetchHandler(path, options) { return fetch(${JSON.stringify(pds)} + path, options); },
        async signOut() { signedIn = false; },
      };
      export class BrowserOAuthClient {
        static async load() { return new BrowserOAuthClient(); }
        async init() { return signedIn ? { session } : {}; }
        async signInRedirect() { throw new Error('Fictional OAuth fixture: no provider sign-in.'); }
      }
    `,
  }));
  return { writes, errors, unexpected, contributionReads, getRecord, listRecords, store };
}
