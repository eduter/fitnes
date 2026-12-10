import { type JSX, Show, splitProps } from 'solid-js';
import { Popover, type PopoverProps } from './Popover/Popover.tsx';
import { DialogTitle } from './Typography.tsx';
import './EditorDialog.css';

/** A content-fitting editor with a shared heading and footer outside the scrolling fields. */
function EditorDialog(props: EditorDialogProps): JSX.Element {
    const [local, popover] = splitProps(props, [
        'title',
        'headerActions',
        'footer',
        'children',
        'fullscreen',
        'busy',
        'mount',
    ]);
    return (
        <Popover
            {...popover}
            label={local.title}
            fullscreen={local.fullscreen}
            fitContent={!local.fullscreen}
            height={local.fullscreen ? 128 : undefined}
            framesPerStep={1}
            mount={local.mount ?? document.getElementById('root') ?? undefined}
        >
            <div class="nes-editor" classList={{ 'nes-editor--fullscreen': local.fullscreen }}>
                <EditorHeader title={local.title} actions={local.headerActions} />
                <div class="nes-editor__body" inert={local.busy}>
                    {local.children}
                </div>
                <Show when={local.footer}>
                    <div class="nes-editor__footer">{local.footer}</div>
                </Show>
            </div>
        </Popover>
    );
}

/** Editor sizing and composition are shared; persistence and dismissal stay with the owning flow. */
interface EditorDialogProps
    extends Pick<PopoverProps, 'open' | 'onOpenChange' | 'closeOnBack' | 'returnFocus' | 'mount'> {
    title: string;
    headerActions?: JSX.Element;
    footer?: JSX.Element;
    fullscreen?: boolean;
    /** Freeze fields while their composite is being committed. */
    busy?: boolean;
    children: JSX.Element;
}

/** The main editor title and optional secondary actions share one typographic treatment. */
function EditorHeader(props: EditorHeaderProps): JSX.Element {
    return (
        <header class="nes-editor__header">
            <DialogTitle>{props.title}</DialogTitle>
            {props.actions}
        </header>
    );
}

/** A passive title with optional actions aligned at its right. */
interface EditorHeaderProps {
    title: string;
    actions?: JSX.Element;
}

export { EditorDialog, EditorHeader };
