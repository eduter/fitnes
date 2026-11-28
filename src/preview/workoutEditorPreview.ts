import { workoutTemplateId } from '../domain/ids.ts';

/** The two workout editor layouts exposed by the preview build. */
type WorkoutEditorLayout = 'exercises' | 'summary';

const workoutEditorPreviewId = workoutTemplateId.assert('preview-workout-editor');

/** Resolve the preview only for existing workouts on an explicitly enabled build. */
function workoutEditorLayout(
    id: string | undefined,
    layout: string | string[] | undefined
): WorkoutEditorLayout | undefined {
    if (import.meta.env.VITE_PREVIEW_DATA !== 'true' || id === undefined) {
        return undefined;
    }
    if (layout === 'exercises' || layout === 'summary') {
        return layout;
    }
    return id === workoutEditorPreviewId ? 'exercises' : undefined;
}

export type { WorkoutEditorLayout };
export { workoutEditorLayout, workoutEditorPreviewId };
