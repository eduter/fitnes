import { type JSX, Show } from 'solid-js';
import { Button } from './Button/Button.tsx';
import './DialogActions.css';

/** Shared action copy, kept separate from screen-specific form logic. */
const dialogActionCopy = {
    end: 'End',
    save: 'Save',
    create: 'Create',
    add: 'Add',
    confirm: 'Yes',
    cancel: 'Cancel',
    decline: 'No',
};

/** Negative action on the left, positive action (or End) on the right. */
function DialogActions(props: DialogActionsProps): JSX.Element {
    return (
        <div class="nes-dialog-actions">
            <Show when={props.onCancel}>
                <Button disabled={props.disabled} onPress={() => props.onCancel?.()}>
                    {props.kind === 'confirm' ? dialogActionCopy.decline : dialogActionCopy.cancel}
                </Button>
            </Show>
            <Button
                classList={{ 'nes-dialog-actions__touch-end': props.kind === 'end' && !!props.pressOnClick }}
                disabled={props.disabled || props.confirmDisabled}
                onPress={props.onConfirm}
                pressOnClick={props.pressOnClick}
            >
                {dialogActionCopy[props.kind]}
            </Button>
        </div>
    );
}

/** End closes immediate edits; other kinds explicitly commit a draft or action. */
interface DialogActionsProps {
    kind: 'end' | 'save' | 'create' | 'add' | 'confirm';
    onConfirm: () => void;
    onCancel?: () => void;
    disabled?: boolean;
    confirmDisabled?: boolean;
    /** Complete the press before closing a route-backed window above other controls. */
    pressOnClick?: boolean;
}

export type { DialogActionsProps };
export { DialogActions, dialogActionCopy };
