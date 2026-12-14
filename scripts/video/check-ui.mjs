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
await ev(`document.querySelector('[data-id="video-joinmember"]').click()`);
await sleep(2500);
// 장면 1 로 이동: 첫 문구 칸 포커스
await ev(`document.querySelector('[data-vd-text="free"]').click()`);
await sleep(1200);
await shot('ui-1');
console.log('video:', await ev(`(() => { const v = document.querySelector('#vdVideo'); return JSON.stringify({ rs: v.readyState, ns: v.networkState, err: v.error && v.error.code, t: v.currentTime, src: v.currentSrc, canH264: v.canPlayType('video/mp4; codecs="avc1.640028"') }); })()`));
// 문구 수정
await ev(`(() => { const i = document.querySelector('[data-vd-text="free"]'); i.value = 'Free Installation'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await sleep(600);
await shot('ui-2');
// 사이즈 탭 1920x1080 + 장면 3
await ev(`document.querySelector('[data-vd-size="1920x1080"]').click()`);
await sleep(1500);
await ev(`document.querySelector('[data-vd-text="lgcom"]').click()`);
await sleep(1200);
await shot('ui-3');
console.log('download label:', await ev(`document.querySelector('#downloadLabel').textContent + ' disabled=' + document.querySelector('#download').disabled`));
console.log(logs.join('\n'));
ws.close(); chrome.kill();
process.exit(0);
