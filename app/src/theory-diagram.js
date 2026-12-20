import { button, el } from './dom.js';
import { shortNodeLabel, tocToMermaid } from './toc-mermaid.mjs';
import { boxEdge, columnLayout, COLUMN_BELOW, flywheelLoop, linkWords, loopLayout, theoryKind, turnArc, wordsOnLoop } from './flywheel.js';

let renderer;
let nextId = 0;

const INK = '#890405';
const PAPER = '#f7f5f2';

// One ink on paper (DESIGN.md, The One Ink Rule). The shared generator gives
// node kinds light fills; here kinds differ by rule weight and style instead.
const inkClasses = {
  activity: `fill:${PAPER},stroke:${INK},stroke-width:1px`,
  output: `fill:${PAPER},stroke:${INK},stroke-width:1px`,
  outcome: `fill:${PAPER},stroke:${INK},stroke-width:2px`,
  impact: `fill:${PAPER},stroke:${INK},stroke-width:3px`,
  condition: `fill:${PAPER},stroke:${INK},stroke-width:1px,stroke-dasharray:4 3`,
};

export function inkDiagram(text) {
  return text.replace(/^(\s*classDef (\w+)) .*$/gm, (line, head, kind) => inkClasses[kind] ? `${head} ${inkClasses[kind]}` : line);
}

function loadMermaid() {
  renderer ||= import('mermaid').then(({ default: mermaid }) => {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: 'base',
      themeVariables: {
        background: PAPER, mainBkg: PAPER, primaryColor: PAPER, secondaryColor: PAPER, tertiaryColor: PAPER,
        primaryTextColor: INK, secondaryTextColor: INK, tertiaryTextColor: INK, textColor: INK, nodeTextColor: INK,
        primaryBorderColor: INK, lineColor: INK, edgeLabelBackground: PAPER, clusterBkg: PAPER, clusterBorder: INK,
        fontFamily: '"Libre Franklin", system-ui, sans-serif',
        // Surfaces never lift (DESIGN.md): no shadows on boxes.
        dropShadow: 'none',
      },
      // Short labels fit on one or two lines.
      flowchart: { wrappingWidth: 170 },
    });
    return mermaid;
  });
  return renderer;
}

const kindNames = { activity: 'Activity', output: 'Output', outcome: 'Outcome', impact: 'Impact', condition: 'Condition' };
// Dotted links: the line says which, except for links not checked yet.
function dottedLegend(record) {
  const dotted = new Set(record.links.map(({ support }) => support).filter((support) => support !== 'supported' && support !== 'partly-supported'));
  if (!dotted.size) return '';
  const known = [['insufficient', 'not enough evidence'], ['conflicting', 'evidence conflicts']]
    .filter(([support]) => dotted.has(support)).map(([, words]) => words);
  const unchecked = [...dotted].some((support) => support !== 'insufficient' && support !== 'conflicting');
  if (!known.length) return 'Not checked yet';
  return unchecked ? 'Not checked yet, unless the line says otherwise' : 'The words on the line say which';
}

const swatch = (className) => el('span', { className: `toc-swatch ${className}`, 'aria-hidden': 'true' });

// Only what this diagram uses, in reading order.
function legend(record, { flywheel = false } = {}) {
  const kinds = new Set(record.nodes.map(({ kind }) => (kindNames[kind] ? kind : 'activity')));
  const supports = new Set(record.links.map(({ support }) => support));
  const rows = [
    (kinds.has('activity') || kinds.has('output')) && ['box-thin', [kinds.has('activity') && 'Activity', kinds.has('output') && 'output'].filter(Boolean).join(' or ')],
    kinds.has('outcome') && ['box-outcome', 'Outcome'],
    // A flywheel has no end, so its impact is just an impact.
    kinds.has('impact') && ['box-impact', flywheel ? 'Impact' : 'Impact: where it ends'],
    kinds.has('condition') && ['box-condition', 'Condition it depends on'],
    supports.has('supported') && ['line-thick', 'Supported'],
    supports.has('partly-supported') && ['line-plain', 'Partly supported'],
    dottedLegend(record) && ['line-dotted', dottedLegend(record)],
  ].filter(Boolean);
  return el('ul', { className: 'toc-legend', 'aria-label': 'Diagram key' },
    rows.map(([className, text]) => el('li', {}, swatch(className), text)));
}

