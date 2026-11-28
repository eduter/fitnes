import { expect, type Locator, type Page, test } from '@playwright/test';
import { previewData } from '../src/preview/seedPreview.ts';
import { workoutEditorPreviewId } from '../src/preview/workoutEditorSample.ts';

test.use({ hasTouch: true, isMobile: true, deviceScaleFactor: 3, serviceWorkers: 'block' });

test('workout footer accepts off-glyph taps and End waits for child dialog history', async ({ page }) => {
    await importWorkouts(page);

    await page.goto(`/templates/${workoutEditorPreviewId}`);
    const editor = openDialog(page, 'Edit workout');
    const summary = editor.getByRole('button', { name: 'Edit exercises' });
    const viewport = summary.locator('.workout-exercise-summary__viewport');
    const more = viewport.getByText('... more', { exact: true });
    await expect(more).toBeVisible();
    await expect(viewport).toHaveCSS('overflow-y', 'clip');
    const scrollTop = await viewport.evaluate((element) => {
        element.scrollTop = 32;
        return element.scrollTop;
    });
    expect(scrollTop).toBe(0);

    // Extra screen height shows the complete summary and leaves space outside the dialog.
    const phoneSize = page.viewportSize();
    if (!phoneSize) {
        throw new Error('The phone viewport has no explicit size');
    }
    await page.setViewportSize({ ...phoneSize, height: 1240 });
    await expect(more).toHaveCount(0);
    await expect.poll(async () => (await editor.boundingBox())?.height ?? 1240).toBeLessThan(1200);
    await page.setViewportSize(phoneSize);
    await expect(more).toBeVisible();

    await more.tap();
    const exercises = openDialog(page, 'Exercises');
    await tapCorner(page, exercises.getByRole('button', { name: 'Next page' }));
    await expect(exercises.getByRole('status')).toHaveText(/^2 of /);
    await tapCorner(page, exercises.getByRole('button', { name: 'Previous page' }));
    await expect(exercises.getByRole('status')).toHaveText(/^1 of /);

    // Hold the browser traversal until the parent is interactive and the second End has been tapped.
    const delayedBack = await page.evaluateHandle(() => {
        let queued = false;
        const back = history.back.bind(history);
        history.back = () => {
            queued = true;
        };
        return {
            queued: () => queued,
            finish: () => {
                history.back = back;
                const popped = new Promise<void>((resolve) => {
                    window.addEventListener('popstate', () => resolve(), { once: true });
                });
                back();
                return popped;
            },
        };
    });
    await tapCorner(page, exercises.getByRole('button', { name: 'End' }));
    await expect(page.getByRole('dialog', { name: 'Exercises', exact: true })).toHaveCount(0);
    await expect.poll(() => delayedBack.evaluate((back) => back.queued())).toBe(true);
    await tapCorner(page, editor.getByRole('button', { name: 'End' }));
    await delayedBack.evaluate((back) => back.finish());

    await expect(page).toHaveURL(/\/templates$/);
    await expect(page.getByRole('dialog', { name: 'Edit workout' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Workouts' })).toBeVisible();
});

test('End returns to the existing Workouts history entry', async ({ page }) => {
    await importWorkouts(page);
    await page.goto('/templates');
    await page
        .getByRole('article')
        .filter({ has: page.getByRole('heading', { name: 'Strength A' }) })
        .getByRole('button', { name: 'Edit' })
        .locator('.nes-button__label')
        .tap();
    const editor = openDialog(page, 'Edit workout');
    await tapCorner(page, editor.getByRole('button', { name: 'End' }));
    await expect(page).toHaveURL(/\/templates$/);
    await expect(page.getByRole('dialog', { name: 'Edit workout' })).toHaveCount(0);

    await page.evaluate(() => history.back());
    await expect(page).toHaveURL(/\/data$/);
});

test('keeps paired set fields and their legends on one line at the native NES width', async ({ page }) => {
    await page.setViewportSize({ width: 256, height: 600 });
    await importWorkouts(page);
    await page.goto('/templates/preview-set-editor');
    await openDialog(page, 'Edit workout')
        .getByRole('button', { name: 'Edit exercises' })
        .locator('.nes-button__label')
        .tap();
    await openDialog(page, 'Exercises')
        .getByRole('article', { name: 'Set 2', exact: true })
        .getByRole('button', { name: 'Edit', exact: true })
        .locator('.nes-button__label')
        .tap();
    const editor = openDialog(page, 'Edit planned set');
    await expect(editor.getByRole('heading', { name: 'Wrist curl' })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);

    const rows = await editor.locator('.set-fields-row').evaluateAll((fields) =>
        fields.map((row) =>
            [...row.querySelectorAll('fieldset')].map((field) => ({
                top: field.getBoundingClientRect().top,
                legendHeight: field.querySelector('legend')?.getBoundingClientRect().height,
            }))
        )
    );
    expect(rows).toHaveLength(2);
    for (const row of rows) {
        expect(row).toHaveLength(2);
        expect(row[0].top).toBe(row[1].top);
        expect(row.map((field) => field.legendHeight)).toEqual([16, 16]);
    }
});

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
    expect(await button.evaluate((target, { x, y }) => target.contains(document.elementFromPoint(x, y)), point)).toBe(
        true
    );
    await page.touchscreen.tap(point.x, point.y);
}
