// Run with Node 22+ and Edge or Chrome. Uses a new, isolated browser profile.
const { openPipe } = require('../desktop/pipe.cjs');
const { attach } = require('../desktop/install.cjs');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { tmpdir } = require('node:os');
const assert = require('node:assert/strict');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const { findBrowser } = require('../desktop/browser.cjs');
const browser = findBrowser(process.argv[2]);
const output = fs.mkdtempSync(path.join(tmpdir(), 'elaina-check-'));
const profile = path.join(output, 'profile');
console.log('Screenshots', output);
const errors = [];
let call;
const pipe = openPipe(browser, [
  '--headless=new', '--mute-audio', '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
  '--user-data-dir=' + profile, 'about:blank'
], ({method, params}) => {
  if (method === 'Runtime.exceptionThrown' || method === 'Network.loadingFailed' ||
      (method === 'Log.entryAdded' && params.entry.level === 'error') ||
      (method === 'Runtime.consoleAPICalled' && params.type === 'error')) errors.push(params);
});
const { child } = pipe;
async function evaluate(expression, userGesture = false) {
  const reply = await call('Runtime.evaluate', { expression, userGesture, returnByValue: true, awaitPromise: true });
  if (reply.exceptionDetails) throw Error(reply.exceptionDetails.exception?.description || expression);
  return reply.result.value;
}
async function screenshot(name) {
  const { data } = await call('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(output, name + '.png'), Buffer.from(data, 'base64'));
}
const click = selector => evaluate('document.querySelector(' + JSON.stringify(selector) + ').click()', true);
const size = (width, height) => call('Emulation.setDeviceMetricsOverride', {
  width, height, deviceScaleFactor: 1, mobile: false
});
async function main() {
  const { targetInfos } = await pipe.call('Target.getTargets');
  const tab = targetInfos.find(p => p.type === 'page');
  call = (await attach(pipe, tab.targetId)).command;
  for (const name of ['Page', 'Log', 'Runtime', 'Network']) await call(name + '.enable');
  await size(1344, 768);
  const url = pathToFileURL(path.join(__dirname, '..', 'preview.html')).href;
  await call('Page.navigate', { url });
  await sleep(800);
  for (let i = 0; i < 50 && !await evaluate("document.querySelectorAll('.ew-patches canvas').length"); i++) await sleep(100);
  assert.equal(await evaluate('location.protocol'), 'file:');
  assert.deepEqual(await evaluate("Array.from(document.images,i=>[i.naturalWidth,i.naturalHeight])"), [[2688,1536]]);
  assert.equal(await evaluate("document.querySelectorAll('.ew-patches .ew-wind').length"), 5);
  assert.equal(await evaluate("document.querySelectorAll('.ew-breath,.ew-face').length"), 2);
  assert(await evaluate("!document.getElementById('song').disabled"));
  assert(await evaluate("Array.from(document.querySelectorAll('canvas')).every(c=>getComputedStyle(c).pointerEvents==='none')"));
  await screenshot('day');
  await click('#debug');
  await screenshot('anchors');
  await click('#debug');
  await click('[data-value=typing]');
  await click('#gust');
  await evaluate("window.framesPainted=0;const fx=document.querySelector('.ew-effects').getContext('2d');const clear=fx.clearRect.bind(fx);fx.clearRect=(...args)=>{framesPainted++;clear(...args)};window.started=performance.now()");
  await sleep(2050);
  const fps = await evaluate('1000*framesPainted/(performance.now()-started)');
  console.log('Measured FX paints/s', fps);
  assert(fps >= 20 && fps <= 25);
  await screenshot('wind');
  await click('#pause');
  const before = await evaluate('framesPainted');
  await sleep(200);
  assert.equal(await evaluate('framesPainted'), before);
  await click('#pause');
  await size(2688, 1536);
  await sleep(250);
  await screenshot('detail');
  // Sample the same face renderer at 24 fps, without racing a 65 ms closed frame.
  await click('#pause');
  const blink = await evaluate(`(() => {
    const api = ElainaWallpaper, image = document.querySelector('.ew-image');
    const face = api.createFace(image, api.config.blink);
    const g = document.querySelector('.ew-face').getContext('2d');
    window.lidTest = amount => {
      g.clearRect(1700,350,290,169);
      face.draw(g, amount, null);
    };
    let last = 0;
    const starts = [], peaks = [];
    for (let i = 0; i < 24*65; i++) {
      const v = face.closure(i/24, null);
      if (v && !last) { starts.push(i/24); peaks.push(0); }
      if (v) peaks[peaks.length-1] = Math.max(peaks.at(-1), v);
      last = v;
    }
    if (last) peaks.pop();
    const rig = api.createCharacter(document.createElement('div'),image,api.config);
    const air = api.createWind(api.config).advance(0);
    const rise = rig.draw(1.4,air,null).breath - rig.draw(4.5,air,null).breath;
    return { starts, peaks, rise };
  })()`);
  console.log('Blink starts (s), closure peaks, torso travel (px)', blink);
  assert(blink.rise > 13 && blink.rise <= 13.8);
  assert(blink.peaks.length >= 5 && blink.peaks.every(peak => peak === 1));
  assert(blink.starts.slice(1).every((start,i) => start-blink.starts[i] >= 6.5 && start-blink.starts[i] < 11.5));
  await evaluate('lidTest(0.5)');
  await screenshot('half');
  await evaluate('lidTest(1)');
  await screenshot('blink');
  await evaluate('lidTest(0)');
  // Check hand travel, not just the angle or height of the tip. Render a
  // second, silent instance at fixed times without racing the music clock.
  const travel = await evaluate(`(async () => {
    const api = ElainaWallpaper;
    const s = api.createSerenade();
    s.toggle(0, false);
    const poses = [];
    for (let i = 0; i < 24*12; i++) {
      const song = s.sample(i/24);
      if (!song) break;
      if (song.eyes === 1) poses.push(song);
    }
    const range = key => {
      const v = poses.map(s => s.pose[key]);
      return Math.round(Math.max(...v) - Math.min(...v));
    };
    const drift = Math.max(...poses.map(({pose:p}) =>
      Math.abs(Math.hypot(p.gx-p.wx,p.gy-p.wy) - Math.hypot(64,24))));
    const surface = document.createElement('div');
    surface.style.cssText = 'position:fixed;inset:0;z-index:5000';
    document.body.append(surface);
    let frame = poses[0], grip;
    const original = api.createSerenade;
    let mount;
    try {
      api.createSerenade = () => ({
        ...s, sample: () => frame,
        drawWand(g,song) {
          const m = g.getTransform();
          const left = parseFloat(g.canvas.style.left)*api.config.width/100;
          grip = { x: m.e+left, y: m.f };
          s.drawWand(g,song);
        }
      });
      mount = api.mount(surface);
    } finally {
      api.createSerenade = original;
    }
    await mount.ready;
    mount.pause();
    window.checkArm = async (axis, sign) => {
      frame = poses.reduce((a,b) => sign*(a.pose[axis]-b.pose[axis]) > 0 ? a : b);
      grip = null;
      mount.resume();
      // resume() schedules layout and the first paint on a later frame.
      const deadline = performance.now() + 2000;
      while (!grip && performance.now() < deadline) {
        await new Promise(resolve => requestAnimationFrame(resolve));
      }
      mount.pause();
      if (!grip) throw Error('missing wand');
      return Math.hypot(grip.x-frame.pose.gx,grip.y-frame.pose.gy);
    };
    window.finishArm = () => {
      mount.destroy();
      surface.remove();
      delete window.checkArm;
      delete window.finishArm;
    };
    return { frames: poses.length, elbowY: range('ey'), wristX: range('wx'),
      gripX: range('gx'), gripY: range('gy'), drift };
  })()`);
  console.log('Closed frames, joint travel and grip drift (px)', travel);
  assert(travel.frames > 185 && travel.elbowY > 160 && travel.wristX > 400);
  assert(travel.gripX > 450 && travel.gripY > 240 && travel.drift < 0.01);
  for (const [name, axis, sign] of [['gather','gx',1], ['reach','gx',-1], ['lift','gy',-1], ['dip','gy',1]]) {
    assert(await evaluate('checkArm("' + axis + '",' + sign + ')') < 0.1, 'wand slipped: ' + name);
    await screenshot(name);
  }
  await evaluate('finishArm()');
  await click('#pause');
  await evaluate(`window.voices = []; window.notesPlayed = 0;
    if(window.AudioContext) {
      const Original = window.AudioContext;
      window.AudioContext = class extends Original {
        constructor() { super(); voices.push(this); }
        createPeriodicWave(...args) { notesPlayed++; return super.createPeriodicWave(...args); }
      };
    }`);
  const singing = () => evaluate("document.getElementById('song').getAttribute('aria-pressed') === 'true'");
  async function waitForNote(count) {
    for (let i=0; i<100; i++) {
      if (await evaluate('notesPlayed') >= count) return;
      await sleep(35);
    }
    throw Error('Audio note never started: ' + count);
  }
  await click('#song');
  await waitForNote(1);
  await sleep(260);
  assert(await singing());
  assert(await evaluate("getComputedStyle(document.querySelector('.ew-sway')).display === 'block'"));
  assert(await evaluate("getComputedStyle(document.querySelector('.ew-arm')).display === 'block'"));
  await screenshot('song');
  await size(1344, 768);
  await click('#pause');
  await sleep(150);
  if (await evaluate('voices.length')) assert.equal(await evaluate('voices[0].state'), 'suspended');
  await click('#pause');
  await waitForNote(4);
  await sleep(85);
  await screenshot('swing');
  const songFps = await evaluate(`(async () => {
    const start = performance.now(), n = framesPainted;
    await new Promise(resolve => setTimeout(resolve, 1800));
    return 1000*(framesPainted-n)/(performance.now()-start);
  })()`);
  console.log('Song FX paints/s', songFps);
  assert(songFps > 18 && songFps <= 25);
  for (let i=0; i<90 && await singing(); i++) await sleep(100);
  assert(!await singing());
  assert.equal(await evaluate('notesPlayed'), 11);
  assert(await evaluate("getComputedStyle(document.querySelector('.ew-sway')).display === 'none'"));
  assert(await evaluate("getComputedStyle(document.querySelector('.ew-arm')).display === 'none'"));
  await click('#song');
  await click('#song');
  assert(!await singing());
  await sleep(100);
  assert(await evaluate("voices.every(a => a.state === 'closed')"));
  await click('#song');
  await click('#debug');
  assert(!await singing());
  await click('#debug');
  await click('[data-value=dusk]');
  await click('[data-value=generating]');
  await sleep(1300);
  await screenshot('dusk');
  await click('[data-value=night]');
  await sleep(1250);
  await click('[data-value=done]');
  await sleep(470);
  await screenshot('night');
  await click('#reading');
  await click('#collapse');
  await size(960, 900);
  await sleep(300);
  await screenshot('reading');
  await click('#collapse');
  await click('[data-value=idle]');
  await click('#song');
  await waitForNote(12);
  const other = await call('Target.createTarget', { url: 'about:blank' });
  await sleep(300);
  const hidden = await evaluate('document.hidden');
  if (hidden) {
    const background = await evaluate('framesPainted');
    await sleep(350);
    assert.equal(await evaluate('framesPainted'), background);
    assert.equal(await evaluate('voices.at(-1).state'), 'suspended');
  }
  console.log('Background tab test', hidden ? 'passed' : 'unavailable');
  await call('Target.closeTarget', { targetId: other.targetId });
  await call('Page.bringToFront');
  await sleep(250);
  assert.equal(await evaluate('document.hidden'), false);
  assert(await singing());
  assert.equal(await evaluate('voices.at(-1).state'), 'running');
  await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  const inspectMotion = () => evaluate("[matchMedia('(prefers-reduced-motion: reduce)').matches,document.querySelector('.ew-patches').hidden,document.querySelector('#gust').disabled,document.hidden,framesPainted]");
  for (let i = 0; i < 15; i++) {
    await sleep(100);
    const result = await inspectMotion();
    console.log('reduced/patchesHidden/gustDisabled/pageHidden/frames', result);
    if (result[0] && result[1] && result[2]) break;
  }
  assert.deepEqual((await inspectMotion()).slice(0, 3), [true, true, true]);
  assert(!await singing());
  assert(await evaluate("document.getElementById('song').disabled"));
  const count = await evaluate('framesPainted');
  await sleep(250);
  assert.equal(await evaluate('framesPainted'), count);
  await call('Emulation.setEmulatedMedia', { features: [] });
  await sleep(400);
  assert(await evaluate('framesPainted') > count);
  const png = fs.readFileSync(path.join(__dirname, '..', 'assets', 'elaina-2x.png')).toString('base64');
  await evaluate(`(async () => {
    const wrap = document.createElement('div');
    wrap.style.cssText = 'position:fixed;inset:0';
    document.body.append(wrap);
    const test = ElainaWallpaper.mount(wrap, {src: 'data:image/png;base64,${png}'});
    await test.ready;
    if (wrap.querySelector('img').naturalWidth !== 2688) throw Error('data URI failed');
    test.setScene('night');
    test.setState('typing');
    test.sing({ sound: false });
    test.pause();
    test.resume();
    test.destroy();
    if (wrap.childElementCount) throw Error('destroy failed');
    wrap.remove();
  })()`);
  console.log('Base64 mount and lifecycle passed');
  assert.deepEqual(errors, []);
  console.log('PASS', url, 'errors', errors.length);
}
const timeout = setTimeout(() => { child.kill(); process.exit(1); }, 60000);
main().catch(e => { console.error(e, errors); process.exitCode = 1; }).finally(async () => {
  clearTimeout(timeout);
  await pipe.call('Browser.close').catch(() => {});
  await sleep(700);
  if (child.exitCode === null) child.kill();
});
