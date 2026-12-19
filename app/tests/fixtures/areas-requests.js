import { mockProjectEditorRequests } from './project-editor-requests.js';
import { owner, projectCollection, projectKey } from './project-requests.js';

export const indexOrigin = 'https://mcp.itfti.org';
export const repairArea = 'repair & reuse';
export const suggestedArea = 'community gardening';
export const profileSupport = 'https://example.org/repair/help';
export const projectSupport = 'https://example.org/maple-desk/itf-manifest.json';
export const areaPath = (area) => `/area/${encodeURIComponent(area)}`;
export const profilePath = (did) => `/profile/${encodeURIComponent(did)}`;

const profileCollection = 'org.itfti.profile';
const profileRecord = {
  $type: profileCollection,
  summary: 'Neighbours share repair guides and learn to mend everyday things.',
  areas: ['Repair & REUSE'],
  supportProfile: profileSupport,
  createdAt: '2026-12-04T10:00:00Z',
};
const suggestions = [
  { area: repairArea, count: 3 },
  { area: suggestedArea, count: 2 },
  { area: 'public-interest technology', count: 1 },
];

export async function mockAreaRequests(page, {
  siteOrigin,
  searchProfiles,
  searchProjects,
  suggestionsReady,
  suggestionsStatus = 200,
} = {}) {
  const account = await mockProjectEditorRequests(page, { siteOrigin, existing: true });
  const profile = account.store(profileCollection, 'self', profileRecord);
  const project = account.getRecord(projectCollection, projectKey);
  account.store(projectCollection, projectKey, {
    ...project.value,
    areas: ['Repair & REUSE', ...project.value.areas],
  });

  const indexedProfile = {
    did: owner, handle: 'maple-desk.example', displayName: 'Maple Desk volunteers',
    record: { ...profileRecord, areas: [repairArea] }, cid: profile.cid,
  };
  const indexedProject = {
    uri: `at://${owner}/${projectCollection}/${projectKey}`, did: owner, key: projectKey,
    handle: 'maple-desk.example', displayName: 'Maple Desk volunteers',
    record: account.getRecord(projectCollection, projectKey).value, cid: project.cid,
  };
  const projectRequests = [];
  const searchRequests = [];
  const suggestionRequests = [];
  await page.route(`${indexOrigin}/api/**`, async route => {
    const request = route.request();
    const url = new URL(request.url());
    const headers = { 'access-control-allow-origin': siteOrigin };
    if (request.method() === 'GET' && url.pathname === '/api/areas') {
      suggestionRequests.push(url.search);
      await suggestionsReady;
      return route.fulfill({
        status: suggestionsStatus, headers,
        json: suggestionsStatus === 200 ? { areas: suggestions } : { error: 'Unavailable' },
      });
    }
    if (request.method() === 'GET' && url.pathname === '/api/profiles') {
      const query = { area: url.searchParams.get('area'), cursor: url.searchParams.get('cursor') };
      searchRequests.push(query);
      const result = searchProfiles
        ? searchProfiles(query, indexedProfile)
        : { profiles: query.area === repairArea ? [indexedProfile] : [], cursor: null };
      return route.fulfill({
        status: result ? 200 : 503, headers,
        json: result ?? { error: 'Unavailable' },
      });
    }
    if (request.method() === 'GET' && url.pathname === '/api/projects') {
      const query = { area: url.searchParams.get('area'), cursor: url.searchParams.get('cursor') };
      projectRequests.push(query);
      const result = searchProjects
        ? searchProjects(query, indexedProject)
        : { projects: query.area === repairArea ? [indexedProject] : [], cursor: null };
      return route.fulfill({
        status: result ? 200 : 503, headers,
        json: result ?? { error: 'Unavailable' },
      });
    }
    // The project editor asks who says they worked on the page (#202); here nobody does.
    if (request.method() === 'GET' && url.origin === 'https://mcp.itfti.org' && url.pathname === '/api/contributions') return route.fulfill({ json: { contributions: [] } });
    // Project pages ask the index which guilds support them (#162); here none do.
    if (request.method() === 'GET' && url.origin === 'https://mcp.itfti.org' && url.pathname === '/api/supports') return route.fulfill({ json: { supports: [] } });
    // Project pages ask Hypercerts' public API what others say (#140); here it's unreachable.
    if (url.origin === 'https://api.hypercerts.dev') return route.abort();
    // A project page asks the holder's server whether it's a group host (#117).
    if (url.pathname === '/.well-known/did.json' && url.hostname.startsWith('pds.')) return route.abort();
    account.unexpected.push(`${request.method()} ${url.origin}${url.pathname}`);
    return route.abort();
  });
  return { ...account, indexedProfile, indexedProject, searchRequests, projectRequests, suggestionRequests };
}
