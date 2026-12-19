import mapleDesk from './maple-desk.json' with { type: 'json' };
import mapleFlywheel from './maple-desk-flywheel.json' with { type: 'json' };

// A fictional guild, Lantern Guild, that says it supports three projects:
// Maple Desk (ongoing), Alder Tool Library (ended) and one whose page is gone.
export const guild = 'did:web:lantern-guild.example';
export const guildUrl = `/guild/${encodeURIComponent(guild)}`;
export const handleGuildUrl = '/guild/lantern-guild.example';
// An account with no guild record, and a handle no account has.
export const noGuild = 'did:web:quiet-account.example';
export const goneHandle = 'old-guild.example';

const holder = 'did:web:maple-desk.example';
const projectCollection = 'org.itfti.project';
export const mapleKey = '3mwcj3b6uak2f';
const alderKey = '3mwcj3b6uak2h';
const goneKey = '3mwcj3b6uak2z';
const cid = 'bafyreie5737gdxlw5i64vzichcalba3z2v5n6icifvx5xytvske7mr3hpm';

export const groupRecord = {
  $type: 'org.itfti.group',
  kind: 'guild',
  name: 'Lantern Guild',
  summary: 'We keep a shared set of open meeting methods going, and help the projects that use them.\nMembers meet monthly.',
  areas: ['facilitation', 'open methods'],
  links: [{ label: 'Guild website', url: 'https://example.org/lantern' }],
  reports: [{
    id: 'lantern-2026', url: 'https://example.org/lantern/report', title: 'What we did in 2026',
    revision: '1', provenance: 'self-report', state: 'current',
  }],
  supportProfile: 'https://example.org/lantern/itf-manifest.json',
  createdAt: '2026-11-02T10:00:00Z',
  updatedAt: '2026-12-14T09:00:00Z',
};

// The guild's own theories of change (#178): two versions of its theory and
// one flywheel, each pointing at the guild record. One more points at a
// project page, and one is a reconstruction: neither shows on the guild page.
const theoryCollection = 'org.itfti.theoryOfChange';
export const guildRecordAddress = `at://${guild}/org.itfti.group/self`;
const guildRef = { uri: guildRecordAddress, cid };
export const guildTheoryKey = '3mwcj3b6uak4a';
export const earlierGuildTheoryKey = '3mwcj3b6uak4b';
export const guildTheories = [
  [guildTheoryKey, { ...mapleDesk.theory, project: guildRef, title: 'How Lantern Guild keeps open methods going', createdAt: '2026-12-10T10:00:00Z' }],
  [earlierGuildTheoryKey, { ...mapleDesk.theory, project: guildRef, title: 'Earlier Lantern Guild theory', createdAt: '2026-11-20T10:00:00Z' }],
  ['3mwcj3b6uak4c', { ...mapleFlywheel, project: guildRef, title: 'How each Lantern Guild meeting feeds the next', createdAt: '2026-12-11T10:00:00Z' }],
  ['3mwcj3b6uak4d', { ...mapleDesk.theory, project: { uri: `at://${guild}/org.itfti.project/3mwcj3b6uak2f`, cid }, title: 'A project page theory' }],
  ['3mwcj3b6uak4e', { ...mapleDesk.theory, project: guildRef, view: 'inferred', title: 'A reconstruction of the guild' }],
].map(([key, value]) => {
  const { updatedAt: _updated, ...record } = value;
  return [key, { ...record, $type: theoryCollection }];
});

