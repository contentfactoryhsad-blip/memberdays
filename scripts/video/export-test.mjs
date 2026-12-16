// 설치 없이 크롬 DevTools 프로토콜로: 빌더 열기 → 영상 타일 클릭 → 문구 수정 → 스크린샷
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const S = '/private/tmp/claude-501/s/953090049543/scratchpad';
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ['--headless=new', '--remote-debugging-port=9333', '--window-size=1600,1000', `--user-data-dir=${S}/chrome-prof`, '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let targets;
for (let i = 0; i < 40; i++) { try { targets = await (await fetch('http://127.0.0.1:9333/json')).json(); break; } catch { await sleep(250); } }
const page = targets.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let id = 0; const wait = new Map(); const logs = [];
ws.addEventListener('message', e => {
  const m = JSON.parse(e.data);
  if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); }
  if (m.method === 'Runtime.consoleAPICalled') logs.push(m.params.type + ': ' + m.params.args.map(a => a.value ?? a.description).join(' '));
  if (m.method === 'Runtime.exceptionThrown') logs.push('EXC: ' + JSON.stringify(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text));
});
const send = (method, params = {}) => new Promise(r => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async expr => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
const shot = async name => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${S}/${name}.png`, Buffer.from(r.result.data, 'base64')); };
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'http://localhost:3015/builder.html' });
await sleep(2500);
console.log('tile:', await ev(`!!document.querySelector('[data-id="video-joinmember"]')`));

const VID = process.argv[2], OUT = process.argv[3];
await sleep(2500);
await ev(`document.querySelector('[data-id="${VID}"]').click()`); await sleep(3500);
await ev(`(() => { window.__href = null; HTMLAnchorElement.prototype.click = function () { window.__href = this.href; }; window.alert = m => { window.__err = m; }; })()`);
const t0 = Date.now();
await ev(`document.querySelector('#download').click()`);
for (let i = 0; i < 600 && !(await ev(`!!(window.__href || window.__err)`)); i++) await sleep(500);
console.log('ms', Date.now() - t0, 'err', await ev(`window.__err || ''`));
await ev(`(async () => { const b = await (await fetch(window.__href)).blob(); const r = new FileReader(); window.__b64 = await new Promise(ok => { r.onload = () => ok(r.result.split(',')[1]); r.readAsDataURL(b); }); return 1; })()`);
const n = await ev(`window.__b64.length`); let b64 = '';
for (let i = 0; i < n; i += 400000) b64 += await ev(`window.__b64.slice(${i}, ${i + 400000})`);
writeFileSync(OUT, Buffer.from(b64, 'base64'));
console.log('bytes', n); chrome.kill(); process.exit(0);
