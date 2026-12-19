import test from 'node:test';
import assert from 'node:assert/strict';
import mapleDesk from './fixtures/maple-desk.json' with { type: 'json' };
import flywheel from './fixtures/maple-desk-flywheel.json' with { type: 'json' };
import { boxEdge, columnLayout, flywheelLoop, linkWords, loopLayout, theoryKind, turnArc, wrapWords } from '../src/flywheel.js';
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
