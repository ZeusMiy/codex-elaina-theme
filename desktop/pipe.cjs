'use strict';
// Chromium's parent/child pipe only. No listening port or attachment to
// existing desktops. Forward only a reload signal for the selected window.
const { spawn } = require('node:child_process');
const { StringDecoder } = require('node:string_decoder');
function openPipe(exe, args, onTestEvent) {
  const child = spawn(exe, [...args, '--remote-debugging-pipe'], {
    windowsHide: args.includes('--headless=new'), stdio: ['pipe', 'pipe', 'pipe', 'pipe', 'pipe']
  });
  child.stdout.resume();
  child.stderr.resume();
  const [send, receive] = child.stdio.slice(3);
  const decoder = new StringDecoder('utf8');
  let rest = '', serial = 0, closed = false;
  const requests = new Map();
  const loads = new Map();
  function close() {
    closed = true;
    loads.clear();
    for (const request of requests.values()) request.reject(Error('pipe closed'));
    requests.clear();
  }
  child.once('error', close);
  child.once('exit', close);
  send.on('error', close);
  receive.on('error', close);
  receive.on('end', close);
  receive.on('data', chunk => {
    const records = (rest + decoder.write(chunk)).split('\0');
    rest = records.pop();
    for (const str of records) {
      if (!str) continue;
      let msg;
      try { msg = JSON.parse(str); } catch { continue; }
      if (!msg.id && onTestEvent && args.includes('--headless=new')) onTestEvent(msg);
      if (msg.method === 'Page.loadEventFired') loads.get(msg.sessionId)?.();
      if (msg.method === 'Target.detachedFromTarget') loads.delete(msg.params.sessionId);
      const task = requests.get(msg.id);
      if (!task) continue;
      requests.delete(msg.id);
      if (msg.error) task.reject(Error('command failed: ' + task.method));
      else task.resolve(msg.result);
    }
  });
  function call(method, params = {}, sessionId) {
    if (closed) return Promise.reject(Error('pipe closed'));
    const id = ++serial;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        requests.delete(id);
        reject(Error('timed out: ' + method));
      }, 16000);
      requests.set(id, { method,
        resolve: result => { clearTimeout(timer); resolve(result); },
        reject: error => { clearTimeout(timer); reject(error); }
      });
      send.write(JSON.stringify({ id, method, params, sessionId }) + '\0');
    });
  }
  function onLoad(id, listener) {
    loads.set(id, listener);
    return () => loads.delete(id);
  }
  return { child, call, onLoad, get closed() { return closed; } };
}
module.exports = { openPipe };