const projectUri = (key) => `at://${holder}/${projectCollection}/${key}`;
const supports = [
  ['3mwcj3b6uak3a', {
    project: { name: 'Alder Tool Library', did: holder, uri: projectUri(alderKey) },
    covers: 'Help setting up the lending rota',
    periodStart: '2025-09-01T00:00:00Z', periodEnd: '2026-06-30T00:00:00Z', status: 'ended',
    createdAt: '2025-09-02T10:00:00Z',
  }],
  ['3mwcj3b6uak3b', {
    project: { name: 'Maple Desk', did: holder, uri: projectUri(mapleKey) },
    covers: 'Peer review and help with workshop materials',
    periodStart: '2026-03-01T00:00:00Z', status: 'ongoing',
    createdAt: '2026-03-02T10:00:00Z',
  }],
  ['3mwcj3b6uak3c', {
    project: { name: 'Riverside Repair Café', did: holder, uri: projectUri(goneKey) },
    status: 'ongoing',
    createdAt: '2026-01-10T10:00:00Z',
  }],
  // Not a supports record the page can show: skipped.
  ['3mwcj3b6uak3d', { project: holder, createdAt: '2026-04-01T10:00:00Z' }],
];

const projects = new Map([
  [mapleKey, mapleDesk.project],
  [alderKey, { $type: projectCollection, name: 'Alder Tool Library', summary: 'A fictional neighbourhood lending library for household tools.', status: 'paused', createdAt: '2025-08-01T10:00:00Z' }],
]);

const hostOf = (did) => did.slice('did:web:'.length);
const accounts = [guild, noGuild, holder];

export async function mockGuildRequests(page, { group = groupRecord, failSupports = false, theories = [] } = {}) {
  const seen = [];
  await page.route('https://**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const query = url.searchParams;
    seen.push({ method: request.method(), path: url.pathname, collection: query.get('collection'), repo: query.get('repo') });
    if (request.method() !== 'GET') return route.abort();
    let status = 200;
    let data;
    if (url.pathname === '/.well-known/did.json' && accounts.map(hostOf).includes(url.hostname)) {
      data = {
        id: `did:web:${url.hostname}`,
        alsoKnownAs: [`at://${url.hostname}`],
        service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://pds.example.org' }],
      };
    } else if (url.origin === 'https://public.api.bsky.app' && url.pathname.endsWith('.resolveHandle')) {
      const did = `did:web:${query.get('handle')}`;
      if (accounts.includes(did)) data = { did };
      else { status = 400; data = { error: 'InvalidRequest', message: 'Unable to resolve handle' }; }
    } else if (url.origin === 'https://public.api.bsky.app' && url.pathname.endsWith('.getProfile')) {
      const did = query.get('actor');
      data = { did, handle: hostOf(did), displayName: did === guild ? 'Lantern Guild members' : 'Fictional account' };
    } else if (url.origin === 'https://pds.example.org' && url.pathname.endsWith('.listRecords')) {
      if (query.get('collection') === 'org.itfti.supports' && query.get('repo') === guild) {
        if (failSupports) { status = 500; data = { error: 'InternalServerError' }; }
        else data = { records: supports.map(([key, value]) => ({ uri: `at://${guild}/org.itfti.supports/${key}`, cid, value: { $type: 'org.itfti.supports', ...value } })) };
      } else if (query.get('collection') === theoryCollection && query.get('repo') === guild) {
        data = { records: theories.map(([key, value]) => ({ uri: `at://${guild}/${theoryCollection}/${key}`, cid, value })) };
      } else data = { records: [] };
    } else if (url.origin === 'https://pds.example.org' && url.pathname.endsWith('.getRecord')) {
      const did = query.get('repo');
      const collection = query.get('collection');
      const key = query.get('rkey');
      if (did === guild && collection === 'org.itfti.group' && key === 'self' && group) {
        data = { uri: `at://${guild}/${collection}/self`, cid, value: group };
      } else if (did === guild && collection === theoryCollection && theories.some(([theoryKey]) => theoryKey === key)) {
        data = { uri: `at://${guild}/${collection}/${key}`, cid, value: theories.find(([theoryKey]) => theoryKey === key)[1] };
      } else if (did === holder && collection === projectCollection && projects.has(key)) {
        data = { uri: projectUri(key), cid, value: projects.get(key) };
      }
      if (!data) { status = 400; data = { error: 'RecordNotFound' }; }
    }
    if (!data) return route.abort();
    await route.fulfill({ status, json: data });
  });
  return seen;
}
