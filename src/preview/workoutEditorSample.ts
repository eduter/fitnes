import { defaultPrescription } from '../domain/defaultPrescription.ts';
import { plank, pullUp } from '../domain/examples.ts';
import { countBasisFor, type ExecutionMode, type ExerciseDefinition } from '../domain/exercise.ts';
import { exerciseId, plannedSetId, sequenceEntryId, workoutTemplateId } from '../domain/ids.ts';
import type { SetPrescription } from '../domain/prescription.ts';
import type { WorkoutTemplate } from '../domain/workoutTemplate.ts';

const workoutEditorPreviewId = workoutTemplateId.assert('preview-workout-editor');

/** A 12-exercise workout with two examples of grouped prescriptions. */
function workoutEditorSample(): WorkoutTemplate {
    const rows: SampleExercise[] = [
        weightedReps('rdl', 'RDL', [
            [10, 10],
            [10, 15],
            [10, 15],
        ]),
        weightedReps('wrist-curls', 'Wrist curls', [
            [15, 10],
            [21, 10],
            [21, 10],
        ]),
        weightedReps('reverse-wrist-curl', 'Reverse wrist curl', [[15, 4.5]], 'unilateral'),
        weightedReps('split-squat', 'Split squat', [[12, 8]], 'unilateral'),
        weightedReps('calf-raise', 'Calf raise', [[20, 10]]),
        weightedReps('dumbbell-row', 'Dumbbell row', [[12, 8]], 'unilateral'),
        weightedReps('glute-bridge', 'Glute bridge', [[15, 10]]),
        weightedReps('lateral-raise', 'Lateral raise', [[12, 4.5]]),
        weightedReps('external-rotation', 'External rotation', [[15, 2]], 'unilateral'),
        { exercise: plank, prescriptions: [defaultPrescription(plank)] },
        weightedReps('dead-bug', 'Dead bug', [[10, 2]], 'unilateral'),
        { exercise: pullUp, prescriptions: [defaultPrescription(pullUp)] },
    ];
    const sets = rows.flatMap(({ exercise, prescriptions }) =>
        prescriptions.map((prescription, index) => ({
            id: plannedSetId.assert(`${workoutEditorPreviewId}-${exercise.id}-${index}`),
            exerciseId: exercise.id,
            prescription,
        }))
    );

    return {
        id: workoutEditorPreviewId,
        schemaVersion: 1,
        name: 'Full body (while rehabing shoulder)',
        description: 'Full-body session with shoulder rehab work.',
        exercises: rows.map(({ exercise }) => structuredClone(exercise)),
        sets,
        sequence: sets.map((set, index) => ({
            id: sequenceEntryId.assert(`${workoutEditorPreviewId}-entry-${index}`),
            plannedSetId: set.id,
        })),
    };
}

interface SampleExercise {
    exercise: ExerciseDefinition;
    prescriptions: SetPrescription[];
}

function weightedReps(
    slug: string,
    name: string,
    targets: [reps: number, kg: number][],
    mode: ExecutionMode = 'bilateral'
): SampleExercise {
    return {
        exercise: {
            id: exerciseId.assert(`preview-ex-${slug}`),
            name,
            measurements: ['repetitions'],
            executionModes: [mode],
            load: { kind: 'external' },
        },
        prescriptions: targets.map(([reps, value]) => ({
            measurement: { measurement: 'repetitions', countBasis: countBasisFor(mode), reps },
            executionMode: mode,
            load: { kind: 'external', weight: { value, unit: 'kg' } },
        })),
    };
}

export { workoutEditorPreviewId, workoutEditorSample };
