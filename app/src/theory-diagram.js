import { el } from './dom.js';
import { tocToMermaid } from './toc-mermaid.mjs';

let renderer;
let nextId = 0;

function loadMermaid() {
  renderer ||= import('mermaid').then(({ default: mermaid }) => {
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict' });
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
      const { svg } = await mermaid.render(`itfti-toc-${++nextId}`, tocToMermaid(record, { direction: nextDirection }), workspace);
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
