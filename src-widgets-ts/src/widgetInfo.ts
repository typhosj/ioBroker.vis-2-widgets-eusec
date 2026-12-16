import type {
    RxWidgetInfo,
    RxWidgetInfoAttributesField,
    RxWidgetInfoAttributesFieldID,
    RxWidgetInfoGroup,
} from '@iobroker/types-vis-2';

import { I18N_PREFIX } from './i18n';
import { LIMITS, clampNumber, cssValue } from './lib/attrs';

export type PtzMode = 'hover' | 'always' | 'never';
export type LoadingView = 'picture' | 'spinner';

/** Player attributes shared by all three widgets. */
export interface PlayerSettings {
    /** Play the sound of the camera. */
    audio: boolean;
    /** Raw player mode attribute. */
    mode: unknown;
    /** Raw start timeout attribute (s). */
    startTimeoutS: unknown;
    /** What shows while the stream loads. */
    loadingView: LoadingView;
    /** When the pan and tilt controls show. */
    ptz: PtzMode;
    /** Raw repeat interval attribute (ms). */
    ptzRepeatMs: unknown;
    /** Values of `preset_position` whose button is switched off. */
    hiddenPresets: number[];
}

const label = (key: string): string => `${I18N_PREFIX}${key}`;

/**
 * eusec creates `preset_position` with the four slots of the camera, 0 to 3, but nobody reports
 * which slot holds a position; the attributes preset1 to preset4 switch the buttons off by hand.
 */
const PRESET_SLOTS = [0, 1, 2, 3];

const SET_COLOR = '#0099d8';

/** Videocam of Material Icons (Apache 2.0), also the empty snapshot tile. */
export const VIDEOCAM_PATH =
    'M17 10.5V7c0-.55-.45-1-1-1H4c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h12c.55 0 1-.45 1-1v-3.5l4 4v-11z';

/** A camera picture fills 16:9. */
const CAMERA_SIZE = { width: 320, height: 180 };

/**
 * What the palette shows of each widget. The icons are the shapes of Material Icons (Apache 2.0):
 * Videocam, NotificationsActive and PhotoCamera. vis-2 draws a visPrev that is no image URL as
 * HTML in a 30 px box, so the SVG lives inline and the package ships no picture files.
 */
const PALETTE = {
    tplVis2EusecLive: {
        label: 'live_widget',
        help: 'live_widget_help',
        icon: `<path d="${VIDEOCAM_PATH}"/>`,
        size: CAMERA_SIZE,
    },
    tplVis2EusecEventPopup: {
        label: 'popup_widget',
        help: 'popup_widget_help',
        icon: '<path d="M7.58 4.08 6.15 2.65C3.75 4.48 2.17 7.3 2.03 10.5h2c.15-2.65 1.51-4.97 3.55-6.42m12.39 6.42h2c-.15-3.2-1.73-6.02-4.12-7.85l-1.42 1.43c2.02 1.45 3.39 3.77 3.54 6.42M18 11c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2zm-6 11c.14 0 .27-.01.4-.04.65-.14 1.18-.58 1.44-1.18q.15-.36.15-.78h-4c.01 1.1.9 2 2.01 2"/>',
        // Only the marker in the editor; the dialog sizes itself.
        size: { width: 200, height: 50 },
    },
    tplVis2EusecSnapshot: {
        label: 'snapshot_widget',
        help: 'snapshot_widget_help',
        icon: '<path d="M9 2 7.17 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2h-3.17L15 2zm3 15c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5"/><circle cx="12" cy="12" r="3.2"/>',
        size: CAMERA_SIZE,
    },
};

/**
 * The widget info every widget of this set shares.
 *
 * @param id Template ID, one with an entry in PALETTE
 * @param fields Attributes
 * @param groups Further attribute groups after the common one
 * @returns The widget info
 */
