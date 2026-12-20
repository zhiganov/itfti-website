import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import flywheel from '../fixtures/maple-desk-flywheel.json' with { type: 'json' };
import { handleProjectUrl, mockProjectRequests, projectUrl } from '../fixtures/project-requests.js';

// Flywheels on project pages (ttW#211), from the fictional Maple Desk fixtures.
const flywheelKey = '3mwcj3b6uak3f';
const earlierFlywheelKey = '3mwcj3b6uak3e';
const heading = 'Flywheel: how each turn reinforces the next';
const hint = 'Each step makes the next one stronger, and the last feeds back into the first, so every turn amplifies the effort.';
const flywheels = [
  [flywheelKey, flywheel],
  [earlierFlywheelKey, { ...flywheel, title: 'How Maple Desk kept going in autumn', createdAt: '2026-11-02T10:00:00Z' }],
];
// The same steps, but the workshops also lead straight to more sessions.
const branched = {
  ...flywheel,
  links: [...flywheel.links, { from: 'workshops', to: 'more-sessions', support: 'not-assessed' }],
};
const mermaidModule = /\/(?:\.vite\/deps\/mermaid\.js|assets\/mermaid\.core-[^/]+\.js)(?:\?|$)/;
const sectionNamed = (page, name) => page.locator('section.work-section').filter({
  has: page.getByRole('heading', { level: 2, name, exact: true }),
});

test('a page with both theories shows the theory of change, then the flywheel, each with its own versions', async ({ page }) => {
  await mockProjectRequests(page, { extraTheories: flywheels });
  await page.goto(projectUrl);
  const theory = sectionNamed(page, 'Theory of change');
  const wheel = sectionNamed(page, heading);
  await expect(wheel.getByRole('heading', { level: 3, name: flywheel.title })).toBeVisible();
  // In order: theory, its earlier versions, flywheel, its earlier versions.
  const headings = await page.locator('main h2').allTextContents();
  const order = ['Theory of change', 'Earlier versions', heading, 'Earlier versions of the flywheel'].map((text) => headings.indexOf(text));
  expect(order.every((at) => at >= 0)).toBe(true);
  expect([...order].sort((a, b) => a - b)).toEqual(order);
  await expect(sectionNamed(page, 'Earlier versions').getByRole('link')).toHaveText([/November theory/, /October theory/]);
  const earlier = sectionNamed(page, 'Earlier versions of the flywheel');
  await expect(earlier.getByRole('link')).toHaveText([/How Maple Desk kept going in autumn/]);

  // The theory of change is as it was.
  await expect(theory.getByText(/^Where it ends: Residents get the support they are entitled to/)).toBeVisible();
  await expect(theory.locator('.toc-guide p').first()).toHaveText(/^It runs from what the project does to the change it hopes for\. Tap a box to read it in full\./);
  await expect(theory.getByRole('list', { name: 'Diagram key' })).toContainText('Impact: where it ends');
  await expect(page.getByRole('region', { name: 'Theory of change diagram' }).locator('svg')).toBeVisible();

  // The flywheel: its own counts, hint and words, and no end.
  await expect(wheel.locator('.toc-support')).toContainText('6 links.');
  await expect(wheel.getByText(hint, { exact: true })).toBeVisible();
  await expect(wheel.getByText(/Where it ends/)).toHaveCount(0);
  await expect(wheel.locator('.toc-guide p').first()).toHaveText(/^Tap a box to read it in full\./);
  await expect(wheel.getByText(/It runs from what the project does/)).toHaveCount(0);
  await expect(wheel.getByRole('button', { name: 'Show the end' })).toHaveCount(0);
  const key = wheel.getByRole('list', { name: 'Diagram key' });
  await expect(key).not.toContainText('Impact');
  await expect(key).toContainText('Condition it depends on');
  await wheel.getByText('All links as text (6)', { exact: true }).click();
  await expect(page.getByRole('list', { name: 'Flywheel in words' }).getByRole('listitem')).toHaveCount(6);

  // Drawn as a loop: five steps and the condition, each a button.
  const diagram = page.getByRole('region', { name: 'Flywheel diagram' });
  await expect(diagram.locator('svg.toc-loop')).toBeVisible();
  await expect(diagram.locator('svg desc')).toHaveText('A flywheel. Open “All links as text”, after the diagram, to read each link.');
  const boxes = diagram.locator('g.node[role="button"]');
  await expect(boxes).toHaveCount(6);
  await expect(diagram.locator('g.node.condition')).toHaveCount(1);
  for (const box of await boxes.all()) await expect(box).toHaveAttribute('tabindex', '0');
  await expect(boxes.first()).toHaveAttribute('aria-label', 'Activity: Weekly drop-in workshops Anyone can come; no booking.');
  await expect(boxes.first().locator('title')).toHaveText('Weekly drop-in workshops Anyone can come; no booking.');
  // Tap shows the full label; Enter does too.
  await boxes.nth(2).click();
  await expect(wheel.locator('.toc-node-detail')).toHaveText('Outcome: Regulars start helping newcomers with their forms');
  await expect(boxes.nth(2)).toHaveClass(/toc-node-selected/);
  await boxes.nth(5).focus();
  await page.keyboard.press('Enter');
  await expect(wheel.locator('.toc-node-detail')).toHaveText('Condition: The library keeps lending the room for free');
  await boxes.nth(1).focus();
  await page.keyboard.press(' ');
  await expect(wheel.locator('.toc-node-detail')).toHaveText('Outcome: Some residents come back every week');
  // Five turns and one condition line, each with an arrow; the supported turn is thick.
  await expect(diagram.locator('path.toc-loop-link')).toHaveCount(6);
  await expect(diagram.locator('path.toc-loop-line-thick')).toHaveCount(1);
  await expect(diagram.locator('path.toc-loop-line-plain')).toHaveCount(1);
  await expect(diagram.locator('path.toc-loop-line-dotted')).toHaveCount(4);
});

