// Flywheels (ttW#211): a theory of change whose focus is "flywheel" says how
// the project's effort compounds, as steps whose links loop back. Everything
// here is plain data, so it can be tested without a page.

// Absent, or any value the app doesn't know yet, reads as an impact theory.
export const theoryKind = (record) => (record?.focus === 'flywheel' ? 'flywheel' : 'impact');

// The steps of a flywheel in turning order, when its steps and links form one
// simple loop: each step has exactly one link out, to the next, and the last
// leads back to the first. Conditions stand outside the loop; each must point
// at steps only. Anything else returns null, and the page draws the general
// diagram instead.
export const MOST_CONDITIONS = 3;
export function flywheelLoop(record) {
  const nodes = record?.nodes ?? [];
  const links = record?.links ?? [];
  const index = new Map(nodes.map(({ id }, at) => [id, at]));
  const isCondition = (at) => nodes[at]?.kind === 'condition';
  const steps = nodes.map((_, at) => at).filter((at) => !isCondition(at));
  if (steps.length < 3) return null;
  const next = new Map();
  const into = new Map();
  const conditions = new Map();
  for (const link of links) {
    const from = index.get(link.from);
    const to = index.get(link.to);
    if (from === undefined || to === undefined || from === to) return null;
    if (isCondition(from)) {
      if (isCondition(to)) return null;
      if (!conditions.has(from)) conditions.set(from, []);
      // Two links from one condition to the same step are drawn as one line.
      const leans = conditions.get(from);
      if (!leans.some((lean) => lean.to === to)) leans.push({ to, link });
      continue;
    }
    // A step leads only to the next step, never to a condition, and a link
    // marked as a condition between steps is not a turn of the wheel.
    if (isCondition(to) || link.relation === 'condition') return null;
    if (next.has(from) || into.has(to)) return null;
    next.set(from, { to, link });
    into.set(to, from);
  }
  if (next.size !== steps.length) return null;
  const order = [];
  const turns = [];
  let at = steps[0];
  for (let count = 0; count < steps.length; count++) {
    if (order.includes(at)) return null;
    order.push(at);
    const step = next.get(at);
    turns.push(step.link);
    at = step.to;
  }
  if (at !== steps[0]) return null;
  // Every condition must lean on the wheel.
  const outside = nodes.map((_, at) => at).filter(isCondition);
  if (outside.some((at) => !conditions.has(at))) return null;
  // More than three conditions beside one step is more than the loop has
  // room for: the general diagram lays those out better.
  const beside = new Map();
  for (const at of outside) {
    const step = conditions.get(at)[0].to;
    beside.set(step, (beside.get(step) ?? 0) + 1);
    if (beside.get(step) > MOST_CONDITIONS) return null;
  }
  return {
    steps: order,
    turns,
    conditions: outside.map((at) => ({ node: at, links: conditions.get(at).map(({ to, link }) => ({ step: order.indexOf(to), link })) })),
  };
}

// The words on a link, as the general diagram puts them (toc-mermaid.mjs):
// only assessed links and conditions get any.
const supportWords = { supported: 'supported', 'partly-supported': 'partly supported', insufficient: 'not enough evidence', conflicting: 'evidence conflicts' };
export function linkWords({ support, relation }) {
  const words = supportWords[support];
  if (relation === 'condition') return words ? `condition, ${words}` : 'condition';
  return words || '';
}

// How wide a piece of text is, in average lower-case Latin letters: a CJK
// character or an emoji takes about two, a capital about one and a half.
const WIDE = /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6\u{1F000}-\u{1FAFF}\u{20000}-\u{3FFFD}]/u;
function characterUnits(character) {
  if (/^[\p{M}\u200B-\u200D\uFE00-\uFE0F]$/u.test(character)) return 0;
  if (WIDE.test(character)) return 2;
  if (/[MW]/.test(character)) return 1.8;
  if (/[mw]/.test(character)) return 1.6;
  if (/\p{Lu}/u.test(character)) return 1.4;
  if (/\p{Nd}/u.test(character)) return 1.1;
  return 1;
}
export function textUnits(text) {
  let units = 0;
  for (const character of text) units += characterUnits(character);
  return units;
}

