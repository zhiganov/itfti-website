import { el } from './dom.js';
import { shortNodeLabel, tocToMermaid } from './toc-mermaid.mjs';

let renderer;
let nextId = 0;

// One ink on paper (DESIGN.md, The One Ink Rule). The Basecoat spike's project
// page (itfti-website#158) draws it in neutral ink on white instead.
const INK_ON_PAPER = { ink: '#890405', paper: '#f7f5f2' };
const NEUTRAL = { ink: '#262626', paper: '#ffffff' };

// The shared generator gives node kinds light fills; here kinds differ by rule
// weight and style instead.
const inkClasses = ({ ink, paper }) => ({
  activity: `fill:${paper},stroke:${ink},stroke-width:1px`,
  output: `fill:${paper},stroke:${ink},stroke-width:1px`,
  outcome: `fill:${paper},stroke:${ink},stroke-width:2px`,
  impact: `fill:${paper},stroke:${ink},stroke-width:3px`,
  condition: `fill:${paper},stroke:${ink},stroke-width:1px,stroke-dasharray:4 3`,
});

export function inkDiagram(text, palette = INK_ON_PAPER) {
  const classes = inkClasses(palette);
  return text.replace(/^(\s*classDef (\w+)) .*$/gm, (line, head, kind) => classes[kind] ? `${head} ${classes[kind]}` : line);
}

function loadMermaid() {
  renderer ||= import('mermaid').then(({ default: mermaid }) => mermaid);
  return renderer;
}

function configure(mermaid, { ink, paper }) {
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'base',
    themeVariables: {
      background: paper, mainBkg: paper, primaryColor: paper, secondaryColor: paper, tertiaryColor: paper,
      primaryTextColor: ink, secondaryTextColor: ink, tertiaryTextColor: ink, textColor: ink, nodeTextColor: ink,
      primaryBorderColor: ink, lineColor: ink, edgeLabelBackground: paper, clusterBkg: paper, clusterBorder: ink,
      fontFamily: '"Libre Franklin", system-ui, sans-serif',
      // Surfaces never lift (DESIGN.md): no shadows on boxes.
      dropShadow: 'none',
    },
    // Short labels fit on one or two lines.
    flowchart: { wrappingWidth: 170 },
  });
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
function legend(record) {
  const kinds = new Set(record.nodes.map(({ kind }) => (kindNames[kind] ? kind : 'activity')));
  const supports = new Set(record.links.map(({ support }) => support));
  const rows = [
    (kinds.has('activity') || kinds.has('output')) && ['box-thin', [kinds.has('activity') && 'Activity', kinds.has('output') && 'output'].filter(Boolean).join(' or ')],
    kinds.has('outcome') && ['box-outcome', 'Outcome'],
    kinds.has('impact') && ['box-impact', 'Impact: where it ends'],
    kinds.has('condition') && ['box-condition', 'Condition it depends on'],
    supports.has('supported') && ['line-thick', 'Supported'],
    supports.has('partly-supported') && ['line-plain', 'Partly supported'],
    dottedLegend(record) && ['line-dotted', dottedLegend(record)],
  ].filter(Boolean);
  return el('ul', { className: 'toc-legend', 'aria-label': 'Diagram key' },
    rows.map(([className, text]) => el('li', {}, swatch(className), text)));
}

const nodeLabel = (source) => `${kindNames[source.kind] || 'Activity'}: ${[source.label, source.note].filter(Boolean).join(' ')}`;

export function theoryDiagram(record) {
  const impacts = record.nodes.filter(({ kind }) => kind === 'impact');
  const scroller = el('div', { className: 'toc-diagram', role: 'region', 'aria-label': 'Theory of change diagram', tabindex: '0', hidden: true });
  const status = el('p', { className: 'hint', role: 'status' });
  const scrollHint = el('span', { hidden: true }, ' Scroll sideways to see the whole diagram.');
  const showEnd = el('button', { type: 'button', className: 'text-button', hidden: true, onClick: () => {
    const impact = scroller.querySelector('g.node.impact');
    if (!impact) return;
    impact.scrollIntoView({ block: 'center', inline: 'center' });
    impact.focus({ preventScroll: true });
    const source = record.nodes[Number(/flowchart-n(\d+)-/.exec(impact.id)?.[1])];
    if (source) select(impact, source, { scroll: false });
  } }, 'Show the end');
  const guide = el('div', { className: 'toc-guide' },
    el('p', {}, 'Read it from what the project does to the change it hopes for. Tap or tab to a box to read it in full.', scrollHint),
    impacts.length > 0 && el('p', {}, el('strong', {}, 'Where it ends: '), impacts.map(shortNodeLabel).join('; '), '. ', showEnd));
  const detail = el('p', { className: 'toc-node-detail', 'aria-live': 'polite' });
  const figure = el('figure', { className: 'toc-figure' }, legend(record), guide, scroller, detail, status);
  let direction;
  const updateCaption = () => {
    const overflows = !scroller.hidden && scroller.scrollWidth > scroller.clientWidth;
    scrollHint.hidden = !overflows;
    showEnd.hidden = !overflows;
  };

  function select(node, source, { scroll = true } = {}) {
    for (const other of scroller.querySelectorAll('g.node.toc-node-selected')) other.classList.remove('toc-node-selected');
    node.classList.add('toc-node-selected');
    detail.replaceChildren(el('strong', {}, `${kindNames[source.kind] || 'Activity'}: `), source.label, source.note ? ` ${source.note}` : '');
    if (scroll) detail.scrollIntoView?.({ block: 'nearest' });
  }

  async function draw(nextDirection) {
    const workspace = el('div', { className: 'toc-render-workspace', 'aria-hidden': 'true' });
    try {
      const mermaid = await loadMermaid();
      if (!figure.isConnected || direction !== nextDirection) return;
      const palette = figure.closest('.project-page') ? NEUTRAL : INK_ON_PAPER;
      configure(mermaid, palette);
      document.body.append(workspace);
      const { svg } = await mermaid.render(`itfti-toc-${++nextId}`, inkDiagram(tocToMermaid(record, { direction: nextDirection }), palette), workspace);
      if (!figure.isConnected || direction !== nextDirection) return;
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
      if (description) description.textContent = 'A theory of change. Open “Every link in words”, after the diagram, to read each link.';
      // Full labels on demand: a tooltip, and the label and note below the
      // diagram on tap, click, Enter or Space.
      for (const node of diagram.querySelectorAll('g.node')) {
        const index = Number(/flowchart-n(\d+)-/.exec(node.id)?.[1]);
        const source = record.nodes[index];
        if (!source) continue;
        const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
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
      scroller.replaceChildren(diagram);
      scroller.dataset.direction = nextDirection;
      scroller.hidden = false;
      status.textContent = '';
      // It opens at the start, where the story begins. "Where it ends" names
      // the impact above, and "Show the end" scrolls to it.
      scroller.scrollLeft = 0;
      if (nextDirection === 'TD' && scroller.scrollWidth > scroller.clientWidth) {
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
    } finally {
      workspace.remove();
    }
  }
  const observer = new ResizeObserver(([entry]) => {
    if (!figure.isConnected) {
      observer.disconnect();
      return;
    }
    if (!entry.contentRect.width) return;
    updateCaption();
    const nextDirection = matchMedia('(width > 720px)').matches ? 'LR' : 'TD';
    if (direction === nextDirection) return;
    direction = nextDirection;
    void draw(nextDirection);
  });
  observer.observe(figure);
  return figure;
}
