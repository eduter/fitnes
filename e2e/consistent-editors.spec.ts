import { expect, test } from '@playwright/test';
import { importWorkouts, openDialog, tapCorner } from './editor-helpers.ts';

test.use({ hasTouch: true, isMobile: true, deviceScaleFactor: 1, serviceWorkers: 'block' });

test('creates a workout through the same summary and nested exercise flow', async ({ page }) => {
    await page.setViewportSize({ width: 256, height: 640 });
    await importWorkouts(page);
    await page.addStyleTag({ content: '.crt-display { display: none; }' });
    await page.goto('/templates');
    await page.getByRole('button', { name: 'Create', exact: true }).locator('.nes-button__label').tap();
    const editor = openDialog(page, 'Create workout');
    await expect(editor.getByRole('textbox', { name: 'Name' })).toBeVisible();
    await expect(editor.getByRole('button', { name: 'Details' })).toHaveCount(0);
    await expect(editor.getByRole('textbox', { name: 'Name' })).not.toBeFocused();
    await editor.getByRole('textbox', { name: 'Name' }).fill('Phone routine');
    await editor.getByRole('textbox', { name: 'Description' }).fill('My draft notes');
    await page.addStyleTag({ content: '.crt-display { display: none; }' });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: 'work/editor-review/create-workout.png' });
    await editor.getByRole('button', { name: 'Edit exercises' }).locator('.nes-button__label').tap();
    const exercises = openDialog(page, 'Exercises');
    await exercises.getByRole('button', { name: 'Add', exact: true }).locator('.nes-button__label').tap();
    const add = openDialog(page, 'Add set');
    await tapCorner(page, add.getByRole('button', { name: 'Add', exact: true }));
    await expect(exercises.getByRole('article', { name: 'Set 1', exact: true })).toBeVisible();
    await page.evaluate(() => history.back());
    await expect(editor).toBeVisible();
    await expect(editor.getByRole('button', { name: 'Edit exercises' })).toBeFocused();
    await expect(editor.getByRole('button', { name: 'Edit exercises' })).toContainText('1x');
    await tapCorner(page, editor.getByRole('button', { name: 'Cancel' }));
    const discard = openDialog(page, 'Discard unsaved changes?');
    await tapCorner(page, discard.getByRole('button', { name: 'No' }));
    await expect(editor.getByRole('textbox', { name: 'Name' })).toHaveValue('Phone routine');
    await expect(editor.getByRole('textbox', { name: 'Description' })).toHaveValue('My draft notes');
    await tapCorner(page, editor.getByRole('button', { name: 'Create', exact: true }));
    const saved = openDialog(page, 'Edit workout');
    await expect(saved.getByRole('textbox', { name: 'Name' })).toHaveValue('Phone routine');
    const savedUrl = page.url();
    await page.screenshot({ path: 'work/editor-review/edit-workout.png' });
    await tapCorner(page, saved.getByRole('button', { name: 'End' }));
    await expect(page).toHaveURL(/\/templates$/);
    await page.goto(savedUrl);
    await expect(openDialog(page, 'Edit workout').getByRole('textbox', { name: 'Name' })).toHaveValue('Phone routine');
});

