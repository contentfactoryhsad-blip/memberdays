// Main Theme 팔레트 썸네일 — 빌더 기본 글자(builder-app.js 의 text 기본값)로 그린 컷(#bannerComp)에서 타일 창을 잘라 저장한다
// 글자 기본값을 바꾸면 dev 서버(3013)를 띄운 채 node scripts/kv-thumbs.mjs 로 다시 굽는다 (build-assets.sh 를 다시 돌리면 원본 글자 컷으로 돌아간다 — 그 뒤에 이걸 돌린다)
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const OUT = process.argv[2] || new URL('../public/assets/new-year/image', import.meta.url).pathname;
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new','--disable-gpu','--remote-debugging-port=9338','--window-size=1920,1080',`--user-data-dir=${process.env.TMPDIR}/cdp-prof4`,'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let t; for (let i = 0; i < 40; i++) { try { t = await (await fetch('http://127.0.0.1:9338/json')).json(); break; } catch { await sleep(250); } }
const ws = new WebSocket(t.find(x => x.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const pend = new Map();
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m.result ?? m.error); pend.delete(m.id); } };
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async x => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.value;
await send('Runtime.enable'); await send('Page.enable');
// 에디션(주소 ?edition=) × 톤(Main Theme 의 첫째·둘째 칸) — 파일 이름은 builder-app.js 의 에셋 id 와 같다
for (const [edition, suffix] of [['new-year', ''], ['lunar', '-lunar']]) {
await send('Page.navigate', { url: `http://localhost:3013/builder.html?edition=${edition}` }); await sleep(3000);
for (const [n, tone] of [[0, ''], [1, '-dark']]) {
  await ev(`document.querySelectorAll("#palette .tb-cell")[${n}].click()`); await sleep(4000);
  const url = await ev(`(async () => {
    await document.fonts.ready;
    const c = document.querySelector('#bannerComp');
    const W = c.width, H = c.height;
    const o = document.createElement('canvas'); o.width = 560; o.height = 336;
    const x = o.getContext('2d'); x.imageSmoothingQuality = 'high';
    x.drawImage(c, W * 0.2911, H * 0.375, W * 0.4178, H * 0.25, 0, 0, 560, 336); // view 가운데 1200:718 (build-assets.sh 의 tile 과 같다)
    return W + 'x' + H + '|' + o.toDataURL('image/jpeg', 0.88);
  })()`);
  const [size, data] = url.split('|');
  writeFileSync(`${OUT}/kv-01${suffix}${tone}-thumb.jpg`, Buffer.from(data.split(',')[1], 'base64'));
  console.log(`kv-01${suffix}${tone}`, 'from', size);
}
}
ws.close(); chrome.kill();
