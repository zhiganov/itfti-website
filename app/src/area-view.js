import { handleOf, NO_HANDLE } from './account-names.js';
import { el, field, link, notice, badge, button, buttonLink } from './dom.js';
import { normaliseArea, profilePath, validDid } from './profile.js';
import { suppressedDids } from './moderation.js';
import { PROJECT, projectPath, validRkey, validateProjectRecord } from './projects.js';
import { projectListItem } from './project-view.js';

export const AREA_PREFIX = '/area/';

function areaPath(tag) {
  // Browsers resolve dot path segments even when percent-encoded. A literal
  // @ distinguishes these two tags from encoded @ in ordinary tag text.
  const segment = tag === '.' || tag === '..' ? `@${tag}` : encodeURIComponent(tag.toWellFormed());
  return AREA_PREFIX + segment;
}

function routeTag(path) {
  const segment = path.slice(AREA_PREFIX.length);
  if (segment.includes('/')) return '';
  try {
    return normaliseArea(segment === '@.' || segment === '@..' ? segment.slice(1) : decodeURIComponent(segment));
  } catch {
    return '';
  }
}

export function areaTags(areas = []) {
  const tags = new Map();
  for (const label of areas) {
    const tag = normaliseArea(label);
    if (tag && !tags.has(tag)) tags.set(tag, label);
  }
  return tags.size ? el('ul', { className: 'areas', 'aria-label': 'Areas of impact' },
    [...tags].map(([tag, label]) => el('li', {}, link(areaPath(tag), label)))) : null;
}

export function areasField(value, suggestions) {
  const wrapper = field('Areas of impact', 'areas', value, {
    multiline: true, rows: '3', help: 'One per line, up to 8.',
  });
  const input = wrapper.querySelector('textarea');
  const group = el('div', { role: 'group', 'aria-label': 'Suggested areas of impact', className: 'area-suggestions', hidden: true });
  wrapper.append(group);
  void suggestions.then((tags) => {
    if (!wrapper.isConnected || !tags.length) return;
    function drawSuggestions() {
      const entered = new Set(input.value.split('\n').map(normaliseArea).filter(Boolean));
      const options = entered.size < 8 ? tags.filter((tag) => !entered.has(tag)).slice(0, 6) : [];
      group.hidden = options.length === 0;
      group.replaceChildren(el('p', { className: 'hint' }, 'Suggested tags'),
        el('div', { className: 'suggested-tags' }, options.map((tag) => button(tag, {
          kind: 'quiet', size: 'sm', onClick: () => {
            if (input.matches(':disabled')) return;
            const text = input.value.trimEnd();
            input.value = text ? `${text}\n${tag}` : tag;
            input.focus();
            input.setSelectionRange(input.value.length, input.value.length);
            input.dispatchEvent(new Event('input', { bubbles: true }));
          },
        }))));
    }
    input.addEventListener('input', drawSuggestions);
    drawSuggestions();
  });
  return wrapper;
}

// One paged list on an area page, read from the public index.
// "Name (@handle)": an account as the index names it, or whichever of the two it has.
export function accountLabel(entry) {
  const name = typeof entry.displayName === 'string' ? entry.displayName.trim() : '';
  const handle = handleOf(entry);
  return name && handle ? `${name} (${handle})` : handle || name || NO_HANDLE;
}