for (const size of [{ width: 256, height: 640 }, { width: 390, height: 480 }]) {
    test(`exercise editor fits ${size.width}x${size.height} with paired timing and a visible footer`, async ({ page }) => {
        await page.setViewportSize(size);
        await importWorkouts(page);
        await page.goto('/exercises/ex-air-squat');
        const editor = openDialog(page, 'Edit exercise');
        await expect(editor.getByRole('heading', { name: 'Edit exercise' })).toHaveCSS('font-size', '32px');
        await expect(editor.getByRole('textbox', { name: 'Name' })).not.toBeFocused();
        const timing = editor.locator('.nes-field-row');
        await timing.scrollIntoViewIfNeeded();
        const fields = await timing.locator('fieldset').evaluateAll((items) => items.map((item) => ({
            top: item.getBoundingClientRect().top,
            legendHeight: item.querySelector('legend')?.getBoundingClientRect().height,
        })));
        expect(fields).toHaveLength(2);
        expect(fields[0].top).toBe(fields[1].top);
        expect(fields.map((field) => field.legendHeight)).toEqual([16, 16]);
        await expect(editor.getByRole('button', { name: 'Prep (s): 5. Edit number' })).toBeVisible();
        if (size.width === 256) {
            await page.addStyleTag({ content: '.crt-display { display: none; }' });
            await page.evaluate(() => document.fonts.ready);
            await page.screenshot({ path: 'work/editor-review/edit-exercise.png' });
        }
        const end = editor.getByRole('button', { name: 'End' });
        const bounds = await end.boundingBox();
        expect(bounds?.y).toBeGreaterThanOrEqual(0);
        expect((bounds?.y ?? size.height) + (bounds?.height ?? 0)).toBeLessThanOrEqual(size.height);
        await tapCorner(page, end);
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await page.goto('/exercises');
        await page.getByRole('button', { name: 'Create', exact: true }).locator('.nes-button__label').tap();
        const create = openDialog(page, 'Create exercise');
        await create.getByRole('textbox', { name: 'Name' }).fill('Discard this exercise');
        await tapCorner(page, create.getByRole('button', { name: 'Cancel' }));
        const discard = openDialog(page, 'Discard unsaved exercise changes?');
        await tapCorner(page, discard.getByRole('button', { name: 'No' }));
        await expect(create.getByRole('textbox', { name: 'Name' })).toHaveValue('Discard this exercise');
        await tapCorner(page, create.getByRole('button', { name: 'Cancel' }));
        await tapCorner(page, openDialog(page, 'Discard unsaved exercise changes?').getByRole('button', { name: 'Yes' }));
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await expect(page.getByRole('heading', { name: 'Discard this exercise' })).toHaveCount(0);
    });
}

for (const kind of ['workout', 'exercise'] as const) {
    test(`keeps ${kind} creation open until its pending write completes`, async ({ page }) => {
        await importWorkouts(page);
        const route = kind === 'workout' ? '/templates' : '/exercises';
        await page.goto(route);
        await page.getByRole('button', { name: 'Create', exact: true }).locator('.nes-button__label').tap();
        const editor = openDialog(page, `Create ${kind}`);
        await editor.getByRole('textbox', { name: 'Name' }).fill(`Slow ${kind}`);
        const release = await page.evaluateHandle(async (table) => {
            const database = await new Promise<IDBDatabase>((resolve, reject) => {
                const request = indexedDB.open('fitnes');
                request.onsuccess = () => resolve(request.result);
                request.onerror = () => reject(request.error);
            });
            const transaction = database.transaction(table, 'readwrite');
            const store = transaction.objectStore(table);
            let released = false;
            transaction.oncomplete = () => database.close();
            function hold(): void {
                if (!released) {
                    store.get('hold-review-write').onsuccess = hold;
                }
            }
            await new Promise<void>((resolve) => {
                store.get('hold-review-write').onsuccess = () => { hold(); resolve(); };
            });
            return () => { released = true; };
        }, kind === 'workout' ? 'templates' : 'exercises');
        try {
            await tapCorner(page, editor.getByRole('button', { name: 'Create', exact: true }));
            await expect(editor.getByRole('button', { name: 'Create', exact: true })).toBeDisabled();
            await editor.press('Escape');
            await page.evaluate(() => new Promise<void>((resolve) => {
                window.addEventListener('popstate', () => resolve(), { once: true });
                history.back();
            }));
            await expect(editor).toBeVisible();
            await expect(page.getByRole('dialog')).toHaveCount(1);
        } finally {
            await release.evaluate((finish) => finish());
            await release.dispose();
        }
        if (kind === 'workout') {
            await expect(openDialog(page, 'Edit workout').getByRole('textbox', { name: 'Name' })).toHaveValue('Slow workout');
        } else {
            await expect(page.getByRole('dialog')).toHaveCount(0);
            await expect(page.getByRole('heading', { name: 'Slow exercise' })).toBeVisible();
        }
    });
}
