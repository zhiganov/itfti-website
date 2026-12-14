import { readFileSync } from 'node:fs';
import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';

export const cardSize = { width: 1200, height: 630 };
const paper = '#f7f5f2';
const ink = '#890405';
const slab = '"ItFtI Slab Bold"';
const slabMedium = '"ItFtI Slab Medium"';
const sans = '"ItFtI Franklin"';
const inset = 72;
const innerWidth = cardSize.width - 2 * inset;
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

let fontsReady = false;
function registerFonts() {
  if (fontsReady) return;
  const fonts = [
    [import.meta.resolve('@fontsource/zilla-slab/files/zilla-slab-latin-500-normal.woff2'), 'ItFtI Slab Medium'],
    [import.meta.resolve('@fontsource/zilla-slab/files/zilla-slab-latin-700-normal.woff2'), 'ItFtI Slab Bold'],
    [import.meta.resolve('@fontsource/libre-franklin/files/libre-franklin-latin-600-normal.woff2'), 'ItFtI Franklin'],
  ];
  for (const [url, alias] of fonts) {
    if (!GlobalFonts.register(readFileSync(new URL(url)), alias)) {
      throw new Error(`Could not load the ${alias} share-card font.`);
    }
  }
  fontsReady = true;
}

const clean = (value = '') => String(value ?? '').replace(/\s+/gu, ' ').trim();

function fittedPrefix(context, text, width) {
  const chars = [...graphemes.segment(text)];
  let low = 0;
  let high = chars.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const end = chars[mid]?.index ?? text.length;
    if (context.measureText(text.slice(0, end)).width <= width) low = mid;
    else high = mid - 1;
  }
  return text.slice(0, chars[low]?.index ?? text.length);
}

function linesWithin(context, value, width, limit) {
  let remaining = clean(value);
  const lines = [];
  while (remaining && lines.length < limit) {
    if (context.measureText(remaining).width <= width) {
      lines.push(remaining);
      break;
    }
    if (lines.length === limit - 1) {
      const prefix = fittedPrefix(context, remaining, width - context.measureText('…').width);
      lines.push(`${prefix.trimEnd()}…`);
      break;
    }
    const prefix = fittedPrefix(context, remaining, width);
    const breakAt = remaining[prefix.length] === ' ' ? prefix.length : prefix.lastIndexOf(' ');
    const line = breakAt > 0 ? prefix.slice(0, breakAt) : prefix;
    if (!line) {
      lines.push('…');
      break;
    }
    lines.push(line);
    remaining = remaining.slice(line.length).trimStart();
  }
  return lines;
}

function balancedTitle(context, title, width) {
  let lines = linesWithin(context, title, width, 3);
  if (lines.length < 2 || lines.at(-1).endsWith('…')) return lines;
  const lineCount = lines.length;
  const words = clean(title).split(' ');
  const widestWord = Math.max(...words.map((word) => context.measureText(word).width));
  const averageLine = context.measureText(clean(title)).width / lineCount;
  let low = Math.min(width, Math.ceil(Math.max(widestWord, averageLine)));
  let high = width;
  while (low < high) {
    const next = Math.floor((low + high) / 2);
    const candidate = linesWithin(context, title, next, lineCount);
    if (candidate.at(-1)?.endsWith('…')) low = next + 1;
    else {
      high = next;
      lines = candidate;
    }
  }
  return lines;
}

const titleTracking = (size) => `${-size / 100}px`;

