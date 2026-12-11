import { el } from './dom.js';
import { validDid } from './profile.js';

// Find a Bluesky account by name or handle: an ARIA combobox over the public
// Bluesky typeahead (app.bsky.actor.searchActorsTypeahead). It suggests; it
// never decides. Choosing fills the field with the handle, and the caller
// resolves and verifies it as for a typed handle. A typed DID is accepted but
// never suggested or shown back.
const HANDLE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const DEBOUNCE_MS = 200;
let fieldCount = 0;

export const validHandle = (value) => typeof value === 'string' && value !== 'handle.invalid' && value.length <= 253 && HANDLE.test(value);

function suggestion(actor, id) {
  const name = typeof actor.displayName === 'string' ? actor.displayName.trim() : '';
  const avatar = typeof actor.avatar === 'string' && actor.avatar.startsWith('https://') ? actor.avatar : '';
  return el('li', { id, role: 'option', 'aria-selected': 'false', className: 'account-option', 'data-handle': actor.handle },
    avatar ? el('img', { src: avatar, alt: '', width: 32, height: 32, loading: 'lazy', referrerpolicy: 'no-referrer' })
      : el('span', { className: 'account-option-avatar', 'aria-hidden': 'true' }),
    el('span', { className: 'account-option-text' },
      name && name.toLowerCase() !== actor.handle && el('strong', { dir: 'auto' }, name),
      el('span', { dir: 'ltr' }, `@${actor.handle}`)));
}

export function accountField({
  label, name, value = '', help = '', required = false, placeholder = 'name.bsky.social', autocomplete = 'off',
  search, onChoose, limit = 6,
}) {
  const id = name.replaceAll('.', '-');
  const listId = `${id}-suggestions-${++fieldCount}`;
  const helpId = `${id}-help`;
  const statusId = `${id}-search-status`;
  const input = el('input', {
    id, name, value, type: 'text', required, placeholder, autocomplete,
    spellcheck: 'false', autocapitalize: 'none', maxlength: '2048',
    role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': listId,
    'aria-describedby': [help && helpId, statusId].filter(Boolean).join(' '),
  });
  const list = el('ul', { id: listId, className: 'account-suggestions', role: 'listbox', 'aria-label': 'Matching Bluesky accounts', hidden: true });
  const status = el('p', { id: statusId, className: 'hint account-search-status', 'aria-live': 'polite' });
  let timer;
  let pending;
  let active = -1;
  let lastQuery = '';

  function stop() {
    clearTimeout(timer);
    pending?.abort();
    pending = undefined;
  }

  function close() {
    stop();
    active = -1;
    input.removeAttribute('aria-activedescendant');
    input.setAttribute('aria-expanded', 'false');
    list.hidden = true;
    list.replaceChildren();
  }

  function highlight(index) {
    list.children[active]?.setAttribute('aria-selected', 'false');
    active = index;
    const option = list.children[active];
    if (!option) {
      input.removeAttribute('aria-activedescendant');
      return;
    }
    option.setAttribute('aria-selected', 'true');
    input.setAttribute('aria-activedescendant', option.id);
    option.scrollIntoView({ block: 'nearest' });
  }

  function choose(option) {
    const actor = { handle: option.dataset.handle };
    input.value = actor.handle;
    lastQuery = actor.handle;
    close();
    status.textContent = '';
    input.focus();
    onChoose?.(actor.handle);
  }

  async function run(query) {
    const controller = new AbortController();
    pending = controller;
    try {
      const actors = await search(query, controller.signal);
      if (pending !== controller) return;
      const seen = new Set();
      const shown = actors.filter((actor) => {
        const handle = typeof actor?.handle === 'string' ? actor.handle.toLowerCase() : '';
        if (!validHandle(handle) || seen.has(handle)) return false;
        seen.add(handle);
        actor.handle = handle;
        return true;
      }).slice(0, limit);
      list.replaceChildren(...shown.map((actor, index) => suggestion(actor, `${listId}-${index}`)));
      active = -1;
      input.removeAttribute('aria-activedescendant');
      list.hidden = shown.length === 0;
      input.setAttribute('aria-expanded', String(shown.length > 0));
      status.textContent = shown.length ? `${shown.length === 1 ? '1 account' : `${shown.length} accounts`} found. Use the arrow keys to choose.`
        : 'No matching accounts. You can still enter a full handle.';
    } catch {
      if (pending === controller) {
        close();
        status.textContent = 'Suggestions are unavailable. You can still enter a full handle.';
      }
    } finally {
      if (pending === controller) pending = undefined;
    }
  }

  function queue() {
    const query = input.value.trim().replace(/^@+/, '');
    if (query === lastQuery) return;
    lastQuery = query;
    close();
    status.textContent = '';
    // A DID is used as typed; names and partial handles are searched.
    if (query.length < 2 || query.length > 64 || validDid(query)) return;
    timer = setTimeout(() => run(query), DEBOUNCE_MS);
  }

  input.addEventListener('input', (event) => { if (!event.isComposing) queue(); });
  input.addEventListener('compositionend', queue);
  input.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    if (event.key === 'Escape') {
      if (!list.hidden) {
        event.preventDefault();
        close();
      }
      return;
    }
    if (event.key === 'Tab') {
      close();
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (list.hidden) return;
      event.preventDefault();
      const last = list.children.length - 1;
      highlight(event.key === 'ArrowDown' ? (active >= last ? 0 : active + 1) : (active <= 0 ? last : active - 1));
    } else if (event.key === 'Enter' && !list.hidden && active !== -1) {
      event.preventDefault();
      choose(list.children[active]);
    }
  });
  // Keep focus in the field while a pointer picks a suggestion.
  list.addEventListener('mousedown', (event) => event.preventDefault());
  list.addEventListener('click', (event) => {
    const option = event.target.closest('[role="option"]');
    if (option) choose(option);
  });
  input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== input) close(); }, 0));

  const element = el('div', { className: 'field account-field' },
    el('label', { for: id }, label), input, list,
    help && el('p', { id: helpId, className: 'hint' }, help), status);
  return { element, input, clear: () => { input.value = ''; lastQuery = ''; close(); status.textContent = ''; } };
}
