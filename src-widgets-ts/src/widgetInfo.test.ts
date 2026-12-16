import { afterEach, describe, expect, it, vi } from 'vitest';

import EusecEventPopup from './EusecEventPopup';
import EusecLive from './EusecLive';
import EusecSnapshot from './EusecSnapshot';
import translations from './translations';
import { DEFAULT_DIALOG_LOOK, deviceField, dialogFields, dialogLook, playerFields, playerProps } from './widgetInfo';

describe('palette preview', () => {
    // vis-2 draws visPrev in the palette: an image URL as <img>, anything else as HTML. An empty
    // string drew nothing, and the editor showed the three widgets without an icon.
    it.each([EusecLive, EusecEventPopup, EusecSnapshot])('%o brings an icon of its own', widget => {
        const prev = widget.getWidgetInfo().visPrev;
        expect(prev).toMatch(/^<svg [^>]*viewBox="0 0 24 24"[^>]*>.*<path d="M[^"]+"/);
    });

    it('gives each widget a different icon', () => {
        const prevs = [EusecLive, EusecEventPopup, EusecSnapshot].map(widget => widget.getWidgetInfo().visPrev);
        expect(new Set(prevs).size).toBe(3);
    });

    // vis-2 shows visHelp translated in the tooltip of the palette; a key without a text shows the key.
    it.each([EusecLive, EusecEventPopup, EusecSnapshot])('%o has a translated help text', widget => {
        const help = widget.getWidgetInfo().visHelp;
        expect(help).toMatch(/_help$/);
        expect((translations as Record<string, Record<string, string>>).en[help!]).toBeTruthy();
    });

    // Without visDefaultStyle a dropped widget gets the size vis-2 picks, not the 16:9 of a camera.
    it('drops the camera widgets in 16:9 and the popup marker small', () => {
        expect(EusecLive.getWidgetInfo().visDefaultStyle).toEqual({ width: 320, height: 180 });
        expect(EusecSnapshot.getWidgetInfo().visDefaultStyle).toEqual({ width: 320, height: 180 });
        expect(EusecEventPopup.getWidgetInfo().visDefaultStyle).toEqual({ width: 200, height: 50 });
    });
});

describe('deviceField', () => {
    // eusec creates <station>.cameras as a channel and the camera below it as a device
    // (onDeviceAdded in eusec main.ts); vis-2 hands filter.type to the object browser as the
    // only types it lists. A channel filter offered the folder, never a camera (reported in the forum).
    it('lists the camera objects of eusec in the object browser, not the cameras folder', () => {
        expect(deviceField.filter).toEqual({ type: 'device' });
    });
});

describe('dialogLook', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('takes the attributes of the dialog group', () => {
        expect(
            dialogLook({
                dialogOverlay: 'rgba(0,0,0,0.72)',
                dialogBackground: '#243949',
                dialogHeader: '#243949',
                dialogTitleColor: '#eef6fb',
                dialogFont: 'RobotoCondensed-Regular',
                dialogTitleSize: '20',
                dialogCloseColor: '#9bdcf3',
            }),
        ).toEqual({
            overlayColor: 'rgba(0,0,0,0.72)',
            background: '#243949',
            headerBackground: '#243949',
            titleColor: '#eef6fb',
            font: 'RobotoCondensed-Regular',
            titleSizePx: 20,
            closeColor: '#9bdcf3',
        });
    });

    it('keeps the old look for a widget saved before the attributes existed', () => {
        expect(dialogLook({})).toEqual(DEFAULT_DIALOG_LOOK);
        expect(DEFAULT_DIALOG_LOOK).toEqual({
            overlayColor: 'rgba(0, 0, 0, 0.6)',
            background: '#000',
            headerBackground: '#111',
            titleColor: '#fff',
            font: 'sans-serif',
            titleSizePx: 16,
            closeColor: '#fff',
        });
    });

    it('falls back per attribute for values the browser rejects and clamps the title size', () => {
        vi.stubGlobal('CSS', { supports: (_property: string, value: string) => value !== 'kaputt' });
        const look = dialogLook({ dialogBackground: 'kaputt', dialogFont: 'kaputt', dialogTitleSize: 500 });
        expect(look.background).toBe('#000');
        expect(look.font).toBe('sans-serif');
        expect(look.titleSizePx).toBe(48);
        expect(dialogLook({ dialogTitleSize: 2 }).titleSizePx).toBe(10);
        expect(dialogLook({ dialogTitleSize: 'x' }).titleSizePx).toBe(16);
    });

    it('offers every look attribute in the editor, with the old look as default', () => {
        const byName = Object.fromEntries(dialogFields.map(field => [field.name, field]));
        expect(byName.dialogBackground).toMatchObject({ type: 'color', default: '#000' });
        expect(byName.dialogFont).toMatchObject({ type: 'fontname' });
        expect(byName.dialogTitleSize).toMatchObject({ type: 'number', min: 10, max: 48, default: 16 });
        expect(Object.keys(byName)).toEqual([
            'title',
            'size',
            'dialogOverlay',
            'dialogBackground',
            'dialogHeader',
            'dialogTitleColor',
            'dialogCloseColor',
            'dialogFont',
            'dialogTitleSize',
        ]);
    });
});

describe('playerProps', () => {
    it('shows the loading animation only when chosen, the event picture for anything else', () => {
        expect(playerProps({ loadingView: 'spinner' }).loadingView).toBe('spinner');
        expect(playerProps({ loadingView: 'picture' }).loadingView).toBe('picture');
        // Saved before the attribute existed, or a stray value.
        expect(playerProps({}).loadingView).toBe('picture');
        expect(playerProps({ loadingView: 'Spinner' }).loadingView).toBe('picture');
        expect(playerProps({ loadingView: true }).loadingView).toBe('picture');
    });

    it('switches off only the preset buttons whose checkbox is off', () => {
        expect(playerProps({ preset2: false, preset3: 'false', preset4: true }).hiddenPresets).toEqual([1, 2]);
        // Saved before the attributes existed, or a stray value: every button stays.
        expect(playerProps({}).hiddenPresets).toEqual([]);
        expect(playerProps({ preset1: 0, preset2: '', preset3: null, preset4: 'off' }).hiddenPresets).toEqual([]);
        expect(playerProps({ preset1: false, preset2: false, preset3: false, preset4: false }).hiddenPresets).toEqual([
            0, 1, 2, 3,
        ]);
    });

    it('offers a checkbox per preset slot, on by default and hidden without pan and tilt controls', () => {
        const presets = playerFields.filter(field => field.name?.startsWith('preset'));
        expect(presets.map(field => field.name)).toEqual(['preset1', 'preset2', 'preset3', 'preset4']);
        for (const field of presets) {
            expect(field).toMatchObject({ type: 'checkbox', default: true });
            const hidden = (field as { hidden: (data: Record<string, unknown>) => boolean }).hidden;
            expect(hidden({ ptz: 'never' })).toBe(true);
            expect(hidden({ ptz: 'hover' })).toBe(false);
            expect(hidden({})).toBe(false);
        }
    });
});
