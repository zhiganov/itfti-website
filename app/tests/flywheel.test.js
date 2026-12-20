import test from 'node:test';
import assert from 'node:assert/strict';
import mapleDesk from './fixtures/maple-desk.json' with { type: 'json' };
import flywheel from './fixtures/maple-desk-flywheel.json' with { type: 'json' };
import { boxEdge, columnLayout, flywheelLoop, linkWords, loopLayout, textUnits, theoryKind, turnArc, wordsOnLoop, wrapWords } from '../src/flywheel.js';
import { theoryTitle } from '../src/project-view.js';
import { THEORY, validateProjectRecord } from '../src/projects.js';
import { shortNodeLabel } from '../src/toc-mermaid.mjs';

test('the fictional flywheel fixture is a valid theory record', () => {
  assert.deepEqual(validateProjectRecord(THEORY, flywheel), flywheel);
});

test('a theory is a flywheel only when its focus says so; absent or unknown reads as impact', () => {
  assert.equal(theoryKind(flywheel), 'flywheel');
  assert.equal(theoryKind(mapleDesk.theory), 'impact');
  assert.equal(theoryKind({ ...mapleDesk.theory, focus: 'impact' }), 'impact');
  assert.equal(theoryKind({ ...mapleDesk.theory, focus: 'some-later-kind' }), 'impact');
  assert.equal(theoryKind(undefined), 'impact');
});

test('the heading follows the focus, and a reconstruction says who wrote it', () => {
  assert.equal(theoryTitle(null), 'Theory of change');
  assert.equal(theoryTitle(null, 'impact'), 'Theory of change');
  assert.equal(theoryTitle({ name: 'Ada' }), 'Theory of change, reconstructed by Ada');
  assert.equal(theoryTitle(null, 'flywheel'), 'Flywheel: how each turn reinforces the next');
  assert.equal(theoryTitle({ name: 'Ada' }, 'flywheel'), 'Flywheel: how each turn reinforces the next, reconstructed by Ada');
});

const step = (id, kind = 'outcome') => ({ id, kind, label: `Step ${id}` });
const turn = (from, to, extra = {}) => ({ from, to, support: 'not-assessed', ...extra });
const loopOf = (nodes, links) => flywheelLoop({ nodes, links });

test('a simple loop gives its steps in turning order, from the first step', () => {
  const found = loopOf([step('a'), step('b'), step('c'), step('d')],
    [turn('c', 'd'), turn('a', 'b'), turn('d', 'a'), turn('b', 'c')]);
  assert.deepEqual(found.steps, [0, 1, 2, 3]);
  assert.deepEqual(found.turns.map(({ from }) => from), ['a', 'b', 'c', 'd']);
  assert.deepEqual(found.conditions, []);
});

test('the fixture is one loop of five steps with one condition beside it', () => {
  const found = flywheelLoop(flywheel);
  assert.deepEqual(found.steps.map((at) => flywheel.nodes[at].id), ['workshops', 'regulars', 'volunteers', 'more-sessions', 'word-of-mouth']);
  assert.equal(found.conditions.length, 1);
  assert.equal(flywheel.nodes[found.conditions[0].node].id, 'room');
  assert.equal(found.conditions[0].links[0].step, 3);
});

test('a branched, open or split flywheel is not a simple loop', () => {
  const nodes = [step('a'), step('b'), step('c'), step('d')];
  // A step with two links out.
  assert.equal(loopOf(nodes, [turn('a', 'b'), turn('b', 'c'), turn('c', 'd'), turn('d', 'a'), turn('a', 'c')]), null);
  // A chain that never comes back.
  assert.equal(loopOf(nodes, [turn('a', 'b'), turn('b', 'c'), turn('c', 'd')]), null);
  // Two loops of two.
  assert.equal(loopOf(nodes, [turn('a', 'b'), turn('b', 'a'), turn('c', 'd'), turn('d', 'c')]), null);
  // Too few steps to draw round a circle.
  assert.equal(loopOf([step('a'), step('b')], [turn('a', 'b'), turn('b', 'a')]), null);
  // The impact theory is no loop.
  assert.equal(flywheelLoop(mapleDesk.theory), null);
});