const nodeLabel = (source) => `${kindNames[source.kind] || 'Activity'}: ${[source.label, source.note].filter(Boolean).join(' ')}`;

const SVG = 'http://www.w3.org/2000/svg';
const COLUMN_STEP = 8;
const THEORY_DESCRIPTION = 'A theory of change. Open “All links as text”, after the diagram, to read each link.';
const FLYWHEEL_DESCRIPTION = 'A flywheel. Open “All links as text”, after the diagram, to read each link.';

function svg(tag, attributes = {}, ...children) {
  const node = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attributes)) {
    if (value !== undefined && value !== null && value !== false) node.setAttribute(key, String(value));
  }
  node.append(...children.flat(Infinity).filter(Boolean));
  return node;
}

// Line style carries support, as in the general diagram (see legend()).
const supportLine = (support) => (support === 'supported' ? 'toc-loop-line-thick'
  : support === 'partly-supported' ? 'toc-loop-line-plain' : 'toc-loop-line-dotted');

// A box in the diagram's own words, styled by kind: 1px for activities and
// outputs, 2px outcomes, 3px with side bars for impacts, dashed conditions.
function loopBox(shape, source, lineHeight) {
  const kind = kindNames[source.kind] ? source.kind : 'activity';
  const left = shape.x - shape.width / 2;
  const top = shape.y - shape.height / 2;
  const firstLine = shape.y - ((shape.lines.length - 1) * lineHeight) / 2;
  return svg('g', { class: `node toc-loop-node ${kind}`, 'data-toc-node': shape.node },
    svg('rect', { x: left, y: top, width: shape.width, height: shape.height }),
    kind === 'impact' && [
      svg('line', { class: 'toc-loop-bar', x1: left + 8, x2: left + 8, y1: top, y2: top + shape.height }),
      svg('line', { class: 'toc-loop-bar', x1: left + shape.width - 8, x2: left + shape.width - 8, y1: top, y2: top + shape.height }),
    ],
    svg('text', { x: shape.x, y: firstLine, 'text-anchor': 'middle', 'dominant-baseline': 'central' },
      shape.lines.map((line, at) => svg('tspan', { x: shape.x, dy: at ? lineHeight : 0 }, line))));
}

// Words on a link sit on paper, where the layout put them (flywheel.js):
// upright on one or more lines, or turned a quarter to read along a line
// going up.
function loopWords(placed) {
  if (!placed) return null;
  const { x, y, lines } = placed;
  // Turned words were laid out as they end up: taller than wide.
  const width = placed.turned ? placed.height : placed.width;
  const height = placed.turned ? placed.width : placed.height;
  const firstLine = y - ((lines.length - 1) * placed.lineHeight) / 2;
  return svg('g', { class: 'toc-loop-label', 'aria-hidden': 'true', transform: placed.turned && `rotate(-90 ${x} ${y})` },
    svg('rect', { x: x - width / 2, y: y - height / 2, width, height }),
    svg('text', { x, y: firstLine, 'text-anchor': 'middle', 'dominant-baseline': 'central' },
      lines.length === 1 ? lines[0] : lines.map((line, at) => svg('tspan', { x, dy: at ? placed.lineHeight : 0 }, line))));
}

// Tall: an arrow straight down from each step to the next, its words to
// its left, and the way back up the lane on the left, its words along it.
function columnTurns(loop, layout, line) {
  const { steps, laneX, stepLeft, centre } = layout;
  return loop.turns.map((link, at) => {
    const from = steps[at];
    if (at === steps.length - 1) {
      const first = steps[0];
      const d = `M ${stepLeft - 2} ${from.y} L ${laneX} ${from.y} L ${laneX} ${first.y} L ${stepLeft - 2} ${first.y}`;
      return [line(link, d), loopWords(layout.turnWords[at])];
    }
    const to = steps[at + 1];
    const top = from.y + from.height / 2 + 2;
    const bottom = to.y - to.height / 2 - 2;
    return [line(link, `M ${centre} ${top} L ${centre} ${bottom}`), loopWords(layout.turnWords[at])];
  });
}

