import { handleOf, NO_HANDLE } from './account-names.js';
import { el, link, badge, buttonGroup, buttonLink, collapse } from './dom.js';
import { atRecord, validDid } from './profile.js';
import { suppressedDids } from './moderation.js';
import { FUNDER_PREFIX, projectPath, validRkey } from './projects.js';
import { accountLabel, indexedList } from './area-view.js';
import { summaryFirstLine } from './project-view.js';
import { evidenceLink, previewRecords } from './evidence.js';

const PUBLISH_FUNDER_FILE = 'https://itfti.org/fti/publish';
const REPORT = 'mailto:hello@citizeninfra.org';
const YOUR_PROJECTS = '/projects/edit';

const validHost = (host) => /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) && host.length <= 253;

function routeHost(path) {
  const segment = path.slice(FUNDER_PREFIX.length);
  if (!segment || segment.includes('/')) return '';
  try {
    const host = decodeURIComponent(segment).trim().toLowerCase().replace(/^www\./, '');
    return validHost(host) ? host : '';
  } catch {
    return '';
  }
}

const text = (value, max = 1200) => typeof value === 'string' ? value.trim().slice(0, max) : '';

// Rows follow the project list item: name, status, what the project does,
// then who says it had this funding. As on project pages, an unclaimed page's
// statements show only with evidence, and say so in full.
function entryRows(seen) {
  return (entries) => {
    const rows = [];
    for (const entry of entries) {
      const key = entry?.project?.key;
      const name = text(entry?.project?.name);
      const evidence = typeof entry?.evidence === 'string' && (entry.evidence.startsWith('https://') || atRecord(entry.evidence)) ? entry.evidence : '';
      const unclaimed = entry?.project?.unclaimed === true;
      if (!validDid(entry?.did) || !validRkey(key) || !name || suppressedDids.has(entry.did)) continue;
      if (entry.outcome !== 'awarded' || (unclaimed && !evidence) || seen.has(entry.uri)) continue;
      seen.add(entry.uri);
      const year = Number.isInteger(entry.year) ? entry.year : '';
      const details = [text(entry.programme), year, text(entry.kind, 32).replaceAll('-', ' ')].filter((part) => part !== '');
      const status = text(entry.project.status, 32);
      const summary = summaryFirstLine(text(entry.project.summary, 300));
      const holder = handleOf(entry) || entry.displayName?.trim() || NO_HANDLE;
      rows.push(el('li', {},
        link(projectPath(entry.did, key), name),
        status && el('span', { className: 'hint project-list-status' }, ` · ${status}`),
        summary && el('p', { className: 'project-list-summary' }, summary),
        details.length > 0 && el('p', { className: 'hint' }, `Funding: ${details.join(' · ')}`),
        unclaimed
          ? el('p', {}, `Stated by ${accountLabel(entry)}`, ' ', badge('Not confirmed by the project'))
          : el('p', { className: 'hint' }, `Stated by ${holder}.`),
        evidence && el('p', {}, evidenceLink(evidence, ['Evidence', el('span', { className: 'sr-only' }, ` for ${name}`)]))));
    }
    return rows;
  };
}

// A funder's page: the projects that say it funded them. The funder didn't
// write it, and nothing here is confirmed by the funder.
export function publicFunder(main, api, path) {
  const host = routeHost(path);
  main.classList.add('funder-page');
  if (!host) {
    document.title = 'Funder · ItFtI';
    main.append(el('h1', {}, 'This funder address isn’t valid'),
      el('p', {}, 'Use the funder’s website, such as /funder/riverside-trust.example.'),
      link('/', 'Browse impact profiles'));
    return;
  }
  document.title = `${host} · ItFtI`;
  const heading = el('h1', {}, host);
  const website = buttonLink(`https://${host}`, 'Website', { kind: 'secondary', size: 'sm' });
  const projects = indexedList(main, {
    title: 'Projects it funded, as they say',
    fetchPage: async (cursor) => {
      const page = await api.fundingByFunder(host, cursor);
      if (page.name && heading.textContent === host) {
        heading.textContent = page.name;
        document.title = `${page.name} · ItFtI`;
      }
      if (page.website) website.href = page.website;
      // Rows go in once this page returns; then say what each cited record is.
      setTimeout(() => { if (main.isConnected) void previewRecords(main, api); }, 0);
      return page;
    },
    entries: (page) => page.entries,
    rowsFor: entryRows(new Set()),
    loading: 'Loading…',
    empty: 'No project has said this funder supported it yet.',
    unavailable: 'Couldn’t load.',
    more: 'More',
  });
  main.append(heading,
    el('p', { className: 'lede notice' }, 'From what projects say. Not written by the funder.'),
    buttonGroup(website, buttonLink('/funding', 'All funding', { kind: 'secondary', size: 'sm' })),
    projects.section,
    el('section', { className: 'work-section funder-next' },
      collapse('Something missing or wrong?',
        buttonGroup(
          buttonLink(PUBLISH_FUNDER_FILE, 'Publish a funder file', { kind: 'secondary', size: 'sm' }),
          buttonLink(REPORT, 'Report a mistake', { kind: 'secondary', size: 'sm' }),
          buttonLink(YOUR_PROJECTS, 'Add funding to your project', { kind: 'secondary', size: 'sm' })))),
    link('/', 'Browse impact profiles', { className: 'next-link' }));
  void projects.load();
}
