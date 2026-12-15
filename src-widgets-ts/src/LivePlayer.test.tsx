import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import EusecLive from './EusecLive';
import { LivePlayer, type LivePlayerProps } from './LivePlayer';
import { CHANNEL, type FakeSocket, cameraObjects, fakeSocket, stateOf } from './test/fakeSocket';
import { settle } from './test/settle';

const ALIVE = 'system.adapter.eusec.0.alive';
const mounted: Array<() => void> = [];

async function mount(element: React.ReactElement): Promise<HTMLElement> {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await settle(() => root.render(element));
    mounted.push(() => act(() => root.unmount()));
    return container;
}

afterEach(() => {
    mounted.splice(0).forEach(unmount => unmount());
    document.body.innerHTML = '';
});

function player(socket: FakeSocket, overrides: Partial<LivePlayerProps> = {}): React.ReactElement {
    return (
        <LivePlayer
            socket={socket}
            channelId={CHANNEL}
            active
            audio={false}
            mode="mse"
            startTimeoutS={30}
            loadingView="picture"
            ptz="hover"
            ptzRepeatMs={500}
            hiddenPresets={[]}
            {...overrides}
        />
    );
}

function camera302(): FakeSocket {
    return fakeSocket({
        objects: cameraObjects(['start_stream', 'stop_stream', 'picture_url']),
        states: { [ALIVE]: stateOf(true) },
        native: { hostname: '', go2rtc_api_port: 1984 },
    });
}