test('conditions sit outside the loop only when they lean on steps', () => {
  const steps = [step('a'), step('b'), step('c')];
  const wheel = [turn('a', 'b'), turn('b', 'c'), turn('c', 'a')];
  const room = step('room', 'condition');
  assert.equal(loopOf([...steps, room], [...wheel, turn('room', 'b', { relation: 'condition' })]).conditions[0].links[0].step, 1);
  // A condition that leans on nothing, or a step that leads to a condition.
  assert.equal(loopOf([...steps, room], wheel), null);
  assert.equal(loopOf([...steps, room], [...wheel, turn('a', 'room')]), null);
  // A link marked as a condition between steps is not a turn.
  assert.equal(loopOf(steps, [turn('a', 'b'), turn('b', 'c', { relation: 'condition' }), turn('c', 'a')]), null);
});

test('links carry the general diagram’s words', () => {
  assert.equal(linkWords({ support: 'supported' }), 'supported');
  assert.equal(linkWords({ support: 'not-assessed' }), '');
  assert.equal(linkWords({ support: 'not-assessed', relation: 'condition' }), 'condition');
  assert.equal(linkWords({ support: 'insufficient', relation: 'condition' }), 'condition, not enough evidence');
});

test('labels wrap at words', () => {
  assert.deepEqual(wrapWords('Regulars start helping newcomers with their forms', 21), ['Regulars start', 'helping newcomers', 'with their forms']);
  assert.deepEqual(wrapWords('', 10), ['']);
});

const overlaps = (a, b) => Math.abs(a.x - b.x) < (a.width + b.width) / 2 && Math.abs(a.y - b.y) < (a.height + b.height) / 2;

for (const compact of [false, true]) {
  test(`the loop layout keeps every box apart and every turn clockwise${compact ? ' when compact' : ''}`, () => {
    const loop = flywheelLoop(flywheel);
    const layout = loopLayout(loop, flywheel.nodes.map(shortNodeLabel), { compact });
    const boxes = [...layout.steps, ...layout.conditions];
    for (const [at, box] of boxes.entries()) {
      for (const other of boxes.slice(at + 1)) assert.equal(overlaps(box, other), false, `${box.lines} / ${other.lines}`);
    }
    // The first step is at the top, the rest evenly round.
    assert.ok(Math.abs(layout.steps[0].x) < 1e-6 && layout.steps[0].y < 0);
    for (const [at] of layout.steps.entries()) {
      const arc = turnArc(layout, at);
      // Clockwise in screen space: the cross product of the ends is positive.
      assert.ok(arc.from.x * arc.to.y - arc.from.y * arc.to.x > 0);
      assert.equal(arc.large, false);
    }
    // Everything fits in the view box.
    const { viewBox } = layout;
    for (const box of boxes) {
      assert.ok(box.x - box.width / 2 >= viewBox.x && box.x + box.width / 2 <= viewBox.x + viewBox.width);
      assert.ok(box.y - box.height / 2 >= viewBox.y && box.y + box.height / 2 <= viewBox.y + viewBox.height);
    }
  });
}

test('a line leaves a box at its edge', () => {
  assert.deepEqual(boxEdge({ x: 0, y: 0, width: 100, height: 40 }, { x: 200, y: 0 }, 0), { x: 50, y: 0 });
  assert.deepEqual(boxEdge({ x: 0, y: 0, width: 100, height: 40 }, { x: 0, y: -100 }, 0), { x: 0, y: -20 });
});

