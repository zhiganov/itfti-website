import { expect, test as base } from '@playwright/test';
import { editorProjectUrl, mockProjectEditorRequests, reader } from '../fixtures/project-editor-requests.js';

// Account search extras (#120): the keys of the ARIA combobox pattern, the
// contributor picker's layout and single live region, the privacy sentence and
// the photo in the handover question. All accounts are fictional.
const test = base.extend({
  mockAccount: async ({ page, baseURL }, use) => {
    let account;
    await use(async options => {
      account = await mockProjectEditorRequests(page, { siteOrigin: baseURL, ...options });
      return account;
    });
    expect(account?.errors).toEqual([]);
    expect(account?.unexpected).toEqual([]);
  },
});

const tab = (page, name) => page.getByRole('tab', { name: new RegExp(`^${name}`) });
const addField = (page) => page.getByRole('combobox', { name: 'Add a contributor', exact: true });

test('the account search keys: Home, End, Escape, ArrowDown and Alt+ArrowDown, then a second Escape clears', async ({ page, mockAccount }) => {
  await mockAccount({ existing: true });
  await page.goto(editorProjectUrl);
  const add = addField(page);
  const options = page.getByRole('listbox', { name: 'Matching Bluesky accounts' }).getByRole('option');
  await add.fill('example');
  await expect(options).toHaveCount(3);
  // With nothing highlighted, and with Shift held, Home and End edit the typed text.
  await add.press('Home');
  await expect(page.locator('#contributors [aria-selected="true"]')).toHaveCount(0);
  expect(await add.evaluate((input) => [input.selectionStart, input.selectionEnd])).toEqual([0, 0]);
  await add.press('Shift+End');
  await expect(page.locator('#contributors [aria-selected="true"]')).toHaveCount(0);
  expect(await add.evaluate((input) => [input.selectionStart, input.selectionEnd])).toEqual([0, 7]);
  await add.press('End');
  await expect(add).not.toHaveAttribute('aria-activedescendant');
  expect(await add.evaluate((input) => [input.selectionStart, input.selectionEnd])).toEqual([7, 7]);
  // Once an option is highlighted, they move through the options.
  await add.press('ArrowDown');
  await expect(options.nth(0)).toHaveAttribute('aria-selected', 'true');
  await add.press('End');
  await expect(options.nth(2)).toHaveAttribute('aria-selected', 'true');
  expect(await add.evaluate((input) => [input.selectionStart, input.selectionEnd])).toEqual([7, 7]);
  await add.press('Shift+Home');
  await expect(options.nth(2)).toHaveAttribute('aria-selected', 'true');
  expect(await add.evaluate((input) => [input.selectionStart, input.selectionEnd])).toEqual([0, 7]);
  await expect(add).toHaveAttribute('aria-activedescendant', await options.nth(2).getAttribute('id'));
  await add.press('Home');
  await expect(options.nth(0)).toHaveAttribute('aria-selected', 'true');
  await expect(options.nth(2)).toHaveAttribute('aria-selected', 'false');

  // Escape hides the suggestions but keeps what was typed.
  await add.press('Escape');
  await expect(add).toHaveAttribute('aria-expanded', 'false');
  await expect(options).toHaveCount(0);
  await expect(add).not.toHaveAttribute('aria-activedescendant');
  await expect(add).toHaveValue('example');
  // ArrowDown brings the same suggestions back, the first highlighted.
  await add.press('ArrowDown');
  await expect(add).toHaveAttribute('aria-expanded', 'true');
  await expect(options).toHaveCount(3);
  await expect(options.nth(0)).toHaveAttribute('aria-selected', 'true');
  // Alt+ArrowDown brings them back with nothing highlighted.
  await add.press('Escape');
  await add.press('Alt+ArrowDown');
  await expect(add).toHaveAttribute('aria-expanded', 'true');
  await expect(options).toHaveCount(3);
  await expect(add).not.toHaveAttribute('aria-activedescendant');
  await expect(page.locator('#contributors [aria-selected="true"]')).toHaveCount(0);
  // Home and End do nothing to the list while it is closed; a second Escape clears the field.
  await add.press('Escape');
  await expect(add).toHaveValue('example');
  await add.press('Escape');
  await expect(add).toHaveValue('');
  await expect(add).toHaveAttribute('aria-expanded', 'false');
  // With the field empty, ArrowDown opens nothing.
  await add.press('ArrowDown');
  await expect(add).toHaveAttribute('aria-expanded', 'false');
});

