'use strict';
// Start only the verified package and only when the user explicitly invokes
// this entry. Never terminate Codex. Stay alive as long as its pipe is in use.
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const { setTimeout: sleep } = require('node:timers/promises');
const { openPipe } = require('./pipe.cjs');
const { desktopURL, attach, mount, watchReload, source, resources } = require('./install.cjs');
const check = process.argv[2] === '--check';
function powershell(command) {
  return execFileSync(path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),
    ['-NoLogo', '-NonInteractive', '-NoProfile', '-Command',
     '[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); ' + command],
    { windowsHide: true, encoding: 'utf8', stdio: ['ignore','pipe','ignore'] }).trim();
}
function report(status, message) {
  console.log(status, message || '');
  if (check) return;
  try { fs.writeFileSync(path.join(__dirname,'last-run.txt'), new Date().toISOString() + ' ' + status + '\n'); } catch {}
  if (message) powershell("Add-Type -AssemblyName System.Windows.Forms; [void][System.Windows.Forms.MessageBox]::Show('" +
    message.replaceAll("'", "''") + "','晴风与星旅')");
}
async function main() {
  const app = JSON.parse(powershell([
    "$ErrorActionPreference='Stop'",
    "$p=Get-AppxPackage -Name OpenAI.Codex -ErrorAction SilentlyContinue | Where-Object { $_.PackageFamilyName -eq 'OpenAI.Codex_2p2nqsd0c76g0' -and $_.Status -eq 'Ok' } | Select-Object -First 1",
    "$exe=$null",
    "if ($p) { $exe=Join-Path $p.InstallLocation 'app\\ChatGPT.exe' }",
    "if (!$exe) { $proc=Get-Process -Name ChatGPT -ErrorAction SilentlyContinue | Where-Object { $_.Path } | Select-Object -First 1; if ($proc) { $exe=$proc.Path } }",
    "if (!$exe) { $exe=Get-ChildItem -Path (Join-Path $env:ProgramFiles 'WindowsApps\\OpenAI.Codex_*\\app\\ChatGPT.exe') -File -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1 -ExpandProperty FullName }",
    "if (!(Test-Path -LiteralPath $exe -PathType Leaf)){ throw 'Package unavailable' }",
    "$busy=Get-Process -Name ChatGPT -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe -or $_.Path -like '*\\OpenAI.Codex_*\\app\\ChatGPT.exe' }",
    "$version=if($p){$p.Version.ToString()}else{(Split-Path (Split-Path $exe -Parent) -Leaf)}",
    "[pscustomobject]@{exe=$exe; running=[bool]$busy; version=$version} | ConvertTo-Json -Compress"
  ].join('; ')));
  if (check) {
    new (require('node:vm').Script)(source());
    const [art, video] = resources();
    console.log('Assets (bytes)', Buffer.from(art,'base64').length, Buffer.from(video,'base64').length);
    return report('validated: ' + app.version + ', already running: ' + app.running);
  }
  if (app.running) return report('already-running',
    '请先保存工作，从托盘或应用菜单完全退出 Codex，再打开「晴风与星旅」。不会关闭或修改您现在的窗口。');
  report('starting');
  const pipe = openPipe(app.exe, []);
  const deadline = Date.now() + 55000;
  while (!pipe.closed && Date.now() < deadline) {
    const { targetInfos } = await pipe.call('Target.getTargets');
    for (const target of targetInfos) {
      if (target.type !== 'page' || !desktopURL(target.url)) continue;
      let session, watching = false;
      try {
        session = await attach(pipe, target.targetId);
        const state = await mount(session.command);
        if (state) {
          try {
            await watchReload(session, report);
            watching = true;
          } catch { /* The initial theme still works without reload events. */ }
          return report(state);
        }
      } catch {
        // The login screen may have just been replaced by the workspace.
      } finally {
        if (session && !watching) await session.detach().catch(() => {});
      }
    }
    await sleep(850);
  }
  report('no-matching-window','未找到兼容的 Codex 主窗口。可继续使用原版；没有修改安装包。');
}
main().catch(() => {
  report('unavailable','未能启动独立主题。请核对 Codex 安装或本地管道支持。没有启用网络调试端口。');
  process.exitCode = 1;
});