// Letters as people see them, so a break never splits an accent from its letter.
function graphemes(text) {
  if (typeof Intl !== 'undefined' && Intl.Segmenter) {
    return [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map(({ segment }) => segment);
  }
  return [...text];
}

// Words for a diagram label, broken into lines no wider than `width`
// average letters (textUnits). A word wider than a line on its own (text
// without spaces, a URL, a long compound) is broken to fit.
export function wrapWords(text, width) {
  const lines = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (textUnits(word) > width) {
      if (line) lines.push(line);
      line = '';
      for (const letter of graphemes(word)) {
        if (line && textUnits(line + letter) > width) {
          lines.push(line);
          line = letter;
        } else line += letter;
      }
    } else if (line && textUnits(`${line} ${word}`) > width) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

// The words on a link, on paper with a little room around them: one line,
// or, given the most room they may take across, as many lines as that needs.
const WORDS_LINE = 14;
export function wordsBox(words, { compact = false, max = Infinity } = {}) {
  const charWidth = compact ? 6.4 : 6.9;
  const lines = max === Infinity ? [words] : wrapWords(words, Math.max(10, Math.floor((max - 12) / charWidth)));
  return {
    lines, lineHeight: WORDS_LINE,
    width: Math.max(...lines.map((line) => [...line].length)) * charWidth + 12,
    height: lines.length === 1 ? (compact ? 18 : 20) : lines.length * WORDS_LINE + 4,
  };
}

// Round the circle, where a link's words go: a turn's just inside the
// circle beside its arc (`inside`), a condition's on the middle of its line.
// Either way they stay inside the drawing, moved along sideways if need be.
export function wordsOnLoop(words, at, { compact = false, bounds, inside = null } = {}) {
  if (!words) return null;
  const shape = wordsBox(words, { compact });
  let { x, y } = at;
  if (inside) {
    const ux = Math.cos(inside.angle);
    const uy = Math.sin(inside.angle);
    const back = inside.radius - 8 - Math.abs(ux) * shape.width / 2 - Math.abs(uy) * shape.height / 2;
    x = ux * back;
    y = uy * back;
  }
  x = Math.min(Math.max(x, bounds.x + shape.width / 2), bounds.x + bounds.width - shape.width / 2);
  return { ...shape, x, y };
}

// Where everything sits: the steps evenly round a circle, starting at the
// top and turning clockwise, and each condition outside the circle, beyond
// the step it leans on but within the circle's width, so a narrow screen
// scrolls no more than the loop needs. Coordinates are in pixels around the
// circle's centre. Compact sizes keep a loop of five steps inside the 350px a phone leaves it.
export function loopLayout(loop, labels, { compact = false } = {}) {
  const width = compact ? 124 : 176;
  const chars = compact ? 15 : 21;
  const lineHeight = compact ? 16 : 18;
  const pad = compact ? 8 : 12;
  const gap = compact ? 56 : 80;
  const margin = compact ? 6 : 12;
  const box = (label) => {
    const lines = wrapWords(label, chars);
    return { lines, width, height: lines.length * lineHeight + pad * 2 };
  };
  const stepBoxes = loop.steps.map((node) => box(labels[node]));
  const count = loop.steps.length;
  const tallest = Math.max(...stepBoxes.map(({ height }) => height));
  // Neighbouring boxes must clear each other along the chord between them.
  const sin = Math.sin(Math.PI / count);
  const radius = Math.ceil(Math.max(compact ? 100 : 170, (width + gap) / (2 * sin), (tallest + gap) / (2 * sin)));
  const steps = stepBoxes.map((shape, at) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * at) / count;
    return { ...shape, node: loop.steps[at], angle, x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
  });
  const placed = [...steps];
  const clash = (shape) => placed.find((other) => Math.abs(shape.x - other.x) < (shape.width + other.width) / 2 + gap / 2
    && Math.abs(shape.y - other.y) < (shape.height + other.height) / 2 + gap / 2);
  const left = Math.min(...steps.map(({ x, width: w }) => x - w / 2));
  const right = Math.max(...steps.map(({ x, width: w }) => x + w / 2));
  const conditions = loop.conditions.map(({ node, links }) => {
    const shape = { ...box(labels[node]), node, links };
    const step = steps[links[0].step];
    const ux = Math.cos(step.angle);
    const uy = Math.sin(step.angle);
    // Straight out from the step, kept within the circle's width, then
    // further up or down (away from the middle) until nothing is in the way.
    // Room for the line between them and its words.
    const out = (step.height + shape.height) / 2 + Math.max(gap, 40);
    shape.x = Math.min(Math.max(step.x + ux * out, left + shape.width / 2), right - shape.width / 2);
    shape.y = step.y + uy * out;
    // Each move clears one box for good, so this ends with nothing in the way.
    const away = uy < 0 ? -1 : 1;
    for (let other = clash(shape); other; other = clash(shape)) {
      shape.y = other.y + away * ((shape.height + other.height) / 2 + gap / 2 + 1);
    }
    placed.push(shape);
    return shape;
  });
  const all = [...steps, ...conditions];
  const minX = Math.min(...all.map(({ x, width: w }) => x - w / 2)) - margin;
  const maxX = Math.max(...all.map(({ x, width: w }) => x + w / 2)) + margin;
  const minY = Math.min(...all.map(({ y, height }) => y - height / 2)) - margin;
  const maxY = Math.max(...all.map(({ y, height }) => y + height / 2)) + margin;
  return { radius, steps, conditions, lineHeight, viewBox: { x: minX, y: minY, width: maxX - minX, height: maxY - minY } };
}

// Below this width the circle would scroll, so the loop is drawn tall.
export const COLUMN_BELOW = 560;

// The same loop for a narrow screen: the steps stacked in one column, the
// width of the drawing less a lane on the left for the way back from the
// last step to the first. Between two steps there is room for an arrow
// with its words to its left; each condition sits under the step it leans
// on, in the right half, with room for its own line above it.
//
// Words never share room: a turn's stay between the lane and the arrow, on
// the left; a condition's stay right of the arrow, no wider than the
// condition's box, on its line (the first under a step) or just above its
// box (a second or third, whose line goes round the boxes above it). Words
// too long for their room take more lines, and the space below the step
// grows to hold them.
export function columnLayout(loop, labels, { width: total }) {
  const margin = 6;
  const lane = 30;
  const lineHeight = 16;
  const pad = 8;
  const charWidth = 6.8;
  const arrowRoom = 40;
  const laneX = margin + lane / 2;
  const stepLeft = margin + lane;
  const stepWidth = Math.max(160, Math.floor(total - stepLeft - margin));
  const centre = stepLeft + stepWidth / 2;
  const leaning = new Map();
  for (const condition of loop.conditions) {
    const at = condition.links[0].step;
    if (!leaning.has(at)) leaning.set(at, []);
    leaning.get(at).push(condition);
  }
  // Each further condition under one step needs 8px beside the boxes for its line.
  const most = Math.max(1, ...[...leaning.values()].map(({ length }) => length));
  const conditionWidth = Math.floor(stepWidth / 2 - 12 - 8 * (most - 1));
  const conditionLeft = stepLeft + stepWidth - conditionWidth;
  const conditionX = conditionLeft + conditionWidth / 2;
  // A turn's words end 8px before the arrow and start clear of the lane's own words.
  const turnRoom = centre - 8 - (laneX + 10);
  const box = (label, width) => {
    const lines = wrapWords(label, Math.max(8, Math.floor((width - 24) / charWidth)));
    return { lines, width, height: lines.length * lineHeight + pad * 2 };
  };
  // Under a box's lower edge: 12px of line, the words, then 10px of line.
  const roomFor = (words) => Math.max(arrowRoom, words ? 12 + words.height + 10 : 0);
  const steps = [];
  const conditions = [];
  const turnWords = loop.turns.map(() => null);
  const final = loop.steps.length - 1;
  let y = 12;
  for (const [at, node] of loop.steps.entries()) {
    const shape = box(labels[node], stepWidth);
    steps.push({ ...shape, node, x: centre, y: y + shape.height / 2 });
    y += shape.height;
    const words = at < final ? linkWords(loop.turns[at]) : '';
    if (words) {
      const placed = wordsBox(words, { compact: true, max: turnRoom });
      turnWords[at] = { ...placed, x: centre - 8 - placed.width / 2, y: y + 12 + placed.height / 2 };
    }
    let below = y;
    for (const [stacked, condition] of (leaning.get(at) ?? []).entries()) {
      const placed = box(labels[condition.node], conditionWidth);
      const said = linkWords(condition.links[0].link);
      const words = said ? wordsBox(said, { compact: true, max: conditionWidth }) : null;
      const top = stacked ? below + (words ? 10 + words.height + 4 : 16) : y + roomFor(words);
      conditions.push({
        ...placed, node: condition.node, links: condition.links, x: conditionX, y: top + placed.height / 2, stacked,
        // Straight up from the first; the rest go round it, each 8px further left.
        lineX: stacked ? conditionLeft - 8 * stacked : conditionX,
        words: words && { ...words, x: conditionX, y: (stacked ? below + 10 : y + 12) + words.height / 2 },
      });
      below = top + placed.height;
    }
    // After the last step only its conditions need room.
    if (at < final) y = Math.max(y + roomFor(turnWords[at]), below > y ? below + 16 : 0);
    else y = below;
  }
  y += 12;
  // The way back: its words turned along the lane, within the drawing's height.
  const back = linkWords(loop.turns[final]);
  if (back) {
    const placed = wordsBox(back, { compact: true });
    const middle = (steps[0].y + steps[final].y) / 2;
    turnWords[final] = {
      ...placed, turned: true, width: placed.height, height: placed.width, x: laneX,
      y: Math.min(Math.max(middle, placed.width / 2), Math.max(placed.width / 2, y - placed.width / 2)),
    };
  }
  return {
    kind: 'column', steps, conditions, turnWords, lineHeight, centre, stepLeft, laneX,
    viewBox: { x: 0, y: 0, width: Math.max(total, stepLeft + stepWidth + margin), height: y },
  };
}

const inside = (point, shape, margin) => Math.abs(point.x - shape.x) <= shape.width / 2 + margin
  && Math.abs(point.y - shape.y) <= shape.height / 2 + margin;

// One turn of the wheel: an arc of the circle from where it leaves one box
// to where it meets the next, clockwise.
export function turnArc(layout, at, margin = 6) {
  const from = layout.steps[at];
  const to = layout.steps[(at + 1) % layout.steps.length];
  const span = (2 * Math.PI) / layout.steps.length;
  const point = (angle) => ({ x: layout.radius * Math.cos(angle), y: layout.radius * Math.sin(angle) });
  const samples = 240;
  let start = from.angle;
  for (let step = 1; step < samples && inside(point(start), from, margin); step++) start = from.angle + (span * step) / samples;
  let end = from.angle + span;
  for (let step = 1; step < samples && inside(point(end), to, margin); step++) end = from.angle + span - (span * step) / samples;
  const a = point(start);
  const b = point(end);
  const middle = point((start + end) / 2);
  return { from: a, to: b, middle, angle: (start + end) / 2, large: end - start > Math.PI };
}

// Where a straight line from a box's centre towards a point leaves the box.
export function boxEdge(shape, toward, margin = 6) {
  const dx = toward.x - shape.x;
  const dy = toward.y - shape.y;
  // Nowhere to head for when the two centres are the same point.
  if (!dx && !dy) return { x: shape.x, y: shape.y };
  const scale = Math.min(
    dx ? (shape.width / 2 + margin) / Math.abs(dx) : Infinity,
    dy ? (shape.height / 2 + margin) / Math.abs(dy) : Infinity,
  );
  return { x: shape.x + dx * scale, y: shape.y + dy * scale };
}
