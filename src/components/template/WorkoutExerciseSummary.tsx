import { createMemo, createSignal, createUniqueId, type JSX, onCleanup, onMount, Show } from 'solid-js';
import { findOccurrence } from '../../domain/lookups.ts';
import type { WeightUnit } from '../../domain/units.ts';
import type { WorkoutTemplate } from '../../domain/workoutTemplate.ts';
import { Button, type ButtonProps } from '../Controls/index.ts';
import { prescriptionSummary } from './prescriptionSummary.ts';

/** A framed summary that opens the workout's exercise list. */
function WorkoutExerciseSummary(props: WorkoutExerciseSummaryProps): JSX.Element {
    const id = createUniqueId();
    const summary = createMemo(() => summarize(props.value, props.unit));
    const [layout, setLayout] = createSignal<SummaryLayout>();
    let field: HTMLFieldSetElement | undefined;
    let viewport: HTMLSpanElement | undefined;
    let text: HTMLSpanElement | undefined;

    onMount(() => {
        if (!field || !viewport || !text || typeof ResizeObserver === 'undefined') {
            return;
        }
        const summaryField = field;
        const summaryText = text;
        const label = viewport.parentElement;
        const observer = new ResizeObserver(() => {
            const frame = summaryField.getBoundingClientRect();
            const scale = frame.width / summaryField.offsetWidth;
            const fieldStyle = getComputedStyle(summaryField);
            const rowHeight = Number.parseFloat(getComputedStyle(summaryText).lineHeight);
            const bottomInset =
                Number.parseFloat(fieldStyle.paddingBottom) +
                Number.parseFloat(fieldStyle.borderBottomWidth) +
                (label ? Number.parseFloat(getComputedStyle(label).paddingBottom) : 0);
            const topInset = (summaryText.getBoundingClientRect().top - frame.top) / scale;
            const insets = Math.round(topInset + bottomInset);
            const available = summaryField.offsetHeight - insets;
            const rows = Math.max(1, Math.floor(available / rowHeight));
            const textHeight = summaryText.offsetHeight;

            // Keep the field's natural size available for larger viewports while clipping whole rows.
            setLayout({
                fieldHeight: insets + textHeight,
                textHeight: Math.min(textHeight, rows * rowHeight),
                moreOffset: textHeight > rows * rowHeight ? (rows - 1) * rowHeight : undefined,
            });
        });
        observer.observe(summaryField);
        observer.observe(summaryText);
        onCleanup(() => observer.disconnect());
    });

    return (
        <fieldset
            ref={field}
            class="nes-text-area nes-frame nes-control workout-exercise-summary-field"
            style={{ 'flex-basis': layout() && `${layout()?.fieldHeight}px` }}
        >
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
                <span
                    ref={viewport}
                    class="workout-exercise-summary__viewport"
                    style={{ 'max-block-size': layout() && `${layout()?.textHeight}px` }}
                >
                    <span ref={text} id={id} class="workout-exercise-summary__text">
                        {summary() || 'No exercises yet.'}
                    </span>
                    <Show when={layout()?.moreOffset !== undefined}>
                        <span
                            aria-hidden="true"
                            class="workout-exercise-summary__more"
                            style={{ 'inset-block-start': `${layout()?.moreOffset}px` }}
                        >
                            ... more
                        </span>
                    </Show>
                </span>
            </Button>
        </fieldset>
    );
}

interface WorkoutExerciseSummaryProps {
    value: WorkoutTemplate;
    unit: WeightUnit;
    onPress: NonNullable<ButtonProps['onPress']>;
}

interface SummaryLayout {
    fieldHeight: number;
    textHeight: number;
    moreOffset?: number;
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
