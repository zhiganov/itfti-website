import { readFileSync } from 'node:fs';
import { GlobalFonts } from '@napi-rs/canvas';

const slab = '@fontsource/zilla-slab';
const franklin = '@fontsource/libre-franklin';
const fallbackFamilies = [
  // Use monochrome emoji ahead of symbol glyphs in the CJK fonts.
  '@fontsource-variable/noto-emoji',
  '@fontsource-variable/noto-sans',
  '@fontsource-variable/noto-sans-sc',
  '@fontsource-variable/noto-sans-jp',
  '@fontsource-variable/noto-sans-kr',
];
const registered = new Set();
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const ignorable = /\p{Default_Ignorable_Code_Point}/u;

function fontSet(packageName, weight) {
  const id = packageName.split('/')[1];
  const coverage = JSON.parse(readFileSync(new URL(import.meta.resolve(`${packageName}/unicode.json`)), 'utf8'));
  const index = new Map();
  let base;
  for (const [part, ranges] of Object.entries(coverage)) {
    const subset = part.replace(/^\[(\d+)\]$/, '$1');
    // Use a different alias for each slice so registering later slices cannot
    // replace a slice already in use at the same weight.
    const alias = `${id}-${weight}-${subset}`;
    const file = `${packageName}/files/${id}-${subset}-${weight}-normal.woff2`;
    const face = { alias, file };
    if (part === 'latin') base = face;
    for (const range of ranges.split(',')) {
      const [first, last = first] = range.trim().slice(2).split('-').map((hex) => Number.parseInt(hex, 16));
      for (let point = first; point <= last; point++) {
        if (!index.has(point)) index.set(point, face);
      }
    }
  }
  return { index, base };
}

let fonts;
function getFonts() {
  if (!fonts) {
    const fallback = new Map();
    for (const name of fallbackFamilies) {
      for (const [point, face] of fontSet(name, 'wght').index) {
        if (!fallback.has(point)) fallback.set(point, face);
      }
    }
    fonts = { bold: fontSet(slab, '700'), medium: fontSet(slab, '500'), byline: fontSet(franklin, '600'), fallback };
  }
  return fonts;
}

function familyList({ index, base }, fallback, ...values) {
  const selected = new Set([base]);
  const text = values.map((value) => {
    let result = '';
    const normalized = String(value ?? '').normalize('NFC').replace(/\s+/gu, ' ');
    for (const { segment } of graphemes.segment(normalized)) {
      let present = false;
      let display = '';
      for (const character of segment) {
        if (ignorable.test(character)) {
          display += character;
          continue;
        }
        const point = character.codePointAt(0);
        const face = index.get(point) || fallback.get(point);
        if (!face) continue;
        present = true;
        display += character;
        selected.add(face);
      }
      if (present) result += display;
    }
    return result;
  });
  for (const face of selected) {
    if (registered.has(face.alias)) continue;
    const data = readFileSync(new URL(import.meta.resolve(face.file)));
    if (!GlobalFonts.register(data, face.alias)) throw new Error(`Could not load the ${face.alias} share-card font.`);
    registered.add(face.alias);
  }
  return { text, families: [...selected].map(({ alias }) => `"${alias}"`).join(', ') };
}

const untitled = {
  profile: 'Unnamed account',
  project: 'Project',
  guild: 'Guild',
  theory: 'Theory of change',
};

export function cardText(card) {
  const { bold, medium, byline, fallback } = getFonts();
  const heading = familyList(bold, fallback, card.title, card.marker, card.site);
  const body = familyList(medium, fallback, card.summary, card.outcome);
  const subhead = familyList(byline, fallback, card.byline);
  const [title, marker, site] = heading.text;
  const [summary, outcome] = body.text;
  return {
    title: title.trim() || untitled[card.kind] || 'ItFtI', marker, site, summary, outcome,
    byline: subhead.text[0],
    slab: heading.families, slabMedium: body.families, sans: subhead.families,
  };
}