for (const width of [310, 350, 520]) {
  test(`the tall loop stacks the steps in order within ${width}px, conditions under their step`, () => {
    const loop = flywheelLoop(flywheel);
    const layout = columnLayout(loop, flywheel.nodes.map(shortNodeLabel), { width });
    assert.equal(layout.kind, 'column');
    assert.ok(layout.viewBox.width <= width);
    const boxes = [...layout.steps, ...layout.conditions];
    for (const [at, box] of boxes.entries()) {
      assert.ok(box.x - box.width / 2 >= 0 && box.x + box.width / 2 <= layout.viewBox.width, `${box.lines} fits across`);
      assert.ok(box.y - box.height / 2 >= 0 && box.y + box.height / 2 <= layout.viewBox.height);
      for (const other of boxes.slice(at + 1)) assert.equal(overlaps(box, other), false, `${box.lines} / ${other.lines}`);
    }
    // One column, top to bottom in turning order, with room for an arrow between.
    for (const [at, step] of layout.steps.entries()) {
      assert.equal(step.x, layout.centre);
      if (at) assert.ok(step.y - step.height / 2 >= layout.steps[at - 1].y + layout.steps[at - 1].height / 2 + 36);
    }
    // The lane for the way back is left of every box.
    assert.ok(layout.laneX < layout.stepLeft);
    assert.ok(boxes.every((box) => box.x - box.width / 2 > layout.laneX));
    // The condition is under the step it leans on, in the right half.
    const [room] = layout.conditions;
    const step = layout.steps[room.links[0].step];
    const next = layout.steps[room.links[0].step + 1];
    assert.ok(room.y > step.y && room.y < next.y);
    assert.ok(room.x - room.width / 2 > layout.centre);
  });
}

// Minor findings of the review (itfti-server#103).

const unbroken = 'Donaudampfschifffahrtsgesellschaftskapit';
const cjk = '東京都の図書館で毎週開かれる無料の相談会に参加する住民が少しずつ増えていく様子だ';
const capitals = 'COMMUNITY WORKSHOPS REACH MANY RESIDENTS';
const longLabels = [unbroken, cjk, capitals];

test('the long labels are as long as a short label may be', () => {
  for (const label of longLabels) assert.equal([...label].length, 40);
});

test('a word too long for a line is broken, and wide letters count for more', () => {
  assert.deepEqual(wrapWords(unbroken, 15), ['Donaudampfschi', 'fffahrtsgesells', 'chaftskapit']);
  assert.deepEqual(wrapWords(capitals, 15), ['COMMUNITY', 'WORKSHOPS', 'REACH MANY', 'RESIDENTS']);
  assert.equal(textUnits('東京'), 4);
  assert.ok(textUnits('ABC') > textUnits('abc'));
  for (const label of [...longLabels, `see ${unbroken} here`, 'https://example.org/a/very/long/address/of/a/page']) {
    for (const width of [8, 15, 21, 40]) {
      const lines = wrapWords(label, width);
      for (const line of lines) assert.ok(textUnits(line) <= width, `${line} in ${width}`);
      // Nothing is lost or added but the breaks.
      assert.equal(lines.join('').replaceAll(' ', ''), label.replaceAll(' ', ''));
    }
  }
  // An accent stays with its letter.
  assert.deepEqual(wrapWords('e\u0301e\u0301e\u0301e\u0301', 2), ['e\u0301e\u0301', 'e\u0301e\u0301']);
});

// Words on links, as rectangles; turned words are already taller than wide.
const columnWords = (layout) => [...layout.turnWords, ...layout.conditions.map(({ words }) => words)].filter(Boolean);
const apart = (shapes, message) => {
  for (const [at, shape] of shapes.entries()) {
    for (const other of shapes.slice(at + 1)) {
      assert.equal(overlaps(shape, other), false, `${message}: ${shape.lines} / ${other.lines}`);
    }
  }
};
// Each line of a box, by the estimate the layout budgets with, fits between its sides.
const linesFit = (layout, perUnit) => {
  for (const box of [...layout.steps, ...layout.conditions]) {
    for (const line of box.lines) assert.ok(textUnits(line) * perUnit <= box.width - 12, `${line} in ${box.width}`);
  }
};

const wheelOf = (labels, conditions = []) => ({
  nodes: [...labels.map((label, at) => ({ id: `s${at}`, kind: 'outcome', label, shortLabel: label })),
    ...conditions.map(({ label = 'A condition' }, at) => ({ id: `c${at}`, kind: 'condition', label, shortLabel: label }))],
  links: [...labels.map((_, at) => ({ from: `s${at}`, to: `s${(at + 1) % labels.length}`, support: 'not-assessed' })),
    ...conditions.flatMap(({ steps, support = 'not-assessed' }, at) => steps.map((step) => ({ from: `c${at}`, to: `s${step}`, support, relation: 'condition' })))],
});