// A flywheel that is one simple loop (ttW#211): its steps evenly round a
// circle, turning clockwise from the top, with each condition in a dashed
// box outside the circle beyond the step it leans on.
export function loopDiagram(record, loop, { compact = false, column = 0, interactive = () => {} } = {}) {
  const labels = record.nodes.map(shortNodeLabel);
  const layout = column ? columnLayout(loop, labels, { width: column }) : loopLayout(loop, labels, { compact });
  if (column) compact = true;
  const marker = `itfti-loop-arrow-${++nextId}`;
  const titleId = `${marker}-title`;
  const { x, y, width, height } = layout.viewBox;
  const line = (link, d) => svg('path', { class: `toc-loop-link ${supportLine(link.support)}`, d, 'marker-end': `url(#${marker})` });
  const turns = column ? columnTurns(loop, layout, line) : loop.turns.map((link, at) => {
    const arc = turnArc(layout, at);
    return [
      svg('path', { class: `toc-loop-link ${supportLine(link.support)}`, d: `M ${arc.from.x} ${arc.from.y} A ${layout.radius} ${layout.radius} 0 ${arc.large ? 1 : 0} 1 ${arc.to.x} ${arc.to.y}`, 'marker-end': `url(#${marker})` }),
      loopWords(wordsOnLoop(linkWords(link), arc.middle, { compact, bounds: layout.viewBox, inside: { angle: arc.angle, radius: layout.radius } })),
    ];
  });
  const leaning = layout.conditions.flatMap((condition) => condition.links.map(({ step, link }, index) => {
    const target = layout.steps[step];
    // Tall: straight up into the step it sits under, its words on the
    // line; a second or third condition under the same step goes round
    // those above it, on their left, its words just above its own box.
    if (column && index === 0) {
      const top = condition.y - condition.height / 2;
      const bottom = target.y + target.height / 2 + 2;
      const { lineX } = condition;
      const d = condition.stacked ? `M ${condition.x - condition.width / 2 - 2} ${condition.y} L ${lineX} ${condition.y} L ${lineX} ${bottom}`
        : `M ${lineX} ${top - 2} L ${lineX} ${bottom}`;
      return [line(link, d), loopWords(condition.words)];
    }
    const from = boxEdge(condition, target, 2);
    const to = boxEdge(target, condition);
    return [
      svg('path', { class: `toc-loop-link ${supportLine(link.support)}`, d: `M ${from.x} ${from.y} L ${to.x} ${to.y}`, 'marker-end': `url(#${marker})` }),
      loopWords(wordsOnLoop(linkWords(link), { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, { compact, bounds: layout.viewBox })),
    ];
  }));
  const boxes = [...layout.steps, ...layout.conditions].map((shape) => {
    const source = record.nodes[shape.node];
    const box = loopBox(shape, source, layout.lineHeight);
    interactive(box, source);
    return box;
  });
  return svg('svg', {
    class: `toc-loop${compact ? ' toc-loop-compact' : ''}${column ? ' toc-loop-column' : ''}`, xmlns: SVG, role: 'group',
    viewBox: `${x} ${y} ${width} ${height}`, width: Math.ceil(width), height: Math.ceil(height),
    'aria-labelledby': titleId, 'aria-describedby': `${marker}-desc`,
  },
  svg('title', { id: titleId }, record.title),
  svg('desc', { id: `${marker}-desc` }, FLYWHEEL_DESCRIPTION),
  svg('defs', {}, svg('marker', { id: marker, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 10, markerHeight: 10, orient: 'auto-start-reverse', markerUnits: 'userSpaceOnUse' },
    svg('path', { class: 'toc-loop-arrow', d: 'M 0 0 L 10 5 L 0 10 z' }))),
  turns, leaning, boxes);
}

// subject says whose work the diagram runs from: a project's, or a guild's (#178).
const subjectGuides = {
  project: 'It runs from what the project does to the change it hopes for. ',
  guild: 'It runs from what the guild does to the change it hopes for. ',
};

export function theoryDiagram(record, { subject = 'project' } = {}) {
  const flywheel = theoryKind(record) === 'flywheel';
  // A flywheel that is one simple loop is drawn as a loop; any other shape
  // gets the general diagram, which already draws links that loop back.
  let loop = null;
  if (flywheel) {
    try { loop = flywheelLoop(record); } catch { loop = null; }
  }
  const impacts = flywheel ? [] : record.nodes.filter(({ kind }) => kind === 'impact');
  const scroller = el('div', { className: 'toc-diagram', role: 'region', 'aria-label': flywheel ? 'Flywheel diagram' : 'Theory of change diagram', tabindex: '0', hidden: true });
  const status = el('p', { className: 'hint', role: 'status' });
  const scrollHint = el('span', { hidden: true }, ' Scroll sideways to see the whole diagram.');
  const showEnd = button('Show the end', { kind: 'quiet', size: 'sm', hidden: true, onClick: () => {
    const impact = scroller.querySelector('g.node.impact');
    if (!impact) return;
    impact.scrollIntoView({ block: 'center', inline: 'center' });
    impact.focus({ preventScroll: true });
    const source = record.nodes[Number(/flowchart-n(\d+)-/.exec(impact.id)?.[1])];
    if (source) select(impact, source, { scroll: false });
  } });
  const guide = el('div', { className: 'toc-guide' },
    // How to read it (ttW#106); a flywheel says how it turns instead.
    el('p', {}, !flywheel && (subjectGuides[subject] || subjectGuides.project), 'Tap a box to read it in full.', scrollHint),
    impacts.length > 0 && el('p', {}, el('strong', {}, 'Where it ends: '), impacts.map(shortNodeLabel).join('; '), '. ', showEnd),
    // A loop has no end: the hint says how it turns instead (ttW#211).
    flywheel && el('p', { className: 'toc-turn' }, 'Each step makes the next one stronger, and the last feeds back into the first, so every turn amplifies the effort.'));
  const detail = el('p', { className: 'toc-node-detail', 'aria-live': 'polite' });
  const figure = el('figure', { className: 'toc-figure' }, legend(record, { flywheel }), guide, scroller, detail, status);
  let direction;
  const columnWidth = (key) => (key.startsWith('column ') ? Number(key.slice(7)) : 0);
  const updateCaption = () => {
    const overflows = !scroller.hidden && scroller.scrollWidth > scroller.clientWidth;
    scrollHint.hidden = !overflows;
    showEnd.hidden = !overflows;
  };

  // Which record node a drawn box stands for, in either kind of diagram.
  const nodeIndex = (node) => node?.dataset.tocNode ?? /flowchart-n(\d+)-/.exec(node?.id ?? '')?.[1];
  const boxFor = (index) => (index === undefined ? undefined
    : [...scroller.querySelectorAll('g.node')].find((node) => nodeIndex(node) === index));

  // A label never runs over its box: a line that still measures wider than
  // the room (an unusual script, a fallback font) is drawn narrower to fit.
  function fitLabels() {
    for (const node of scroller.querySelectorAll('svg.toc-loop g.toc-loop-node')) {
      const room = node.querySelector('rect').width.baseVal.value - 12;
      for (const line of node.querySelectorAll('tspan')) {
        line.removeAttribute('textLength');
        line.removeAttribute('lengthAdjust');
        if (line.getComputedTextLength() <= room) continue;
        line.setAttribute('textLength', room);
        line.setAttribute('lengthAdjust', 'spacingAndGlyphs');
      }
    }
  }
  // The web font can arrive after the first drawing.
  void document.fonts?.ready.then(() => figure.isConnected && fitLabels());

  function select(node, source, { scroll = true } = {}) {
    for (const other of scroller.querySelectorAll('g.node.toc-node-selected')) other.classList.remove('toc-node-selected');
    node.classList.add('toc-node-selected');
    detail.replaceChildren(el('strong', {}, `${kindNames[source.kind] || 'Activity'}: `), source.label, source.note ? ` ${source.note}` : '');
    if (scroll) detail.scrollIntoView?.({ block: 'nearest' });
  }

  // Full labels on demand: a tooltip, and the label and note below the
  // diagram on tap, click, Enter or Space.
  function interactive(node, source) {
    const title = document.createElementNS(SVG, 'title');
    title.textContent = [source.label, source.note].filter(Boolean).join(' ');
    node.prepend(title);
    node.setAttribute('tabindex', '0');
    node.setAttribute('role', 'button');
    node.setAttribute('aria-label', nodeLabel(source));
    node.addEventListener('click', () => select(node, source));
    node.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      select(node, source);
    });
  }

  async function mermaidDiagram(nextDirection) {
    const workspace = el('div', { className: 'toc-render-workspace', 'aria-hidden': 'true' });
    try {
      const mermaid = await loadMermaid();
      if (!figure.isConnected || direction !== nextDirection) return null;
      document.body.append(workspace);
      const { svg } = await mermaid.render(`itfti-toc-${++nextId}`, inkDiagram(tocToMermaid(record, { direction: nextDirection })), workspace);
      if (!figure.isConnected || direction !== nextDirection) return null;
      // Mermaid returns sanitized SVG in strict mode. Parse it off the page
      // before fitting the diagram to its scroll container.
      const template = document.createElement('template');
      template.innerHTML = svg;
      const diagram = template.content.querySelector('svg');
      const width = diagram?.viewBox.baseVal.width;
      if (!width) throw new Error('The diagram has no size.');
      diagram.removeAttribute('style');
      diagram.setAttribute('width', Math.ceil(width));
      const description = diagram.querySelector('desc');
      if (description) description.textContent = flywheel ? FLYWHEEL_DESCRIPTION : THEORY_DESCRIPTION;
      for (const node of diagram.querySelectorAll('g.node')) {
        const source = record.nodes[Number(/flowchart-n(\d+)-/.exec(node.id)?.[1])];
        if (source) interactive(node, source);
      }
      return diagram;
    } finally {
      workspace.remove();
    }
  }

  async function draw(nextDirection) {
    try {
      // The loop is drawn after this resize is delivered, so drawing it doesn't resize the figure mid-delivery.
      const diagram = loop ? await new Promise((resolve) => setTimeout(resolve)).then(() => figure.isConnected && direction === nextDirection
        && loopDiagram(record, loop, { compact: nextDirection === 'TD', column: columnWidth(nextDirection), interactive }))
        : await mermaidDiagram(nextDirection);
      if (!diagram) return;
      // A redraw replaces every box: remember which one was selected and
      // which had focus, and give both back to the new drawing.
      const selected = nodeIndex(scroller.querySelector('g.node.toc-node-selected'));
      const focused = scroller.contains(document.activeElement) ? nodeIndex(document.activeElement.closest('g.node')) : undefined;
      scroller.replaceChildren(diagram);
      scroller.dataset.direction = columnWidth(nextDirection) ? 'column' : nextDirection;
      scroller.hidden = false;
      boxFor(selected)?.classList.add('toc-node-selected');
      boxFor(focused)?.focus({ preventScroll: true });
      if (loop) fitLabels();
      status.textContent = '';
      // It opens at the start, where the story begins. "Where it ends" names
      // the impact above, and "Show the end" scrolls to it.
      scroller.scrollLeft = 0;
      if (loop) {
        // A loop starts at the top: centre the circle.
        scroller.scrollLeft = (scroller.scrollWidth - scroller.clientWidth) / 2;
      } else if (nextDirection === 'TD' && scroller.scrollWidth > scroller.clientWidth) {
        // Top to bottom, the start is the top row: centre its first box.
        const frame = scroller.getBoundingClientRect();
        // Start from what the project does, not from a condition it depends on.
        const boxes = [...diagram.querySelectorAll('g.node')]
          .filter((node) => record.nodes[Number(/flowchart-n(\d+)-/.exec(node.id)?.[1])]?.kind !== 'condition')
          .map((node) => node.getBoundingClientRect());
        const top = boxes.reduce((first, box) => (box.top < first.top - 1 || (Math.abs(box.top - first.top) <= 1 && box.left < first.left) ? box : first), boxes[0]);
        if (top) scroller.scrollLeft = top.left - frame.left + top.width / 2 - scroller.clientWidth / 2;
      }
      updateCaption();
    } catch {
      if (!figure.isConnected || direction !== nextDirection) return;
      scroller.hidden = true;
      updateCaption();
      status.textContent = "The diagram couldn't be drawn. Every link is in words below.";
      const words = figure.parentElement?.querySelector('details.toc-words');
      if (words) words.open = true;
    }
  }
  const observer = new ResizeObserver(([entry]) => {
    if (!figure.isConnected) {
      observer.disconnect();
      return;
    }
    if (!entry.contentRect.width) return;
    updateCaption();
    // A loop too wide for its space is drawn tall, to the space's width.
    // Its width goes in steps of 8px, so a small change of width doesn't redraw it.
    const nextDirection = loop && entry.contentRect.width < COLUMN_BELOW ? `column ${Math.floor(entry.contentRect.width / COLUMN_STEP) * COLUMN_STEP}`
      : matchMedia('(width > 720px)').matches ? 'LR' : 'TD';
    if (direction === nextDirection) return;
    direction = nextDirection;
    void draw(nextDirection);
  });
  observer.observe(figure);
  return figure;
}
