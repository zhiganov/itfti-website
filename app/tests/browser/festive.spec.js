import { expect, test } from '@playwright/test';
import { areaPath, mockAreaRequests, profilePath, repairArea } from '../fixtures/areas-requests.js';
import { handleGuildUrl, mockGuildRequests } from '../fixtures/guild-requests.js';
import { mockSession, owner, projectUrl } from '../fixtures/project-requests.js';

async function layer(page) {
  return page.evaluate(() => {
    const header = document.querySelector('.site-header');
    const footer = document.querySelector('.site-footer');
    const main = document.querySelector('main');
    const garland = getComputedStyle(header, '::after');
    const tree = getComputedStyle(footer, '::before');
    const secondTree = getComputedStyle(footer, '::after');
    const snow = getComputedStyle(document.body, '::before');
    return {
      garland: garland.content === 'none' ? null : garland.backgroundImage,
      tree: tree.content === 'none' ? null : tree.backgroundImage,
      secondTree: secondTree.content === 'none' ? null : secondTree.transform,
      garlandRepeat: garland.backgroundRepeat,
      garlandHeight: parseFloat(garland.height),
      treeHeight: parseFloat(tree.height),
      treeWidth: parseFloat(tree.width),
      headerEdge: header.getBoundingClientRect().bottom,
      headingTop: main.querySelector('h1').getBoundingClientRect().top,
      contentEdge: main.getBoundingClientRect().bottom,
      footerEdge: footer.getBoundingClientRect().top,
      snow: snow.backgroundImage,
      snowMotion: snow.animationName,
      catchesClicks: [garland, tree, snow].some(style => style.pointerEvents !== 'none'),
      overflow: document.documentElement.scrollWidth > innerWidth,
    };
  });
}

const december = new Date(2026, 11, 14, 12);
const noLayer = { garland: null, tree: null, secondTree: null, snow: 'none' };

for (const width of [390, 1440]) {
  test(`the December artwork clears the heading and footer content at ${width}px`, async ({ page }, info) => {
    const phone = width === 390;
    await page.setViewportSize({ width, height: 900 });
    await page.clock.setFixedTime(december);
    await mockGuildRequests(page);
    const images = [];
    page.on('response', response => {
      if (response.url().includes('/festive/')) images.push([new URL(response.url()).pathname, response.status()]);
    });
    await page.goto(handleGuildUrl);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Lantern Guild');
    await expect(page.locator('.guild-supports li')).toHaveCount(3);
    await page.evaluate(() => document.fonts.ready);
    if (process.env.ITF_FESTIVE_SCREENSHOTS) {
      await page.screenshot({ path: info.outputPath(`guild-${width}.png`), fullPage: true });
    }

    const kind = phone ? 'phone' : 'wide';
    const art = await layer(page);
    expect(art.garland).toContain(`/festive/garland-${kind}.png`);
    expect(art.tree).toContain(`/festive/treeline-${kind}.png`);
    expect(art.garlandRepeat).toBe(phone ? 'no-repeat' : 'repeat-x');
    expect(art.secondTree).toBe(phone ? null : 'matrix(-1, 0, 0, 1, 0, 0)');
    expect(art.snow).toContain('radial-gradient');
    expect(art.snowMotion).toBe('festive-snow');
    expect(art.headingTop - art.headerEdge - art.garlandHeight).toBeGreaterThanOrEqual(12);
    expect(art.footerEdge - art.contentEdge - art.treeHeight).toBeGreaterThanOrEqual(-1);
    expect(art.catchesClicks).toBe(false);
    expect(art.overflow).toBe(false);
    if (phone) expect(art.treeHeight).toBeCloseTo(art.treeWidth * 438 / 720, 1);
    expect(images).toEqual(expect.arrayContaining([
      [`/festive/garland-${kind}.png`, 200], [`/festive/treeline-${kind}.png`, 200],
    ]));

    if (phone) {
      await page.getByRole('button', { name: 'Menu', exact: true }).click();
      await expect(page.getByRole('link', { name: 'Your profile', exact: true })).toBeVisible();
      const open = await layer(page);
      expect(open.headingTop - open.headerEdge - open.garlandHeight).toBeGreaterThanOrEqual(12);
    }
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await layer(page)).toMatchObject({ snowMotion: 'none', snow: art.snow });
  });
}

test('reading pages have the layer, and editor and sign-in views do not', async ({ page, baseURL }) => {
  await page.clock.setFixedTime(december);
  await mockAreaRequests(page, { siteOrigin: baseURL });
  for (const [url, view] of [
    [projectUrl, '.project-view'], [profilePath(owner), '.profile-page'], [areaPath(repairArea), '.area-page'],
  ]) {
    await page.goto(url);
    await expect(page.locator(`main${view} h1`)).toBeVisible();
    expect((await layer(page)).garland).toContain('/festive/garland-');
  }

  await page.getByRole('link', { name: 'Your profile', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your impact profile', level: 1 })).toBeVisible();
  expect(await layer(page)).toMatchObject(noLayer);
  await page.goBack();
  await expect(page.locator('main.area-page h1')).toBeVisible();
  expect((await layer(page)).garland).toContain('/festive/garland-');

  await mockSession(page, { signedIn: false });
  await page.goto('/edit');
  await expect(page.getByRole('button', { name: 'Continue with Bluesky / ATProto' })).toBeVisible();
  expect(await layer(page)).toMatchObject(noLayer);
});

test('outside the season the artwork and its spacing are absent', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2027, 2, 10, 12));
  await mockGuildRequests(page);
  await page.goto(handleGuildUrl);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Lantern Guild');
  await expect(page.locator('html')).not.toHaveClass(/\bfestive\b/);
  expect(await layer(page)).toMatchObject(noLayer);
  const gaps = await page.evaluate(() => [
    getComputedStyle(document.querySelector('.site-header')).marginBlockEnd,
    getComputedStyle(document.querySelector('.site-footer')).marginBlockStart,
  ]);
  expect(gaps).toEqual(['0px', '0px']);
});