test('long unbroken, CJK and all-capitals labels stay inside their boxes in both layouts', () => {
  const record = wheelOf(longLabels, longLabels.map((label, at) => ({ label, steps: [at] })));
  const loop = flywheelLoop(record);
  const labels = record.nodes.map(shortNodeLabel);
  assert.deepEqual(labels.slice(0, 3), longLabels);
  for (const compact of [false, true]) {
    const layout = loopLayout(loop, labels, { compact });
    linesFit(layout, compact ? 6.5 : 7);
    apart([...layout.steps, ...layout.conditions], 'circle');
  }
  for (const width of [260, 300, 350, 390, 559]) {
    const layout = columnLayout(loop, labels, { width });
    linesFit(layout, 6.5);
    apart([...layout.steps, ...layout.conditions, ...columnWords(layout)], `tall ${width}`);
  }
});

for (const [turn, condition] of [['partly-supported', 'partly-supported'], ['insufficient', 'insufficient'], ['supported', 'conflicting']]) {
  test(`in the tall loop a ${turn} turn's words and a ${condition} condition's never share room`, () => {
    const record = { ...flywheel, links: flywheel.links.map((link) => (link.relation === 'condition' ? { ...link, support: condition }
      : link.from === 'more-sessions' ? { ...link, support: turn } : link)) };
    const loop = flywheelLoop(record);
    for (let width = 260; width < 560; width++) {
      const layout = columnLayout(loop, record.nodes.map(shortNodeLabel), { width });
      const [room] = layout.conditions;
      const words = layout.turnWords[3];
      assert.equal(room.words.lines.join(' '), linkWords({ support: condition, relation: 'condition' }));
      assert.equal(words.lines.join(' '), linkWords({ support: turn }));
      // The turn's words end before the arrow; the condition's start after it, no wider than its box.
      assert.ok(words.x + words.width / 2 <= layout.centre - 8, `turn at ${width}`);
      assert.ok(room.words.x - room.words.width / 2 >= layout.centre + 8, `condition at ${width}`);
      assert.ok(room.words.width <= room.width, `condition's words at ${width}`);
      // On the condition's line, between the step and the condition's box.
      const step = layout.steps[3];
      assert.ok(room.words.y - room.words.height / 2 >= step.y + step.height / 2 + 10);
      assert.ok(room.words.y + room.words.height / 2 <= room.y - room.height / 2 - 8);
      apart([...layout.steps, ...layout.conditions, ...columnWords(layout)], `tall ${width}`);
      for (const shape of columnWords(layout)) {
        assert.ok(shape.x - shape.width / 2 >= 0 && shape.x + shape.width / 2 <= layout.viewBox.width, `${shape.lines} across at ${width}`);
        assert.ok(shape.y - shape.height / 2 >= 0 && shape.y + shape.height / 2 <= layout.viewBox.height, `${shape.lines} down at ${width}`);
      }
    }
  });
}