function layout(context, { kind, title, marker, byline, summary, outcome }) {
  const home = kind === 'home';
  const theory = kind === 'theory';
  const titleWidth = home ? 720 : 880;
  let titleSize = home ? 84 : 80;
  const fullTitle = [title, marker].filter(Boolean).join(' ');
  context.font = `700 ${titleSize}px ${slab}`;
  context.letterSpacing = titleTracking(titleSize);
  if (!home && linesWithin(context, fullTitle, titleWidth, 2).at(-1)?.endsWith('…')) {
    titleSize = theory ? 58 : 60;
    context.font = `700 ${titleSize}px ${slab}`;
    context.letterSpacing = titleTracking(titleSize);
  }
  const titleLines = balancedTitle(context, fullTitle, titleWidth);
  if (marker && titleLines.at(-1)?.endsWith('…')) {
    titleLines.splice(0, titleLines.length,
      ...linesWithin(context, title, titleWidth, 2), ...linesWithin(context, marker, titleWidth, 1));
  }
  context.letterSpacing = '0px';
  context.font = `600 32px ${sans}`;
  const bylineLines = linesWithin(context, byline, innerWidth, 1);
  context.font = `500 36px ${slabMedium}`;
  const summaryLines = linesWithin(context, summary, home ? 718 : 900, 2);
  context.font = `500 32px ${slabMedium}`;
  const outcomeLines = linesWithin(context, outcome, 840, 1);
  const outcomeWidth = outcomeLines.length ? context.measureText(outcomeLines[0]).width + 44 : 0;
  return { titleSize, titleLines, bylineLines, summaryLines, outcomeLines, outcomeWidth };
}

function drawLines(context, lines, x, top, font, lineHeight, tracking = '0px') {
  context.font = font;
  context.letterSpacing = tracking;
  for (const line of lines) {
    context.fillText(line, x, top + 5);
    top += lineHeight;
  }
  return top;
}

export async function createCardRenderer(sealSource) {
  registerFonts();
  const seal = await loadImage(sealSource);
  const lightSeal = createCanvas(300, 300);
  const mask = lightSeal.getContext('2d');
  mask.drawImage(seal, 0, 0, 300, 300);
  mask.globalCompositeOperation = 'source-in';
  mask.fillStyle = paper;
  mask.fillRect(0, 0, 300, 300);

  return {
    measure(card) {
      return layout(createCanvas(1, 1).getContext('2d'), card);
    },
    async render(card) {
      const canvas = createCanvas(cardSize.width, cardSize.height);
      const context = canvas.getContext('2d');
      const home = card.kind === 'home';
      const fg = home ? paper : ink;
      context.fillStyle = home ? ink : paper;
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = fg;
      context.textBaseline = 'top';
      if (card.kind === 'draft') {
        for (let x = 0; x < innerWidth; x += 40) {
          context.fillRect(inset + x, 64, Math.min(28, innerWidth - x), 8);
        }
      } else if (!home) {
        context.fillRect(inset, 64, innerWidth, 8);
      }

      const text = layout(context, card);
      let y = drawLines(context, text.titleLines, inset, home ? 64 : 112,
        `700 ${text.titleSize}px ${slab}`, text.titleSize, titleTracking(text.titleSize));
      if (text.bylineLines.length) {
        y = drawLines(context, text.bylineLines, inset, y + 24, `600 32px ${sans}`, 39);
      }
      drawLines(context, text.summaryLines, inset, y + 18, `500 36px ${slabMedium}`, 46);
      if (text.outcomeLines.length) {
        const top = y + 57;
        drawLines(context, ['Where it ends'], inset, y + 18, `500 26px ${slabMedium}`, 32);
        context.strokeStyle = ink;
        context.lineWidth = 3;
        context.strokeRect(inset - 7, top - 7, text.outcomeWidth + 14, 72);
        context.lineWidth = 1;
        context.strokeRect(inset, top, text.outcomeWidth, 58);
        context.strokeRect(inset + 3, top + 3, text.outcomeWidth - 6, 52);
        drawLines(context, text.outcomeLines, inset + 22, top + 10, `500 32px ${slabMedium}`, 38);
      }

      drawLines(context, [card.site], inset, 532, `700 34px ${slab}`, 42);
      if (home) context.drawImage(lightSeal, 828, 120, 300, 300);
      else context.drawImage(seal, 1020, 466, 108, 108);
      return canvas.encode('png');
    },
  };
}
