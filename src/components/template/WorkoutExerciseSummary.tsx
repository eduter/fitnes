import { createMemo, createSignal, createUniqueId, type JSX, onCleanup, onMount, Show } from 'solid-js';
import type { ExerciseDefinition } from '../../domain/exercise.ts';
import { findOccurrence } from '../../domain/lookups.ts';
import { effectiveTiming } from '../../domain/trackingTiming.ts';
import type { Weight, WeightUnit } from '../../domain/units.ts';
import type { WorkoutTemplate } from '../../domain/workoutTemplate.ts';
import { Button, type ButtonProps } from '../Controls/index.ts';
import { prescriptionSummary } from './prescriptionSummary.ts';

/** A framed summary that opens the workout's exercise list. */
function WorkoutExerciseSummary(props: WorkoutExerciseSummaryProps): JSX.Element {
    const id = createUniqueId();
    const summary = createMemo(() => summarize(props.value, props.catalog, props.unit));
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
    catalog: readonly ExerciseDefinition[];
    unit: WeightUnit;
    onPress: NonNullable<ButtonProps['onPress']>;
}

interface SummaryLayout {
    fieldHeight: number;
    textHeight: number;
    moreOffset?: number;
}

/** Group exercise sets in first-appearance order without using rounded display text as a match. */
function summarize(value: WorkoutTemplate, catalog: readonly ExerciseDefinition[], unit: WeightUnit): string {
    const exercises = new Map<string, { name: string; sets: Map<string, SummarySet> }>();

    for (const entry of value.sequence) {
        const occurrence = findOccurrence(value, entry.id);
        if (!occurrence) {
            continue;
        }

        const { exercise, set } = occurrence;
        let group = exercises.get(exercise.id);
        if (!group) {
            group = { name: exercise.name, sets: new Map() };
            exercises.set(exercise.id, group);
        }

        const { executionMode, measurement, load } = set.prescription;
        const defaults = (catalog.find(({ id }) => id === exercise.id) ?? exercise).timing;
        const timing = effectiveTiming(defaults, set.timing ?? value.timingOverrides?.[exercise.id]);
        const weight = 'weight' in load ? load.weight : undefined;
        const pace = measurement.measurement === 'repetitions' ? timing.secondsPerRep : undefined;
        const key = JSON.stringify([
            executionMode,
            measurement.measurement,
            measurement.countBasis,
            measurement.measurement === 'repetitions' ? measurement.reps : measurement.seconds,
            load.kind,
            weight?.value,
            weight?.unit,
            timing.prepSeconds,
            pace,
        ]);
        const match = group.sets.get(key);
        if (match) {
            match.count += 1;
        } else {
            group.sets.set(key, {
                target: prescriptionSummary(set.prescription, unit),
                weight,
                prep: timing.prepSeconds,
                pace,
                count: 1,
            });
        }
    }

    return [...exercises.values()].flatMap(({ name, sets }) => [name, ...summarizeSets([...sets.values()])]).join('\n');
}

interface SummarySet {
    target: string;
    count: number;
    weight?: Weight;
    prep: number;
    pace?: number;
}

/** Show additional set details only when two distinct sets share the same displayed target. */
function summarizeSets(sets: SummarySet[]): string[] {
    return sets.map(({ target, count, weight, prep, pace }) => {
        const matchingTargets = sets.filter((set) => set.target === target);
        const details: string[] = [];
        if (
            weight &&
            matchingTargets.some((set) => set.weight?.value !== weight.value || set.weight?.unit !== weight.unit)
        ) {
            details.push(`${weight.value}${weight.unit}`);
        }
        if (matchingTargets.some((set) => set.prep !== prep)) {
            details.push(`${prep}s prep`);
        }
        if (pace !== undefined && matchingTargets.some((set) => set.pace !== pace)) {
            details.push(`${pace}s/rep`);
        }
        const qualifier = details.length ? ` (${details.join(', ')})` : '';
        return `  ${count}x ${target}${qualifier}`;
    });
}

export { WorkoutExerciseSummary };
