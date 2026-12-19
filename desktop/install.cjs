'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const scripts = ['config', 'wind', 'face', 'conductor', 'serenade', 'character',
  'sky', 'particles', 'lighting', 'wallpaper'].map(s => 'src/' + s + '.js').concat('desktop/host.js');
const read = (name, encoding = 'utf8') => fs.readFileSync(path.join(root, name), encoding);
function resources() {
  return [
    read('assets/elaina-2x.png', 'base64'), read('assets/completion-1080p.mp4', 'base64'),
    read('src/wallpaper.css'), read('desktop/skin.css')
  ];
}
function source() {
  return scripts.map(file => read(file)).join('\n;\n');
}
function desktopURL(url) {
  return url.startsWith('app://-/');
}
async function attach(pipe, targetId) {
  const { sessionId } = await pipe.call('Target.attachToTarget', { targetId, flatten: true });
  const command = (method, params) => pipe.call(method, params, sessionId);
  return { command, detach: () => pipe.call('Target.detachFromTarget', { sessionId }) };
}
async function mount(command, testFile) {
  // The test harness can only use a local file, never a network URL.
  const { frameTree: { frame } } = await command('Page.getFrameTree');
  if (testFile ? (!testFile.startsWith('file:///') || frame.url !== testFile) : !desktopURL(frame.url)) return;
  const { executionContextId } = await command('Page.createIsolatedWorld', {
    frameId: frame.id, worldName: 'ElainaWallpaperDesktop'
  });
  const guard = testFile ? 'location.href === ' + JSON.stringify(testFile) :
    'location.protocol === "app:" && location.host === "-"';
  const probe = await command('Runtime.evaluate', {
    contextId: executionContextId, returnByValue: true,
    expression: `!!(${guard} && document.getElementById("root") &&
      document.querySelector("[data-app-shell-frame], [data-app-shell-main-pane], [data-app-shell-main-surface]"))`
  });
  if (probe.result.value !== true) return;
  const init = await command('Runtime.callFunctionOn', {
    executionContextId, returnByValue: true, awaitPromise: true,
    functionDeclaration: `async function(png, mp4, wallpaperCSS, skinCSS) {
      if (!(${guard}) || document.getElementById('ew-wall')) return;
      ${source()}
      function localURL(data, type) {
        const bytes = Uint8Array.fromBase64 ? Uint8Array.fromBase64(data)
          : Uint8Array.from(atob(data), c => c.charCodeAt(0));
        return URL.createObjectURL(new Blob([bytes], {type}));
      }
      return window.ElainaWallpaper.connect({ image: localURL(png, 'image/png'),
        video: localURL(mp4, 'video/mp4'), wallpaperCSS, skinCSS });
    }`,
    arguments: resources().map(value => ({ value }))
  });
  if (init.exceptionDetails) throw Error('theme startup failed');
  return init.result.value;
}
module.exports = { desktopURL, attach, mount, source, resources };
