/** @vitest-environment jsdom */
import { createMemoryHistory, MemoryRouter, Route } from '@solidjs/router';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@solidjs/testing-library';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AppDataProvider } from '../app/AppData.tsx';
import { db } from '../db/database.ts';
import * as repository from '../db/repository.ts';
import { importDatabase } from '../db/repository.ts';
import { generatePlannedSetId, generateSequenceEntryId } from '../domain/generateIds.ts';
import { previewData } from '../preview/seedPreview.ts';
import { workoutEditorPreviewId } from '../preview/workoutEditorSample.ts';
import { TemplateEditPage } from './TemplateEditPage.tsx';
import { TemplateListPage } from './TemplateListPage.tsx';

beforeEach(async () => {
    await importDatabase(db, previewData(Date.now(), true));
});
afterEach(async () => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    await waitFor(() => expect(window.history.state?.fitnesDialog).toBeUndefined());
});

function renderWorkout(url = '/templates/preview-strength') {
    const history = createMemoryHistory();
    history.set({ value: url, replace: true });
    return render(() => (
        <MemoryRouter history={history} root={(props) => <AppDataProvider>{props.children}</AppDataProvider>}>
            <Route path="/templates" component={TemplateListPage} />
            <Route path="/templates/new" component={TemplateEditPage} />
            <Route path="/templates/:id" component={TemplateEditPage} />
        </MemoryRouter>
    ));
}

