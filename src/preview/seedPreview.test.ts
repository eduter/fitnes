import { afterEach, describe, expect, it, vi } from 'vitest';
import { FitnesDB } from '../db/database.ts';
import { parseDataExport } from '../domain/dataExport.ts';
import { exampleExercises } from '../domain/examples.ts';
import { previewData, seedPreview } from './seedPreview.ts';
import { workoutEditorPreviewId } from './workoutEditorSample.ts';

const storage = new Map<string, string>();
vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key),
    setItem: (key: string, value: string) => storage.set(key, value),
});
const db = new FitnesDB();
afterEach(async () => {
    await db.delete();
    storage.clear();
});

describe('preview data', () => {
    it('passes the same validation used by imports and session logging', () => {
        const data = previewData(Date.now(), true);
        expect(parseDataExport(data)).toEqual({ ok: true, value: data });
        expect(data.templates).toHaveLength(5);
        expect(data.sessions).toHaveLength(4);
        const editorSample = data.templates.find(({ id }) => id === workoutEditorPreviewId);
        expect(editorSample?.exercises).toHaveLength(12);
        expect(editorSample?.sequence).toHaveLength(16);
    });

    it('seeds an empty preview once and does not restore readings the user deleted', async () => {
        await db.open();
        await seedPreview(db);
        expect(await db.templates.count()).toBe(5);
        await db.bodyweightMeasurements.clear();
        await seedPreview(db);
        expect(await db.bodyweightMeasurements.count()).toBe(0);
    });

    it('leaves any existing data untouched', async () => {
        await db.open();
        await db.exercises.add(exampleExercises[0]);
        await seedPreview(db);
        expect(await db.exercises.count()).toBe(1);
        expect(await db.templates.count()).toBe(0);
    });

    it('has one exercise for every set editor field combination', () => {
        const data = previewData(Date.now(), true);
        const review = data.templates.find((template) => template.id === 'preview-set-editor');
        if (!review) {
            throw new Error('Set editor review workout is missing');
        }
        const combinations = review.sets.map((set) => {
            const exercise = data.exercises.find((item) => item.id === set.exerciseId);
            if (!exercise) {
                throw new Error(`Preview exercise '${set.exerciseId}' is missing`);
            }
            return [
                exercise.executionModes.length > 1,
                exercise.measurements.length > 1,
                exercise.load.kind === 'external' || exercise.load.kind === 'bodyweightExternal',
                set.prescription.measurement.measurement,
            ].join(':');
        });
        expect(review.sets).toHaveLength(16);
        expect(new Set(review.sets.map((set) => set.exerciseId)).size).toBe(16);
        expect(new Set(combinations).size).toBe(16);
    });
});
