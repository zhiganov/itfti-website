import { el } from './dom.js';
import { shortNodeLabel, tocToMermaid } from './toc-mermaid.mjs';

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
      },
      // Short labels fit on one or two lines.
      flowchart: { wrappingWidth: 170 },
    });
    return mermaid;
  });
  return renderer;
}

const kindNames = { activity: 'Activity', output: 'Output', outcome: 'Outcome', impact: 'Impact', condition: 'Condition' };
// Dotted links: words on the line say which, except for not assessed.
function dottedLegend(record) {
  const dotted = new Set(record.links.map(({ support }) => support).filter((support) => support !== 'supported' && support !== 'partly-supported'));
  if (!dotted.size) return '';
  const known = ['insufficient', 'conflicting'].filter((support) => dotted.has(support)).map((support) => support[0].toUpperCase() + support.slice(1));
  const unassessed = [...dotted].some((support) => support !== 'insufficient' && support !== 'conflicting');
  if (!known.length) return 'Not assessed';
  return unassessed ? `${known.join(' or ')} (labelled), or not assessed (no label)` : known.join(' or ');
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

export function theoryDiagram(record) {
  const scroller = el('div', { className: 'toc-diagram', role: 'region', 'aria-label': 'Theory of change diagram', tabindex: '0', hidden: true });
  const status = el('p', { className: 'hint', role: 'status' });
  const caption = el('figcaption', { className: 'hint', hidden: true }, 'It opens at the impact. Scroll sideways to see where it starts.');
  const detail = el('p', { className: 'toc-node-detail', 'aria-live': 'polite', hidden: true });
  const figure = el('figure', { className: 'toc-figure' }, legend(record), scroller, caption, detail, status);
  let direction;
  const updateCaption = () => {
    caption.hidden = scroller.hidden || scroller.scrollWidth <= scroller.clientWidth;
  };

  async function draw(nextDirection) {
    const workspace = el('div', { className: 'toc-render-workspace', 'aria-hidden': 'true' });
    try {
      const mermaid = await loadMermaid();
      if (!figure.isConnected || direction !== nextDirection) return;
      document.body.append(workspace);
      const { svg } = await mermaid.render(`itfti-toc-${++nextId}`, inkDiagram(tocToMermaid(record, { direction: nextDirection })), workspace);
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
      if (description) description.textContent = 'A theory of change. The list after the diagram gives every link in words.';
      // Full labels on demand: a tooltip, and the label and note below on tap.
      for (const node of diagram.querySelectorAll('g.node')) {
        const index = Number(/flowchart-n(\d+)-/.exec(node.id)?.[1]);
        const source = record.nodes[index];
        if (!source) continue;
        const full = [source.label, source.note].filter(Boolean).join(' ');
        if (full !== shortNodeLabel(source)) {
          const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
          title.textContent = full;
          node.prepend(title);
        }
        node.addEventListener('click', () => {
          detail.replaceChildren(el('strong', {}, `${kindNames[source.kind] || 'Activity'}: `), source.label, source.note ? ` ${source.note}` : '');
          detail.hidden = false;
        });
      }
      scroller.replaceChildren(diagram);
      scroller.dataset.direction = nextDirection;
      scroller.hidden = false;
      status.textContent = '';
      updateCaption();
      // Open at the end point, so the change it hopes for is in view.
      const impact = diagram.querySelector('g.node.impact');
      if (impact && scroller.scrollWidth > scroller.clientWidth) {
        const box = impact.getBoundingClientRect();
        const frame = scroller.getBoundingClientRect();
        const centre = box.left - frame.left + scroller.scrollLeft + box.width / 2;
        scroller.scrollLeft = nextDirection === 'LR' ? scroller.scrollWidth : centre - scroller.clientWidth / 2;
      }
    } catch {
      if (!figure.isConnected || direction !== nextDirection) return;
      scroller.hidden = true;
      updateCaption();
      status.textContent = "The diagram couldn't be drawn.";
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