it('pages through the list inside the workout dialog with End beside the arrows', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    renderWorkout(`/templates/${workoutEditorPreviewId}`);
    const parent = await openWorkoutEditor();
    const exercises = await openExercises(parent);
    const next = within(exercises).getByRole('button', { name: 'Next page' });
    const end = within(exercises).getByRole('button', { name: 'End' });
    expect(next.closest('footer')).toBe(end.closest('footer'));
    fireEvent.click(next);
    expect(within(exercises).queryByRole('article', { name: 'Set 1', exact: true })).toBeNull();
    fireEvent.click(within(exercises).getByRole('button', { name: 'Previous page' }));
    fireEvent.click(end);
    fireEvent.animationEnd(exercises);
    expect(within(parent).getByRole('textbox', { name: 'Name' })).toBeTruthy();
    fireEvent.click(within(parent).getByRole('button', { name: 'End' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit workout' })).toBeNull());
});

it('edits metadata inline and returns from the exercise dialog to the updated summary', async () => {
    renderWorkout(`/templates/${workoutEditorPreviewId}`);
    const parent = await openWorkoutEditor();
    fireEvent.input(within(parent).getByRole('textbox', { name: 'Description' }), { target: { value: 'New notes' } });
    const summary = within(parent).getByRole('button', { name: 'Edit exercises' });
    expect(summary.textContent).toContain('RDL\n  1x 10 reps @ 10kg\n  2x 10 reps @ 15kg');
    expect(summary.textContent).toContain('Wrist curls\n  1x 15 reps @ 10kg\n  2x 21 reps @ 10kg');
    const exercises = await openExercises(parent);
    expect(within(exercises).queryByRole('textbox')).toBeNull();
    const first = within(exercises).getByRole('article', { name: 'Set 1', exact: true });
    fireEvent.click(within(first).getByRole('button', { name: 'Duplicate' }));
    fireEvent.click(within(exercises).getByRole('button', { name: 'End' }));
    fireEvent.animationEnd(exercises);
    expect(summary.textContent).toContain('RDL\n  2x 10 reps @ 10kg\n  2x 10 reps @ 15kg');
    await waitFor(async () => {
        const saved = await db.templates.get(workoutEditorPreviewId);
        expect(saved?.description).toBe('New notes');
        expect(saved?.sequence).toHaveLength(17);
    });
});

it('defaults to manual advancement and persists the workout choice', async () => {
    renderWorkout(`/templates/${workoutEditorPreviewId}`);
    const parent = await openWorkoutEditor();
    fireEvent.click(within(parent).getByRole('button', { name: 'Auto-advance: Off' }));
    const choices = await screen.findByRole('dialog', { name: 'Choose Auto-advance' });
    fireEvent.animationEnd(choices);
    fireEvent.click(within(choices).getByRole('button', { name: 'On', exact: true }));
    fireEvent.animationEnd(choices);
    expect(within(parent).getByRole('button', { name: 'Auto-advance: On' })).toBeTruthy();

    fireEvent.input(within(parent).getByRole('textbox', { name: 'Description' }), { target: { value: 'Timed holds' } });
    await waitFor(async () => {
        expect(await db.templates.get(workoutEditorPreviewId)).toMatchObject({
            autoAdvance: true,
            description: 'Timed holds',
        });
    });
});

it('summarizes interleaved sets by first exercise appearance and omits rests', async () => {
    const plan = await db.templates.get(workoutEditorPreviewId);
    if (!plan) {
        throw new Error('missing workout fixture');
    }
    const [rdlFirst, rdlSecond, rdlThird, wristFirst, wristSecond, wristThird, ...remaining] = plan.sequence;
    plan.sequence = [
        wristFirst,
        rdlFirst,
        { id: generateSequenceEntryId(), restSeconds: 60 },
        rdlSecond,
        wristSecond,
        rdlThird,
        wristThird,
        ...remaining,
    ];
    await db.templates.put(plan);

    renderWorkout(`/templates/${workoutEditorPreviewId}`);
    const parent = await openWorkoutEditor();
    const summary = within(parent).getByRole('button', { name: 'Edit exercises' });
    expect(summary.textContent?.split('\n').slice(0, 7)).toEqual([
        'Wrist curls',
        '  1x 15 reps @ 10kg',
        '  2x 21 reps @ 10kg',
        'RDL',
        '  1x 10 reps @ 10kg',
        '  2x 10 reps @ 15kg',
        'Reverse wrist curl',
    ]);
    const exercises = await openExercises(parent);
    expect(within(exercises).getByRole('article', { name: 'Rest 3' }).textContent).toContain('Rest 60s');
});

it('keeps sets with different timing or unrounded loads in separate summary rows', async () => {
    const plan = await db.templates.get(workoutEditorPreviewId);
    if (!plan) {
        throw new Error('missing workout fixture');
    }
    const timing = { ...plan.sets[2], timing: { prepSeconds: 7 } };
    const first = structuredClone(plan.sets[0]);
    first.id = generatePlannedSetId();
    if (first.prescription.load.kind !== 'external') {
        throw new Error('missing external load in the workout fixture');
    }
    first.prescription.load.weight.value += 0.001;
    plan.sets[2] = timing;
    plan.sets.push(first);
    plan.sequence.push({ id: generateSequenceEntryId(), plannedSetId: first.id });
    await db.templates.put(plan);

    renderWorkout(`/templates/${workoutEditorPreviewId}`);
    const parent = await openWorkoutEditor();
    const summary = within(parent).getByRole('button', { name: 'Edit exercises' });
    const rows = summary.textContent?.split('\n').slice(1, 5) ?? [];
    expect(rows).toHaveLength(4);
    expect(rows.every((row) => row.startsWith('  1x 10 reps @ '))).toBe(true);
    expect(new Set(rows).size).toBe(4);
});

async function openWorkoutEditor(): Promise<HTMLElement> {
    const dialog = await screen.findByRole('dialog', { name: 'Edit workout' });
    fireEvent.animationEnd(dialog);
    return dialog;
}

async function openExercises(parent?: HTMLElement): Promise<HTMLElement> {
    const editor = parent ?? (await openWorkoutEditor());
    fireEvent.click(within(editor).getByRole('button', { name: 'Edit exercises' }));
    const dialog = await screen.findByRole('dialog', { name: 'Exercises', exact: true });
    fireEvent.animationEnd(dialog);
    return dialog;
}

async function openAdd() {
    const exercises = await openExercises();
    fireEvent.click(within(exercises).getByRole('button', { name: 'Add', exact: true }));
    const dialog = await screen.findByRole('dialog', { name: 'Add set' });
    fireEvent.animationEnd(dialog);
    return dialog;
}

it('keeps Add as a bounded draft over the workout and cancels without adding a set', async () => {
    renderWorkout();
    const before = await db.templates.get('preview-strength');
    const dialog = await openAdd();
    expect(screen.getByRole('dialog', { name: 'Exercises', exact: true })).toBeTruthy();
    expect(within(dialog).queryByRole('navigation')).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel', exact: true }));
    fireEvent.animationEnd(dialog);
    expect(await db.templates.get('preview-strength')).toEqual(before);
});

it('adds the chosen exercise and prescription only on Add', async () => {
    renderWorkout();
    const before = await db.templates.get('preview-strength');
    const dialog = await openAdd();
    fireEvent.click(within(dialog).getByRole('button', { name: /^Exercise:/ }));
    const chooser = await screen.findByRole('dialog', { name: 'Choose Exercise' });
    fireEvent.animationEnd(chooser);
    fireEvent.click(within(chooser).getByRole('button', { name: 'Air squat', exact: true }));
    fireEvent.animationEnd(chooser);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add', exact: true }));
    await waitFor(async () => {
        const saved = await db.templates.get('preview-strength');
        expect(saved?.sequence).toHaveLength((before?.sequence.length ?? 0) + 1);
        expect(saved?.sets.at(-1)?.exerciseId).toBe('ex-air-squat');
        expect(saved?.sets.at(-1)?.prescription.measurement).toEqual({
            measurement: 'repetitions',
            countBasis: 'total',
            reps: 8,
        });
    });
});

it('moves a set directly with dedicated arrows and keeps all its actions on the row', async () => {
    renderWorkout();
    await openExercises();
    const before = await db.templates.get('preview-strength');
    const row = within(screen.getByRole('article', { name: 'Set 1', exact: true }));
    expect(row.queryByRole('button', { name: 'More', exact: true })).toBeNull();
    expect(row.getByRole('button', { name: 'Move set 1 up' })).toHaveProperty('disabled', true);
    fireEvent.click(row.getByRole('button', { name: 'Move set 1 down' }));
    await waitFor(async () =>
        expect((await db.templates.get('preview-strength'))?.sequence[1].id).toBe(before?.sequence[0].id)
    );
    fireEvent.click(
        within(screen.getByRole('article', { name: 'Set 2', exact: true })).getByRole('button', {
            name: 'Move set 2 up',
        })
    );
    await waitFor(async () => expect((await db.templates.get('preview-strength'))?.sequence).toEqual(before?.sequence));
});

it('duplicates and deletes directly from the set row while retaining confirmation', async () => {
    renderWorkout();
    await openExercises();
    const count = (await db.templates.get('preview-strength'))?.sequence.length ?? 0;
    fireEvent.click(
        within(screen.getByRole('article', { name: 'Set 1', exact: true })).getByRole('button', {
            name: 'Duplicate',
            exact: true,
        })
    );
    await waitFor(async () => expect((await db.templates.get('preview-strength'))?.sequence).toHaveLength(count + 1));
    fireEvent.click(
        within(screen.getByRole('article', { name: 'Set 2', exact: true })).getByRole('button', {
            name: 'Delete',
            exact: true,
        })
    );
    const confirm = await screen.findByRole('dialog', { name: 'Delete set 2?' });
    fireEvent.animationEnd(confirm);
    fireEvent.click(within(confirm).getByRole('button', { name: 'No', exact: true }));
    fireEvent.animationEnd(confirm);
    expect((await db.templates.get('preview-strength'))?.sequence).toHaveLength(count + 1);
    fireEvent.click(
        within(screen.getByRole('article', { name: 'Set 2', exact: true })).getByRole('button', {
            name: 'Delete',
            exact: true,
        })
    );
    const next = await screen.findByRole('dialog', { name: 'Delete set 2?' });
    fireEvent.animationEnd(next);
    fireEvent.click(within(next).getByRole('button', { name: 'Yes', exact: true }));
    await waitFor(async () => expect((await db.templates.get('preview-strength'))?.sequence).toHaveLength(count));
});

it('edits sparse timing on each set with exercise defaults prefilled and no Timing menu', async () => {
    const plan = await db.templates.get('preview-strength');
    if (!plan) {
        throw Error('missing fixture');
    }
    const exercise = plan.exercises[0];
    exercise.timing = { prepSeconds: 7, secondsPerRep: 2 };
    await db.templates.put(plan);
    await db.exercises.update(exercise.id, { timing: exercise.timing });
    renderWorkout();
    const exercises = await openExercises();
    const row = await screen.findByRole('article', { name: 'Set 1', exact: true });
    fireEvent.click(within(row).getByRole('button', { name: 'Edit', exact: true }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit planned set' });
    fireEvent.animationEnd(dialog);
    expect(within(dialog).getByRole('button', { name: 'Prep (s): 7. Edit number' })).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Rep time (s): 2.0. Edit number' })).toBeTruthy();
    expect((await db.templates.get(plan.id))?.sets[0].timing).toBeUndefined();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Increase Prep (s)' }));
    await waitFor(async () => expect((await db.templates.get(plan.id))?.sets[0].timing).toEqual({ prepSeconds: 8 }));
    expect((await db.templates.get(plan.id))?.sets[1].timing).toBeUndefined();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Decrease Prep (s)' }));
    await waitFor(async () => expect((await db.templates.get(plan.id))?.sets[0].timing).toBeUndefined());
    fireEvent.click(within(dialog).getByRole('button', { name: 'Increase Rep time (s)' }));
    await waitFor(async () =>
        expect((await db.templates.get(plan.id))?.sets[0].timing).toEqual({ secondsPerRep: 2.1 })
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'End', exact: true }));
    fireEvent.animationEnd(dialog);
    fireEvent.click(within(exercises).getByRole('button', { name: 'End', exact: true }));
    fireEvent.animationEnd(exercises);
    const title = screen.getByRole('heading', { name: 'Edit workout' });
    const header = title.closest('header');
    expect(header).toBeTruthy();
    fireEvent.click(within(header as HTMLElement).getByRole('button', { name: 'More', exact: true }));
    const menu = await screen.findByRole('dialog', { name: 'Workout actions' });
    fireEvent.animationEnd(menu);
    expect(within(menu).queryByRole('button', { name: 'Timing', exact: true })).toBeNull();
});

it('shows current exercise defaults rather than stale timing embedded in the workout', async () => {
    const plan = await db.templates.get('preview-strength');
    if (!plan) {
        throw Error('missing fixture');
    }
    plan.exercises[0].timing = { prepSeconds: 7, secondsPerRep: 2 };
    await db.templates.put(plan);
    renderWorkout();
    await openExercises();
    const row = await screen.findByRole('article', { name: 'Set 1', exact: true });
    fireEvent.click(within(row).getByRole('button', { name: 'Edit', exact: true }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit planned set' });
    fireEvent.animationEnd(dialog);
    expect(within(dialog).getByRole('button', { name: 'Prep (s): 5. Edit number' })).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Rep time (s): 3.0. Edit number' })).toBeTruthy();
    expect((await db.templates.get(plan.id))?.sets[0].timing).toBeUndefined();
});

it('closes a nested chooser on Back, then the set dialog beneath it', async () => {
    renderWorkout();
    const before = await db.templates.get('preview-strength');
    const dialog = await openAdd();
    fireEvent.click(within(dialog).getByRole('button', { name: /^Exercise:/ }));
    const chooser = await screen.findByRole('dialog', { name: 'Choose Exercise' });
    fireEvent.animationEnd(chooser);

    window.history.back();
    await waitFor(() => expect(chooser.dataset.phase).toBe('closing'));
    fireEvent.animationEnd(chooser);
    expect(screen.queryByRole('dialog', { name: 'Choose Exercise' })).toBeNull();
    // The set dialog underneath is still open and untouched.
    expect(screen.getByRole('dialog', { name: 'Add set' })).toBe(dialog);

    window.history.back();
    await waitFor(() => expect(dialog.dataset.phase).toBe('closing'));
    fireEvent.animationEnd(dialog);
    expect(screen.queryByRole('dialog', { name: 'Add set' })).toBeNull();
    const exercises = screen.getByRole('dialog', { name: 'Exercises', exact: true });
    window.history.back();
    await waitFor(() => expect(exercises.dataset.phase).toBe('closing'));
    fireEvent.animationEnd(exercises);
    expect(screen.getByRole('dialog', { name: 'Edit workout' })).toBeTruthy();
    expect(await db.templates.get('preview-strength')).toEqual(before);
});

it('creates through the summary editor without persisting the composite draft early', async () => {
    renderWorkout('/templates/new');
    const count = await db.templates.count();
    const editor = await screen.findByRole('dialog', { name: 'Create workout' });
    fireEvent.animationEnd(editor);
    expect(within(editor).queryByRole('button', { name: 'Details' })).toBeNull();
    fireEvent.input(within(editor).getByRole('textbox', { name: 'Name' }), { target: { value: 'New routine' } });
    fireEvent.input(within(editor).getByRole('textbox', { name: 'Description' }), { target: { value: 'My notes' } });
    const exercises = await openExercises(editor);
    fireEvent.click(within(exercises).getByRole('button', { name: 'Add', exact: true }));
    const add = await screen.findByRole('dialog', { name: 'Add set' });
    fireEvent.animationEnd(add);
    fireEvent.click(within(add).getByRole('button', { name: 'Add', exact: true }));
    fireEvent.animationEnd(add);
    fireEvent.click(within(exercises).getByRole('button', { name: 'End' }));
    fireEvent.animationEnd(exercises);
    expect(within(editor).getByRole('button', { name: 'Edit exercises' }).textContent).toContain('1x');
    expect(await db.templates.count()).toBe(count);
    fireEvent.click(within(editor).getByRole('button', { name: 'Create', exact: true }));
    await waitFor(async () => {
        const saved = (await db.templates.toArray()).find((value) => value.name === 'New routine');
        expect(saved?.description).toBe('My notes');
        expect(saved?.sets).toHaveLength(1);
    });
    const savedEditor = await screen.findByRole('dialog', { name: 'Edit workout' });
    fireEvent.animationEnd(savedEditor);
    expect(within(savedEditor).getByRole('button', { name: 'End' })).toBeTruthy();
});

it('retains exercise snapshots while an unnamed workout draft is invalid', async () => {
    renderWorkout('/templates/new');
    const editor = await screen.findByRole('dialog', { name: 'Create workout' });
    fireEvent.animationEnd(editor);
    const exercises = await openExercises(editor);
    fireEvent.click(within(exercises).getByRole('button', { name: 'Add', exact: true }));
    const add = await screen.findByRole('dialog', { name: 'Add set' });
    fireEvent.animationEnd(add);
    fireEvent.click(within(add).getByRole('button', { name: 'Add', exact: true }));
    fireEvent.animationEnd(add);
    const first = within(exercises).getByRole('article', { name: 'Set 1', exact: true });
    expect(first.textContent).not.toContain('Unknown exercise');
    fireEvent.click(within(first).getByRole('button', { name: 'Edit', exact: true }));
    const setEditor = await screen.findByRole('dialog', { name: 'Edit planned set' });
    fireEvent.animationEnd(setEditor);
    expect(within(setEditor).getByRole('button', { name: /Increase Prep/ })).toBeTruthy();
});

it('keeps the workout open during creation when Escape or outside dismissal is attempted', async () => {
    renderWorkout('/templates/new');
    const editor = await screen.findByRole('dialog', { name: 'Create workout' });
    fireEvent.animationEnd(editor);
    fireEvent.input(within(editor).getByRole('textbox', { name: 'Name' }), { target: { value: 'Slow workout' } });
    const original = repository.putTemplate;
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
        release = resolve;
    });
    const write = vi.spyOn(repository, 'putTemplate').mockImplementation(async (...args) => {
        await held;
        return original(...args);
    });
    fireEvent.click(within(editor).getByRole('button', { name: 'Create', exact: true }));
    await waitFor(() => expect(write).toHaveBeenCalledOnce());
    fireEvent.keyDown(editor, { key: 'Escape' });
    const outside = new MouseEvent('pointerdown', { bubbles: true, button: 0 });
    Object.defineProperty(outside, 'isPrimary', { value: true });
    fireEvent(document.body, outside);
    expect(screen.queryByRole('dialog', { name: 'Discard unsaved changes?' })).toBeNull();
    expect(within(editor).getByRole('button', { name: 'Create', exact: true }).hasAttribute('disabled')).toBe(true);
    release();
    const saved = await screen.findByRole('dialog', { name: 'Edit workout' });
    fireEvent.animationEnd(saved);
    expect(within(saved).getByRole('textbox', { name: 'Name' })).toHaveProperty('value', 'Slow workout');
});
