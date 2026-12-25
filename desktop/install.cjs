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
  return {
    command,
    onLoad: listener => pipe.onLoad(sessionId, listener),
    detach: () => pipe.call('Target.detachFromTarget', { sessionId })
  };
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
    expression: `(${guard} && document.getElementById("root") &&
      document.querySelector("[data-app-shell-frame], [data-app-shell-main-pane], [data-app-shell-main-surface]"))
      ? (document.querySelector("style[data-ew-installed]") ? "installed" : "ready") : "pending"`
  });
  if (probe.result.value === 'installed') return 'installed';
  if (probe.result.value !== 'ready') return;
  const init = await command('Runtime.callFunctionOn', {
    executionContextId, returnByValue: true, awaitPromise: true,
    functionDeclaration: `async function(png, mp4, wallpaperCSS, skinCSS) {
      if (!(${guard}) || document.querySelector('style[data-ew-installed], #ew-wall')) return;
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

// Only the verified window is watched. A reload after sign-in replaces its
// entire document, while ordinary chat navigation stays inside the old one.
async function watchReload(session, report, testFile) {
  let timer, busy = false, remaining = 0, generation = 0;
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(retry, 600);
    timer.unref();
  }
  async function retry() {
    if (busy || !remaining) return;
    busy = true;
    const started = generation;
    remaining--;
    try {
      const status = await mount(session.command, testFile);
      if (status && started === generation) {
        if (status !== 'installed') report(status);
        remaining = 0;
      }
    } catch {
      // Navigation can replace the execution context in the middle of a mount.
    } finally {
      busy = false;
      if (remaining) schedule();
    }
  }
  function reload() {
    generation++;
    remaining = 30;
    if (!busy) schedule();
  }
  await session.command('Page.enable');
  const off = session.onLoad(reload);
  reload();
  return () => { generation++; remaining = 0; clearTimeout(timer); off(); };
}
module.exports = { desktopURL, attach, mount, watchReload, source, resources };
