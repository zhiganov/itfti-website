import { el } from './dom.js';
import { tocToMermaid } from './toc-mermaid.mjs';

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
    });
    return mermaid;
  });
  return renderer;
}

export function theoryDiagram(record) {
  const scroller = el('div', { className: 'toc-diagram', role: 'region', 'aria-label': 'Theory of change diagram', tabindex: '0', hidden: true });
  const status = el('p', { className: 'hint', role: 'status' });
  const caption = el('figcaption', { className: 'hint', hidden: true }, 'Scroll sideways to see the whole diagram.');
  const figure = el('figure', { className: 'toc-figure' }, scroller, caption, status);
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
      if (description) description.textContent = 'A theory of change. The list above the diagram gives every link in words.';
      scroller.replaceChildren(diagram);
      scroller.dataset.direction = nextDirection;
      scroller.hidden = false;
      status.textContent = '';
      updateCaption();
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
