import { el, link } from './dom.js';
import { validDid } from './profile.js';
import { suppressedDids } from './moderation.js';
import { FUNDER_PREFIX, projectPath, validRkey } from './projects.js';
import { indexedList } from './area-view.js';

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

function entryRows(seen) {
  return (entries) => {
    const rows = [];
    for (const entry of entries) {
      const key = entry?.project?.key;
      const name = text(entry?.project?.name);
      if (!validDid(entry?.did) || !validRkey(key) || !name || suppressedDids.has(entry.did)) continue;
      if (seen.has(entry.uri)) continue;
      seen.add(entry.uri);
      const year = Number.isInteger(entry.year) ? entry.year : '';
      const details = [text(entry.programme), year, text(entry.kind, 32).replaceAll('-', ' ')].filter((part) => part !== '');
      const holder = typeof entry.handle === 'string' && entry.handle && entry.handle !== 'handle.invalid' ? `@${entry.handle}` : entry.did;
      const evidence = typeof entry.evidence === 'string' && entry.evidence.startsWith('https://') ? entry.evidence : '';
      rows.push(el('li', {},
        link(projectPath(entry.did, key), name),
        details.length > 0 && el('span', { className: 'hint' }, ` · ${details.join(' · ')}`),
        el('p', { className: 'hint' }, entry.project.unclaimed === true
          ? `Stated by ${holder}, which made the page, not by the project.`
          : `Stated by ${holder}.`),
        evidence && el('p', {}, link(evidence, ['Evidence', el('span', { className: 'sr-only' }, ` for ${name}`)]))));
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
    main.append(el('h1', {}, 'This funder address is incomplete'), link('/', 'Back to impact profiles'));
    return;
  }
  document.title = `${host} · ItFtI`;
  const heading = el('h1', {}, host);
  const projects = indexedList(main, {
    title: 'Projects that say this funder supported them',
    fetchPage: async (cursor) => {
      const page = await api.fundingByFunder(host, cursor);
      if (page.name && heading.textContent === host) {
        heading.textContent = page.name;
        document.title = `${page.name} · ItFtI`;
      }
      return page;
    },
    entries: (page) => page.entries,
    rowsFor: entryRows(new Set()),
    loading: 'Loading projects…',
    empty: 'No project has said this funder supported it yet.',
    unavailable: 'The funding index is unavailable. Try again.',
    more: 'Load more projects',
  });
  main.append(heading,
    el('p', { className: 'lede' }, 'ItFtI built this page from what projects say. The funder didn’t write it.'),
    el('p', {}, link(`https://${host}`, 'Funder’s website')),
    projects.section,
    link('/', 'Back to impact profiles', { className: 'next-link' }));
  void projects.load();
}
