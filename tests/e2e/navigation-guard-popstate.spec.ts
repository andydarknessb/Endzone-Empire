/**
 * Browser Back and Forward with an unsaved Draft order edit (#3135). jsdom cannot show this: its popstate
 * listeners run in one call stack with no microtask gap, so only Chromium reproduces it. Back and Forward are
 * separate tests so a one-direction fix stays red.
 */
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { DRAFT_SETTINGS_URL, LEAGUE_ID, TEAM_NAMES, setupDraftSettings } from './fixtures/wave5DraftSettingsFixtures';

test.use({ viewport: { width: 1440, height: 900 } });

const DRAFT_HASH = `#/league/${LEAGUE_ID}/draft-settings`;
const DIALOG_NAME = /You have unsaved changes/;

const currentHash = (page: Page) => page.evaluate(() => location.hash);

// The open modal hides the page from the accessibility tree, hence includeHidden.
async function expectHeldOnDraftSettings(page: Page) {
  await expect(page.getByRole('dialog', { name: DIALOG_NAME })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Draft Settings', includeHidden: true })).toBeVisible();
  expect(await currentHash(page)).toBe(DRAFT_HASH);
}

async function editDraftOrder(page: Page) {
  await page.getByRole('tab', { name: 'Draft order' }).click();
  await page.getByRole('button', { name: `Move ${TEAM_NAMES[0]} down` }).click();
  await expect(page.getByText('Unsaved changes')).toBeVisible();
}

// Keep editing: the route and the edit stay where they were.
async function keepEditing(page: Page) {
  await page.getByRole('dialog', { name: DIALOG_NAME }).getByRole('button', { name: 'Keep editing' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await currentHash(page)).toBe(DRAFT_HASH);
  await expect(page.getByText('Unsaved changes')).toBeVisible();
}

test('Back with an unsaved Draft order edit is held: Keep editing keeps the route, a second Back is held too, Discard completes it', async ({ page }) => {
  await setupDraftSettings(page, 'light');
  // The league dashboard is the in-app entry Back returns to. Draft Settings is pushed on top of it by the
  // router (the quick action), so the guard sees the entry index the router wrote; a typed hash does not.
  await page.goto(`/#/league/${LEAGUE_ID}`);
  await page.getByTestId('quick-action-draft-settings').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Draft Settings' })).toBeVisible();
  await editDraftOrder(page);

  await page.goBack();
  await expectHeldOnDraftSettings(page);
  await keepEditing(page);

  await page.goBack();
  await expectHeldOnDraftSettings(page);
  await page.getByRole('button', { name: 'Discard changes' }).click();
  await expect.poll(() => currentHash(page)).toBe(`#/league/${LEAGUE_ID}`);
});

test('Forward with an unsaved Draft order edit is held: Keep editing keeps the route, a second Forward is held too, Discard completes it', async ({ page }) => {
  await setupDraftSettings(page, 'light');
  await page.goto(DRAFT_SETTINGS_URL);
  await expect(page.getByRole('heading', { level: 1, name: 'Draft Settings' })).toBeVisible();
  await page.getByRole('link', { name: 'Players', exact: true }).first().click();
  await expect.poll(() => currentHash(page)).toMatch(/^#\/player/);
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1, name: 'Draft Settings' })).toBeVisible();
  await editDraftOrder(page);

  await page.goForward();
  await expectHeldOnDraftSettings(page);
  await keepEditing(page);

  await page.goForward();
  await expectHeldOnDraftSettings(page);
  await page.getByRole('button', { name: 'Discard changes' }).click();
  await expect.poll(() => currentHash(page)).toMatch(/^#\/player/);
});

test('a link click away from an unsaved Draft order edit still opens the dialog', async ({ page }) => {
  await setupDraftSettings(page, 'light');
  await page.goto(DRAFT_SETTINGS_URL);
  await expect(page.getByRole('heading', { level: 1, name: 'Draft Settings' })).toBeVisible();
  await editDraftOrder(page);

  await page.getByRole('link', { name: 'Players', exact: true }).first().click();
  await expectHeldOnDraftSettings(page);
  await keepEditing(page);
});
