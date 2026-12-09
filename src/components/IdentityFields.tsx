import type { JSX } from 'solid-js';
import { TextAreaField, TextField } from './fields.tsx';

/** Keep an item's name and description together in both create and edit forms. */
function IdentityFields(props: IdentityFieldsProps): JSX.Element {
    return (
        <>
            <TextField label="Name" value={props.name} required onChange={props.onNameChange} />
            <TextAreaField label="Description" value={props.description ?? ''} onChange={props.onDescriptionChange} />
        </>
    );
}

/** Identity text changes are independent of each domain's persistence policy. */
interface IdentityFieldsProps {
    name: string;
    description?: string;
    onNameChange: (name: string) => void;
    onDescriptionChange: (description: string) => void;
}

export { IdentityFields };
