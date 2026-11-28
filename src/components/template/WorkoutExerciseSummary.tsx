import { createMemo, createUniqueId, type JSX } from 'solid-js';
import { findOccurrence } from '../../domain/lookups.ts';
import type { WeightUnit } from '../../domain/units.ts';
import type { WorkoutTemplate } from '../../domain/workoutTemplate.ts';
import { Button, type ButtonProps } from '../Controls/index.ts';
import { prescriptionSummary } from './prescriptionSummary.ts';

/** A framed, scrollable summary that opens the workout's exercise list. */
function WorkoutExerciseSummary(props: WorkoutExerciseSummaryProps): JSX.Element {
    const id = createUniqueId();
    const summary = createMemo(() => summarize(props.value, props.unit));

    return (
        <fieldset class="nes-text-area nes-frame nes-control">
            <legend>Exercises</legend>
            <Button
                class="workout-exercise-summary"
                variant="plain"
                pressOnClick
                aria-label="Edit exercises"
                aria-haspopup="dialog"
                aria-describedby={id}
                onPress={props.onPress}
            >
                <span id={id}>{summary() || 'No exercises yet.'}</span>
            </Button>
        </fieldset>
    );
}

interface WorkoutExerciseSummaryProps {
    value: WorkoutTemplate;
    unit: WeightUnit;
    onPress: NonNullable<ButtonProps['onPress']>;
}

/** Collapse adjacent sets with the same displayed target while keeping workout order and rest breaks. */
function summarize(value: WorkoutTemplate, unit: WeightUnit): string {
    const lines: string[] = [];
    let exerciseId: string | undefined;
    let target: string | undefined;
    let count = 0;

    for (const entry of value.sequence) {
        const occurrence = findOccurrence(value, entry.id);
        if (!occurrence) {
            if (entry.restSeconds !== undefined) {
                lines.push(`Rest ${entry.restSeconds}s`);
                exerciseId = undefined;
            }
            continue;
        }

        const nextTarget = prescriptionSummary(occurrence.set.prescription, unit);
        if (exerciseId !== occurrence.exercise.id) {
            lines.push(occurrence.exercise.name);
            exerciseId = occurrence.exercise.id;
            target = undefined;
        }
        if (target === nextTarget) {
            lines[lines.length - 1] = `  ${++count}x ${nextTarget}`;
        } else {
            lines.push(`  1x ${nextTarget}`);
            target = nextTarget;
            count = 1;
        }
    }
    return lines.join('\n');
}

export { WorkoutExerciseSummary };
