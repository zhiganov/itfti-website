import { handleOf, NO_HANDLE } from './account-names.js';
import { badge, button, buttonGroup, buttonLink, el, field, link, notice } from './dom.js';
import { atRecord, validDid } from './profile.js';
import { suppressedDids } from './moderation.js';
import { funderPath, projectPath, validRkey } from './projects.js';
import { accountLabel } from './area-view.js';
import { amountText } from './project-view.js';
import { evidenceLink, previewRecords } from './evidence.js';
import { FUNDING_DOWNLOADS } from './api.js';

// Who funds what (#220): awarded funding across ItFtI, as projects or public sources say. Amounts
// show as stated and are never added up; nothing is ranked.

const text = (value, max = 1200) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const KIND_NAMES = {
  grant: 'grant', 'in-kind': 'in kind', prize: 'prize', contract: 'contract', equity: 'equity',
  'recoverable-grant': 'recoverable grant', donation: 'donation', incubation: 'incubation',
};
export const kindName = (kind) => KIND_NAMES[kind] || kind.replaceAll('-', ' ');

// One row: funder → project, then the details, then who says it and the evidence.
export function ledgerRow(entry) {
  const key = entry?.project?.key;
  const name = text(entry?.project?.name);
  const host = text(entry?.funder?.host, 253);
  const funder = text(entry?.funder?.name, 300) || host;
  const evidence = typeof entry?.evidence === 'string' && (entry.evidence.startsWith('https://') || atRecord(entry.evidence)) ? entry.evidence : '';
  const unclaimed = entry?.project?.unclaimed === true;
  if (!validDid(entry?.did) || !validRkey(key) || !name || !host || suppressedDids.has(entry.did)) return null;
  if (unclaimed && !evidence) return null;
  const amount = entry.amount && Number.isInteger(entry.amount.value) && /^[A-Z]{3}$/.test(entry.amount.currency || '') ? amountText(entry.amount) : '';
  const details = [text(entry.programme), Number.isInteger(entry.year) ? entry.year : '', entry.kind ? kindName(text(entry.kind, 32)) : '', amount]
    .filter((part) => part !== '');
  const holder = unclaimed ? accountLabel(entry) : (handleOf(entry) || NO_HANDLE);
  return el('li', {},
    el('p', { className: 'ledger-line' },
      link(funderPath(host), funder),
      el('span', { 'aria-hidden': 'true' }, ' → '), el('span', { className: 'sr-only' }, ' funded '),
      link(projectPath(entry.did, key), name),
      unclaimed && [' ', badge('Not confirmed by the project')]),
    details.length > 0 && el('p', { className: 'hint' }, details.join(' · ')),
    el('p', { className: unclaimed ? '' : 'hint' }, `Stated by ${holder}`,
      evidence && ['\u00a0· ', evidenceLink(evidence, ['Evidence', el('span', { className: 'sr-only' }, ` for ${name}`)])]));
}

function readFilters(search) {
  const params = new URLSearchParams(search);
  const funder = (params.get('funder') || '').trim().toLowerCase();
  const year = params.get('year') || '';
  const kind = params.get('kind') || '';
  return {
    funder: /^[a-z0-9.-]{1,253}$/.test(funder) ? funder : '',
    year: /^\d{4}$/.test(year) ? year : '',
    kind: /^[a-z-]{1,32}$/.test(kind) ? kind : '',
  };
}

export function publicFundingLedger(main, api, { search = typeof location === 'undefined' ? '' : location.search } = {}) {
  document.title = 'Who funds what · ItFtI';
  main.classList.add('funding-ledger-page');
  let filters = readFilters(search);
  let options = null;
  let cursor = null;
  let busy = false;
  let shown = 0;
  let run = 0;
  const seen = new Set();
  const list = el('ul', { className: 'plain-links project-list ledger-list' });
  const status = el('div', { 'aria-live': 'polite' });
  const more = button('More', { kind: 'secondary', onClick: () => load() });
  const moreRow = el('div', { hidden: true }, more);
  const filterRow = el('form', { className: 'ledger-filters', onSubmit: (event) => event.preventDefault() });

  const select = (label, name, values, labelOf) => field(label, name, filters[name],
    { options: ['', ...values], optionLabel: (value) => (value === '' ? 'All' : labelOf(value)) });

  function drawFilters() {
    if (!options) return;
    const keep = (name, values) => (filters[name] && !values.includes(filters[name]) ? [...values, filters[name]] : values);
    const funderNames = new Map(options.funders.map((f) => [f.host, f.name]));
    filterRow.replaceChildren(
      select('Funder', 'funder', keep('funder', options.funders.map((f) => f.host)), (host) => funderNames.get(host) || host),
      select('Year', 'year', keep('year', options.years.map(String)), String),
      select('Kind', 'kind', keep('kind', options.kinds), (kind) => kindName(kind)[0].toUpperCase() + kindName(kind).slice(1)));
  }

  filterRow.addEventListener('change', (event) => {
    const { name, value } = event.target;
    if (!['funder', 'year', 'kind'].includes(name)) return;
    filters = { ...filters, [name]: value };
    const query = new URLSearchParams(Object.entries(filters).filter(([, v]) => v));
    try { history.replaceState(null, '', `/funding${query.size ? `?${query}` : ''}`); } catch { /* The address is a convenience. */ }
    cursor = null;
    shown = 0;
    seen.clear();
    list.replaceChildren();
    void load();
  });

  async function load() {
    if (busy && cursor !== null) return;
    const mine = ++run;
    busy = true;
    more.disabled = true;
    const focusWasOnMore = document.activeElement === more;
    status.replaceChildren(notice('Loading…'));
    try {
      const page = await api.fundingLedger({ ...filters, cursor });
      if (mine !== run || !main.isConnected) return;
      if (!options) {
        options = page.filters;
        drawFilters();
      }
      cursor = page.cursor;
      const rows = page.entries.filter((entry) => !seen.has(entry?.uri) && seen.add(entry?.uri)).map(ledgerRow).filter(Boolean);
      shown += rows.length;
      list.append(...rows);
      status.replaceChildren();
      if (!shown && !cursor) status.append(el('p', {}, 'No funding matches.'));
      more.textContent = 'More';
      moreRow.hidden = !cursor;
      if (focusWasOnMore && rows[0]) rows[0].querySelector('a')?.focus();
      setTimeout(() => { if (main.isConnected) void previewRecords(main, api); }, 0);
    } catch {
      if (mine !== run || !main.isConnected) return;
      status.replaceChildren(notice('Couldn’t load.', true));
      more.textContent = 'Try again';
      moreRow.hidden = false;
    } finally {
      if (mine === run) {
        busy = false;
        more.disabled = false;
      }
    }
  }

  main.append(el('h1', {}, 'Who funds what'),
    el('p', { className: 'lede notice' }, 'Awarded funding, as projects or public sources say. Not written by funders.'),
    buttonGroup(
      buttonLink(FUNDING_DOWNLOADS.csv, 'Download CSV', { kind: 'secondary', size: 'sm', download: '' }),
      buttonLink(FUNDING_DOWNLOADS.json, 'Download JSON', { kind: 'secondary', size: 'sm', download: '' })),
    filterRow,
    el('section', { className: 'work-section', 'aria-label': 'Funding' }, list, status, moreRow),
    el('p', { className: 'hint ledger-note' }, 'Only funding published on ItFtI. Amounts as stated, never added up.'));
  void load();
}
