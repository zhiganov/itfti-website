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
      conditions.get(from).push({ to, link });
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

// Words for a diagram label, broken into lines of about `width` characters.
export function wrapWords(text, width) {
  const lines = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (line && [...`${line} ${word}`].length > width) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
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
  const clash = (shape) => placed.some((other) => Math.abs(shape.x - other.x) < (shape.width + other.width) / 2 + gap / 2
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
    const away = uy < 0 ? -1 : 1;
    for (let tries = 0; clash(shape) && tries < 400; tries++) shape.y += away * 4;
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
export function columnLayout(loop, labels, { width: total }) {
  const margin = 6;
  const lane = 30;
  const lineHeight = 16;
  const pad = 8;
  const charWidth = 6.8;
  const arrowRoom = 40;
  const stepLeft = margin + lane;
  const stepWidth = Math.max(160, Math.floor(total - stepLeft - margin));
  const centre = stepLeft + stepWidth / 2;
  const conditionWidth = Math.floor(stepWidth / 2 - 12);
  const conditionLeft = stepLeft + stepWidth - conditionWidth;
  const box = (label, width) => {
    const lines = wrapWords(label, Math.max(8, Math.floor((width - 24) / charWidth)));
    return { lines, width, height: lines.length * lineHeight + pad * 2 };
  };
  const leaning = new Map();
  for (const condition of loop.conditions) {
    const at = condition.links[0].step;
    if (!leaning.has(at)) leaning.set(at, []);
    leaning.get(at).push(condition);
  }
  const steps = [];
  const conditions = [];
  let y = 12;
  for (const [at, node] of loop.steps.entries()) {
    const shape = box(labels[node], stepWidth);
    steps.push({ ...shape, node, x: centre, y: y + shape.height / 2 });
    y += shape.height;
    const under = leaning.get(at) ?? [];
    let below = y + arrowRoom;
    for (const condition of under) {
      const placed = box(labels[condition.node], conditionWidth);
      conditions.push({ ...placed, node: condition.node, links: condition.links, x: conditionLeft + conditionWidth / 2, y: below + placed.height / 2, stacked: conditions.filter(({ links }) => links[0].step === at).length });
      below += placed.height + 16;
    }
    // After the last step only its conditions need room.
    if (at < loop.steps.length - 1) y = Math.max(y + arrowRoom, under.length ? below : 0);
    else y = under.length ? below - 16 : y;
  }
  y += 12;
  return {
    kind: 'column', steps, conditions, lineHeight, centre, stepLeft, laneX: margin + lane / 2,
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
  const scale = Math.min(
    dx ? (shape.width / 2 + margin) / Math.abs(dx) : Infinity,
    dy ? (shape.height / 2 + margin) / Math.abs(dy) : Infinity,
  );
  return { x: shape.x + dx * scale, y: shape.y + dy * scale };
}
