import { airSquat, bentOverRow, halfCrimpHold, wristCurl } from '../domain/examples.ts';
import type { ExecutionMode, ExerciseDefinition, LoadOption, MeasurementType } from '../domain/exercise.ts';
import { exerciseId } from '../domain/ids.ts';

const bothWays: ExecutionMode[] = ['bilateral', 'unilateral'];

/** Preview sets cover each combination of Sides, Unit, target type and added load. */
const setEditorExamples: ExerciseDefinition[] = [
    airSquat,
    wristCurl,
    example('Leg raise', ['repetitions'], 'bodyweight', bothWays),
    bentOverRow,
    example('Side plank', ['duration'], 'bodyweight', ['unilateral']),
    halfCrimpHold,
    example('Dead hang', ['duration'], 'bodyweight', bothWays),
    example('Farmer hold', ['duration'], 'external', bothWays),
    example('Push-up', ['repetitions', 'duration'], 'bodyweight'),
    example('Assisted pull-up', ['repetitions', 'duration'], 'bodyweightExternal'),
    example('Calf raise', ['repetitions', 'duration'], 'bodyweight', bothWays),
    example('Lateral raise', ['repetitions', 'duration'], 'external', bothWays),
    example('Glute bridge', ['duration', 'repetitions'], 'bodyweight'),
    example('Weighted wall sit', ['duration', 'repetitions'], 'external'),
    example('Bird dog', ['duration', 'repetitions'], 'none', bothWays),
    example('Dumbbell shrug', ['duration', 'repetitions'], 'external', bothWays),
];

function example(
    name: string,
    measurements: MeasurementType[],
    load: LoadOption['kind'],
    executionModes: ExecutionMode[] = ['bilateral']
): ExerciseDefinition {
    return {
        id: exerciseId.assert(`preview-${name.toLowerCase().replaceAll(' ', '-')}`),
        name,
        measurements,
        executionModes,
        load: { kind: load },
    };
}

export { setEditorExamples };