export function indexedList(main, { title, fetchPage, entries, rowsFor, loading, empty, unavailable, more: moreText }) {
  const list = el('ul', { className: 'plain-links area-results project-list' });
  const status = el('div', { 'aria-live': 'polite' });
  const cursors = new Set();
  let cursor = null;
  let busy = false;
  const more = button(moreText, { kind: 'secondary', onClick: load });
  // daisyUI's .btn display beats the hidden attribute, so its row is hidden instead.
  const moreRow = el('div', { hidden: true }, more);
  let shown = 0;

  async function load() {
    if (busy) return;
    const focusWasOnMore = document.activeElement === more;
    let focusTarget = more;
    busy = true;
    more.disabled = true;
    status.replaceChildren(notice(loading));
    try {
      const page = await fetchPage(cursor);
      if (!main.isConnected) return;
      if (page.cursor && cursors.has(page.cursor)) throw new Error('Repeated index cursor.');
      cursor = page.cursor;
      if (cursor) cursors.add(cursor);
      const rows = rowsFor(entries(page));
      shown += rows.length;
      list.append(...rows);
      status.replaceChildren();
      if (!shown && !cursor) status.append(el('p', {}, empty));
      more.textContent = moreText;
      if (rows.length) focusTarget = rows[0].querySelector('a');
      else if (!cursor) focusTarget = list.lastElementChild?.querySelector('a');
      moreRow.hidden = !cursor;
    } catch {
      if (!main.isConnected) return;
      status.replaceChildren(notice(unavailable, true));
      more.textContent = 'Try again';
      moreRow.hidden = false;
    } finally {
      busy = false;
      more.disabled = false;
      if (focusWasOnMore && main.isConnected && [more, document.body].includes(document.activeElement)) {
        focusTarget?.focus();
      }
    }
  }

  return { section: el('section', { className: 'work-section' }, el('h2', {}, title), list, status, moreRow), load };
}

function projectRows(seen) {
  return (projects) => {
    const rows = [];
    for (const entry of projects) {
      if (!validDid(entry?.did) || !validRkey(entry.key) || suppressedDids.has(entry.did)) continue;
      const uri = `${entry.did}/${entry.key}`;
      if (seen.has(uri)) continue;
      let record;
      try { record = validateProjectRecord(PROJECT, entry.record); } catch { continue; }
      if (record.movedTo) continue;
      seen.add(uri);
      rows.push(projectListItem(projectPath(entry.did, entry.key), record,
        el('p', { className: 'hint' }, `By ${accountLabel(entry)}`, record.unclaimed && [' ', badge('Not by the project')])));
    }
    return rows;
  };
}

function profileRows(seen) {
  return (profiles) => {
    const rows = [];
    for (const entry of profiles) {
      if (!validDid(entry?.did) || suppressedDids.has(entry.did) || seen.has(entry.did)) continue;
      seen.add(entry.did);
      const name = typeof entry.displayName === 'string' ? entry.displayName.trim() : '';
      const handle = handleOf(entry);
      rows.push(el('li', {}, link(profilePath(entry.did), name || handle || NO_HANDLE),
        name && handle && el('p', { className: 'hint' }, handle)));
    }
    return rows;
  };
}

export function publicArea(main, api, path) {
  const tag = routeTag(path);
  document.title = tag ? `${tag} · ItFtI` : 'Areas of impact · ItFtI';
  main.classList.add('area-page');
  if (!tag) {
    main.append(el('h1', {}, 'This area address is incomplete'), buttonLink('/', 'All profiles', { kind: 'secondary' }));
    return;
  }

  const projects = indexedList(main, {
    title: 'Published projects',
    fetchPage: (cursor) => api.projectsByArea(tag, cursor),
    entries: (page) => page.projects,
    rowsFor: projectRows(new Set()),
    loading: 'Loading…',
    empty: 'No published projects use this area yet.',
    unavailable: 'Couldn’t load.',
    more: 'More',
  });
  const profiles = indexedList(main, {
    title: 'Published profiles',
    fetchPage: (cursor) => api.profilesByArea(tag, cursor),
    entries: (page) => page.profiles,
    rowsFor: profileRows(new Set()),
    loading: 'Loading…',
    empty: 'No published profiles use this area yet.',
    unavailable: 'Couldn’t load.',
    more: 'More',
  });

  main.append(el('h1', {}, tag), projects.section, profiles.section,
    buttonLink('/', 'All profiles', { kind: 'secondary', className: 'next-link' }));
  void projects.load();
  void profiles.load();
}
