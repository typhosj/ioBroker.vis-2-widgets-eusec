import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SnapshotTile, type SnapshotTileProps } from './EusecSnapshot';
import { CHANNEL, cameraObjects, fakeSocket, stateOf } from './test/fakeSocket';
import { settle } from './test/settle';

const PICTURE = `${CHANNEL}.picture_url`;
const mounted: Array<() => void> = [];

async function mount(props: Partial<SnapshotTileProps>, socket = fakeSocket()): Promise<HTMLElement> {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await settle(() =>
        root.render(
            <SnapshotTile
                socket={socket}
                channelId={CHANNEL}
                tapOpensLive
                title="Haustür"
                sizePercent={100}
                editMode={false}
                language="en"
                player={{
                    audio: false,
                    mode: 'mse',
                    startTimeoutS: 30,
                    loadingView: 'picture',
                    ptz: 'never',
                    ptzRepeatMs: 500,
                    hiddenPresets: [],
                }}
                {...props}
            />,
        ),
    );
    mounted.push(() => act(() => root.unmount()));
    return container;
}

afterEach(() => {
    mounted.splice(0).forEach(unmount => unmount());
    document.body.innerHTML = '';
});

describe('SnapshotTile', () => {
    it('shows the picture with a version, so a new event loads a new file', async () => {
        const socket = fakeSocket({
            states: { [PICTURE]: stateOf('/files/eusec.0/T8010P00/last_event/T8410P00.jpg', true, 1234) },
        });
        const container = await mount({}, socket);
        expect(container.querySelector('img')?.getAttribute('src')).toBe(
            '/eusec.0/T8010P00/last_event/T8410P00.jpg?t=1234',
        );
    });

    it('loads the next event picture and its age although eusec writes the same file name', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(100_000);
        try {
            const url = '/files/eusec.0/T8010P00/last_event/T8410P00.jpg';
            const socket = fakeSocket({ states: { [PICTURE]: stateOf(url, true, 1_000) } });
            const container = await mount({}, socket);
            await settle(() => socket.emit(PICTURE, url, true, 95_000));
            expect(container.querySelector('img')?.getAttribute('src')).toBe(
                '/eusec.0/T8010P00/last_event/T8410P00.jpg?t=95000',
            );
            expect(container.textContent).toContain('5 seconds ago');
        } finally {
            vi.useRealTimers();
        }
    });

    it('shows a picture that eusec wrote while the page was offline once it is back', async () => {
        const url = '/files/eusec.0/T8010P00/last_event/T8410P00.jpg';
        const socket = fakeSocket({ states: { [PICTURE]: stateOf(url, true, 1_000) } });
        const container = await mount({}, socket);
        await settle(() => socket.disconnect());
        await settle(() => socket.emit(PICTURE, url, true, 2_000));
        expect(container.querySelector('img')?.getAttribute('src')).toBe(
            '/eusec.0/T8010P00/last_event/T8410P00.jpg?t=1000',
        );
        await settle(() => socket.reconnect());
        expect(container.querySelector('img')?.getAttribute('src')).toBe(
            '/eusec.0/T8010P00/last_event/T8410P00.jpg?t=2000',
        );
    });

    it('says "no picture" for an undecodable picture', async () => {
        const socket = fakeSocket({
            states: { [PICTURE]: stateOf('/files/eusec.0/T8010P00/last_event/T8410P00.unknown') },
        });
        const container = await mount({}, socket);
        expect(container.querySelector('img')).toBeNull();
        expect(container.textContent).toContain('vis_2_widgets_eusec_noPicture');
    });

    it('opens the livestream on tap', async () => {
        const socket = fakeSocket({
            objects: cameraObjects(['start_stream']),
            states: { 'system.adapter.eusec.0.alive': stateOf(true) },
            native: { livestreamOnDemand: true },
        });
        const container = await mount({}, socket);
        await settle(() => (container.querySelector('[role="button"]') as HTMLElement).click());
        expect(document.body.querySelector('[role="dialog"]')).not.toBeNull();
    });

    it('moves the focus into the dialog and back to the tile when it closes', async () => {
        const socket = fakeSocket({
            objects: cameraObjects(['start_stream']),
            states: { 'system.adapter.eusec.0.alive': stateOf(true) },
            native: { livestreamOnDemand: true },
        });
        const container = await mount({}, socket);
        const tile = container.querySelector('[role="button"]') as HTMLElement;
        tile.focus();
        await settle(() => tile.click());
        expect(document.activeElement?.getAttribute('role')).toBe('dialog');
        await settle(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
        expect(document.body.querySelector('[role="dialog"]')).toBeNull();
        expect(document.activeElement).toBe(tile);
    });

    it('opens on Enter and Space and consumes the key, so it does not click the close button', async () => {
        // Opening moves the focus into the dialog within the same key event. Without
        // preventDefault() the browser's keypress (Enter) or keyup (Space) then acts on whatever got
        // the focus there (it used to be the close button, which closed the dialog at once), and
        // Space scrolls the page; jsdom does not activate buttons, so the test checks the key event
        // itself.
        const socket = fakeSocket({
            objects: cameraObjects(['start_stream']),
            states: { 'system.adapter.eusec.0.alive': stateOf(true) },
            native: { livestreamOnDemand: true },
        });
        const container = await mount({}, socket);
        const tile = container.querySelector('[role="button"]') as HTMLElement;
        for (const key of ['Enter', ' ']) {
            const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
            await settle(() => tile.dispatchEvent(event));
            expect(event.defaultPrevented).toBe(true);
            expect(document.body.querySelector('[role="dialog"]')).not.toBeNull();
            await settle(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
        }
        const other = new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true });
        await settle(() => tile.dispatchEvent(other));
        expect(other.defaultPrevented).toBe(false);
        expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    });

    it('does not open when tapping is switched off or in the editor', async () => {
        const off = await mount({ tapOpensLive: false });
        expect(off.querySelector('[role="button"]')).toBeNull();
        const editor = await mount({ editMode: true });
        expect(editor.querySelector('[role="button"]')).toBeNull();
    });
});
