/** @vitest-environment jsdom */
import * as sfx from '../../audio/sfx.ts';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@solidjs/testing-library';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { findOccurrence } from '../../domain/lookups.ts';
import { draftResultFromPrescription } from '../../domain/recordSession.ts';
import { rowTemplate } from '../../test/domainFixtures.ts';
import { GuidedSession } from './GuidedSession.tsx';

beforeEach(() => localStorage.clear());
afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
});

function setup(perSide = false, saves = true, reps = 8, unilateral = false, timed = false, autoAdvance = false) {
    const plan = rowTemplate();
    if (perSide) {
        plan.sets[0].prescription.measurement = { measurement: 'repetitions', countBasis: 'perSide', reps: 8 };
    }
    plan.sets[0].prescription.measurement = {
        measurement: 'repetitions',
        countBasis: perSide ? 'perSide' : 'total',
        reps,
    };
    if (timed) {
        plan.sets[0].prescription.measurement = {
            measurement: 'duration',
            countBasis: perSide ? 'perSide' : 'total',
            seconds: reps,
        };
    }
    if (unilateral) {
        plan.sets[0].prescription.executionMode = 'unilateral';
    }
    const entry = plan.sequence[0];
    const draft = draftResultFromPrescription(entry.id, plan.sets[0].prescription, 1);
    const onLog = vi.fn(async () => saves);
    render(() => (
        <GuidedSession
            sessionId="session"
            entry={entry}
            occurrence={findOccurrence(plan, entry.id)}
            draft={draft}
            index={0}
            count={2}
            autoAdvance={autoAdvance}
            unit="kg"
            onLog={onLog}
            onReview={() => {}}
            onComplete={() => {}}
            onDelete={() => {}}
        />
    ));
    return { onLog, draft };
}