test('a flywheel version opens at its own address under the flywheel heading', async ({ page }) => {
  await mockProjectRequests(page, { extraTheories: flywheels });
  await page.goto(projectUrl);
  await sectionNamed(page, 'Earlier versions of the flywheel').getByRole('link').click();
  await expect(page).toHaveURL(`${handleProjectUrl}/toc/${earlierFlywheelKey}`);
  const wheel = sectionNamed(page, heading);
  await expect(wheel.getByRole('heading', { level: 3, name: 'How Maple Desk kept going in autumn' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Theory of change', exact: true })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Flywheel diagram' }).locator('svg.toc-loop')).toBeVisible();
});

test('a reconstructed flywheel says who wrote it in its heading', async ({ page }) => {
  await mockProjectRequests(page, { project: { unclaimed: true }, extraTheories: [[flywheelKey, { ...flywheel, view: 'inferred' }]] });
  await page.goto(projectUrl);
  await expect(page.getByRole('heading', { level: 2, name: `${heading}, reconstructed by Fictional account`, exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Theory of change, reconstructed by Fictional account', exact: true })).toBeVisible();
});

test('a flywheel that isn’t one simple loop falls back to the general diagram', async ({ page }) => {
  await mockProjectRequests(page, { extraTheories: [[flywheelKey, branched]] });
  await page.goto(projectUrl);
  const wheel = sectionNamed(page, heading);
  const diagram = page.getByRole('region', { name: 'Flywheel diagram' });
  await expect(diagram.locator('svg')).toBeVisible();
  await expect(diagram.locator('svg.toc-loop')).toHaveCount(0);
  await expect(diagram.locator('g.node[role="button"]')).toHaveCount(6);
  await expect(diagram.locator('svg desc')).toHaveText('A flywheel. Open “All links as text”, after the diagram, to read each link.');
  await expect(wheel.getByText(hint, { exact: true })).toBeVisible();
  await expect(wheel.getByText(/Where it ends/)).toHaveCount(0);
  await diagram.locator('g.node[role="button"]').first().click();
  await expect(wheel.locator('.toc-node-detail')).toContainText('Activity: Weekly drop-in workshops');
});

test('a page whose theories have no focus shows no flywheel and loads no extra diagram code', async ({ page }) => {
  await mockProjectRequests(page);
  await page.goto(projectUrl);
  await expect(page.getByRole('region', { name: 'Theory of change diagram' }).locator('svg')).toBeVisible();
  await expect(page.getByRole('heading', { name: heading })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Earlier versions of the flywheel' })).toHaveCount(0);
  await expect(page.locator('svg.toc-loop')).toHaveCount(0);
});

test('the loop is drawn without Mermaid', async ({ page }) => {
  await mockProjectRequests(page, { extraTheories: flywheels });
  await page.route(mermaidModule, (route) => route.abort());
  await page.goto(projectUrl);
  await expect(page.getByRole('region', { name: 'Flywheel diagram' }).locator('svg.toc-loop')).toBeVisible();
  // The theory of change still says its diagram couldn't be drawn.
  await expect(sectionNamed(page, 'Theory of change').getByText("The diagram couldn't be drawn. Every link is in words below.")).toBeVisible();
});

// Phones get a tall loop; wider spaces, the circle (narrower boxes up to 720px).
for (const [width, height, shape] of [[350, 760, 'column'], [390, 844, 'column'], [640, 900, 'TD'], [1440, 900, 'LR']]) {
  test(`at ${width}px both theories fit the page, and the whole loop is in view (${shape})`, async ({ page }) => {
    await mockProjectRequests(page, { extraTheories: flywheels });
    await page.setViewportSize({ width, height });
    await page.goto(projectUrl);
    const diagram = page.getByRole('region', { name: 'Flywheel diagram' });
    await expect(diagram.locator('svg.toc-loop')).toBeVisible();
    await expect(diagram).toHaveAttribute('data-direction', shape);
    await expect(diagram.locator('svg.toc-loop-column')).toHaveCount(shape === 'column' ? 1 : 0);
    await expect(page.getByRole('region', { name: 'Theory of change diagram' }).locator('svg')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const sizes = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth }));
    expect(sizes.scrollWidth, JSON.stringify(sizes)).toBeLessThanOrEqual(sizes.width);
    // Labels stay at a readable size: the loop is never scaled down.
    const scale = await diagram.locator('svg.toc-loop').evaluate((svg) => svg.getBoundingClientRect().width / svg.viewBox.baseVal.width);
    expect(scale).toBeCloseTo(1, 2);
    // No sideways scrolling, and every box and every link's words fully inside the region.
    const view = await diagram.evaluate((scroller) => {
      const frame = scroller.getBoundingClientRect();
      const within = (element) => {
        const box = element.getBoundingClientRect();
        return box.left >= frame.left - 0.5 && box.right <= frame.right + 0.5;
      };
      return {
        overflows: scroller.scrollWidth > scroller.clientWidth,
        boxes: [...scroller.querySelectorAll('g.node')].every(within),
        words: [...scroller.querySelectorAll('.toc-loop-label rect')].every(within),
      };
    });
    expect(view).toEqual({ overflows: false, boxes: true, words: true });
    await expect(sectionNamed(page, heading).getByText('Scroll sideways to see the whole diagram.')).toBeHidden();
    // For review of the design (ttW#211), when asked for.
    if (process.env.FLYWHEEL_SCREENSHOTS && (width === 390 || width === 1440)) {
      mkdirSync(process.env.FLYWHEEL_SCREENSHOTS, { recursive: true });
      await page.screenshot({ path: `${process.env.FLYWHEEL_SCREENSHOTS}/project-both-theories-${width}x${height}.png`, fullPage: true });
      await diagram.screenshot({ path: `${process.env.FLYWHEEL_SCREENSHOTS}/flywheel-diagram-${width}.png` });
    }
  });
}

test('the tall loop goes down step by step and back up on the left, with every word and interaction', async ({ page }) => {
  await mockProjectRequests(page, { extraTheories: flywheels });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(projectUrl);
  const wheel = sectionNamed(page, heading);
  const diagram = page.getByRole('region', { name: 'Flywheel diagram' });
  await expect(diagram.locator('svg.toc-loop-column')).toBeVisible();
  await expect(diagram.locator('svg desc')).toHaveText('A flywheel. Open “All links as text”, after the diagram, to read each link.');
  const boxes = diagram.locator('g.node[role="button"]');
  await expect(boxes).toHaveCount(6);
  // The steps in turning order, top to bottom, the first at the top.
  const tops = await diagram.locator('g.node:not(.condition) rect').evaluateAll((rects) => rects.map((rect) => rect.getBoundingClientRect().top));
  expect([...tops].sort((a, b) => a - b)).toEqual(tops);
  // Four arrows down, one back up, one from the condition.
  await expect(diagram.locator('path.toc-loop-link')).toHaveCount(6);
  await expect(diagram.locator('.toc-loop-label')).toHaveText(['supported', 'partly supported', 'not enough evidence', 'condition']);
  await boxes.nth(2).click();
  await expect(wheel.locator('.toc-node-detail')).toHaveText('Outcome: Regulars start helping newcomers with their forms');
  await boxes.nth(5).focus();
  await page.keyboard.press('Enter');
  await expect(wheel.locator('.toc-node-detail')).toHaveText('Condition: The library keeps lending the room for free');
  await expect(boxes.first().locator('title')).toHaveText('Weekly drop-in workshops Anyone can come; no booking.');
});

test('the tall loop in forced colours is drawn in system colours', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await page.setViewportSize({ width: 390, height: 844 });
  await mockProjectRequests(page, { extraTheories: flywheels });
  await page.goto(projectUrl);
  // A straight line down has no width, so it counts as attached rather than visible.
  const link = page.getByRole('region', { name: 'Flywheel diagram' }).locator('svg.toc-loop-column path.toc-loop-link').first();
  await expect(link).toBeAttached();
  const [stroke, text] = await link.evaluate((path) => {
    const probe = document.createElement('span');
    probe.style.color = 'CanvasText';
    document.body.append(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return [getComputedStyle(path).stroke, colour];
  });
  expect(stroke).toBe(text);
});

test('in forced colours the loop is drawn in system colours', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await mockProjectRequests(page, { extraTheories: flywheels });
  await page.goto(projectUrl);
  const box = page.getByRole('region', { name: 'Flywheel diagram' }).locator('g.node rect').first();
  await expect(box).toBeVisible();
  const colours = await box.evaluate((rect) => {
    const style = getComputedStyle(rect);
    const probe = document.createElement('span');
    probe.style.color = 'CanvasText';
    document.body.append(probe);
    const text = getComputedStyle(probe).color;
    probe.remove();
    return { stroke: style.stroke, text };
  });
  expect(colours.stroke).toBe(colours.text);
});

test('a project’s own theory shows how it was made, folded under it (itfti-server#103)', async ({ page }) => {
  const method = 'Drafted with ItF from our meeting notes. Checked by two volunteers.';
  await mockProjectRequests(page, { extraTheories: [[flywheelKey, { ...flywheel, method }]] });
  await page.goto(projectUrl);
  const wheel = sectionNamed(page, heading);
  const made = wheel.locator('details').filter({ has: page.getByText('How it was made', { exact: true }) });
  await expect(made).toHaveCount(1);
  await made.locator('summary').click();
  await expect(made).toContainText(method);
  // A theory without a method has no such line.
  await expect(sectionNamed(page, 'Theory of change').getByText('How it was made', { exact: true })).toHaveCount(0);
});
