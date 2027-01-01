// Node module hooks: lets the extension's `gi://` and `resource://` imports
// resolve to the stand-ins in gnome.js, so its logic can run outside GNOME.
const MOCKS = new URL('./gnome.js', import.meta.url).href;

const SOURCES = {
    'gi://GLib': `import {GLib} from '${MOCKS}'; export default GLib;`,
    'gi://Gio': `import {Gio} from '${MOCKS}'; export default Gio;`,
    'gi://GObject': `import {GObject} from '${MOCKS}'; export default GObject;`,
    'gi://St': `import {St} from '${MOCKS}'; export default St;`,
    'gi://Clutter': `import {Clutter} from '${MOCKS}'; export default Clutter;`,
    'resource:///org/gnome/shell/extensions/extension.js': `export {Extension} from '${MOCKS}';`,
    'resource:///org/gnome/shell/ui/main.js': `export {panel, messageTray, notify} from '${MOCKS}';`,
    'resource:///org/gnome/shell/ui/panelMenu.js': `export {Button} from '${MOCKS}';`,
    'resource:///org/gnome/shell/ui/popupMenu.js': `export {PopupBaseMenuItem} from '${MOCKS}';`,
    'resource:///org/gnome/shell/ui/messageTray.js': `export {Source, Notification} from '${MOCKS}';`,
    'resource:///org/gnome/shell/ui/modalDialog.js': `export {ModalDialog} from '${MOCKS}';`,
    'resource:///org/gnome/shell/ui/slider.js': `export {Slider} from '${MOCKS}';`,
};

export function resolve(specifier, context, next) {
    if (specifier in SOURCES)
        return {url: `sim:${encodeURIComponent(specifier)}`, shortCircuit: true};
    return next(specifier, context);
}

export function load(url, context, next) {
    if (url.startsWith('sim:'))
        return {format: 'module', source: SOURCES[decodeURIComponent(url.slice(4))], shortCircuit: true};
    return next(url, context);
}