describe('LivePlayer', () => {
    it('asks for a camera when none is selected', async () => {
        const container = await mount(player(fakeSocket(), { channelId: '' }));
        expect(container.textContent).toContain('vis_2_widgets_eusec_noDevice');
    });

    it('says so when the channel is no eusec camera', async () => {
        const container = await mount(player(fakeSocket({ objects: cameraObjects(['picture_url']) })));
        expect(container.textContent).toContain('vis_2_widgets_eusec_notFound');
    });

    it('eusec 3.0.2: writes start_stream and sets the iframe once the livestream runs', async () => {
        const socket = camera302();
        const container = await mount(player(socket));
        expect(socket.writes).toEqual([{ id: `${CHANNEL}.start_stream`, val: true, ack: false }]);
        expect(container.querySelector('iframe')).toBeNull();
        await settle(() =>
            socket.emit(`${CHANNEL}.livestream`, 'http://192.168.178.106:1984/stream.html?src=T8410P00'),
        );
        expect(container.querySelector('iframe')?.getAttribute('src')).toContain('stream.html?src=T8410P00&mode=mse');
        // go2rtc's page may run scripts in its own origin, but neither navigate the vis page nor open popups.
        expect(container.querySelector('iframe')?.getAttribute('sandbox')).toBe('allow-scripts allow-same-origin');
        // Nothing in the player takes keys (controls=false); a Tab inside the cross-origin frame would
        // leave the page or the dialog.
        expect(container.querySelector('iframe')?.getAttribute('tabindex')).toBe('-1');
    });

    it('fits the waiting picture like the player fits the video, uncropped', async () => {
        const socket = camera302();
        socket.emit(`${CHANNEL}.picture_url`, '/files/eusec.0/T8010P00/last_event/T8410P00.jpg', true, 7);
        const container = await mount(player(socket));
        const picture = container.querySelector('img');
        expect(picture?.getAttribute('src')).toContain('/last_event/T8410P00.jpg');
        // go2rtc's player sizes the video to the frame, and a video keeps its aspect ratio inside it
        // (contain). "cover" would show another part of the picture than the video that follows it.
        expect(picture?.style.objectFit).toBe('contain');
    });

    it('shows a loading animation instead of the picture while the stream starts, when set', async () => {
        const socket = camera302();
        socket.emit(`${CHANNEL}.picture_url`, '/files/eusec.0/T8010P00/last_event/T8410P00.jpg', true, 7);
        const container = await mount(player(socket, { loadingView: 'spinner' }));
        expect(container.querySelector('[data-testid="loading"]')).not.toBeNull();
        expect(container.querySelector('img')).toBeNull();
    });

    it('stops the loading animation when the system asks for less motion', async () => {
        const query = vi.fn((media: string) => ({ matches: media === '(prefers-reduced-motion: reduce)' }));
        vi.stubGlobal('matchMedia', query);
        try {
            const still = await mount(player(camera302(), { loadingView: 'spinner' }));
            expect(query).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)');
            expect(still.querySelector('[data-testid="loading"] svg')).not.toBeNull();
            expect(still.querySelector('animateTransform')).toBeNull();
        } finally {
            vi.unstubAllGlobals();
        }
        // No matchMedia (jsdom, old WebViews): the arc turns.
        const turning = await mount(player(camera302(), { loadingView: 'spinner' }));
        expect(turning.querySelector('animateTransform')).not.toBeNull();
    });

    it('shows no loading animation while no stream starts', async () => {
        const socket = camera302();
        socket.emit(`${CHANNEL}.picture_url`, '/files/eusec.0/T8010P00/last_event/T8410P00.jpg', true, 7);
        // The editor never starts a stream, so nothing is loading.
        const container = await mount(player(socket, { loadingView: 'spinner', active: false }));
        expect(container.querySelector('[data-testid="loading"]')).toBeNull();
        expect(container.querySelector('img')).toBeNull();
    });

    it('shows no waiting picture when the camera has none yet', async () => {
        const socket = camera302();
        socket.emit(`${CHANNEL}.picture_url`, '', true, 7);
        const container = await mount(player(socket));
        expect(container.querySelector('img')).toBeNull();
    });

    it('never starts a stream in the editor', async () => {
        const socket = camera302();
        await mount(player(socket, { active: false }));
        expect(socket.writes).toEqual([]);
    });

    it('stops its own stream on unmount', async () => {
        const socket = camera302();
        await mount(player(socket));
        mounted.splice(0).forEach(unmount => unmount());
        expect(socket.writes.map(write => write.id)).toEqual([`${CHANNEL}.start_stream`, `${CHANNEL}.stop_stream`]);
    });

    it('neither starts nor stops a stream another display runs, also when the socket answers late', async () => {
        // socket-client reports the current value of a subscription only after another round trip,
        // when the widget has long decided whether to write start_stream.
        const url = 'http://192.168.178.106:1984/stream.html?src=T8410P00';
        const socket = fakeSocket({
            objects: cameraObjects(['start_stream', 'stop_stream', 'livestream']),
            states: { [ALIVE]: stateOf(true), [`${CHANNEL}.livestream`]: stateOf(url) },
            native: { hostname: '', go2rtc_api_port: 1984 },
            slowSubscribe: true,
        });
        const container = await mount(player(socket));
        expect(container.querySelector('iframe')?.getAttribute('src')).toContain('stream.html?src=T8410P00');
        await settle(() => socket.answerSubscriptions());
        mounted.splice(0).forEach(unmount => unmount());
        expect(socket.writes).toEqual([]);
    });

    it('does not start while eusec is not running, also when the socket answers late', async () => {
        const socket = fakeSocket({
            objects: cameraObjects(['start_stream']),
            states: { [ALIVE]: stateOf(false) },
            slowSubscribe: true,
        });
        const container = await mount(player(socket));
        expect(socket.writes).toEqual([]);
        expect(container.textContent).toContain('vis_2_widgets_eusec_notRunning');
    });

    it('starts the new camera when the device changes from one that was streaming', async () => {
        const other = CHANNEL.replace(/T8410P00$/, 'T8410P01');
        const objects = cameraObjects(['start_stream', 'stop_stream']);
        const socket = fakeSocket({
            objects: {
                ...objects,
                ...Object.fromEntries(Object.entries(objects).map(([id, obj]) => [id.replace(CHANNEL, other), obj])),
            },
            states: {
                [ALIVE]: stateOf(true),
                [`${CHANNEL}.livestream`]: stateOf('http://192.168.178.106:1984/stream.html?src=T8410P00'),
            },
            slowSubscribe: true,
        });
        const container = document.createElement('div');
        document.body.appendChild(container);
        const root = createRoot(container);
        mounted.push(() => act(() => root.unmount()));
        await settle(() => root.render(player(socket)));
        await settle(() => socket.answerSubscriptions());
        await settle(() => root.render(player(socket, { channelId: other })));
        await settle(() => socket.answerSubscriptions());
        expect(socket.writes.map(write => write.id)).toEqual([`${other}.start_stream`]);
        expect(container.textContent).not.toContain('vis_2_widgets_eusec_ended');
    });

    it('starts no stream before the observer reports the widget on screen', async () => {
        let report: (visible: boolean) => void = () => undefined;
        vi.stubGlobal(
            'IntersectionObserver',
            class {
                constructor(callback: (entries: Array<{ isIntersecting: boolean }>) => void) {
                    report = visible => callback([{ isIntersecting: visible }]);
                }
                observe(): void {}
                disconnect(): void {}
            },
        );
        try {
            const socket = camera302();
            await mount(player(socket));
            expect(socket.writes).toEqual([]);
            await settle(() => report(true));
            expect(socket.writes.map(write => write.id)).toEqual([`${CHANNEL}.start_stream`]);
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('does not start while eusec is not running', async () => {
        const socket = fakeSocket({ objects: cameraObjects(['start_stream']), states: { [ALIVE]: stateOf(false) } });
        const container = await mount(player(socket));
        expect(socket.writes).toEqual([]);
        expect(container.textContent).toContain('vis_2_widgets_eusec_notRunning');
    });

    it('shows the pan and tilt controls only for a camera that has them', async () => {
        const plain = await mount(player(camera302(), { ptz: 'always' }));
        expect(plain.querySelector('[aria-label="vis_2_widgets_eusec_panLeft"]')).toBeNull();
        const ptz = fakeSocket({
            objects: cameraObjects(['start_stream', 'pan_left', 'pan_right', 'tilt_up', 'tilt_down']),
            states: { [ALIVE]: stateOf(true) },
        });
        const withPtz = await mount(player(ptz, { ptz: 'always' }));
        expect(withPtz.querySelector('[aria-label="vis_2_widgets_eusec_panLeft"]')).not.toBeNull();
    });

    // eusec offers all four slots of the camera, also empty ones; nobody reports which hold a
    // position, so the widget shows what the attributes leave switched on (reported in the forum).
    it('shows only the preset buttons that are not switched off', async () => {
        const presets = (hiddenPresets: number[]): Promise<HTMLElement> =>
            mount(
                player(
                    fakeSocket({
                        objects: cameraObjects(['start_stream', 'pan_left', 'preset_position'], {
                            0: 'Preset 1',
                            1: 'Preset 2',
                            2: 'Preset 3',
                            3: 'Preset 4',
                        }),
                        states: { [ALIVE]: stateOf(true) },
                    }),
                    { ptz: 'always', hiddenPresets },
                ),
            );
        const labels = (container: HTMLElement): string[] =>
            [...container.querySelectorAll('[aria-label^="Preset"]')].map(
                button => button.getAttribute('aria-label') ?? '',
            );
        expect(labels(await presets([]))).toEqual(['Preset 1', 'Preset 2', 'Preset 3', 'Preset 4']);
        expect(labels(await presets([1, 2, 3]))).toEqual(['Preset 1']);
        // A slot eusec does not define changes nothing; all four off leaves no preset row.
        expect(labels(await presets([7]))).toHaveLength(4);
        expect(labels(await presets([0, 1, 2, 3]))).toEqual([]);
    });
});

describe('EusecLive', () => {
    it('declares its template ID and the device attribute', () => {
        const info = EusecLive.getWidgetInfo();
        expect(info.id).toBe('tplVis2EusecLive');
        expect(info.visSet).toBe('vis-2-widgets-eusec');
        expect(info.visAttrs[0].fields.map(field => field.name)).toEqual([
            'device',
            'audio',
            'startTimeout',
            'loadingView',
            'ptz',
            'ptzRepeat',
            'preset1',
            'preset2',
            'preset3',
            'preset4',
            'mode',
        ]);
    });

    it('renders the player with the selected camera', () => {
        const widget = new EusecLive({
            context: { socket: fakeSocket() },
            editMode: true,
        } as unknown as ConstructorParameters<typeof EusecLive>[0]);
        widget.state = { ...widget.state, rxData: { device: '' } } as unknown as typeof widget.state;
        const html = renderToStaticMarkup(widget.renderWidgetBody({} as Parameters<EusecLive['renderWidgetBody']>[0]));
        expect(html).toContain('vis_2_widgets_eusec_noDevice');
    });
});