it('keeps the step and editable performance when saving fails', async () => {
    const { onLog, draft } = setup(false, false);
    startSet();
    fireEvent.click(screen.getByRole('button', { name: 'Log', exact: true }));
    await screen.findByText('Could not save. Try Log again.');
    expect(onLog).toHaveBeenCalledWith(draft);
    expect(screen.getByRole('heading', { name: 'Bent-over row' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Log', exact: true }).hasAttribute('disabled')).toBe(false);
    expect(localStorage.getItem(`fitnes-guided:session:${draft.sequenceEntryId}`)).not.toBeNull();
});

it('guides sides independently before saving one result with both side values and its original load', async () => {
    const { onLog, draft } = setup(true);
    startSet();
    fireEvent.click(screen.getByRole('button', { name: 'Next side', exact: true }));
    expect(onLog).not.toHaveBeenCalled();
    startSet();
    fireEvent.click(screen.getByRole('button', { name: 'Log', exact: true }));
    await waitFor(() => expect(onLog).toHaveBeenCalledWith(draft));
    await waitFor(() => expect(localStorage.getItem(`fitnes-guided:session:${draft.sequenceEntryId}`)).toBeNull());
});

it('keeps large imported performance loggable beyond the keypad capacity', async () => {
    const { onLog, draft } = setup(false, true, 100000);
    startSet();
    fireEvent.click(screen.getByRole('button', { name: 'Log', exact: true }));
    await waitFor(() => expect(onLog).toHaveBeenCalledWith(draft));
});

it('preserves a right-side correction made before switching sides and refreshing', async () => {
    const { draft } = setup(true);
    fireEvent.click(screen.getByRole('button', { name: 'More', exact: true }));
    const menu = await screen.findByRole('dialog', { name: 'Workout actions' });
    fireEvent.animationEnd(menu);
    fireEvent.click(within(menu).getByRole('button', { name: 'Result', exact: true }));
    const editor = await screen.findByRole('dialog', { name: 'Edit result' });
    fireEvent.animationEnd(menu);
    fireEvent.animationEnd(editor);
    fireEvent.click(within(editor).getByRole('button', { name: 'Decrease Actual right' }));
    fireEvent.click(within(editor).getByRole('button', { name: 'End', exact: true }));
    fireEvent.animationEnd(editor);
    startSet();
    fireEvent.click(screen.getByRole('button', { name: 'Next side', exact: true }));
    cleanup();

    const { onLog } = setup(true);
    let now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    fireEvent.click(screen.getByRole('button', { name: 'Start', exact: true }));
    now += 8000;
    fireEvent.click(screen.getByRole('button', { name: 'Log', exact: true }));
    await confirmEarlyLog('Log Right: 7 of 8 reps?');
    await waitFor(() =>
        expect(onLog).toHaveBeenCalledWith({
            ...draft,
            measurement: { measurement: 'repetitions', countBasis: 'perSide', sides: { left: 8, right: 7 } },
        })
    );
});

it('guides unilateral total-counted sets left then right before advancing', async () => {
    const { onLog, draft } = setup(false, true, 8, true);
    expect(screen.getByText('Left')).toBeTruthy();
    startSet();
    fireEvent.click(screen.getByRole('button', { name: 'Next side', exact: true }));
    expect(onLog).not.toHaveBeenCalled();
    expect(screen.getByText('Right')).toBeTruthy();
    expect(screen.getByRole('timer').textContent).toBe('0/8');
    cleanup();

    const resumed = setup(false, true, 8, true);
    expect(screen.getByText('Right')).toBeTruthy();
    startSet();
    fireEvent.click(screen.getByRole('button', { name: 'Log', exact: true }));
    await waitFor(() => expect(resumed.onLog).toHaveBeenCalledWith(draft));
});

it('restarts the preparation and rep counter for the right side', async () => {
    const { onLog } = setup(false, true, 2, true);
    let now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    fireEvent.click(screen.getByRole('button', { name: 'Start', exact: true }));
    now += 11000;
    await screen.findByText('Set complete · Left');
    fireEvent.click(screen.getByRole('button', { name: 'Next side', exact: true }));
    expect(onLog).not.toHaveBeenCalled();
    expect(screen.getByRole('timer').textContent).toBe('0/2');
    fireEvent.click(screen.getByRole('button', { name: 'Start', exact: true }));
    expect(screen.getByText('Get into position · Right')).toBeTruthy();
    now += 8000;
    await screen.findByText('Reps completed · Right');
    expect(screen.getByRole('timer').textContent).toBe('1/2');
    fireEvent.click(screen.getByRole('button', { name: 'Log', exact: true }));
    await confirmEarlyLog('Log Right: 1 of 2 reps?');
    await waitFor(() =>
        expect(onLog).toHaveBeenCalledWith(
            expect.objectContaining({
                measurement: { measurement: 'repetitions', countBasis: 'total', reps: 1 },
            })
        )
    );
});

it('skips a unilateral set without requiring a second side', async () => {
    const { onLog } = setup(false, true, 8, true);
    fireEvent.click(screen.getByRole('button', { name: 'Skip', exact: true }));
    await waitFor(() =>
        expect(onLog).toHaveBeenCalledWith(
            expect.objectContaining({
                measurement: { measurement: 'repetitions', countBasis: 'total', reps: 0 },
            })
        )
    );
});

function startSet(): void {
    fireEvent.click(screen.getByRole('button', { name: 'Start', exact: true }));
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 400000000);
}

it('prevents logging or advancing a side before Start, including after Reset', () => {
    const { onLog } = setup(true);
    const next = screen.getByRole('button', { name: 'Next side', exact: true });
    expect(next.hasAttribute('disabled')).toBe(true);
    fireEvent.click(next);
    expect(screen.getByText('Left')).toBeTruthy();
    expect(onLog).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Start', exact: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Pause', exact: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Reset', exact: true }));
    expect(next.hasAttribute('disabled')).toBe(true);
});

it('confirms the exact early rep count and freezes it until Yes', async () => {
    const { onLog } = setup(false, true, 20);
    let now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    fireEvent.click(screen.getByRole('button', { name: 'Start', exact: true }));
    now += 35000;
    fireEvent.click(screen.getByRole('button', { name: 'Log', exact: true }));
    const dialog = await screen.findByRole('dialog', { name: 'Log 10 of 20 reps?' });
    fireEvent.animationEnd(dialog);
    expect(onLog).not.toHaveBeenCalled();
    now += 60000;
    expect(dialog.textContent).toContain('Log 10 of 20 reps?');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Yes', exact: true }));
    await waitFor(() =>
        expect(onLog).toHaveBeenCalledWith(
            expect.objectContaining({
                measurement: { measurement: 'repetitions', countBasis: 'total', reps: 10 },
            })
        )
    );
});

it('cancels an accidental Log and resumes counting without retaining the proposed count', async () => {
    const { onLog } = setup(false, true, 20);
    let now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    fireEvent.click(screen.getByRole('button', { name: 'Start', exact: true }));
    now += 35000;
    fireEvent.click(screen.getByRole('button', { name: 'Log', exact: true }));
    const dialog = await screen.findByRole('dialog', { name: 'Log 10 of 20 reps?' });
    fireEvent.animationEnd(dialog);
    now += 30000;
    fireEvent.click(within(dialog).getByRole('button', { name: 'No', exact: true }));
    fireEvent.animationEnd(dialog);
    expect(onLog).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Pause', exact: true })).toBeTruthy();
    now += 3000;
    fireEvent.click(screen.getByRole('button', { name: 'Log', exact: true }));
    await screen.findByRole('dialog', { name: 'Log 11 of 20 reps?' });
});

it('confirms zero during preparation and leaves an already-paused set paused on Escape', async () => {
    const { onLog } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Start', exact: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Pause', exact: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Log', exact: true }));
    const dialog = await screen.findByRole('dialog', { name: 'Log 0 of 8 reps?' });
    fireEvent.animationEnd(dialog);
    fireEvent.keyDown(dialog, { key: 'Escape' });
    fireEvent.animationEnd(dialog);
    expect(onLog).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Resume', exact: true })).toBeTruthy();
});

it('confirms elapsed work seconds without counting preparation', async () => {
    const { onLog } = setup(false, true, 60, false, true);
    let now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    fireEvent.click(screen.getByRole('button', { name: 'Start', exact: true }));
    now += 15500;
    fireEvent.click(screen.getByRole('button', { name: 'Log', exact: true }));
    const dialog = await screen.findByRole('dialog', { name: 'Log 10 of 60 seconds?' });
    fireEvent.animationEnd(dialog);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Yes', exact: true }));
    await waitFor(() =>
        expect(onLog).toHaveBeenCalledWith(
            expect.objectContaining({
                measurement: { measurement: 'duration', countBasis: 'total', seconds: 10 },
            })
        )
    );
});

it('confirms an early side transition before moving to Right', async () => {
    const { onLog } = setup(true);
    fireEvent.click(screen.getByRole('button', { name: 'Start', exact: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Next side', exact: true }));
    const dialog = await screen.findByRole('dialog', { name: 'Log Left: 0 of 8 reps and go to Right?' });
    fireEvent.animationEnd(dialog);
    expect(screen.queryByText('Right', { exact: true })).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Yes', exact: true }));
    expect(screen.getByText('Right', { exact: true })).toBeTruthy();
    expect(onLog).not.toHaveBeenCalled();
});

async function confirmEarlyLog(message: string): Promise<void> {
    const dialog = await screen.findByRole('dialog', { name: message });
    fireEvent.animationEnd(dialog);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Yes', exact: true }));
    fireEvent.animationEnd(dialog);
}

it.each([false, true])(
    'allows a short Left followed by a full Right, including after refresh (timed=%s)',
    async (timed) => {
        setup(true, true, 20, true, timed);
        let now = Date.now();
        vi.spyOn(Date, 'now').mockImplementation(() => now);
        fireEvent.click(screen.getByRole('button', { name: 'Start', exact: true }));
        now += timed ? 15000 : 35000;
        fireEvent.click(screen.getByRole('button', { name: 'Next side', exact: true }));
        await confirmEarlyLog(`Log Left: 10 of 20 ${timed ? 'seconds' : 'reps'} and go to Right?`);
        expect(screen.getByText('Right', { exact: true })).toBeTruthy();
        cleanup();

        const { onLog } = setup(true, true, 20, true, timed);
        expect(screen.getByText('Right', { exact: true })).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Start', exact: true }));
        now += timed ? 25000 : 65000;
        await screen.findByText('Set complete · Right');
        fireEvent.click(screen.getByRole('button', { name: 'Log', exact: true }));
        expect(screen.queryByRole('dialog')).toBeNull();
        await waitFor(() =>
            expect(onLog).toHaveBeenCalledWith(
                expect.objectContaining({
                    measurement: {
                        measurement: timed ? 'duration' : 'repetitions',
                        countBasis: 'perSide',
                        sides: { left: 10, right: 20 },
                    },
                })
            )
        );
    }
);

it.each([false, true])(
    'confirms only Right when both sides finish short, keeping their different results (timed=%s)',
    async (timed) => {
        const { onLog } = setup(true, true, 20, true, timed);
        let now = Date.now();
        vi.spyOn(Date, 'now').mockImplementation(() => now);
        const unit = timed ? 'seconds' : 'reps';
        fireEvent.click(screen.getByRole('button', { name: 'Start', exact: true }));
        now += timed ? 15000 : 35000;
        fireEvent.click(screen.getByRole('button', { name: 'Next side', exact: true }));
        await confirmEarlyLog(`Log Left: 10 of 20 ${unit} and go to Right?`);
        expect(onLog).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'Start', exact: true }));
        now += timed ? 10000 : 20000;
        fireEvent.click(screen.getByRole('button', { name: 'Log', exact: true }));
        const dialog = await screen.findByRole('dialog', { name: `Log Right: 5 of 20 ${unit}?` });
        fireEvent.animationEnd(dialog);
        expect(dialog.textContent).not.toContain('Left');
        expect(onLog).not.toHaveBeenCalled();
        fireEvent.click(within(dialog).getByRole('button', { name: 'Yes', exact: true }));
        await waitFor(() =>
            expect(onLog).toHaveBeenCalledWith(
                expect.objectContaining({
                    measurement: {
                        measurement: timed ? 'duration' : 'repetitions',
                        countBasis: 'perSide',
                        sides: { left: 10, right: 5 },
                    },
                })
            )
        );
    }
);

it.each([false, true])('keeps the result spinner hidden while auto-advance saves (timed: %s)', (timed) => {
    vi.useFakeTimers();
    try {
        const { onLog } = setup(false, true, 2, false, timed, true);
        onLog.mockReturnValueOnce(new Promise<boolean>(() => {}));
        fireEvent.click(screen.getByRole('button', { name: 'Start', exact: true }));
        vi.advanceTimersByTime(11000);

        expect(onLog).toHaveBeenCalledOnce();
        expect(screen.getByRole('button', { name: 'Saving', exact: true })).toBeTruthy();
        expect(screen.queryByRole('button', { name: /Increase Actual/ })).toBeNull();
    } finally {
        cleanup();
        vi.useRealTimers();
    }
});

it.each([false, true])('plays workout cues once without pause/resume replay (timed: %s)', (timed) => {
    vi.useFakeTimers();
    const sounds = vi.spyOn(sfx, 'playSfx').mockImplementation(() => undefined);
    const prepare = vi.spyOn(sfx, 'prepareSfx').mockImplementation(() => undefined);
    try {
        setup(false, true, 2, false, timed);
        fireEvent.click(screen.getByRole('button', { name: 'Start', exact: true }));
        expect(prepare).toHaveBeenCalledOnce();
        expect(sounds.mock.calls.map((call) => call[0])).toEqual(['prepare']);
        vi.advanceTimersByTime(1000);
        expect(sounds.mock.calls.map((call) => call[0])).toEqual(['prepare', 'prepare']);
        fireEvent.click(screen.getByRole('button', { name: 'Pause', exact: true }));
        vi.advanceTimersByTime(2000);
        const count = sounds.mock.calls.length;
        fireEvent.click(screen.getByRole('button', { name: 'Resume', exact: true }));
        expect(prepare).toHaveBeenCalledTimes(2);
        expect(sounds).toHaveBeenCalledTimes(count);
        vi.advanceTimersByTime(4000);
        expect(sounds.mock.calls.filter((call) => call[0] === 'start')).toHaveLength(1);
        vi.advanceTimersByTime(timed ? 1000 : 3000);
        expect(sounds.mock.calls.filter((call) => call[0] === 'tick')).toHaveLength(1);
        vi.advanceTimersByTime(timed ? 1000 : 3000);
        expect(sounds.mock.calls.filter((call) => call[0] === 'complete')).toHaveLength(1);
        vi.advanceTimersByTime(1000);
        expect(sounds.mock.calls.filter((call) => call[0] === 'complete')).toHaveLength(1);
    } finally {
        cleanup();
        vi.useRealTimers();
    }
});

it('does not replay cues after a delayed timer callback', () => {
    vi.useFakeTimers();
    const sounds = vi.spyOn(sfx, 'playSfx').mockImplementation(() => undefined);
    try {
        setup(false, true, 8);
        fireEvent.click(screen.getByRole('button', { name: 'Start', exact: true }));
        expect(sounds.mock.calls.map((call) => call[0])).toEqual(['prepare']);
        vi.setSystemTime(Date.now() + 10000);
        vi.advanceTimersByTime(50);
        expect(sounds.mock.calls.map((call) => call[0])).toEqual(['prepare']);
        vi.advanceTimersByTime(1000);
        expect(sounds.mock.calls.map((call) => call[0])).toEqual(['prepare', 'tick']);
    } finally {
        cleanup();
        vi.useRealTimers();
    }
});
