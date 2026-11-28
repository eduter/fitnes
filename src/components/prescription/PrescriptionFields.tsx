import { Show, type JSX } from 'solid-js';
import { useAppData } from '../../app/AppData.tsx';
import { exerciseCopy, setSidesCopy } from '../../copy/exercise.ts';
import { latestBodyweightAtOrBefore } from '../../domain/bodyweight.ts';
import { convertWeight, formatMass, massValue } from '../../domain/convertWeight.ts';
import {
    countBasisFor,
    type ExecutionMode,
    type ExerciseDefinition,
    type MeasurementType,
} from '../../domain/exercise.ts';
import type { MeasurementValue, SetPrescription } from '../../domain/prescription.ts';
import { totalLoad } from '../../domain/session.ts';
import { NumberField, SelectField } from '../fields.tsx';
import './PrescriptionFields.css';

/** Edit target quantities; movement and load behavior belong to the exercise. */
function PrescriptionFields(props: PrescriptionFieldsProps): JSX.Element {
    const app = useAppData();
    const chooseSides = () => props.exercise.executionModes.length > 1;
    const hasAddedLoad = () =>
        props.exercise.load.kind === 'external' || props.exercise.load.kind === 'bodyweightExternal';
    const repetitions = () => props.value.measurement.measurement === 'repetitions';
    const perSide = () => !chooseSides() && props.value.executionMode === 'unilateral';

    /** Estimate total movement load using Epley, including bodyweight for weighted bodyweight exercises. */
    function estimate(): string {
        const { load, measurement } = props.value;
        if (measurement.measurement !== 'repetitions') {
            return '—';
        }
        if (load.kind !== 'external' && load.kind !== 'bodyweightExternal') {
            return '—';
        }

        const bodyweight =
            load.kind === 'bodyweightExternal'
                ? latestBodyweightAtOrBefore(app.bodyweightMeasurements(), Date.now())
                : undefined;
        const total = totalLoad(load, bodyweight && convertWeight(bodyweight, load.weight.unit));
        if (!total || total.value <= 0) {
            return '—';
        }
        const value = measurement.reps === 1 ? total.value : total.value * (1 + measurement.reps / 30);
        return formatMass({ ...total, value }, app.massUnit());
    }

    function setMeasurement(measurement: MeasurementType, amount?: number): void {
        const countBasis = countBasisFor(props.value.executionMode);
        const previous = props.value.measurement;
        const value: MeasurementValue =
            measurement === 'repetitions'
                ? {
                      measurement,
                      countBasis,
                      reps: amount ?? (previous.measurement === measurement ? previous.reps : 8),
                  }
                : {
                      measurement,
                      countBasis,
                      seconds: amount ?? (previous.measurement === measurement ? previous.seconds : 30),
                  };
        props.onChange({ ...props.value, executionMode: props.value.executionMode, measurement: value });
    }

    return (
        <div class="stack">
            <Show when={chooseSides()}>
                <div class="set-sides">
                    <SelectField
                        label={exerciseCopy.sides}
                        value={props.value.executionMode}
                        options={props.exercise.executionModes.map((mode) => ({
                            value: mode,
                            label: setSidesCopy[mode],
                        }))}
                        onChange={(mode) =>
                            props.onChange({
                                ...props.value,
                                executionMode: mode as ExecutionMode,
                                measurement: {
                                    ...props.value.measurement,
                                    countBasis: countBasisFor(mode as ExecutionMode),
                                },
                            })
                        }
                    />
                </div>
            </Show>
            <Show when={props.exercise.measurements.length > 1}>
                <SelectField
                    label={exerciseCopy.unit}
                    value={props.value.measurement.measurement}
                    options={props.exercise.measurements.map((measurement) => ({
                        value: measurement,
                        label: exerciseCopy.units[measurement],
                    }))}
                    onChange={(value) => setMeasurement(value as MeasurementType)}
                />
            </Show>
            <div class="set-fields-row" classList={{ 'set-fields-row--with-load': hasAddedLoad() }}>
                <Show
                    when={repetitions()}
                    fallback={
                        <NumberField
                            label={perSide() ? 'Secs/side' : exerciseCopy.units.duration}
                            trimLeadingZeroes
                            min={0.1}
                            value={
                                props.value.measurement.measurement === 'duration'
                                    ? props.value.measurement.seconds
                                    : 30
                            }
                            onChange={(seconds) => setMeasurement('duration', seconds)}
                        />
                    }
                >
                    <NumberField
                        label={perSide() ? 'Reps/side' : exerciseCopy.units.repetitions}
                        trimLeadingZeroes
                        min={1}
                        step={1}
                        value={props.value.measurement.measurement === 'repetitions' ? props.value.measurement.reps : 8}
                        onChange={(reps) => setMeasurement('repetitions', reps)}
                    />
                </Show>
                <Show when={hasAddedLoad()}>
                    <NumberField
                        label={`Add. load (${app.massUnit()})`}
                        trimLeadingZeroes
                        min={-999.99}
                        value={
                            props.value.load.kind === 'external' || props.value.load.kind === 'bodyweightExternal'
                                ? massValue(props.value.load.weight, app.massUnit())
                                : 0
                        }
                        onChange={(value) => {
                            const kind = props.exercise.load.kind;
                            if (kind !== 'external' && kind !== 'bodyweightExternal') {
                                return;
                            }
                            props.onChange({ ...props.value, load: { kind, weight: { value, unit: app.massUnit() } } });
                        }}
                    />
                </Show>
            </div>
            <Show when={repetitions() && hasAddedLoad()}>
                <output class="set-estimate" aria-live="polite">
                    <span>Est. 1RM equivalent</span>
                    <span>{estimate()}</span>
                </output>
            </Show>
        </div>
    );
}
interface PrescriptionFieldsProps {
    exercise: ExerciseDefinition;
    value: SetPrescription;
    onChange: (value: SetPrescription) => void;
}

export { PrescriptionFields };
