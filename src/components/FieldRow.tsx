import type { JSX } from 'solid-js';
import { controlClasses } from './Controls/controlClasses.ts';
import './FieldRow.css';

/** Related fields share equal columns without wrapping legends or growing beyond the editor. */
function FieldRow(props: FieldRowProps): JSX.Element {
    return <div class={controlClasses('nes-field-row', props)}>{props.children}</div>;
}

/** A row of related framed fields. */
interface FieldRowProps {
    children: JSX.Element;
    class?: string;
    classList?: Record<string, boolean>;
}

export { FieldRow };
