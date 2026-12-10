import { expect, type Locator, type Page } from '@playwright/test';
import { previewData } from '../src/preview/seedPreview.ts';

async function importWorkouts(page: Page): Promise<void> {
    await page.goto('/data');
    await page.locator('input[type="file"]').setInputFiles({
        name: 'workout.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(previewData(Date.now(), true))),
    });
    await expect(page.getByText(/^Loaded workout.json/)).toBeVisible();
    await page.getByRole('button', { name: 'Replace all local data' }).locator('.nes-button__label').tap();
    const confirmation = openDialog(page, /^Replace ALL local data/);
    await confirmation.getByRole('button', { name: 'Yes' }).locator('.nes-button__label').tap();
    await expect(page.getByText(/^Replaced local data/)).toBeVisible();
}

function openDialog(page: Page, name: string | RegExp): Locator {
    return page.getByRole('dialog', { name, exact: true }).and(page.locator('[data-phase="open"]'));
}

/** Use the actual hit-tested area away from the visible glyph or text. */
async function tapCorner(page: Page, button: Locator): Promise<void> {
    await expect(button).toBeEnabled();
    const bounds = await button.boundingBox();
    if (!bounds) {
        throw new Error('The footer button has no visible bounds');
    }
    const point = { x: bounds.x + bounds.width * 0.2, y: bounds.y + bounds.height * 0.2 };
    await expect.poll(() => button.evaluate((target, { x, y }) => target.contains(document.elementFromPoint(x, y)), point)).toBe(true);
    await page.touchscreen.tap(point.x, point.y);
}

export { importWorkouts, openDialog, tapCorner };