test('the contributor picker speaks through one live region', async ({ page, mockAccount }) => {
  await mockAccount({ existing: true });
  await page.goto(editorProjectUrl);
  const picker = page.locator('#contributors');
  await expect(picker.locator('[aria-live]')).toHaveCount(1);
  const status = page.locator('#contributor-search-search-status');
  await expect(status).toHaveAttribute('aria-live', 'polite');
  const add = addField(page);
  await add.fill('reader');
  await expect(status).toHaveText('1 account found. Use the arrow keys to choose.');
  await add.press('Enter');
  // The picker's own news replaces the search's count in the same place.
  await expect(status).toHaveText('Added @reader.example.');
  await expect(picker.locator('[aria-live]')).toHaveCount(1);
  await picker.getByRole('button', { name: 'Remove @reader.example' }).click();
  await expect(status).toHaveText('Removed @reader.example.');
  await expect(add).toHaveAttribute('aria-describedby', /contributor-search-search-status/);
});

for (const width of [1440, 390]) {
  test(`at ${width}px the Add button sits beside the contributor search without overflow`, async ({ page, mockAccount }) => {
    await mockAccount({ existing: true });
    await page.setViewportSize({ width, height: 900 });
    await page.goto(editorProjectUrl);
    const picker = page.locator('#contributors');
    const add = addField(page);
    const button = picker.getByRole('button', { name: 'Add', exact: true });
    await expect(button).toBeVisible();
    const field = await add.boundingBox();
    const box = await button.boundingBox();
    const help = await picker.getByText('Only people who agreed. Type a name or handle.').boundingBox();
    // Beside the field, level with it, and above the help line.
    expect(box.x).toBeGreaterThanOrEqual(field.x + field.width);
    expect(Math.abs(box.y - field.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.height - field.height)).toBeLessThanOrEqual(1);
    expect(box.y + box.height).toBeLessThanOrEqual(help.y);
    const fieldset = await picker.boundingBox();
    expect(box.x + box.width).toBeLessThanOrEqual(fieldset.x + fieldset.width + 0.5);
    // Suggestions open under the field alone, and the button stays put.
    await add.fill('example');
    await expect(picker.getByRole('option')).toHaveCount(3);
    const list = await page.getByRole('listbox', { name: 'Matching Bluesky accounts' }).boundingBox();
    expect(list.x + list.width).toBeLessThanOrEqual(box.x);
    // The page may scroll to make room; the button stays level with the field.
    const [openField, openBox] = [await add.boundingBox(), await button.boundingBox()];
    expect(Math.abs(openBox.y - openField.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(openBox.height - openField.height)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    // The button still adds what was typed.
    await add.fill('reader.example');
    await button.click();
    await expect(page.getByRole('list', { name: 'Contributors' })).toContainText('@reader.example');
  });
}

test('the privacy page says where account searches go', async ({ page, mockAccount }) => {
  await mockAccount();
  await page.goto('/privacy');
  await expect(page.getByText('When you search for an account, what you type goes to Bluesky’s public service to suggest matching accounts, including when you type your name to sign in.', { exact: false })).toBeVisible();
});

test('the handover question shows the photo and name of the account chosen from the suggestions', async ({ page, mockAccount }) => {
  await mockAccount({ existing: true });
  const avatar = 'https://cdn.example.org/reader.jpg';
  await page.route('**/xrpc/app.bsky.actor.searchActorsTypeahead?*', (route) => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({ actors: [{ did: reader, handle: 'reader.example', displayName: 'Reader Collective', avatar }] }),
  }));
  // A 1x1 transparent GIF stands in for the photo.
  await page.route(avatar, (route) => route.fulfill({ contentType: 'image/gif', body: Buffer.from('R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==', 'base64') }));
  await page.goto(editorProjectUrl);
  await tab(page, 'Handover and removal').click();
  const handover = page.locator('#handover');
  const field = handover.getByRole('combobox', { name: 'Their Bluesky account', exact: true });
  await field.fill('reader');
  const option = handover.getByRole('option');
  await expect(option).toHaveCount(1);
  await expect(option).toContainText('Reader Collective');
  await expect(option.locator('img')).toHaveAttribute('src', avatar);
  await field.press('Enter');
  const question = page.locator('#handover-confirm');
  await expect(question).toHaveText('Offer this page to Reader Collective (@reader.example)?');
  await expect(question).toBeFocused();
  await expect(question.locator('img.account-avatar')).toHaveAttribute('src', avatar);
  await expect(question.locator('img.account-avatar')).toHaveAttribute('alt', '');
  // A handle typed and found without a suggestion is named as before, without a photo.
  await handover.getByRole('button', { name: 'Cancel', exact: true }).click();
  await field.fill('reader.example');
  await handover.getByRole('button', { name: 'Find account', exact: true }).click();
  await expect(question).toHaveText('Offer this page to @reader.example?');
  await expect(question.locator('.account-avatar')).toHaveCount(0);
});
