import { expect, test } from '@playwright/test';
import { guild, handleGuildUrl, mockGuildRequests } from '../fixtures/guild-requests.js';

// The December layer (src/festive.css) is on from 1 December to 6 January.
// The clock is fixed on either side of that window, so these pass all year.
const inDecember = new Date('2026-12-14T12:00:00Z');
const inMarch = new Date('2026-03-10T12:00:00Z');
const profileUrl = '/profile/lantern-guild.example';
const profileRecord = {
  $type: 'org.itfti.profile', summary: 'A fictional guild account used only for interface tests.',
  areas: ['facilitation'], reports: [], createdAt: '2026-11-16T12:00:00.000Z',
};

async function mockRequests(page) {
  await mockGuildRequests(page);
  // The guild's account also publishes a profile.
  await page.route('https://pds.example.org/xrpc/com.atproto.repo.getRecord*', async (route) => {
    const query = new URL(route.request().url()).searchParams;
    if (query.get('repo') !== guild || query.get('collection') !== 'org.itfti.profile') return route.fallback();
    await route.fulfill({ json: { uri: `at://${guild}/org.itfti.profile/self`, cid: 'fixture-cid', value: profileRecord } });
  });
}

const decoration = (page, selector, pseudo) => page.locator(selector).evaluate((node, which) => {
  const style = getComputedStyle(node, which);
  return { content: style.content, image: style.backgroundImage, events: style.pointerEvents };
}, pseudo);

for (const width of [390, 1440]) {
  test(`in December a fir follows the guild and profile titles and a cedar hangs from the footer at ${width}px`, async ({ page }) => {
    await page.clock.setFixedTime(inDecember);
    await page.setViewportSize({ width, height: 900 });
    await mockRequests(page);
    const fir = /\/festive\/fir\.svg/;
    const cedar = /\/festive\/cedar\.svg/;

    await page.goto(handleGuildUrl);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Lantern Guild');
    await expect(page.locator('html')).toHaveClass(/festive/);
    const guildFir = await decoration(page, '.guild-page > h1', '::after');
    expect(guildFir.image).toMatch(fir);
    expect(guildFir.events).toBe('none');
    // Nothing is added to the words people read or hear.
    await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('Lantern Guild');
    expect((await decoration(page, '.site-footer', '::before')).image).toMatch(cedar);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

    await page.goto(profileUrl);
    await expect(page.getByRole('heading', { level: 1, name: 'Impact profile' })).toBeVisible();
    const profileFir = await decoration(page, '.profile-page > h1', '::after');
    expect(profileFir.image).toMatch(fir);
    expect(profileFir.events).toBe('none');
    // The sprig sits inside the title's line, so the title keeps its height.
    const heights = await page.locator('.profile-page > h1').evaluate((title) => {
      const festive = title.getBoundingClientRect().height;
      document.documentElement.classList.remove('festive');
      const plain = title.getBoundingClientRect().height;
      document.documentElement.classList.add('festive');
      return { festive, plain };
    });
    expect(heights.festive).toBe(heights.plain);
    expect((await decoration(page, '.site-footer', '::before')).image).toMatch(cedar);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}

test('outside December there is no fir and no cedar', async ({ page }) => {
  await page.clock.setFixedTime(inMarch);
  await mockRequests(page);
  await page.goto(handleGuildUrl);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Lantern Guild');
  await expect(page.locator('html')).not.toHaveClass(/festive/);
  expect((await decoration(page, '.guild-page > h1', '::after')).image).toBe('none');
  expect((await decoration(page, '.site-footer', '::before')).image).toBe('none');
  await page.goto(profileUrl);
  await expect(page.getByRole('heading', { level: 1, name: 'Impact profile' })).toBeVisible();
  expect((await decoration(page, '.profile-page > h1', '::after')).image).toBe('none');
  expect((await decoration(page, '.site-footer', '::before')).image).toBe('none');
});

test('an error title on a guild page gets no fir', async ({ page }) => {
  await page.clock.setFixedTime(inDecember);
  await mockGuildRequests(page);
  await page.goto('/guild/quiet-account.example');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('No guild here');
  expect((await decoration(page, '.guild-page > h1', '::after')).image).toBe('none');
});

test('the conifer drawings are served by the app', async ({ request }) => {
  for (const name of ['fir', 'cedar']) {
    const response = await request.get(`/festive/${name}.svg`);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toMatch(/image\/svg\+xml/);
    expect(await response.text()).toContain('#24583b');
  }
});
