'use strict';
// Private, disposable Chromium fixture. Does not use or interact with Codex.
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { tmpdir } = require('node:os');
const { setTimeout: sleep } = require('node:timers/promises');
const assert = require('node:assert/strict');
const { openPipe } = require('../desktop/pipe.cjs');
const { attach, mount, desktopURL } = require('../desktop/install.cjs');
const { findBrowser } = require('../desktop/browser.cjs');
const out = fs.mkdtempSync(path.join(tmpdir(),'elaina-final-'));
const browser = findBrowser(process.argv[2]);
const pipe = openPipe(browser,['--headless=new','--mute-audio','--disable-background-networking',
  '--disable-gpu','--in-process-gpu','--no-default-browser-check','--no-first-run','--user-data-dir='+path.join(out,'profile'),'about:blank']);
const timer = setTimeout(() => { pipe.child.kill(); process.exitCode = 1; }, 56000);
async function run() {
  console.log('Isolated test output:', out);
  assert(desktopURL('app://-/local/test'));
  for (const forbidden of ['https://example.org','app://fs/main','app://-bad/','file:///test']) assert(!desktopURL(forbidden));
  const { targetInfos } = await pipe.call('Target.getTargets');
  const tab = targetInfos.find(t => t.type === 'page');
  assert(tab);
  const initial = await attach(pipe,tab.targetId);
  let c = initial.command;
  const js = async (expression,userGesture=false) => {
    const r = await c('Runtime.evaluate',{ expression,returnByValue:true,userGesture,awaitPromise:true });
    if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || expression);
    return r.result.value;
  };
  async function until(expression, ms=5500) {
    for (let i=0;i<ms;i+=100) {
      if (await js(expression)) return;
      await sleep(100);
    }
    throw Error('Timeout: '+expression);
  }
  async function shot(name) {
    const { data } = await c('Page.captureScreenshot',{format:'jpeg',quality:80});
    fs.writeFileSync(path.join(out,name+'.jpg'), Buffer.from(data,'base64'));
  }
  await c('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});
  const preview = pathToFileURL(path.resolve(__dirname,'../preview.html')).href;
  await c('Page.navigate',{url:preview});
  await until('document.querySelector("#film")?.disabled===false');
  await js('document.querySelector("[data-value=done]").click()');
  await until('document.querySelector(".ew-playing video")?.currentTime > 0.3');
  assert.deepEqual(await js('(()=>{const v=document.querySelector("video");return [v.videoWidth,v.videoHeight,v.muted,v.loop]})()'),[1920,1080,true,false]);
  await js('document.querySelector("#pause").click()');
  await sleep(175);
  assert(await js('document.querySelector("video").paused'));
  await js('document.querySelector("#pause").click()');
  await until('document.querySelector("video").currentTime>2.52');
  await shot('offline');
  await until('document.querySelector("video").ended && !document.querySelector(".ew-playing")');
  await js('document.querySelector("#film").click()',true);
  await until('document.querySelector(".ew-playing video")?.muted===false');
  await js('document.querySelector("#film").click()');
  assert(await js('document.querySelector("video").paused'));
  console.log('PASS preview 1920x1080, mute, pause/resume, ended, sound toggle');
  const mock = path.join(out,'mock.html');
  fs.writeFileSync(mock,`<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src blob:; media-src blob:">
    <style>body{margin:0;font:16px/1.75 system-ui;color:#343643} [data-app-shell-frame]{height:100vh;position:relative;isolation:isolate}
    [data-app-shell-workspace-row]{height:100%;display:flex;position:relative;isolation:isolate;overflow:hidden}
    [data-app-shell-leading-sidebar]{width:220px;flex:none;padding:18px} [data-app-shell-main-pane]{height:100%;flex:1;overflow:hidden;position:relative}
    [data-app-shell-focus-area="right-panel"]{width:250px;flex:none;padding:18px} [data-app-shell-surface-backing]{position:absolute;inset:0;background:#fff;z-index:-1}
    section{padding:68px 12%} form{position:absolute;bottom:42px;left:14%;right:14%;padding:16px;border-radius:20px;display:flex;justify-content:space-between}
    button{background:#4c405f;color:white;padding:8px 14px;border:0;border-radius:14px}</style>
    <div id="root"><div data-app-shell-leading-sidebar><div class="app-shell-left-panel"><div id="app-shell-sidebar" data-sidebar-navigation-root>项目<br>最近<br>设置</div></div></div><div data-app-shell-titlebar><div data-app-shell-page-header><div data-app-shell-header-toolbar>Codex</div></div></div><div data-app-shell-frame><div data-app-shell-workspace-row>
    <div data-app-shell-surface-backing></div>
    <main data-app-shell-main-surface data-app-shell-main-pane><div data-app-shell-active-page="true">
    <section data-turn-key="old"><div data-local-conversation-final-assistant="true">已完成 · 旧对话</div></section>
    <form data-composer-surface-variant="chat"><div data-composer-input>有什么需要处理的？</div><button type="button" aria-label="发送">↑</button></form>
    </div></main>
    <aside data-app-shell-focus-area="right-panel"><div data-summary-panel-variant="summary"><div class="bg-white" style="background:white">摘要<br><br>子智能体</div></div></aside>
    </div></div></div>`);
  const url=pathToFileURL(mock).href;
  await c('Page.navigate',{url});
  await until('document.querySelector("[data-app-shell-main-pane]")');
  assert.equal(await mount(c),undefined,'production guard must reject local files');
  assert.equal(await mount(c,url),'mounted');
  // The launcher detaches after installation; the theme must keep running.
  await initial.detach();
  c = (await attach(pipe,tab.targetId)).command;
  await js(`window.host=document.querySelector('#ew-wall');
    window.shell=document.querySelector('[data-ew-shell]');
    window.video=host.shadowRoot.querySelector('video');window.plays=0;video.addEventListener('play',()=>plays++);
    window.btn=document.querySelector('button');window.turn=document.querySelector('section');
    window.begin=k=>{turn.dataset.turnKey=k;turn.replaceChildren();btn.setAttribute('aria-label','停止')};
    window.finish=()=>{turn.innerHTML='<div data-local-conversation-final-assistant="true">已完成 · 晴风与星旅</div>';btn.setAttribute('aria-label','发送')}`);
  await sleep(550);
  assert.equal(await js('plays'),0);
  assert(await js('host.parentElement === document.body && shell === document.body && shell.hasAttribute("data-ew-shell")'));
  // The accepted design is transparent, not necessarily blurred.
  for (const selector of ['[data-app-shell-leading-sidebar]', '[data-app-shell-focus-area=right-panel]',
    '[data-app-shell-focus-area=right-panel] .bg-white', '[data-app-shell-titlebar]', '[data-app-shell-page-header]']) {
    const [alpha, image] = await js('(() => {const s=getComputedStyle(document.querySelector(' +
      JSON.stringify(selector) + '));const c=document.createElement("canvas").getContext("2d");' +
      'c.fillStyle=s.backgroundColor;c.fillRect(0,0,1,1);return [c.getImageData(0,0,1,1).data[3],s.backgroundImage]})()');
    assert(alpha <= 51 && image === 'none', 'Opaque surface: ' + selector);
  }
  assert.equal(await js('getComputedStyle(document.querySelector("[data-app-shell-titlebar]")).backdropFilter'), 'none');
  assert.equal(await js('getComputedStyle(document.querySelector("[data-app-shell-page-header]")).backdropFilter'), 'none');
  assert.equal(await js('getComputedStyle(document.querySelector("[data-app-shell-header-toolbar]")).backdropFilter'), 'none');
  assert(await js('document.querySelector("#ew-wall").shadowRoot.querySelector("img").naturalWidth===2688'));
  await js('begin("cancel")'); await sleep(350);
  await js('btn.click();finish()'); await sleep(650);
  assert.equal(await js('plays'),0);
  await js('begin("done")'); await sleep(400);
  await js('finish()');
  await until('!video.paused && video.currentTime>2.5');
  assert.deepEqual(await js('[video.videoWidth,video.videoHeight,video.muted,plays]'),[1920,1080,true,1]);
  await shot('done');
  await js('finish();finish()');
  await until('video.ended && !host.hasAttribute("data-film")');
  await sleep(700);
  assert.equal(await js('plays'),1);
  await shot('idle');
  await js('begin("next")');await sleep(350);
  await js('finish()');await until('plays===2');
  await js('begin("new")');await until('video.paused && !host.hasAttribute("data-film")');
  await js('document.querySelector("[data-app-shell-active-page]").dataset.appShellActivePage="false"');
  await until('!host.isConnected');
  await js('finish();document.querySelector("[data-app-shell-active-page]").dataset.appShellActivePage="true"');
  await until('host.isConnected');await sleep(500);
  assert.equal(await js('plays'),2);
  await js('turn.dataset.turnKey="compact";turn.replaceChildren()');
  await sleep(400);
  await js('turn.setAttribute("data-turn-finishing","true");finish()');
  await until('plays===3 && !video.paused');
  const shortcut = code => js('document.dispatchEvent(new KeyboardEvent("keydown",{altKey:true,shiftKey:true,code:"'+code+'"}))',true);
  assert.equal(await js('host.dataset.clockScene'), 'auto');
  await shortcut('KeyT');
  await js('document.documentElement.dataset.theme="dark"');
  await until('host.dataset.clockScene==="system" && host.dataset.scene==="night"');
  await js('document.documentElement.dataset.theme="light"');
  await until('host.dataset.scene==="day"');
  await shortcut('KeyT');
  await until('host.dataset.clockScene==="auto"');
  console.log('PASS transparent sides and header, time/system toggle');
  await shortcut('KeyB');await until('!host.isConnected && video.paused');
  await shortcut('KeyB');await until('host.isConnected');
  await shortcut('KeyV');await until('plays===4 && !video.paused && !video.muted');
  await shortcut('KeyV');await until('video.paused');
  console.log('PASS detach, compact layout, Alt+Shift+B and Alt+Shift+V');
  await c('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await js('turn.removeAttribute("data-turn-finishing");begin("still")');await sleep(350);await js('finish()');await sleep(800);
  assert.equal(await js('plays'),4);
  console.log('PASS private pipe, isolated world, old chat/cancel/switch suppressed, one-shot, reset, reduced motion');
}
run().catch(err => { console.error(err); process.exitCode=1; }).finally(async()=>{
  await pipe.call('Browser.close').catch(()=>{});
  clearTimeout(timer);
  await sleep(900);
  if (pipe.child.exitCode === null) pipe.child.kill();
});