export function createInfo(
    id: keyof typeof PALETTE,
    fields: RxWidgetInfoAttributesField[],
    groups: RxWidgetInfoGroup[] = [],
): RxWidgetInfo {
    const palette = PALETTE[id];
    return {
        id,
        visSet: 'vis-2-widgets-eusec',
        visSetLabel: label('set'),
        visSetColor: SET_COLOR,
        visName: id,
        visWidgetLabel: label(palette.label),
        visHelp: label(palette.help),
        visPrev: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="30" height="30" fill="${SET_COLOR}">${palette.icon}</svg>`,
        visDefaultStyle: palette.size,
        visAttrs: [{ name: 'common', fields }, ...groups],
    };
}

export const deviceField: RxWidgetInfoAttributesFieldID = {
    name: 'device',
    label: label('device'),
    type: 'id',
    // eusec creates the camera as a device, below the channel <station>.cameras.
    filter: { type: 'device' },
    noSubscribe: true,
    noInit: true,
};

export const playerFields: RxWidgetInfoAttributesField[] = [
    { name: 'audio', label: label('audio'), type: 'checkbox', default: false },
    {
        name: 'startTimeout',
        label: label('startTimeout'),
        type: 'number',
        min: LIMITS.startTimeoutS.min,
        max: LIMITS.startTimeoutS.max,
        default: LIMITS.startTimeoutS.def,
    },
    {
        name: 'loadingView',
        label: label('loadingView'),
        type: 'select',
        options: [
            { value: 'picture', label: label('loadingView_picture') },
            { value: 'spinner', label: label('loadingView_spinner') },
        ],
        default: 'picture',
    },
    {
        name: 'ptz',
        label: label('ptz'),
        type: 'select',
        options: [
            { value: 'hover', label: label('ptz_hover') },
            { value: 'always', label: label('ptz_always') },
            { value: 'never', label: label('ptz_never') },
        ],
        default: 'hover',
    },
    {
        name: 'ptzRepeat',
        label: label('ptzRepeat'),
        type: 'number',
        min: LIMITS.ptzRepeatMs.min,
        max: LIMITS.ptzRepeatMs.max,
        default: LIMITS.ptzRepeatMs.def,
    },
    ...PRESET_SLOTS.map((slot): RxWidgetInfoAttributesField => ({
        name: `preset${slot + 1}`,
        label: label(`preset${slot + 1}`),
        type: 'checkbox',
        default: true,
        hidden: data => data.ptz === 'never',
    })),
    { name: 'mode', label: label('mode'), type: 'text', default: 'mse' },
];

/**
 * Reads the pan and tilt attribute.
 *
 * @param value Attribute value
 * @returns The mode, `hover` for anything unknown
 */
export function ptzMode(value: unknown): PtzMode {
    return value === 'always' || value === 'never' ? value : 'hover';
}

// A binding hands the checkbox over as text.
const switchedOff = (value: unknown): boolean => value === false || value === 'false';

/**
 * The player attributes of a widget's rxData.
 *
 * @param data rxData of the widget
 * @returns The settings for LivePlayer
 */
export function playerProps(data: Record<string, unknown>): PlayerSettings {
    return {
        audio: data.audio === true,
        mode: data.mode,
        startTimeoutS: data.startTimeout,
        // The event picture for anything unknown: widgets saved before the attribute existed keep it.
        loadingView: data.loadingView === 'spinner' ? 'spinner' : 'picture',
        ptz: ptzMode(data.ptz),
        ptzRepeatMs: data.ptzRepeat,
        // Shown unless switched off: widgets saved before the attributes existed keep all buttons.
        hiddenPresets: PRESET_SLOTS.filter(slot => switchedOff(data[`preset${slot + 1}`])),
    };
}

/** Colours and fonts of the livestream dialog of the popup and the snapshot. */
export interface DialogLook {
    /** Backdrop around the dialog. */
    overlayColor: string;
    /** Dialog behind the player. */
    background: string;
    /** Header bar. */
    headerBackground: string;
    /** Title text. */
    titleColor: string;
    /** Font family of the whole dialog, notices of the player included. */
    font: string;
    /** Title size in px. */
    titleSizePx: number;
    /** Close button. */
    closeColor: string;
}

/** The look before the attributes existed; widgets saved back then keep it. */
export const DEFAULT_DIALOG_LOOK: DialogLook = {
    overlayColor: 'rgba(0, 0, 0, 0.6)',
    background: '#000',
    headerBackground: '#111',
    titleColor: '#fff',
    font: 'sans-serif',
    titleSizePx: 16,
    closeColor: '#fff',
};

const colorField = (name: string, def: string): RxWidgetInfoAttributesField => ({
    name,
    label: label(name),
    type: 'color',
    default: def,
});

/** Attributes of the dialog group: title, size, colours and fonts. */
export const dialogFields: RxWidgetInfoAttributesField[] = [
    { name: 'title', label: label('title'), type: 'text' },
    {
        name: 'size',
        label: label('size'),
        type: 'number',
        min: LIMITS.sizePercent.min,
        max: LIMITS.sizePercent.max,
        default: LIMITS.sizePercent.def,
    },
    colorField('dialogOverlay', DEFAULT_DIALOG_LOOK.overlayColor),
    colorField('dialogBackground', DEFAULT_DIALOG_LOOK.background),
    colorField('dialogHeader', DEFAULT_DIALOG_LOOK.headerBackground),
    colorField('dialogTitleColor', DEFAULT_DIALOG_LOOK.titleColor),
    colorField('dialogCloseColor', DEFAULT_DIALOG_LOOK.closeColor),
    { name: 'dialogFont', label: label('dialogFont'), type: 'fontname' },
    {
        name: 'dialogTitleSize',
        label: label('dialogTitleSize'),
        type: 'number',
        min: LIMITS.titleSizePx.min,
        max: LIMITS.titleSizePx.max,
        default: LIMITS.titleSizePx.def,
    },
];

/** The dialog group for createInfo(). */
export const dialogGroup: RxWidgetInfoGroup = { name: 'dialog', label: label('group_dialog'), fields: dialogFields };

/**
 * The dialog look of a widget's rxData, with the default for every unusable attribute.
 *
 * @param data rxData of the widget
 * @returns The look for LiveDialog
 */
export function dialogLook(data: Record<string, unknown>): DialogLook {
    const def = DEFAULT_DIALOG_LOOK;
    const { min, max } = LIMITS.titleSizePx;
    return {
        overlayColor: cssValue(data.dialogOverlay, 'color', def.overlayColor),
        background: cssValue(data.dialogBackground, 'color', def.background),
        headerBackground: cssValue(data.dialogHeader, 'color', def.headerBackground),
        titleColor: cssValue(data.dialogTitleColor, 'color', def.titleColor),
        font: cssValue(data.dialogFont, 'font-family', def.font),
        titleSizePx: clampNumber(data.dialogTitleSize, min, max, def.titleSizePx),
        closeColor: cssValue(data.dialogCloseColor, 'color', def.closeColor),
    };
}
