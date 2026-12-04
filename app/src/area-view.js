import { el, field, link, notice } from './dom.js';
import { normaliseArea, profilePath, validDid } from './profile.js';
import { suppressedDids } from './moderation.js';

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
    multiline: true, rows: '3', help: 'One tag per line, up to eight. Tags are lowercased before publishing.',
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
        el('div', { className: 'suggested-tags' }, options.map((tag) => el('button', {
          type: 'button', className: 'text-button', onClick: () => {
            if (input.matches(':disabled')) return;
            const text = input.value.trimEnd();
            input.value = text ? `${text}\n${tag}` : tag;
            input.focus();
            input.setSelectionRange(input.value.length, input.value.length);
            input.dispatchEvent(new Event('input', { bubbles: true }));
          },
        }, tag))));
    }
    input.addEventListener('input', drawSuggestions);
    drawSuggestions();
  });
  return wrapper;
}

export function publicArea(main, api, path) {
  const tag = routeTag(path);
  document.title = tag ? `${tag} · ItFtI` : 'Areas of impact · ItFtI';
  main.classList.add('area-page');
  if (!tag) {
    main.append(el('h1', {}, 'This area address is incomplete'), link('/', 'Back to impact profiles'));
    return;
  }

  const profiles = el('ul', { className: 'plain-links area-results' });
  const status = el('div', { 'aria-live': 'polite' });
  const shown = new Set();
  const cursors = new Set();
  let cursor = null;
  let loading = false;
  const more = el('button', { className: 'button secondary', type: 'button', hidden: true, onClick: load }, 'Load more profiles');

  main.append(el('h1', {}, tag),
    el('p', { className: 'lede' }, 'Projects will appear here once they are indexed.'),
    el('section', { className: 'work-section' },
      el('h2', {}, 'Published profiles'), profiles, status, more),
    link('/', 'Back to impact profiles', { className: 'next-link' }));

  async function load() {
    if (loading) return;
    const focusWasOnMore = document.activeElement === more;
    let focusTarget = more;
    loading = true;
    more.disabled = true;
    status.replaceChildren(notice('Loading profiles…'));
    try {
      const page = await api.profilesByArea(tag, cursor);
      if (!main.isConnected) return;
      if (page.cursor && cursors.has(page.cursor)) throw new Error('Repeated profile cursor.');
      cursor = page.cursor;
      if (cursor) cursors.add(cursor);

      const rows = [];
      for (const entry of page.profiles) {
        if (!validDid(entry?.did) || suppressedDids.has(entry.did) || shown.has(entry.did)) continue;
        shown.add(entry.did);
        const name = typeof entry.displayName === 'string' ? entry.displayName.trim() : '';
        const handle = typeof entry.handle === 'string' && entry.handle ? `@${entry.handle}` : '';
        rows.push(el('li', {}, link(profilePath(entry.did), name || handle || entry.did),
          name && handle && el('p', { className: 'hint' }, handle)));
      }
      profiles.append(...rows);
      status.replaceChildren();
      if (!shown.size && !cursor) status.append(el('p', {}, 'No published profiles use this area yet.'));
      more.textContent = 'Load more profiles';
      if (rows.length) focusTarget = rows[0].querySelector('a');
      else if (!cursor) focusTarget = profiles.lastElementChild?.querySelector('a');
      more.hidden = !cursor;
    } catch {
      if (!main.isConnected) return;
      status.replaceChildren(notice('The profile index is unavailable. Try again.', true));
      more.textContent = 'Try again';
      more.hidden = false;
    } finally {
      loading = false;
      more.disabled = false;
      if (focusWasOnMore && main.isConnected && [more, document.body].includes(document.activeElement)) {
        focusTarget?.focus();
      }
    }
  }

  void load();
}
