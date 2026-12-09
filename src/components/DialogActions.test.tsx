/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library';
import { afterEach, expect, it, vi } from 'vitest';
import { DialogActions } from './DialogActions.tsx';

afterEach(cleanup);

it('waits for a completed pointer click before committing or dismissing a dialog', () => {
    const confirm = vi.fn();
    const cancel = vi.fn();
    render(() => <DialogActions kind="create" onConfirm={confirm} onCancel={cancel} />);
    for (const [name, action] of [
        ['Create', confirm],
        ['Cancel', cancel],
    ] as const) {
        const button = screen.getByRole('button', { name });
        const label = button.querySelector('.nes-button__label');
        if (!label) {
            throw new Error('Footer action has no label');
        }
        const down = new MouseEvent('pointerdown', { bubbles: true, button: 0 });
        Object.defineProperty(down, 'isPrimary', { value: true });
        fireEvent(label, down);
        expect(action).not.toHaveBeenCalled();
        fireEvent.click(label, { detail: 1 });
        expect(action).toHaveBeenCalledTimes(1);
        fireEvent.click(button, { detail: 0 });
        expect(action).toHaveBeenCalledTimes(2);
    }
});