test('round the circle, the fixture’s words on links stay clear of each other and of every box', () => {
  const record = { ...flywheel, links: flywheel.links.map((link) => (link.relation === 'condition' ? { ...link, support: 'partly-supported' } : link)) };
  const loop = flywheelLoop(record);
  for (const compact of [false, true]) {
    const layout = loopLayout(loop, record.nodes.map(shortNodeLabel), { compact });
    const words = [
      ...loop.turns.map((link, at) => {
        const arc = turnArc(layout, at);
        return wordsOnLoop(linkWords(link), arc.middle, { compact, bounds: layout.viewBox, inside: { angle: arc.angle, radius: layout.radius } });
      }),
      ...layout.conditions.map((condition) => {
        const target = layout.steps[condition.links[0].step];
        const from = boxEdge(condition, target, 2);
        const to = boxEdge(target, condition);
        return wordsOnLoop(linkWords(condition.links[0].link), { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, { compact, bounds: layout.viewBox });
      }),
    ].filter(Boolean);
    assert.equal(words.length, 4);
    apart(words, 'words');
    // A turn's words (less the paper round them) stay off every step.
    apart([...layout.steps, ...words.slice(0, 3).map((shape) => ({ ...shape, width: shape.width - 12, height: shape.height - 4 }))], 'turn words and steps');
  }
});

test('more than three conditions beside one step is left to the general diagram', () => {
  const three = wheelOf(['One', 'Two', 'Three'], [{ steps: [1] }, { steps: [1] }, { steps: [1] }]);
  assert.equal(flywheelLoop(three).conditions.length, 3);
  const four = wheelOf(['One', 'Two', 'Three'], [{ steps: [1] }, { steps: [1] }, { steps: [1] }, { steps: [1] }]);
  assert.equal(flywheelLoop(four), null);
  // Three under each step is still a loop.
  const full = wheelOf(['One', 'Two', 'Three'], [0, 1, 2].flatMap((step) => [{ steps: [step] }, { steps: [step] }, { steps: [step] }]));
  assert.equal(flywheelLoop(full).conditions.length, 9);
});

test('two links from a condition to the same step are drawn as one', () => {
  const record = wheelOf(['One', 'Two', 'Three'], [{ steps: [1, 1, 2, 1] }]);
  const [condition] = flywheelLoop(record).conditions;
  assert.deepEqual(condition.links.map(({ step }) => step), [1, 2]);
  assert.equal(condition.links[0].link, record.links[3]);
});

// A small repeatable source of chance, so a failure can be found again.
const chance = (seed) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const supports = ['supported', 'partly-supported', 'insufficient', 'conflicting', 'not-assessed'];
const pool = ['Short', 'Regulars start helping newcomers with it', 'More residents hear about the desk', ...longLabels];

test('no two boxes overlap for any loop of up to 40 nodes, round the circle or tall', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const random = chance(seed);
    const pick = (list) => list[Math.floor(random() * list.length)];
    const total = seed <= 4 ? 40 : 3 + Math.floor(random() * 38);
    // seed 1: as many conditions as fit, three beside each step.
    const count = seed === 1 ? 10 : Math.max(3, Math.min(total, 3 + Math.floor(random() * total)));
    const beside = new Map();
    const conditions = [];
    for (let at = 0; at < total - count; at++) {
      const free = [...Array(count).keys()].filter((step) => (beside.get(step) ?? 0) < 3);
      if (!free.length) break;
      // seed 2: all on as few steps as allowed, the hardest to keep apart.
      const step = seed === 2 ? free[0] : pick(free);
      beside.set(step, (beside.get(step) ?? 0) + 1);
      const second = random() < 0.2 ? [Math.floor(random() * count)] : [];
      conditions.push({ label: pick(pool), steps: [step, ...second], support: pick(supports) });
    }
    const record = wheelOf([...Array(count)].map(() => pick(pool)), conditions);
    for (const link of record.links) if (!link.relation) link.support = pick(supports);
    assert.ok(record.nodes.length <= 40);
    const loop = flywheelLoop(record);
    assert.ok(loop, `seed ${seed} is a loop`);
    const labels = record.nodes.map(shortNodeLabel);
    for (const compact of [false, true]) {
      const layout = loopLayout(loop, labels, { compact });
      apart([...layout.steps, ...layout.conditions], `seed ${seed} circle${compact ? ' compact' : ''}`);
      for (const box of [...layout.steps, ...layout.conditions]) {
        assert.ok([box.x, box.y, box.width, box.height].every(Number.isFinite));
        assert.ok(box.y - box.height / 2 >= layout.viewBox.y && box.y + box.height / 2 <= layout.viewBox.y + layout.viewBox.height);
      }
    }
    for (const width of [300, 350, 390, 480, 559]) {
      const layout = columnLayout(loop, labels, { width });
      assert.ok(layout.viewBox.width <= width, `seed ${seed} fits ${width}`);
      apart([...layout.steps, ...layout.conditions, ...columnWords(layout)], `seed ${seed} tall ${width}`);
      // A line that goes round the conditions above it stays right of the arrow and left of the boxes.
      for (const condition of layout.conditions) {
        if (!condition.stacked) continue;
        assert.ok(condition.lineX >= layout.centre + 8 && condition.lineX < condition.x - condition.width / 2);
      }
    }
  }
});

test('a line between two boxes on the same spot has a place to start', () => {
  const shape = { x: 10, y: 20, width: 100, height: 40 };
  assert.deepEqual(boxEdge(shape, { x: 10, y: 20 }), { x: 10, y: 20 });
  const edge = boxEdge(shape, { x: 10, y: 20.5 }, 0);
  assert.ok(Number.isFinite(edge.x) && Number.isFinite(edge.y));
});
