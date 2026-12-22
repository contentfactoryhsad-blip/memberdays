/**
 * 영상 편집 (2026-12-14 시험) — 문구 없는 바탕 영상 + 브라우저가 그리는 문구.
 *
 * 바탕 영상(plate)은 AE 원본에서 텍스트 레이어만 끄고 렌더한 것이다 (source/05-joinmember/plate).
 * 문구 기본값(data.json)은 AE 텍스트 레이어와, 원본·바탕 영상을 비교해 잰 글자 자리에서 왔다.
 *   cx       : 줄 가운데 x (영상 픽셀)        baseline : 글자 바닥선 y
 *   px       : 글자 크기                       weight   : 300 Light · 400 Regular · 600 Semibold
 *   tIn/tOut : 원본에서 문구가 보이던 시간(초) — 그대로 쓰되 등장은 페이드 (원본의 글리치 효과는 쓰지 않는다)
 *   text 안의 **굵게** 는 Semibold 로 그린다 (Only at **LG.com**)
 *
 * 사용자가 고치는 값 (edits):
 *   text[id]          : 문구 — 모든 사이즈 공통
 *   scale[id]         : 글자 크기 % — 모든 사이즈 공통
 *   off[size][id]     : 위치 이동 [dx, dy] 영상 픽셀 — 사이즈마다 따로 (구도가 다르니까)
 * 다운로드는 문구마다 투명 PNG 를 만들어 서버(/api/video/render)로 보내고, ffmpeg 가 같은 시간·페이드로 얹어 mp4 를 돌려준다.
 */

import { importFromUrl, importFromFile, editProduct } from './productImportFlow.js';
import { loadImage } from './productApi.js';
import { DEFAULT_FX, cloneFx, createBackground, drawProduct } from './composite.js';
import { openAssetLibrary } from './assetLibrary.js';

const DIR = 'assets/memberdays/video';
const FONT = '"LGEI Headline"';
const SIZE_ORDER = ['1080x1920', '1080x1350', '1080x1080', '1920x1080'];

/**
 * 영상 목록 — source/<번호>-<이름> 폴더 순서 그대로 (왼쪽 Dynamic Assets 에 01 부터 가로 버튼으로).
 * key 가 있는 것만 열린다 (public/assets/memberdays/video/<key>/ 를 만든 것). 없으면 "Coming soon"
 */
/** 왼쪽 Dynamic Assets 안의 구역 — source/ 폴더 구성(01-Pre KV · 02-Main KV · 03-Shorts)과 같다 */
export const VIDEO_CATS = [
  { key: 'pre-kv', label: '01-Pre KV' },
  { key: 'main-kv', label: '02-Main KV' },
  { key: 'shorts', label: '03-Shorts' },
];
export const VIDEO_TYPES = [
  { cat: 'pre-kv', no: '01', name: 'pre-kv', key: 'pre-kv', label: 'Pre KV' },
  { cat: 'main-kv', no: '01', name: 'main-kv', key: 'main-kv', label: 'Main KV' },
  { no: '01', name: 'teaser-a', key: 'teaser-a', label: 'Teaser A' },
  { no: '02', name: 'teaser-b', key: 'teaser-b', label: 'Teaser B' },
  { no: '03', name: 'countdown-a', key: 'countdown-a', label: 'Countdown A' },
  { no: '04', name: 'countdown-b', key: 'countdown-b', label: 'Countdown B' },
  { no: '05', name: 'joinmember', key: 'joinmember', label: 'Join Member' },
  { no: '06', name: 'promotion', key: 'promotion', label: 'Promotion' },
  { no: '07', name: 'benefits-a', key: 'benefits', label: 'Benefits' },
  { no: '08', name: 'benefits-b', key: 'benefits-b', label: 'Benefits B' },
  { no: '09', name: 'stanbyme2', key: 'stanbyme2', label: 'StanbyME 2' },
  { no: '10', name: 'xboom', key: 'xboom', label: 'xboom' },
  { no: '11', name: 'cinebeam', key: 'cinebeam', label: 'CineBeam' },
  { no: '12', name: 'gamingmonitor', key: 'gamingmonitor', label: 'Gaming Monitor' },
  { no: '13', name: 'instaview', key: 'instaview', label: 'InstaView' },
  { no: '14', name: 'washingmachine', key: 'washingmachine', label: 'Washing Machine' },
].map(v => ({ cat: 'shorts', ...v, label: v.label || v.name, ready: !!v.key }))
  // Shorts 는 예전 id 그대로 (video-01-teaser-a), 다른 구역은 앞에 구역 이름
  .map(v => ({ ...v, id: v.cat === 'shorts' ? `video-${v.no}-${v.name}` : `video-${v.cat}-${v.no}` }));
export const isVideoId = id => typeof id === 'string' && id.startsWith('video-');

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = s => document.querySelector(s);
const clamp01 = v => Math.max(0, Math.min(1, v));
const fmt = t => `${t.toFixed(2)}s`;

let cur = null; // { type, data, size, edits, sel, raf, drag }
const dataCache = new Map();

export const videoActive = () => !!cur;
export const currentVideoId = () => cur?.type.id ?? null;

async function loadData(type) {
  if (!dataCache.has(type.key)) dataCache.set(type.key, fetch(`${DIR}/${type.key}/data.json`).then(r => r.json()));
  return dataCache.get(type.key);
}

const sizeData = () => cur.data.sizes[cur.size];
/** 화면에 보이는 시각 — poster 가 떠 있으면 poster 를 뽑은 시점 (webassets.sh: 마지막 프레임 — 끝까지 로고가 움직이는 영상이 있어 0.3초 전은 덜 그려진 컷이었다) */
const viewT = video => {
  const s = sizeData(), last = Math.max(0, (s.dur || video.duration || 0) - 0.5 / (s.fps || 30));
  if (!cur.posterOn) return Math.min(video.currentTime, last); // 끝까지 재생하면 currentTime 이 영상 길이(소리가 더 길면 그 너머)라 끝까지 나오는 문구·로고가 꺼졌다 — 마지막 프레임 안으로
  return Math.max(0, (s.dur || video.duration || 0) - 1 / (s.fps || 30));
};
const blankEdits = () => ({ text: {}, scale: {}, off: {}, slot: {}, slotScale: {}, slotFx: {}, slotOff: {}, clip: {}, stickerDel: {}, stickerScale: {}, stickerOff: {}, stickerSwap: {}, stickerRot: {} });

/**
 * 그리드 슬롯 (Promotion 9칸) — data.json sizes[size].slots (scripts/video/promo-slots.py 가 AE 에서 뽑음)
 *   slot: { n: 1~8, rect: [x,y,w,h] 칸 자리, segs: [{ tIn, tOut, kind: 'product'|'fixed', name, src, box? }] }
 *   제품 구간(product)만 바꿀 수 있다 — 사람이 나오는 영상(fixed)은 그대로.
 *   box: 원래 제품이 있던 자리 (바탕 영상 − 제품 뺀 영상 차이) — 새 제품은 이 상자 안에 맞춰 바닥 가운데에.
 * 바꾼 구간: 그 칸을 제품 뺀 영상(empty-<size>.mp4)으로 덮고 새 제품 + 그림자를 그린다.
 * edits.slot["n-k"] = 제품 id (cur.prods 에 이미지), edits.slotScale["n-k"] = 크기 % — 모든 사이즈 공통 (구간 k 는 사이즈마다 같다)
 * edits.slotOff["n-k"] = [dx, dy] 칸 폭·높이 대비 비율 — 미리보기에서 끌어 옮긴 만큼 (사이즈가 달라도 같은 자리)
 */
const slotsOf = () => sizeData().slots || [];
const segKey = (n, k) => `${n}-${k}`;
const slotProd = key => cur.prods.get(cur.edits.slot?.[key]) || null;
/** t 에 보이는 바꾼 구간들 */
function liveSlotSegs(t) {
  const out = [];
  for (const sl of slotsOf()) sl.segs.forEach((g, k) => {
    const P = slotProd(segKey(sl.n, k));
    if (!P) return;
    const [a, z] = segWin(sl, k);
    if (t >= a && t < z) out.push({ sl, g, key: segKey(sl.n, k), P });
  });
  return out;
}
/**
 * 바꾼 구간이 덮는 시간 [a, z]. AE 레이어 in/out 과 실제 프레임이 ±1프레임 어긋나 원래 제품이 한 프레임 비치므로,
 * 안 바꾼 이웃(영상·원래 제품)과 맞닿은 쪽은 SEG_PAD 프레임 더 덮는다. 처음(0)·엔딩 쪽은 정확해서 늘리지 않는다
 */
const SEG_PAD = 2;
function segWin(sl, k) {
  const g = sl.segs[k], pad = SEG_PAD / sizeData().fps;
  let a = g.tIn, z = g.tOut;
  const kept = j => !slotProd(segKey(sl.n, j)) && !clipRunOf(sl, j); // 그대로인 이웃 (영상으로 바꾼 구간은 바꾼 것)
  if (k > 0 && kept(k - 1)) a = Math.max(0, a - pad);
  if (k < sl.segs.length - 1 && kept(k + 1)) z += pad;
  return [a, z];
}

/**
 * 영상 칸 바꾸기 (Promotion) — 사람이 나오는 영상 구간(fixed)을 add 폴더의 다른 영상으로 (scripts/video/clips.py → clips/clips.json).
 *   clips.json slots: { 칸 n: 카테고리 } — 그 칸은 그 카테고리 목록에서만 고른다 (2 게이밍 모니터 · 3 엑스붐 · 4 스탠바이미 · 5 냉장고 · 8 시네빔)
 *   edits.clip[n] = { id, start, scale, off: [dx, dy] } — 모든 사이즈 공통. start = 새 영상에서 보여 줄 구간의 시작(초),
 *   길이는 칸의 영상 구간 그대로 (이어진 fixed 구간을 합친 것). 새 영상이 그보다 짧으면 처음부터 되풀이.
 *   scale = 칸을 꽉 채운 크기 대비 %, off = 칸 폭·높이 대비 옮김 (칸이 비지 않게 늘 막는다)
 * 칸에 영상을 깔면 칸 사이 흰 줄이 덮이므로 data.json grid 값으로 줄을 다시 긋는다 (서버 내보내기도 같다)
 */
const clipCatOf = n => { const c = cur.clips?.slots?.[String(n)]; return c ? cur.clips.cats[c] : null; };
function clipItem(id) {
  for (const c of Object.values(cur.clips?.cats || {})) { const it = c.items.find(i => i.id === id); if (it) return it; }
  return null;
}
/** 칸의 영상 구간 — 이어진 fixed 구간을 합친 덩어리 중 가장 긴 것 { a, z, k0, k1 } (영상 칸이 아니면 null) */
function clipRun(sl) {
  if (!clipCatOf(sl.n)) return null;
  let best = null, run = null;
  sl.segs.forEach((g, k) => {
    if (g.kind !== 'fixed') { run = null; return; }
    if (run && Math.abs(run.z - g.tIn) < 0.02) { run.z = g.tOut; run.k1 = k; } else run = { a: g.tIn, z: g.tOut, k0: k, k1: k };
    if (!best || run.z - run.a > best.z - best.a) best = run;
  });
  return best;
}
/** 구간 k 가 바꾼 영상 구간 안이면 그 덩어리 */
function clipRunOf(sl, k) {
  if (!cur.edits.clip?.[sl.n]) return null;
  const r = clipRun(sl);
  return r && k >= r.k0 && k <= r.k1 ? r : null;
}
const clipOn = n => { const e = cur.edits.clip?.[n]; return e && clipItem(e.id) ? e : null; };
const anyClip = () => slotsOf().some(sl => clipOn(sl.n) && clipRun(sl));
/** 새 영상에서 고를 수 있는 시작 범위 [0, max] */
const clipMaxStart = (sl, it) => Math.max(0, it.dur - (clipRun(sl).z - clipRun(sl).a));
/** 원본 영상 시각 t → 새 영상 시각 */
function clipSrcT(sl, e, it, t) {
  const r = clipRun(sl), L = r.z - r.a, u = Math.max(0, t - r.a);
  if (it.dur >= L) return Math.min(it.dur - 0.001, Math.min(e.start || 0, clipMaxStart(sl, it)) + u);
  return u % it.dur; // 짧으면 되풀이
}
/** 칸에 그릴 자리 [x, y, w, h] — 칸을 꽉 채우고(cover) scale 만큼 키워, off 만큼 옮긴다 (칸이 비지 않게 막는다) */
function clipRect(sl, e, it) {
  const [x, y, w, h] = sl.rect;
  const k = Math.max(w / it.w, h / it.h) * (e.scale || 100) / 100;
  const dw = it.w * k, dh = it.h * k;
  const [ox, oy] = e.off || [0, 0];
  const cx = Math.max(x + w - dw, Math.min(x, x + (w - dw) / 2 + ox * w));
  const cy = Math.max(y + h - dh, Math.min(y, y + (h - dh) / 2 + oy * h));
  return [cx, cy, dw, dh];
}
/** 옮김을 칸이 비지 않는 범위로 */
function clampClipOff(sl, e, it) {
  const [x, y, w, h] = sl.rect, [cx, cy, dw, dh] = clipRect(sl, e, it);
  e.off = [(cx - (x + (w - dw) / 2)) / w, (cy - (y + (h - dh) / 2)) / h].map(v => Math.round(v * 10000) / 10000);
}
/** 칸 사이 흰 줄 다시 긋기 — 칸 안에 걸친 것만 */
function paintGrid(ctx, [x, y, w, h], ox = 0, oy = 0) {
  const g = sizeData().grid;
  if (!g) return;
  for (const [px, a] of g.x) if (px >= x && px < x + w) { ctx.fillStyle = `rgba(255,255,255,${a})`; ctx.fillRect(px - ox, y - oy, 1, h); }
  for (const [py, a] of g.y) if (py >= y && py < y + h) { ctx.fillStyle = `rgba(255,255,255,${a})`; ctx.fillRect(x - ox, py - oy, w, 1); }
}
/** 미리보기용 숨은 <video> — 칸마다 하나 (영상이 바뀌면 새로) */
function clipVideo(n, it) {
  cur.clipVids ||= new Map();
  const src = `${DIR}/${cur.type.key}/${it.src}`;
  let v = cur.clipVids.get(n);
  if (v?.dataset.src === src) return v;
  if (v) { v.pause(); v.removeAttribute('src'); v.load(); }
  v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto'; v.dataset.src = src; v.src = src;
  cur.clipVids.set(n, v);
  return v;
}
/**
 * 스티커 (Benefits A/B) — 바탕 영상에 구워진 스티커를 지우고·옮기고·키운다 (scripts/video/stickers.py → data.json sizes[size].stickers).
 *   스티커마다 프레임별로 잘라 둔 판(sheet) + 그 프레임의 영상 안 자리 → 원래 모습·움직임 그대로 다시 그릴 수 있다.
 *   edits.stickerDel[id] = true (지움) · stickerScale[id] = % (모든 사이즈 공통) · stickerOff[size][id] = [dx, dy] 영상 px (사이즈마다)
 * 바꾼 스티커가 보이는 프레임엔 그 자리를 스티커 없는 바탕(empty-<size>.mp4)으로 덮고, 그 자리에 걸친 스티커를 모두 다시 그린다
 */
const stickersOf = () => linkStickers(sizeData());
/**
 * AE 에서 한 스티커가 두 레이어로 나뉘어 이어지는 것 (같은 종류, 앞 조각이 끝나는 프레임에 뒤 조각이 시작 — Benefits A 화살표 등) — 한 스티커로 다룬다.
 * 뒤 조각은 key = 앞 조각 id. 지우기·옮기기·크기·교체는 key 하나에 저장해 두 조각에 같이 걸리고, 목록엔 앞 조각만 (dn = 보이는 번호)
 */
function linkStickers(s) {
  const sts = s.stickers || [];
  if (s._linked) return sts;
  const end = st => st.f0 + st.frames.length;
  let dn = 0;
  for (const st of [...sts].sort((a, b) => a.f0 - b.f0 || a.n - b.n)) {
    const head = sts.find(q => q !== st && q.key === q.id && !q.logo && stkStem(q) === stkStem(st) && st.f0 <= end(q) && end(q) <= st.f0 + 2 && q.f0 < st.f0);
    st.key = head && !st.logo ? head.key : st.id;
    if (st.key === st.id) st.dn = ++dn;
    else { st.dn = head.dn; head.f1 = Math.max(head.f1 || end(head), end(st)); }
  }
  for (const st of sts) st.f1 ||= end(st);
  s._linked = true;
  return sts;
}
const kid = id => stickersOf().find(q => q.id === id)?.key || id;
const stkDel = id => !!cur.edits.stickerDel?.[kid(id)];
const frameIdx = t => Math.floor(t * sizeData().fps + 1e-3);
const stkHidden = f => f && f[6] === -1; // 원래 영상에선 위 레이어에 가려 안 보이는 프레임
const stickerFrame = (st, t) => { const f = st.frames[frameIdx(t) - st.f0]; return f && !stkHidden(f) ? f : null; };
/**
 * 화면 가장자리에 걸려 잘린 프레임 → 잘리지 않은 모습으로 — 가장 가까운 안 잘린 프레임 그림을, 잘린 쪽 반대편 가장자리에 맞춰 놓는다.
 * 스티커는 카메라가 움직이며 화면 밖으로 나가 잘렸을 뿐이라, 옮기면 잘린 자국이 화면 가운데까지 따라왔다. 안 옮긴 것은 화면 끝이 자연스럽게 자른다
 */
function fullFrames(st) {
  if (st._full) return st._full;
  const { w: W, h: H } = sizeData();
  const edge = f => f && (f[4] <= 1 || f[5] <= 1 || f[4] + f[2] >= W - 1 || f[5] + f[3] >= H - 1);
  return (st._full = st.frames.map((f, i) => {
    if (!edge(f)) return f;
    let g = null;
    for (let d = 1; d < st.frames.length && !g; d++) for (const j of [i - d, i + d]) { const q = st.frames[j]; if (q && !edge(q) && !stkHidden(q)) { g = q; break; } }
    if (!g) return f;
    const [, , w, h, x, y] = f, gw = g[2], gh = g[3];
    const L = x <= 1, R = x + w >= W - 1, T = y <= 1, B = y + h >= H - 1;
    const nx = L && !R ? x + w - gw : !L && R ? x : x + (w - gw) / 2;
    const ny = T && !B ? y + h - gh : !T && B ? y : y + (h - gh) / 2;
    return [g[0], g[1], gw, gh, nx, ny];
  }));
}
/** 그릴 프레임 — 바꾼 스티커는 잘리지 않은 모습 */
const stkFrame = (st, t) => { const i = frameIdx(t) - st.f0, f = st.frames[i]; return f && !stkHidden(f) ? (stkChanged(st) ? fullFrames(st)[i] : f) : null; };
const stkScale = id => cur.edits.stickerScale?.[kid(id)] ?? 100;
const stkOff = id => cur.edits.stickerOff?.[cur.size]?.[kid(id)] || [0, 0];
const stkRot = id => cur.edits.stickerRot?.[kid(id)] || 0; // 회전 (도, 시계 방향 +) — 모든 사이즈 공통
/** 점 (x, y) 를 (cx, cy) 둘레로 deg 만큼 돌린 자리 */
const rotPt = (x, y, cx, cy, deg) => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), dx = x - cx, dy = y - cy; return [cx + dx * c - dy * s, cy + dx * s + dy * c]; };
/** 칸 r 을 가운데 둘레로 deg 돌렸을 때 감싸는 칸 — 다운로드 자리 넓히기 */
function rotBox(r, deg) {
  if (!deg) return r;
  const cx = r[0] + r[2] / 2, cy = r[1] + r[3] / 2, ps = [[r[0], r[1]], [r[0] + r[2], r[1]], [r[0], r[1] + r[3]], [r[0] + r[2], r[1] + r[3]]].map(([x, y]) => rotPt(x, y, cx, cy, deg));
  const xs = ps.map(q => q[0]), ys = ps.map(q => q[1]), x0 = Math.min(...xs), y0 = Math.min(...ys);
  return [x0, y0, Math.max(...xs) - x0, Math.max(...ys) - y0];
}
const stkSwap = id => cur.edits.stickerSwap?.[kid(id)] || null; // 바꿔 넣은 스티커 종류 (stem — 'sticker12')
const stkChanged = st => stkDel(st.id) || stkScale(st.id) !== 100 || !!stkRot(st.id) || stkOff(st.id).some(Boolean) || !!stkSwap(st.id);
const stkStem = st => st.id.split('#')[0];
/** 스티커 종류마다 대표 모습 (가장 크게 보이는 프레임) — 교체 목록·썸네일 */
/** 로고가 다 나타난 프레임 — 투명도(op)가 있으면 가장 또렷한 것 (Join Member 첫 로고는 끝에 번지며 밀려 나간다), 없으면 첫 로고는 처음·끝 로고는 마지막 */
function logoBestIdx(st) {
  if (st.op) { // 거의 다 또렷한 프레임 중 처음 — 그 뒤에 카메라가 다가가 커지는 프레임(Main KV)이 기준이 되지 않게
    const m = Math.max(...st.op.filter((v, i) => st.frames[i])), b = st.op.findIndex((v, i) => st.frames[i] && v >= m * 0.97);
    return Math.max(0, b);
  }
  if (st.f0 === 0) return st.frames.findIndex(Boolean);
  for (let i = st.frames.length - 1; i >= 0; i--) if (st.frames[i]) return i;
  return 0;
}
function stkBest(st) {
  if (st.logo) return st._last ||= st.frames[logoBestIdx(st)]; // 로고는 다 나타난 모습
  return st.frames.filter(Boolean).reduce((m, f) => (f[2] * f[3] > m[2] * m[3] ? f : m));
}
/**
 * 로고 (scripts/video/logo.py) — 스티커 하나처럼 (id 'logo', logo: true). 바꿔 넣을 수 있는 건 나라별 흰색 로고 (_logos/<stem>.png).
 * 나라 로고는 원래 로고가 다 나타난 모습(가장 큰 프레임) 자리 안에 비율 맞춰, 원래 로고가 나오는 때부터 서서히 나타난다
 */
const LOGO_BG = '#c0272d'; // 썸네일 바탕 (영상 빨강)
const LOGO_KINDS = [{ stem: 'hu-1', label: 'Hungary 1', name: 'Hungary', sub: 'Version 1' }, { stem: 'hu-2', label: 'Hungary 2', name: 'Hungary', sub: 'Version 2' },
  { stem: 'th-1', label: 'Thailand 1', name: 'Thailand', sub: 'Version 1' }, { stem: 'th-2', label: 'Thailand 2', name: 'Thailand', sub: 'Version 2' }];
const LOGO_FADE = 0.6, LOGO_DELAY = 0.35, LOGO_OUT = 0.4; // 초 — 원래 로고가 나오고 조금 뒤(원 전환이 화면을 덮은 뒤)부터 서서히
function logoKinds(st) {
  const o = cur.logoSt ||= {};
  return [{ stem: 'logo', st, fr: stkBest(st), label: 'Default', name: 'Default', sub: 'LG Member Days' }, ...LOGO_KINDS.map(k => {
    const ls = o[k.stem] ||= { sheet: `../_logos/${k.stem}.png` }, im = stkImg(ls);
    return { ...k, st: ls, fr: im ? [0, 0, im.naturalWidth, im.naturalHeight] : [0, 0, 1, 1], country: true };
  })];
}
/** 나라 로고 글자 애니메이션 (_logos/anim/anim.json — 로고마다 시트 프레임·여백·배율) */
let LOGO_ANIM = null, LOGO_ANIM_P = null;
function logoAnimLoad() {
  return (LOGO_ANIM_P ||= fetch(`${DIR}/_logos/anim/anim.json`).then(r => r.json()).catch(() => ({})).then(j => (LOGO_ANIM = j)));
}
function logoAnim(stem) { logoAnimLoad(); return LOGO_ANIM?.[stem] || null; }
const logoSticker = () => stickersOf().find(st => st.logo);
/** 목록·카드 이름 — 로고가 둘 이상이면 Logo 1 (처음) · Logo 2 (끝) */
const stkName = st => st.logo ? (stickersOf().filter(q => q.logo).length > 1 ? `Logo ${st.dn}` : 'Logo') : `Sticker ${st.dn}`;
/** 교체 목록 — 로고면 나라 로고들, 아니면 이 영상의 스티커 종류들 */
function stkKinds(st) {
  if (st?.logo) return logoKinds(st);
  const m = new Map();
  for (const st of stickersOf()) {
    if (st.logo) continue;
    const k = stkStem(st), b = stkBest(st), o = m.get(k);
    if (!o || b[2] * b[3] > o.fr[2] * o.fr[3]) m.set(k, { stem: k, st, fr: b });
  }
  return [...m.values()];
}
const allKinds = () => { const lg = logoSticker(); return lg ? [...stkKinds(), ...logoKinds(lg)] : stkKinds(); };
const kindOf = stem => allKinds().find(k => k.stem === stem);
/** 스티커 한 프레임 그리기 — 바꿔 넣었으면 그 종류의 대표 모습을 원래 자리 안에 비율 맞춰 */
/** 한 스티커(이어진 조각 모두)에서 가장 크게 보이는 프레임 — 바꿔 넣은 스티커 크기의 기준 */
function groupBest(st) {
  if (st._gb) return st._gb;
  const fs = stickersOf().filter(q => q.key === st.key).flatMap(q => fullFrames(q).filter((f, i) => f && !stkHidden(q.frames[i])));
  return (st._gb = fs.reduce((m, f) => (f[2] * f[3] > m[2] * m[3] ? f : m)));
}
function drawSticker(ctx, st, fr, r, ox = 0, oy = 0) {
  const deg = stkRot(st.id);
  if (!deg) return drawSticker0(ctx, st, fr, r, ox, oy);
  const cx = r[0] + r[2] / 2 - ox, cy = r[1] + r[3] / 2 - oy;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(deg * Math.PI / 180); ctx.translate(-cx, -cy);
  drawSticker0(ctx, st, fr, r, ox, oy);
  ctx.restore();
}
/** 흰 그림을 한 가지 색으로 — 알파는 그대로 */
const TINTED = new Map();
function tinted(im, color) {
  const key = im.src + color;
  let c = TINTED.get(key);
  if (!c) {
    c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
    const x = c.getContext('2d'); x.drawImage(im, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height);
    TINTED.set(key, c);
  }
  return c;
}
/** 바꿔 넣은 나라 로고가 놓이는 자리 [x, y, w, h] — 다 나타난 원래 로고 자리 안에 비율 맞춰 가운데. 나라 로고가 아니면 null */
function logoFit(st) {
  const sw = st.logo && stkSwap(st.id), kind = sw && kindOf(sw);
  if (!kind?.country) return null;
  const R = stkRect(st, stkBest(st)), f = kind.fr, k = Math.min(R[2] / f[2], R[3] / f[3]), w = f[2] * k, h = f[3] * k;
  return [R[0] + (R[2] - w) / 2, R[1] + (R[3] - h) / 2, w, h];
}
function drawSticker0(ctx, st, fr, r, ox = 0, oy = 0) {
  const sw = stkSwap(st.id), kind = sw && kindOf(sw);
  if (kind?.country) { // 나라 로고 — 다 나타난 로고 자리 안에, 나오는 때부터 서서히
    const im0 = stkImg(kind.st); if (!im0) return;
    const im = st.tint ? tinted(im0, st.tint) : im0; // 원래 로고가 흰색이 아니면 그 색으로 (Countdown — 빨간 로고)
    const R = stkRect(st, stkBest(st)), f = kind.fr, [, , w, h] = logoFit(st), k = w / f[2];
    const fps = sizeData().fps, t = cur.drawT ?? 0;
    // 첫 로고(영상 처음부터 있다가 나가는 것) — 처음부터 보이다 원래 로고가 나갈 때 서서히 사라진다 · 끝 로고 — 서서히 나타난다
    // 원래 로고가 그림 한 장 + 투명도로만 나오는 영상(op) — 프레임마다 그 투명도 그대로
    const X = R[0] + (R[2] - w) / 2 - ox, Y = R[1] + (R[3] - h) / 2 - oy;
    // 원래 로고가 글자가 하나씩 솟아오르는 애니메이션이면 (st.anim = 그 시작 프레임) — 나라 로고도 AE 에서 같은 움직임으로 렌더한 것을 (logo_anim.py)
    const an = st.anim != null && logoAnim(kind.stem), ka = an ? Math.round(t * fps - st.anim) : -1;
    const animFrame = (fa, alpha = 1) => { // 렌더한 글자 애니메이션 한 프레임 — 다 나타난 로고 자리에
      const sh = fa && stkImg(kind.st, `../_logos/anim/${kind.stem}.webp`);
      if (!sh) return;
      const q = k / an.k; // 렌더 시트 px → 화면 px
      ctx.save(); ctx.globalAlpha *= alpha;
      ctx.drawImage(sh, fa[0], fa[1], fa[2], fa[3], X - an.padX * k + fa[4] * q, Y - an.padTop * k + fa[5] * q, fa[2] * q, fa[3] * q);
      ctx.restore();
    };
    if (an && ka < an.frames.length) { animFrame(ka >= 0 && an.frames[ka]); return; }
    const a = an ? (st.op ? (st.op[Math.floor(t * fps + 1e-3) - st.f0] ?? 0) / Math.max(...st.op) : 1)
      : st.op ? (st.op[Math.floor(t * fps + 1e-3) - st.f0] ?? 0)
      : st.f0 === 0 ? 1 : clamp01((t - st.f0 / fps - LOGO_DELAY) / LOGO_FADE);
    if (a <= 0) return;
    // 글자 애니메이션 로고가 다 나타난 뒤 — 원래 로고가 커지거나 밀려 나가면 (Main KV 첫 로고 확대, Join Member 첫 로고 옆으로) 그 높이·가운데를 따라간다
    // 크기는 높이 비율로, 자리는 화면 끝에 잘리지 않은 쪽 끝으로 (Main KV 첫 로고는 커지며 화면 밖으로 잘린다), 커진 만큼 흐리게 (카메라 초점)
    let [dx, dy, ds, blur] = [X, Y, 1, 0];
    if (an) {
      const i = Math.floor(t * fps + 1e-3) - st.f0, cf = st.frames[i], b = stkBest(st);
      if (cf && !stkHidden(cf) && i > logoBestIdx(st)) {
        const { w: W, h: H } = sizeData(), [, , fw, fh, fx, fy] = cf;
        const gs = fh / b[3], gw = b[2] * gs, gh = b[3] * gs;
        const cL = fx <= 1, cR = fx + fw >= W - 1, cT = fy <= 1, cB = fy + fh >= H - 1;
        const cx = cL && !cR ? fx + fw - gw / 2 : !cL && cR ? fx + gw / 2 : fx + fw / 2;
        const cy = cT && !cB ? fy + fh - gh / 2 : !cT && cB ? fy + gh / 2 : fy + fh / 2;
        const C = stkRect(st, [0, 0, gw, gh, cx - gw / 2, cy - gh / 2]);
        ds = C[3] / R[3]; dx = C[0] + C[2] / 2 - w * ds / 2 - ox; dy = C[1] + C[3] / 2 - h * ds / 2 - oy;
        blur = Math.max(0, ds - 1.05) * h * 0.04;
      }
    }
    // 첫 로고(Pre KV) — 원래 로고가 왼쪽으로 밀려 나가는 만큼 (오른쪽 끝을 따라 — 화면 밖은 잘려 왼쪽 끝은 못 믿는다), 움직임만큼 흐리게
    // 끝까지 남는 로고(끝 로고)는 애니메이션 마지막 프레임을 그 자리에 그대로 — 원래 로고가 나타나며 살짝 옆으로 가다 멈춰,
    // 그걸 따라가면 애니메이션이 끝나는 순간 9px 쯤 튀었다 (Main KV 끝 로고). 커지거나 밀려 나가는 첫 로고는 위에서 따라간다
    const toEnd = st.f0 + st.frames.length >= Math.floor(sizeData().dur * fps) - 1;
    if (an && toEnd && Math.abs(ds - 1) < 0.005) { animFrame(an.frames.at(-1), a); return; }
    let vx = 0;
    if (!an && !st.op && st.f0 === 0) {
      const i = Math.floor(t * fps + 1e-3) - st.f0, b0 = st.frames[logoBestIdx(st)], right = q => q && !stkHidden(q) ? q[4] + q[2] : null;
      const r = right(st.frames[i]), rp = right(st.frames[i - 1]);
      if (r != null && b0) { dx += (r - right(b0)) * (R[2] / b0[2]); if (rp != null) vx = (r - rp) * (R[2] / b0[2]); }
    }
    ctx.save(); ctx.globalAlpha *= a;
    if (blur > 0.5) ctx.filter = `blur(${blur.toFixed(1)}px)`;
    if (Math.abs(vx) > 3) {
      const n = Math.min(12, Math.ceil(Math.abs(vx) / 3));
      ctx.globalAlpha *= 1.6 / n;
      for (let j = 0; j < n; j++) ctx.drawImage(im, 0, 0, f[2], f[3], dx - vx * (j / (n - 1) - 0.5), dy, w * ds, h * ds);
    } else ctx.drawImage(im, 0, 0, f[2], f[3], dx, dy, w * ds, h * ds);
    ctx.restore();
    return;
  }
  if (kind) {
    // 바꿔 넣은 스티커 — 크기는 원래 스티커가 가장 크게 보일 때 칸 하나로 고정 (프레임마다 칸에 맞추면 원래 것이 기울어 칸 모양이 바뀔 때마다 꿀렁였다).
    // 원래 것이 튀어나오며 커지는 동안만 그만큼 작게 (가로·세로 중 더 찬 쪽 비율), 자리는 지금 프레임 가운데
    const im = stkImg(kind.st); if (!im) return;
    const B = groupBest(st), u = stkScale(st.id) / 100, f = kind.fr;
    const grow = Math.min(1, Math.max(fr[2] / B[2], fr[3] / B[3]));
    const k = Math.min(B[2] * u / f[2], B[3] * u / f[3]) * grow, w = f[2] * k, h = f[3] * k;
    ctx.drawImage(im, f[0], f[1], f[2], f[3], r[0] + (r[2] - w) / 2 - ox, r[1] + (r[3] - h) / 2 - oy, w, h);
    return;
  }
  if (fr.length >= 8 && st.occ && !stkChanged(st)) { // 일부 가린 모습 (안 바꾼 것만 — 옮긴 것은 온전히)
    const om = stkImg(st, st.occ); if (om) { ctx.drawImage(om, fr[6], fr[7], fr[2], fr[3], r[0] - ox, r[1] - oy, r[2], r[3]); return; }
  }
  const im = stkImg(st); if (!im) return;
  ctx.drawImage(im, fr[0], fr[1], fr[2], fr[3], r[0] - ox, r[1] - oy, r[2], r[3]);
}
const anyStickerChanged = () => stickersOf().some(stkChanged);
/** 프레임 f 의 그릴 자리 [x, y, w, h] — 그 프레임 스티커 가운데를 기준으로 키우고 옮긴다 */
function stkRect(st, fr) {
  const k = stkScale(st.id) / 100, [ox, oy] = stkOff(st.id);
  if (st.logo) { const b = stkBest(st), bx = b[4] + b[2] / 2, by = b[5] + b[3] / 2, [, , w, h, x, y] = fr; return [bx + (x - bx) * k + ox, by + (y - by) * k + oy, w * k, h * k]; }
  const [, , w, h, x, y] = fr, cx = x + w / 2 + ox, cy = y + h / 2 + oy;
  return [cx - w * k / 2, cy - h * k / 2, w * k, h * k];
}
function stkImg(st, sheet = st.sheet) {
  cur.stkImgs ||= new Map();
  let im = cur.stkImgs.get(sheet);
  if (!im) { im = new Image(); im.src = `${DIR}/${cur.type.key}/${sheet}`; cur.stkImgs.set(sheet, im); }
  return im.complete && im.naturalWidth ? im : null;
}
/** 시각 t 에 보이는 (지우지 않은) 스티커 — 위에 있는 것부터 */
function liveStickers(t) {
  return stickersOf().map(st => ({ st, fr: stkFrame(st, t) })).filter(o => o.fr && !stkDel(o.st.id)).sort((a, b) => a.st.z - b.st.z);
}
const overlap = (a, b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
/**
 * 바꾼 스티커 다시 그리기 — 바꾼 스티커(지운 것 포함)의 원래 자리를 덮개(스티커 없는 바탕)로 덮고,
 * 덮은 자리에 걸친 스티커들을 아래부터 다시 그린다 (바꾼 것은 옮기고 키운 자리에). empty: 지금 시각 덮개 프레임
 */
function paintStickers(ctx, empty, t) {
  cur.drawT = t;
  const all = stickersOf().map(st => ({ st, fr: stickerFrame(st, t) })).filter(o => o.fr);
  const covers = all.filter(o => stkChanged(o.st)).map(o => { const [, , w, h, x, y] = o.fr; return [x - 2, y - 2, w + 4, h + 4]; });
  if (!covers.length) return;
  ctx.save();
  ctx.beginPath();
  for (const [x, y, w, h] of covers) ctx.rect(x, y, w, h);
  ctx.clip();
  if (empty) ctx.drawImage(empty, 0, 0);
  ctx.restore();
  // 덮은 자리에 걸친 것 + 바꾼 것(새 자리) — 아래 레이어부터
  for (const { st, fr } of all.sort((a, b) => b.st.z - a.st.z)) {
    if (stkDel(st.id)) continue;
    const changed = stkChanged(st), [, , w, h, x, y] = fr;
    if (!changed && !covers.some(c => overlap(c, [x, y, w, h]))) continue;
    const ff = changed ? stkFrame(st, t) : fr, r = changed ? stkRect(st, ff) : [x, y, w, h];
    if (!changed) { // 안 바꾼 것은 덮은 자리 안만 (밖은 바탕에 이미 있다 — 두 번 그리면 반투명 가장자리가 짙어진다)
      ctx.save(); ctx.beginPath(); for (const [cx, cy, cw, ch] of covers) ctx.rect(cx, cy, cw, ch); ctx.clip();
      drawSticker(ctx, st, fr, r); ctx.restore();
    } else drawSticker(ctx, st, ff, r);
  }
  logoFront(ctx, empty);
}
/** 자리(Countdown) — 원본에선 시계바늘이 로고 위를 지나간다. 바꿔 넣은 나라 로고 위로 바늘을 다시 얹는다 (frontPatch 와 같은 방법) */
function logoFrontRect(st) {
  const L = isSpots() && !stkDel(st.id) && logoFit(st);
  if (!L) return null;
  const { w: W, h: H } = sizeData(), [x, y, w, h] = rotBox(L, stkRot(st.id)), x0 = Math.max(0, Math.floor(x)), y0 = Math.max(0, Math.floor(y));
  const r = [x0, y0, Math.min(W, Math.ceil(x + w)) - x0, Math.min(H, Math.ceil(y + h)) - y0];
  return r[2] > 1 && r[3] > 1 ? r : null;
}
function logoFront(ctx, empty) {
  if (!empty) return;
  for (const st of stickersOf()) {
    const r = stkFrame(st, cur.drawT) && logoFrontRect(st); if (!r) continue;
    const [x, y, w, h] = r, f = frontPatch(w, h, null, empty, x, y); if (f) ctx.drawImage(f, x, y);
  }
}
/** 스티커 없는 영상 위에 스티커 전부 — 아래 레이어부터, 바꾼 것은 옮기고 키운 자리에 */
function paintAllStickers(ctx, t) {
  cur.drawT = t;
  const all = stickersOf().map(st => ({ st, fr: stkFrame(st, t) })).filter(o => o.fr && !stkDel(o.st.id));
  for (const { st, fr } of all.sort((a, b) => b.st.z - a.st.z)) drawSticker(ctx, st, fr, stkChanged(st) ? stkRect(st, fr) : fr.slice(4, 6).concat(fr.slice(2, 4)));
}
/** 고른 스티커 가이드 — 점선 상자 + 네 모서리 + 오른쪽 위 지우기(×) */
const STK_X = 15; // × 반지름 (화면 px)
function stickerGuide(t) {
  if (!cur.stickerSel || cur.guideOff) return null;
  const segs = stickersOf().filter(q => q.key === cur.stickerSel), st = segs.find(q => stkFrame(q, t)) || segs[0], fr = st && !stkDel(st.id) && stkFrame(st, t);
  return fr ? { st, fr, r: logoFit(st) || stkRect(st, st.logo ? stkBest(st) : fr), rot: stkRot(st.id) } : null;
}
const STK_ROT = 30; // 돌리기 손잡이 — 칸 위 가운데에서 떨어진 거리 (화면 px)
/** 돌리기 손잡이 자리 (돌리기 전 칸 기준) */
const stkRotAt = ([x, y, w], unit) => [x + w / 2, y - STK_ROT * unit];
/** 화면 점 → 고른 스티커 칸의 돌리기 전 자리 (손잡이·× 누름 판정용) */
const guideLocal = (g, x, y) => rotPt(x, y, g.r[0] + g.r[2] / 2, g.r[1] + g.r[3] / 2, -g.rot);
/** 가이드 점선 상자 — 어두운 선 위에 흰 점선 (빨강·흰 바탕 어디서든 보이게. 흰 점선만이면 하얀 바탕(Countdown 끝)에서 안 보였다) */
const GUIDE_DARK = 'rgba(0,0,0,.55)';
function guideRect(ctx, x, y, w, h, lw, dash) {
  ctx.save();
  ctx.shadowBlur = 0; ctx.setLineDash([]); ctx.lineWidth = lw; ctx.strokeStyle = GUIDE_DARK; ctx.strokeRect(x, y, w, h);
  ctx.setLineDash(dash); ctx.strokeStyle = '#fff'; ctx.strokeRect(x, y, w, h);
  ctx.restore();
}
function paintStickerGuide(ctx, g, unit) {
  const [x, y, w, h] = g.r, lw = 2 * unit, hs = 9 * unit;
  ctx.save();
  if (g.rot) { const cx = x + w / 2, cy = y + h / 2; ctx.translate(cx, cy); ctx.rotate(g.rot * Math.PI / 180); ctx.translate(-cx, -cy); }
  { // 돌리기 손잡이 — 위 가운데 막대 + 동그라미 (안에 둥근 화살표)
    const [rx, ry] = stkRotAt(g.r, unit), rr = 9 * unit;
    ctx.strokeStyle = GUIDE_DARK; ctx.lineWidth = 3.5 * unit; // 막대·동그라미 테두리를 어둡게 한 겹 (하얀 바탕에서도 보이게)
    ctx.beginPath(); ctx.moveTo(rx, y); ctx.lineTo(rx, ry + rr); ctx.stroke();
    ctx.beginPath(); ctx.arc(rx, ry, rr + 0.75 * unit, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5 * unit; ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 3 * unit;
    ctx.beginPath(); ctx.moveTo(rx, y); ctx.lineTo(rx, ry + rr); ctx.stroke();
    ctx.beginPath(); ctx.arc(rx, ry, rr, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.shadowBlur = 0;
    ctx.strokeStyle = '#FD312E'; ctx.lineWidth = 1.6 * unit; ctx.beginPath(); ctx.arc(rx, ry, rr * 0.5, -Math.PI * 0.9, Math.PI * 0.55); ctx.stroke();
    const ex = rx + rr * 0.5 * Math.cos(Math.PI * 0.55), ey = ry + rr * 0.5 * Math.sin(Math.PI * 0.55);
    ctx.beginPath(); ctx.moveTo(ex - 3 * unit, ey - 1 * unit); ctx.lineTo(ex, ey); ctx.lineTo(ex + 0.5 * unit, ey - 3.2 * unit); ctx.stroke();
  }
  guideRect(ctx, x, y, w, h, lw, [6 * unit, 4 * unit]);
  ctx.setLineDash([]); ctx.shadowBlur = 0;
  for (const [hx, hy] of Object.values(slotHandles(g.r))) {
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#FD312E'; ctx.lineWidth = 1.5 * unit;
    ctx.fillRect(hx - hs / 2, hy - hs / 2, hs, hs); ctx.strokeRect(hx - hs / 2, hy - hs / 2, hs, hs);
  }
  const [cx, cy] = stkXAt(g.r, unit), rr = STK_X * unit;
  ctx.beginPath(); ctx.arc(cx, cy, rr, 0, Math.PI * 2); ctx.fillStyle = '#FD312E'; ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2 * unit; ctx.beginPath();
  const d = rr * 0.4;
  ctx.moveTo(cx - d, cy - d); ctx.lineTo(cx + d, cy + d); ctx.moveTo(cx + d, cy - d); ctx.lineTo(cx - d, cy + d); ctx.stroke();
  ctx.restore();
}
/** × 자리 — 상자 오른쪽 위 모서리 바깥 (영상 밖으로 나가면 안쪽으로) */
function stkXAt([x, y, w], unit) {
  const s = sizeData(), off = (STK_X + 6) * unit;
  return [Math.min(s.w - STK_X * unit, x + w + off * 0.2), Math.max(STK_X * unit, y - off * 0.8)];
}

/** 바꾼 영상 칸을 그린다 — 원본 시각 t 에 맞춰 숨은 영상을 따라 돌린다 */
function paintClips(ctx, video, t) {
  for (const sl of slotsOf()) {
    const e = clipOn(sl.n), r = e && clipRun(sl);
    if (!r) continue;
    const it = clipItem(e.id), v = clipVideo(sl.n, it);
    const pad = 1 / sizeData().fps; // AE 구간 끝과 실제 컷이 한 프레임 어긋나도 원래 영상이 비치지 않게
    const a = Math.max(0, r.a - (r.a > 0 ? pad : 0)), z = r.z + pad;
    if (t < a || t >= z) {
      if (!v.paused) v.pause();
      // 곧 시작하면 첫 프레임을 미리 찾아 둔다
      const st = clipSrcT(sl, e, it, r.a);
      if (Math.abs(v.currentTime - st) > 0.05 && !v.seeking) v.currentTime = st; // 구간 밖에선 늘 시작 프레임에서 기다린다
      // 첫 프레임을 붙잡아 둔다 — 구간에 들어선 첫 프레임에 영상이 아직 안 풀렸어도 원래 영상 대신 이걸 그린다
      if (v.readyState >= 2 && !v.seeking && Math.abs(v.currentTime - st) <= 0.05) {
        cur.clipLast ||= new Map();
        let last = cur.clipLast.get(sl.n);
        if (!last || last.id !== it.id) { last = document.createElement('canvas'); last.width = it.w; last.height = it.h; last.id = it.id; cur.clipLast.set(sl.n, last); }
        last.getContext('2d').drawImage(v, 0, 0, it.w, it.h); last.ok = true;
      }
      continue;
    }
    const want = clipSrcT(sl, e, it, t), d = want - v.currentTime;
    if (video.paused) { if (!v.paused) v.pause(); if (Math.abs(d) > 0.02 && !v.seeking) v.currentTime = want; }
    else {
      if (v.paused) void v.play().catch(() => {});
      if (Math.abs(d) > 0.3 && !v.seeking) v.currentTime = want;
      else v.playbackRate = Math.max(0.85, Math.min(1.15, 1 + d * 2));
    }
    // 찾아가는 중(seek)·아직 안 풀린 순간에 건너뛰면 그 프레임만 원래 영상이 비친다 (이미지↔영상 바뀔 때 깜빡) —
    // 마지막으로 풀린 프레임을 붙잡아 두고, 새 프레임이 없을 땐 그걸 그린다
    cur.clipLast ||= new Map();
    let last = cur.clipLast.get(sl.n);
    if (!last || last.id !== it.id) { last = document.createElement('canvas'); last.width = it.w; last.height = it.h; last.id = it.id; cur.clipLast.set(sl.n, last); }
    if (v.readyState >= 2 && !v.seeking) { last.getContext('2d').drawImage(v, 0, 0, it.w, it.h); last.ok = true; }
    if (!last.ok) continue;
    const [x, y, w, h] = sl.rect, [cx, cy, dw, dh] = clipRect(sl, e, it);
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.drawImage(last, cx, cy, dw, dh);
    paintGrid(ctx, sl.rect);
    ctx.restore();
  }
}
/**
 * 자리(spot) — Countdown 처럼 제품이 한 자리에 계속 있는 영상 (scripts/video/spot-measure.py 가 바탕−제품 뺀 영상 차이로 잼)
 *   white: (03) 이 시각까지 원래 제품은 하얀 실루엣 → 새 제품도 그 전엔 하얀 실루엣으로
 *   show : (04) 제품이 보이는 구간 [[a, z], …] — 그 밖엔 카드가 덮고 있다 (덮개 영상에도 카드가 있어 칸은 늘 덮어도 같다)
 */
function phaseAt(g, t) {
  if (g.white != null && t < g.white) return 'white';
  if (g.show && !g.show.some(([a, z]) => t >= a && t < z)) return 'hidden';
  return 'show';
}
/** 그림자 바탕을 잡을 시각 — 제품이 실제로 보이는 때 (04 는 카드가 걷힌 첫 구간 가운데) */
const bgTime = g => (g.show?.length ? (g.show[0][0] + g.show[0][1]) / 2 : g.white != null ? (g.white + g.tOut) / 2 : (g.tIn + g.tOut) / 2);
const isSpots = () => slotsOf().some(sl => sl.segs.some(g => g.white != null || g.show));
/** 제품 이미지의 하얀 실루엣 (모양만) */
const whiteCache = new WeakMap();
function whiteOf(img) {
  if (whiteCache.has(img)) return whiteCache.get(img);
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const x = c.getContext('2d');
  x.drawImage(img, 0, 0);
  x.globalCompositeOperation = 'source-in';
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  whiteCache.set(img, c);
  return c;
}
const anySlotChanged = () => slotsOf().some(sl => sl.segs.some((g, k) => slotProd(segKey(sl.n, k))));
/** 새 제품을 놓을 자리 [x, y, w, h] — 원래 제품 상자 안에 비율대로, 정가운데 (크기를 바꿔도 가운데 기준으로 커지고 작아진다) */
function productRect(sl, g, img, key) {
  const [x, y, w, h] = sl.rect;
  const [bx, by, bw, bh] = g.box || [x + w * 0.15, y + h * 0.25, w * 0.7, h * 0.5];
  const k = Math.min(bw / img.width, bh / img.height) * (cur.edits.slotScale?.[key] ?? 100) / 100;
  const dw = img.width * k, dh = img.height * k;
  const [ox, oy] = cur.edits.slotOff?.[key] || [0, 0];
  return [bx + bw / 2 - dw / 2 + ox * w, by + bh / 2 - dh / 2 + oy * h, dw, dh];
}
const SCALE_MIN = 20, SCALE_MAX = 300;

/** 멈춘 화면에서 고른 칸의 바꾼 제품 — 끌기·손잡이 대상 */
function pickedSlotSeg(t) {
  if (!cur.slotSel || cur.guideOff) return null;
  return liveSlotSegs(t).find(it => it.sl.n === cur.slotSel && phaseAt(it.g, t) !== 'hidden') || null;
}
/** 손잡이 자리 — nw, ne, sw, se */
function slotHandles([x, y, w, h]) {
  return { nw: [x, y], ne: [x + w, y], sw: [x, y + h], se: [x + w, y + h] };
}
/** 고른 제품 테두리 + 모서리 손잡이 (빌더 제품 선택처럼) */
function paintSlotSelection(ctx, it, unit) {
  const r = productRect(it.sl, it.g, it.P.img, it.key);
  const [x, y, w, h] = it.sl.rect;
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.lineWidth = unit * 1.5; ctx.strokeStyle = '#FD312E';
  ctx.strokeRect(r[0], r[1], r[2], r[3]);
  const hs = unit * 9;
  for (const [hx, hy] of Object.values(slotHandles(r))) {
    ctx.fillStyle = '#fff'; ctx.fillRect(hx - hs / 2, hy - hs / 2, hs, hs);
    ctx.strokeRect(hx - hs / 2, hy - hs / 2, hs, hs);
  }
  ctx.restore();
}
/**
 * 그림자 — 빌더 Product 와 같은 엔진(composite.js: Contact·Floor·Wall). edits.slotFx[key] = fx (없으면 기본값)
 * 벽걸이(에어컨)는 Wall, 나머지는 Floor 로 시작한다.
 */
const SURFACE_HINT = {
  floor: 'Standing on the floor — fridges, washers, TVs on a stand.',
  wall: 'Mounted on the wall — wall TVs, air conditioners.',
  both: 'Standing on the floor in front of a wall.',
};
const defaultSlotFx = g => {
  const fx = cloneFx(DEFAULT_FX);
  if (isSpots()) { fx.contact.on = false; fx.floor.on = false; return fx; } // Countdown — 원본 제품에 그림자가 없다: 기본은 그림자 없이 (패널에서 켤 수 있다)
  if (/air conditioner/i.test(g.name)) fx.surface = 'wall';
  return fx;
};
const fxDefaults = new Map();
function fxOf(key, g) {
  const own = cur.edits.slotFx?.[key];
  if (own) return own;
  const id = `${cur.type.key}|${g.name}`; // 영상마다 기본이 다르다 (Promotion 은 그림자, Countdown 은 없음)
  if (!fxDefaults.has(id)) fxDefaults.set(id, defaultSlotFx(g));
  return fxDefaults.get(id);
}
function fxEdit(key, g) {
  cur.edits.slotFx ||= {};
  return (cur.edits.slotFx[key] ||= defaultSlotFx(g));
}
function segOf(key) {
  const [n, k] = key.split('-').map(Number);
  const sl = slotsOf().find(x => x.n === n);
  return { sl, g: sl?.segs[k] };
}
const getPath = (o, path) => path.split('.').reduce((v, k) => v?.[k], o);
function setPath(o, path, v) {
  const keys = path.split('.'), last = keys.pop();
  keys.reduce((v2, k) => v2[k], o)[last] = v;
}

/**
 * 그림자 색을 잡을 바탕 — 그 구간 가운데 시점의 제품 뺀 영상에서 칸만 잘라 (사이즈·구간마다 한 번).
 * 만드는 중이면 Promise, 다 되면 bg 를 cur.segBg 에 둔다.
 */
function ensureSegBg(sl, g, key) {
  const me = cur, s = sizeData(), id = `${me.size}|${key}`;
  if (me.segBg.has(id)) return me.segBg.get(id);
  const job = (async () => {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto';
    v.src = `${DIR}/${me.type.key}/${s.empty}`;
    await new Promise((ok, no) => {
      v.addEventListener('loadeddata', ok, { once: true });
      v.addEventListener('error', () => no(new Error('Could not load the empty-cell video')), { once: true });
    });
    await seekTo(v, bgTime(g));
    const [x, y, w, h] = sl.rect;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d').drawImage(v, x, y, w, h, 0, 0, w, h);
    v.removeAttribute('src'); v.load();
    const bg = createBackground(c);
    me.segBg.set(id, bg);
    return bg;
  })();
  me.segBg.set(id, job);
  job.catch(() => me.segBg.delete(id));
  return job;
}
const segBgNow = (sl, g, key) => { const b = ensureSegBg(sl, g, key); return b instanceof Promise ? null : b; };

/** 칸 좌표로 옮긴 제품 자리 + fx */
function slotItem(sl, g, key, P) {
  const [x, y] = sl.rect;
  const [px, py, pw, ph] = productRect(sl, g, P.img, key);
  const rect = { x: px - x, y: py - y, w: pw, h: ph };
  return { image: P.img, rect, area: rect, fx: fxOf(key, g) };
}

/**
 * 덮개 조각 — 칸 크기로 잘라, 색을 바탕 영상에 맞추고 (자리면) 가장자리를 부드럽게.
 * 맥 크롬은 화면에 보이는 바탕 <video> 와 숨긴 덮개 <video> 를 다른 길(하드웨어/소프트웨어)로 풀어 같은 파일인데도
 * 색이 몇 단계 다르게 나온다 — 칸이 네모나게 비쳤다. 칸 테두리 띠에서 두 영상 평균색 차이를 재어(0.4초마다) 덮개에 더한다.
 * 내보내기는 서버 ffmpeg 라 이 차이가 없다.
 */
const patchC = document.createElement('canvas');
const sampA = document.createElement('canvas'), sampB = document.createElement('canvas');
sampA.width = sampA.height = sampB.width = sampB.height = 32;
function colorFix(key, [x, y, w, h], src, sx, sy, live) {
  cur.cfix ||= new Map();
  const cf = cur.cfix.get(`${cur.size}|${key}`);
  const video = $('#vdVideo');
  if (!live || !video || video.readyState < 2 || (cf && performance.now() - cf.at < 400)) return cf?.d || null;
  const a = sampA.getContext('2d', { willReadFrequently: true }), b = sampB.getContext('2d', { willReadFrequently: true });
  a.drawImage(video, x, y, w, h, 0, 0, 32, 32);
  b.drawImage(src, sx, sy, w, h, 0, 0, 32, 32);
  const A = a.getImageData(0, 0, 32, 32).data, B = b.getImageData(0, 0, 32, 32).data;
  const sum = [0, 0, 0];
  let n = 0;
  for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) {
    if (i > 1 && i < 30 && j > 1 && j < 30) continue; // 테두리 띠만
    const k = (j * 32 + i) * 4;
    const d0 = A[k] - B[k], d1 = A[k + 1] - B[k + 1], d2 = A[k + 2] - B[k + 2];
    if (Math.abs(d0) + Math.abs(d1) + Math.abs(d2) > 40) continue; // 원래 제품·움직이는 것
    sum[0] += d0; sum[1] += d1; sum[2] += d2; n++;
  }
  if (n < 20) return cf?.d || null;
  const d = sum.map(v => v / n);
  const nd = cf?.d ? cf.d.map((v, i) => v * 0.5 + d[i] * 0.5) : d;
  cur.cfix.set(`${cur.size}|${key}`, { d: nd, at: performance.now() });
  return nd;
}
/** 자리 가장자리를 부드럽게 섞을 폭 — 원래 제품 상자까지 남는 여백 안에서만 (원래 제품이 비치면 안 된다) */
function featherOf(sl) {
  if (!isSpots()) return 0;
  const [x, y, w, h] = sl.rect, s = sizeData();
  const [bx, by, bw, bh] = sl.segs[0].box || sl.rect;
  const m = Math.min(...[[bx - x, x > 0], [x + w - bx - bw, x + w < s.w], [by - y, y > 0], [y + h - by - bh, y + h < s.h]].filter(([, open]) => open).map(([v]) => v), 999);
  const f = Math.min(28, Math.round(m * 0.6));
  return f >= 4 ? f : 0;
}
const featherMasks = new Map();
function featherMask(w, h, f) {
  const id = `${w}x${h}x${f}`;
  if (featherMasks.has(id)) return featherMasks.get(id);
  const s = sizeData(), c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d'), im = x.createImageData(w, h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const e = Math.min(i + 0.5, w - i - 0.5, j + 0.5, h - j - 0.5) / f;
    const a = e >= 1 ? 1 : e * e * (3 - 2 * e);
    im.data[(j * w + i) * 4 + 3] = Math.round(a * 255);
  }
  x.putImageData(im, 0, 0);
  featherMasks.set(id, c);
  return c;
}
function coverPatch(sl, key, src, sx, sy, live) {
  const [, , w, h] = sl.rect;
  if (patchC.width !== w || patchC.height !== h) { patchC.width = w; patchC.height = h; }
  const p = patchC.getContext('2d', { willReadFrequently: true });
  p.globalCompositeOperation = 'copy';
  p.drawImage(src, sx, sy, w, h, 0, 0, w, h);
  p.globalCompositeOperation = 'source-over';
  const d = colorFix(key, sl.rect, src, sx, sy, live);
  if (d && Math.max(...d.map(Math.abs)) >= 1) {
    const im = p.getImageData(0, 0, w, h), o = im.data;
    for (let i = 0; i < o.length; i += 4) { o[i] += d[0]; o[i + 1] += d[1]; o[i + 2] += d[2]; } // Uint8Clamped — 넘치면 잘린다
    p.putImageData(im, 0, 0);
  }
  const f = featherOf(sl);
  if (f) { p.globalCompositeOperation = 'destination-in'; p.drawImage(featherMask(w, h, f), 0, 0); p.globalCompositeOperation = 'source-over'; }
  return patchC;
}

/**
 * 시계바늘을 제품 위로 — 원본에선 바늘이 제품 위를 지나간다. 제품 뺀 영상의 칸에서 어두운 픽셀(바늘, 밝기 ≤22)만 남겨
 * 새 제품 위에 다시 얹는다 (22~42 는 부드럽게). 서버(videoRender.ts front)도 같은 문턱. 자리(Countdown)만
 */
const frontC = document.createElement('canvas');
function frontPatch(w, h, key, src, sx, sy) {
  if (frontC.width !== w || frontC.height !== h) { frontC.width = w; frontC.height = h; }
  const p = frontC.getContext('2d', { willReadFrequently: true });
  p.globalCompositeOperation = 'copy';
  p.drawImage(src, sx, sy, w, h, 0, 0, w, h);
  p.globalCompositeOperation = 'source-over';
  const im = p.getImageData(0, 0, w, h), o = im.data;
  const d = cur.cfix?.get(`${cur.size}|${key}`)?.d || [0, 0, 0];
  let any = false;
  for (let i = 0; i < o.length; i += 4) {
    const y = 0.2126 * o[i] + 0.7152 * o[i + 1] + 0.0722 * o[i + 2];
    const a = y <= 22 ? 255 : y >= 42 ? 0 : Math.round((42 - y) / 20 * 255);
    o[i + 3] = a;
    if (a) { any = true; o[i] += d[0]; o[i + 1] += d[1]; o[i + 2] += d[2]; }
  }
  if (!any) return null;
  p.putImageData(im, 0, 0);
  return frontC;
}

/** 칸에 새 제품 + 그림자 (empty: 제품 뺀 영상 프레임 — 칸을 먼저 덮는다) */
function paintSlot(ctx, { sl, g, key, P }, empty, t, ox = 0, oy = 0) {
  const [x, y, w, h] = sl.rect;
  const bg = segBgNow(sl, g, key);
  const item = slotItem(sl, g, key, P);
  const phase = phaseAt(g, t);
  ctx.save();
  ctx.beginPath(); ctx.rect(x - ox, y - oy, w, h); ctx.clip();
  if (empty) ctx.drawImage(coverPatch(sl, key, empty, x, y, true), x - ox, y - oy);
  else if (bg && phase !== 'hidden') ctx.drawImage(coverPatch(sl, key, bg.img, 0, 0, false), x - ox, y - oy); // 제품 뺀 영상 프레임이 아직 없으면 미리 잘라 둔 빈 칸으로 덮는다
  ctx.translate(x - ox, y - oy);
  if (phase === 'hidden') { ctx.restore(); return; } // 카드가 덮은 동안 — 덮개 영상(카드)만
  const front = () => { // 시계바늘을 다시 위로 (같은 시각의 덮개 프레임이 있을 때만)
    const f = empty && isSpots() ? frontPatch(w, h, key, empty, x, y) : null;
    if (f) ctx.drawImage(f, 0, 0);
  };
  if (phase === 'white') { // 차례 전 — 하얀 실루엣 (그림자 없음)
    ctx.drawImage(whiteOf(P.img), item.rect.x, item.rect.y, item.rect.w, item.rect.h);
    front();
    ctx.restore(); return;
  }
  if (bg) drawProduct(ctx, bg, item);
  else ctx.drawImage(P.img, item.rect.x, item.rect.y, item.rect.w, item.rect.h); // 바탕 준비 전 한두 프레임
  front();
  ctx.restore();
}

/**
 * 내보내기용 칸 PNG (칸 크기, 투명). 서버는 칸을 제품 뺀 영상으로 덮고 이걸 보통 섞기로 얹는다.
 * 그림자는 미리보기에서 multiply 라 그대로 투명 PNG 에 담을 수 없다 — 바탕 위 결과(R)와 덮인 정도(a)에서
 * 색 C = (R − bg·(1−a)) / a 를 거꾸로 구해, bg 위에 얹으면 미리보기와 같은 색이 되게 한다.
 */
async function slotPng({ sl, g, key, P }) {
  const [, , w, h] = sl.rect;
  const bg = await ensureSegBg(sl, g, key);
  const item = slotItem(sl, g, key, P);
  const mk = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const A = mk(), R = mk();
  const actx = A.getContext('2d', { willReadFrequently: true });
  const rctx = R.getContext('2d', { willReadFrequently: true });
  drawProduct(actx, bg, item);
  rctx.drawImage(bg.img, 0, 0);
  drawProduct(rctx, bg, item);
  const out = actx.getImageData(0, 0, w, h), o = out.data;
  const r = rctx.getImageData(0, 0, w, h).data, b = bg.data;
  for (let i = 0; i < o.length; i += 4) {
    const al = o[i + 3] / 255;
    if (!al) continue;
    for (let c = 0; c < 3; c++) o[i + c] = Math.max(0, Math.min(255, Math.round((r[i + c] - b[i + c] * (1 - al)) / al)));
  }
  actx.putImageData(out, 0, 0);
  return A.toDataURL('image/png');
}
/** 내보내기용 칸 PNG — 하얀 실루엣만 (03 차례 전). empty=true 면 빈 투명 칸 (04 덮개만) */
function slotWhitePng({ sl, g, key, P }, blank = false) {
  const [, , w, h] = sl.rect;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  if (!blank) { const it = slotItem(sl, g, key, P); c.getContext('2d').drawImage(whiteOf(P.img), it.rect.x, it.rect.y, it.rect.w, it.rect.h); }
  return c.toDataURL('image/png');
}
const textOf = b => cur.edits.text[b.id] ?? b.text;
const scaleOf = b => cur.edits.scale[b.id] ?? 100;
const offOf = b => cur.edits.off[cur.size]?.[b.id] ?? [0, 0];
/**
 * 문구 효과 — data.json 블록의 anim { in, out } (없으면 페이드 in/out, data.fade 초).
 *   type: fade · cut(바로) · pop(탄성으로 커지며 나옴) · rise(아래에서 올라옴, 줄 자리 밖은 가림) · roll(줄이 위로 굴러 들어오고/나감)
 *   unit: word · line (pop·rise 를 단어/줄마다 차례로) — spread: 첫 단위~마지막 단위 시작 차이(초) 또는 stagger: 단위 사이(초)
 *   roll: lines 굴릴 줄 번호들, hideStatic(나갈 때 나머지 줄은 다음 블록이 그리므로 감춘다)
 * AE 원본(Animation Composer 프리셋·키프레임)을 프레임으로 보고 맞춘 값 — VIDEO-TEST-NOTES.md
 */
const animOf = b => {
  const f = { type: 'fade', dur: cur.data.fade };
  const toEnd = b.tOut >= sizeData().dur - 0.05; // 영상 끝까지 나오는 문구는 끝에서 흐려지지 않는다 (원본처럼 그대로)
  return { in: b.anim?.in || f, out: toEnd ? { type: 'cut' } : (b.anim?.out || f) };
};
const visibleAt = (b, t) => t >= b.tIn && t <= b.tOut && !!textOf(b).trim();
// 페이드만 따진 투명도 (효과가 fade 가 아닌 쪽은 1) — 지금 보이는 장면 표시 등
const alphaAt = (b, t) => {
  if (!visibleAt(b, t)) return 0;
  const { in: i, out: o } = animOf(b);
  return (i.type === 'fade' ? clamp01((t - b.tIn) / i.dur) : 1) * (o.type === 'fade' ? clamp01((b.tOut - t) / o.dur) : 1);
};
const easeInOut = p => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const easeOut = p => 1 - Math.pow(1 - p, 3);
const easeOutExpo = p => (p >= 1 ? 1 : 1 - Math.pow(2, -10 * p)); // 처음에 빠르게, 끝에서 천천히 (Benefits→Saving 굴림)
// 탄성: 0.2 배에서 시작 → 1.25 배쯤 넘쳤다가 → 1 (Animation Composer pop 을 프레임으로 보고 맞춤)
const elastic = p => (p >= 1 ? 1 : 1 - 0.8 * Math.exp(-3 * p) * Math.cos(2 * Math.PI * 1.2 * p));

/** 효과 단위 (단어 또는 줄) — 줄의 조각들을 단어로 나눈 자리 [{ li, x, y, w, asc, desc, parts:[{s,w,x}] }] */
function unitsOf(ctx, L, unit) {
  const out = [];
  L.lines.forEach((line, li) => {
    if (unit !== 'word' && unit !== 'char') { let x = line.x; out.push({ li, x: line.x, y: line.y, w: line.width, asc: line.asc, desc: line.desc, parts: line.parts.map(p => { const q = { s: p.s, w: p.w, x }; x += p.width; return q; }) }); return; }
    let x = line.x, curU = null;
    for (const p of line.parts) {
      ctx.font = `${p.w} ${L.px}px ${FONT}`;
      if (unit === 'char') { // 글자마다 (공백은 건너뜀) — 자리는 앞 글자들까지 잰 폭으로 (커닝 유지)
        let acc = '';
        for (const ch of [...p.s]) {
          const x0 = x + ctx.measureText(acc).width; acc += ch;
          const x1 = x + ctx.measureText(acc).width;
          if (ch.trim()) out.push({ li, x: x0, y: line.y, w: x1 - x0, asc: line.asc, desc: line.desc, parts: [{ s: ch, w: p.w, x: x0 }] });
        }
        x += ctx.measureText(p.s).width;
        continue;
      }
      for (const tok of p.s.split(/(\s+)/).filter(Boolean)) {
        const w = ctx.measureText(tok).width;
        if (/^\s+$/.test(tok)) { curU = null; x += w; continue; }
        if (!curU) { curU = { li, x, y: line.y, w: 0, asc: line.asc, desc: line.desc, parts: [] }; out.push(curU); }
        curU.parts.push({ s: tok, w: p.w, x }); curU.w = x + w - curU.x; x += w;
      }
    }
  });
  return out;
}

/** t 시점의 블록을 그린다 (효과 포함). ox·oy: PNG 로 자를 때 왼쪽 위 */
/** track: 화면에서 따라 움직이는 경로 [[t, dx, dy], …] (방이 미끄러져 들어올 때 벽의 숫자처럼) — 마지막 뒤는 0 */
function trackAt(b, t) {
  const tr = b.track;
  if (!tr?.length) return [0, 0];
  // 영상은 프레임마다 한 칸씩 움직인다 — 그 사이를 이어 그리면 글자가 영상(기본 로고)보다 최대 한 프레임 앞서 갔다. 프레임 시작 시각에 맞춘다
  const fps = sizeData().fps || 30; t = Math.floor(t * fps + 1e-3) / fps;
  if (t >= tr[tr.length - 1][0]) return [tr[tr.length - 1][1], tr[tr.length - 1][2]]; // 끝 자리 (자리 잡는 경로는 0, 화면 밖으로 나가는 경로는 마지막 값)
  if (t <= tr[0][0]) return [tr[0][1], tr[0][2]];
  const i = tr.findIndex(k => k[0] > t), a = tr[i - 1], z = tr[i], f = (t - a[0]) / (z[0] - a[0]);
  return [a[1] + (z[1] - a[1]) * f, a[2] + (z[2] - a[2]) * f];
}

/** 숫자 칸 하나가 지나갈 글자들 — 시작 글자 → 숫자 몇 개 → 끝 글자 (칸마다 개수를 달리해 따로 도는 느낌) */
const strip = (a, z, k) => {
  if (a === z && !/\d/.test(a)) return [a]; // 숫자 칸은 같은 숫자여도 한 바퀴 돈다 (원본처럼)
  const mid = [];
  const s0 = /\d/.test(a) ? Number(a) : k;
  for (let j = 1; j <= 4 + k * 2; j++) mid.push(String((s0 + j * 7) % 10));
  return [a, ...mid, z];
};

function paintCounter(ctx, b, L, t, ox, oy) {
  const C = L.counter, A = b.anim?.in || {};
  const px = L.px, rowH = px * 1.15;
  ctx.font = `${b.weight} ${px}px ${FONT}`;
  C.cols.forEach((c, k) => {
    const S = strip(c.from, c.to, k);
    const p = clamp01((t - (A.at ?? b.tIn)) / (A.durs?.[k] ?? A.dur ?? 0.8));
    const pos = easeInOut(p) * (S.length - 1), i0 = Math.floor(pos), fr = pos - i0;
    const x = c.x - ox, y = C.y - oy;
    ctx.save();
    ctx.beginPath(); ctx.rect(x - px * 0.1, y - C.asc - px * 0.12, c.w + px * 0.2, C.asc + C.desc + px * 0.24); ctx.clip();
    const glyph = (ch, yy) => { if (ch && ch.trim()) fillTextThin(ctx, ch, x + (c.w - ctx.measureText(ch).width) / 2, yy, px); };
    glyph(S[i0], y - fr * rowH);
    if (fr > 0 && S[i0 + 1] !== undefined) glyph(S[i0 + 1], y + (1 - fr) * rowH);
    ctx.restore();
  });
}

const scratch3 = (() => { let c; return (w, h) => { c = c || document.createElement('canvas'); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } const x = c.getContext('2d'); x.clearRect(0, 0, w, h); return [c, x]; }; })();

const scratch4 = (() => { let c; return (w, h) => { c = c || document.createElement('canvas'); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } const x = c.getContext('2d'); x.clearRect(0, 0, w, h); return [c, x]; }; })();

function paintBlock(ctx, b, L, t, ox = 0, oy = 0) {
  if (!visibleAt(b, t)) return false;
  // 모션 블러 — track 으로 빠르게 움직이는 동안 (카메라가 휙 지나갈 때 등) 움직인 방향으로 번지게. 셔터 반 프레임
  if (b.track?.length && !b._still) {
    const [ax, ay] = trackAt(b, t - 1 / sizeData().fps), [bx, by] = trackAt(b, t);
    const mx = (bx - ax) / 2, my = (by - ay) / 2, len = Math.hypot(mx, my); // 셔터 반 프레임 — 앞 프레임에서 움직인 거리의 반
    if (len > 3) {
      const [x, y, w, h] = reachBox(b, L, t);
      const pad = Math.ceil(len) + 2;
      const [c, cx] = scratch4(w + pad * 2, h + pad * 2);
      paintBlock(cx, { ...b, _still: true }, L, t, x - pad, y - pad);
      const n = Math.min(12, Math.ceil(len / 3));
      ctx.save();
      ctx.globalAlpha *= 1 / n * 1.6; // 겹쳐 그리면 알파가 쌓여서 조금 높여 둠
      for (let i = 0; i < n; i++) { const f = i / (n - 1 || 1) - 0.5; ctx.drawImage(c, x - pad - ox - mx * f, y - pad - oy - my * f); }
      ctx.restore();
      return true;
    }
  }
  thinNow = thinOf(b);
  // 와이프: 왼쪽에서 오른쪽으로 끝이 흐릿하게 스르륵 드러남 (soft = 흐릿한 폭, 글자 크기 배수). 드러나는 동안 살짝 페이드도
  const W = b.anim?.in;
  if (W?.type === 'wipe') {
    const p0 = clamp01((t - b.tIn - (W.delay || 0)) / W.dur), p = W.ease === 'out' ? easeOut(p0) : W.ease === 'linear' ? p0 : easeInOut(p0);
    if (p0 <= 0) return true;
    if (p0 < 1) {
      const [x, y, w, h] = reachBox(b, L, t);
      const [c, cx] = scratch3(w, h);
      paintBlock(cx, { ...b, anim: { in: { type: 'cut' }, out: b.anim?.out } }, L, t, x, y);
      const soft = L.px * (W.soft ?? 2), e = L.box[0] - x + p * (L.box[2] + soft);
      const g = cx.createLinearGradient(e - soft, 0, e, 0);
      g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      cx.globalCompositeOperation = 'destination-in'; cx.fillStyle = g; cx.fillRect(0, 0, w, h); cx.globalCompositeOperation = 'source-over';
      ctx.save(); ctx.globalAlpha *= Math.min(1, 0.35 + p); ctx.drawImage(c, x - ox, y - oy); ctx.restore();
      return true;
    }
  }
  const [tx, ty] = trackAt(b, t);
  ox -= tx; oy -= ty;
  if (b.kind === 'counter') {
    ctx.save(); ctx.fillStyle = b.color || '#fff'; ctx.textBaseline = 'alphabetic';
    paintCounter(ctx, b, L, t, ox, oy);
    ctx.restore();
    return true;
  }
  const { in: I, out: O } = animOf(b);
  const px = L.px;
  ctx.save();
  ctx.fillStyle = b.color || '#fff';
  ctx.textBaseline = 'alphabetic';
  const base = ctx.globalAlpha;
  const fadeA = (I.type === 'fade' ? clamp01((t - b.tIn) / I.dur) : 1) * (O.type === 'fade' ? clamp01((b.tOut - t) / O.dur) : 1)
    * (I.fadeAll ? clamp01((t - b.tIn) / I.fadeAll) : 1); // fadeAll: 효과와 함께 블록 전체가 흐리다가 진해짐 (초)
  const unitAnim = ['pop', 'rise', 'fadeu'].includes(I.type) ? I : null;
  const units = unitsOf(ctx, L, unitAnim?.unit || 'line');
  const n = units.length;
  const stagger = unitAnim ? (unitAnim.spread != null ? unitAnim.spread / Math.max(1, n - 1) : unitAnim.stagger || 0) : 0;
  const outStart = b.tOut - (O.dur || 0);
  units.forEach((u, k) => {
    let alpha = fadeA, sc = 1, dy = 0, blur = 0, clip = false, dxU = 0, rot = 0;
    // 들어오기
    if (unitAnim) {
      const p = clamp01((t - b.tIn - (unitAnim.delay || 0) - k * stagger) / unitAnim.dur); // delay: 원본보다 일찍 시작하지 않게 (초)
      if (p <= 0) return;
      if (unitAnim.type === 'pop') { sc = elastic(p); alpha *= clamp01(p * 10); blur = Math.pow(1 - p, 4) * px * 0.06; }
      if (unitAnim.type === 'rise') { dy += px * (unitAnim.dist ?? 1.1) * (1 - easeOut(p)); clip = unitAnim.clip !== false; if (unitAnim.fade) alpha *= p; if (unitAnim.rot) rot = unitAnim.rot * (1 - easeOut(p)) * Math.PI / 180; }
      if (unitAnim.type === 'fadeu') alpha *= p; // 단위(글자·단어)마다 차례로 페이드
    }
    // ⓘ 옆에서 늘어난 채 밀려 들어와 제자리 (sx: 시작 가로 배율, dx: 시작 위치 — 영상 폭 비율)
    let sx = 1;
    if (I.type === 'slide') {
      const p = easeOutExpo(clamp01((t - b.tIn - (I.delay || 0)) / I.dur));
      if (t < b.tIn + (I.delay || 0)) return;
      dxU = (I.dx ?? 0.5) * sizeData().w * (1 - p); sx = 1 + ((I.sx ?? 1.5) - 1) * (1 - p);
    }
    // ⓙ 흐리게 떠오르며 나타남
    if (I.type === 'blur') {
      const p = clamp01((t - b.tIn - (I.delay || 0)) / I.dur);
      alpha *= clamp01(p / (I.fadeFrac ?? 0.2)); blur = Math.max(blur, Math.pow(1 - p, 3) * px * (I.blur ?? 0.15)); dy += px * (I.dist ?? 0.6) * (1 - easeOut(p));
    }
    const lineH = px * (b.lh || LINE_HEIGHT);
    if (I.type === 'roll' && (I.lines || []).includes(u.li)) {
      const p = clamp01((t - b.tIn) / I.dur);
      dy += lineH * (1 - easeOutExpo(p)); clip = true;
    }
    // 나가기
    if (O.type === 'roll' && t > outStart) {
      const p = clamp01((t - outStart) / O.dur);
      if ((O.lines || []).includes(u.li)) { dy -= lineH * easeOutExpo(p); clip = true; }
      else if (O.hideStatic) return;
    }
    if (alpha <= 0) return;
    const ux = u.x - ox, uy = u.y - oy;
    ctx.save();
    ctx.globalAlpha = base * alpha;
    if (clip) { // 줄 자리 밖은 가린다 (AE 매트)
      ctx.beginPath();
      ctx.rect(ux - px, uy - u.asc - px * 0.12, u.w + px * 2, u.asc + u.desc + px * 0.24);
      ctx.clip();
    }
    if (rot) { const rx = ux + dxU, ry = uy + dy; ctx.translate(rx, ry); ctx.rotate(rot); ctx.translate(-rx, -ry); } // rot: 글자가 기울어진 채 들어와 바로 섬 (도)
    if (sc !== 1 || sx !== 1) {
      const cx = ux + u.w / 2, cy = uy - u.asc / 2;
      ctx.translate(cx, cy); ctx.scale(sc * sx, sc); ctx.translate(-cx, -cy);
    }
    if (blur > 0.3) ctx.filter = `blur(${blur.toFixed(1)}px)`;
    for (const p of u.parts) { ctx.font = `${p.w} ${px}px ${FONT}`; fillTextThin(ctx, p.s, p.x - ox + dxU, uy + dy, px); }
    ctx.restore();
  });
  ctx.restore();
  return true;
}
/** 효과가 움직이는 구간 [[a, z], …] — 이 구간만 프레임마다 PNG 로 굽고, 나머지는 정지 PNG + 페이드 (서버 videoRender.ts) */
function animWindows(b) {
  const { in: I, out: O } = animOf(b);
  const w = [];
  if (b.kind === 'counter' || (b.behind && sizeData().matte)) return [[b.tIn, b.tOut]]; // 숫자 굴리기·앞 레이어 뒤 블록은 보이는 동안 모두 프레임으로
  if (b.track?.length) w.push([b.tIn, Math.min(b.tOut, b.track[b.track.length - 1][0])]);
  if (['pop', 'rise', 'roll', 'fadeu', 'slide', 'blur', 'wipe'].includes(I.type)) {
    const n = Math.max(1, (textOf(b).replace(/\*\*/g, '').match(I.unit === 'char' ? /\S/g : I.unit === 'word' ? /\S+/g : /[^\n]+/g) || []).length);
    const spread = I.spread != null ? I.spread : (I.stagger || 0) * (n - 1);
    w.push([b.tIn, Math.min(b.tOut, b.tIn + (I.delay || 0) + I.dur + (['pop', 'rise', 'fadeu'].includes(I.type) ? spread : 0))]);
  }
  if (O.type === 'roll') w.push([Math.max(b.tIn, b.tOut - O.dur), b.tOut]);
  return w;
}

/** **굵게** 를 나눈 조각 [{ s, w }] */
function runs(text, weight, bold = 600) { // bold: **굵게** 부분 굵기 (data.json 블록의 bold, 없으면 600)
  return text.split(/(\*\*[^*]+\*\*)/).filter(Boolean)
    .map(p => (p.startsWith('**') && p.endsWith('**') ? { s: p.slice(2, -2), w: bold } : { s: p, w: weight }));
}

/**
 * 글자 두께 맞춤 — 브라우저 글자와 AE 글자의 두께가 문구마다 조금씩 달라서, 블록마다 원본과 잰 값(thin)으로 맞춘다.
 * thin > 0: 가장자리를 깎음 (destination-out 외곽선), < 0: 같은 색 외곽선으로 덧칠. 값 = 외곽선 두께 / 글자 크기.
 * scripts/video/measure-weight 로 잰다 (원본·문구없는 영상에서 글자가 덮은 양 = 빌더 문구 캔버스 알파 합이 되게)
 */
const THIN = 0;
let thinNow = 0; // 지금 그리는 블록의 값 — paintBlock·drawBlock 이 정한다
const thinOf = b => b.thin ?? cur?.data.thin ?? THIN;
function fillTextThin(ctx, s, x, y, px) {
  ctx.fillText(s, x, y);
  const k = thinNow;
  if (!k) return;
  ctx.save();
  ctx.lineWidth = px * Math.abs(k); ctx.lineJoin = 'round';
  if (k > 0) { ctx.globalCompositeOperation = 'destination-out'; ctx.strokeStyle = '#000'; } // 깎기 (얇게)
  else ctx.strokeStyle = ctx.fillStyle; // 덧칠 (두껍게)
  ctx.strokeText(s, x, y);
  ctx.restore();
}

/** 한 줄을 그릴 자리와 조각들 — 그리기·누르기·PNG 가 같이 쓴다 */
const LINE_HEIGHT = 1.2; // 줄바꿈(엔터) 했을 때 줄 간격 = 글자 크기 × 1.2

/**
 * 한 블록을 그릴 자리 — 그리기·누르기·PNG 가 같이 쓴다.
 * 엔터로 여러 줄이면 첫 줄 바닥선이 원래 자리, 다음 줄은 아래로 (줄마다 가운데 정렬)
 */
/** 같은 장면에서 위에 있는 줄이 엔터로 늘어난 만큼 아래로 밀어 준다 (겹치지 않게) */
function pushDown(b) {
  return sizeData().blocks
    .filter(o => o.scene === b.scene && o.baseline < b.baseline)
    .reduce((n, o) => n + (textOf(o).split('\n').length - o.text.split('\n').length) * o.px * scaleOf(o) / 100 * (o.lh || LINE_HEIGHT), 0);
}

/**
 * 숫자 굴리기 블록 (kind: 'counter') — 문구 첫 줄 = 시작 값, 둘째 줄 = 끝 값 (예 "1000$\n700$").
 * 오른쪽 끝(ax)에 맞춰 칸마다 한 글자. 숫자 칸은 같은 폭(가장 넓은 숫자). 굴리기는 anim.in { type:'counter', at, durs[], dur }
 */
function counterLayout(ctx, b) {
  const px = b.px * scaleOf(b) / 100;
  const [dx, dy] = offOf(b);
  const [from = '', to = from] = textOf(b).split('\n');
  ctx.font = `${b.weight} ${px}px ${FONT}`;
  const dw = b.pitch ? b.pitch * px : Math.max(...'0123456789'.split('').map(d => ctx.measureText(d).width)); // pitch: 숫자 칸 폭 (글자 크기 비율, 원본에서 잰 값)
  const n = Math.max(from.length, to.length);
  const F = from.padStart(n, ' '), T = to.padStart(n, ' ');
  const cols = [];
  let x = b.ax + dx;
  for (let k = n - 1; k >= 0; k--) {
    const isNum = /\d/.test(F[k]) || /\d/.test(T[k]);
    const w = isNum ? dw : Math.max(ctx.measureText(F[k]).width, ctx.measureText(T[k]).width);
    x -= w;
    cols.unshift({ x, w, from: F[k], to: T[k] });
  }
  const m = ctx.measureText('0$');
  const asc = m.actualBoundingBoxAscent, desc = m.actualBoundingBoxDescent;
  const y = b.baseline + dy;
  const ink = cols.filter(c => c.from.trim() || c.to.trim());
  const x0 = ink.length ? ink[0].x : b.ax + dx;
  return { px, lines: [], counter: { cols, y, asc, desc }, box: [x0, y - asc, b.ax + dx - x0, asc + desc] };
}

/**
 * 미리보기에서 고치는 문구의 커서·선택 — 원문 위치(i, ** 표시 포함) ↔ 화면 위치.
 * 한 줄 원문에서 **굵게** 표시를 빼고 센 글자 수로 줄의 조각(parts) 너비를 재어 x 를 구한다.
 */
function rawMap(line) {
  // 원문 줄의 각 위치 → 화면 글자 수 (표시 ** 안쪽만 화면에 있다)
  const marks = new Set();
  for (const m of line.matchAll(/\*\*[^*]+\*\*/g)) { marks.add(m.index); marks.add(m.index + 1); marks.add(m.index + m[0].length - 2); marks.add(m.index + m[0].length - 1); }
  const d = [0];
  for (let i = 0; i < line.length; i++) d.push(d[i] + (marks.has(i) ? 0 : 1));
  return d;
}
function xAtDisplay(ctx, L, li, n) {
  const ln = L.lines[li];
  let x = ln.x, left = n;
  for (const p of ln.parts) {
    if (left <= 0) break;
    if (left >= p.s.length) { x += p.width; left -= p.s.length; continue; }
    ctx.font = `${p.w} ${L.px}px ${FONT}`;
    x += ctx.measureText(p.s.slice(0, left)).width;
    left = 0;
  }
  return x;
}
/** 원문 위치 i → [줄, x] */
function caretAt(ctx, b, L, i) {
  const raw = textOf(b).split('\n');
  let li = 0;
  while (li < raw.length - 1 && i > raw[li].length) { i -= raw[li].length + 1; li++; }
  return [li, xAtDisplay(ctx, L, li, rawMap(raw[li])[Math.min(i, raw[li].length)])];
}
/** 화면 점 → 가장 가까운 원문 위치 */
function rawIndexAt(ctx, b, L, x, y) {
  const raw = textOf(b).split('\n');
  let li = 0, best = Infinity;
  L.lines.forEach((ln, i) => { const d = Math.abs(y - (ln.y - L.px * 0.35)); if (d < best) { best = d; li = i; } });
  const map = rawMap(raw[li]);
  let bi = 0; best = Infinity;
  for (let i = 0; i <= raw[li].length; i++) { const d = Math.abs(xAtDisplay(ctx, L, li, map[i]) - x); if (d < best) { best = d; bi = i; } }
  return raw.slice(0, li).reduce((a, r) => a + r.length + 1, 0) + bi;
}
/** 고치는 문구 위에 커서(깜빡임)·선택 영역 */
function paintInplace(ctx, b, L) {
  const ta = cur.inplace.ta;
  const a = Math.min(ta.selectionStart, ta.selectionEnd), z = Math.max(ta.selectionStart, ta.selectionEnd);
  const top = ln => ln.y - L.px * 0.8, hgt = L.px * 1.0;
  ctx.save();
  if (z > a) {
    const [la, xa] = caretAt(ctx, b, L, a), [lz, xz] = caretAt(ctx, b, L, z);
    ctx.fillStyle = 'rgba(80,150,255,.45)';
    for (let li = la; li <= lz; li++) {
      const ln = L.lines[li];
      const x0 = li === la ? xa : ln.x, x1 = li === lz ? xz : ln.x + ln.width;
      ctx.fillRect(x0, top(ln), Math.max(x1 - x0, L.px * 0.2), hgt);
    }
  } else if ((performance.now() - cur.inplace.since) % 1060 < 600) {
    const [li, x] = caretAt(ctx, b, L, a), ln = L.lines[li];
    const cw = Math.max(3, L.px * 0.05), o = Math.max(1.5, cw * 0.35);
    ctx.fillStyle = GUIDE_DARK; ctx.fillRect(x - cw / 2 - o, top(ln) - o, cw + o * 2, hgt + o * 2); // 어두운 테두리 — 하얀 바탕에서도 보이게
    ctx.fillStyle = '#fff';
    ctx.fillRect(x - cw / 2, top(ln), cw, hgt);
  }
  ctx.restore();
}

function layout(ctx, b) {
  if (b.kind === 'counter') return counterLayout(ctx, b);
  const px = b.px * scaleOf(b) / 100;
  const [dx, dy0] = offOf(b);
  const dy = dy0 + pushDown(b);
  const lines = textOf(b).split('\n').map((text, i) => {
    const parts = runs(text, b.weight, b.bold).map(r => {
      ctx.font = `${r.w} ${px}px ${FONT}`;
      const m = ctx.measureText(r.s);
      return { ...r, width: m.width, asc: m.actualBoundingBoxAscent, desc: m.actualBoundingBoxDescent };
    });
    const width = parts.reduce((a, p) => a + p.width, 0);
    const y = b.baseline + dy + i * px * (b.lh || LINE_HEIGHT); // lh: 원본 여러 줄 문구의 줄 간격 (data.json)
    // align: 여러 줄 문구의 AE 단락 정렬 (left·right 이면 ax 가 기준 x). 없으면 가운데 (cx)
    const x = b.align === 'left' ? b.ax + dx : b.align === 'right' ? b.ax + dx - width : b.cx + dx - width / 2;
    return { parts, width, x, y, asc: Math.max(0, ...parts.map(p => p.asc)), desc: Math.max(0, ...parts.map(p => p.desc)) };
  });
  const ink = lines.filter(l => l.width > 0);
  if (!ink.length) return { px, lines, box: [b.cx + dx, b.baseline + dy, 0, 0] };
  const x0 = Math.min(...ink.map(l => l.x)), x1 = Math.max(...ink.map(l => l.x + l.width));
  const y0 = Math.min(...ink.map(l => l.y - l.asc)), y1 = Math.max(...ink.map(l => l.y + l.desc));
  return { px, lines, box: [x0, y0, x1 - x0, y1 - y0] };
}

function drawBlock(ctx, b, L, ox = 0, oy = 0) {
  thinNow = thinOf(b);
  ctx.fillStyle = b.color || '#fff'; // color: AE 글자색 (흰색이 아닐 때만 data.json 에 있다)
  ctx.textBaseline = 'alphabetic';
  for (const line of L.lines) {
    let x = line.x - ox;
    for (const p of line.parts) {
      ctx.font = `${p.w} ${L.px}px ${FONT}`;
      fillTextThin(ctx, p.s, x, line.y - oy, L.px);
      x += p.width;
    }
  }
}

// ── 그리기 ────────────────────────────────────────────────

/**
 * 앞 레이어 — 문구보다 위에 있던 것(손·판·사람)의 모양 영상 (matte-<size>.mp4, 흰색 = 앞에 있음).
 * behind: true 블록만, 그 영역에서 흰 만큼 문구를 지운다 → 그 자리엔 바탕 영상의 손·판이 보여 문구가 뒤로 들어간 것처럼.
 * (브라우저마다 같게 하려고 캔버스 필터 대신 문구 상자 안 픽셀만 직접 계산)
 */
const scratch = (() => { let c; return (w, h) => { c = c || document.createElement('canvas'); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } const x = c.getContext('2d', { willReadFrequently: true }); x.clearRect(0, 0, w, h); return [c, x]; }; })();
const scratch2 = (() => { let c; return (w, h) => { c = c || document.createElement('canvas'); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } const x = c.getContext('2d', { willReadFrequently: true }); x.clearRect(0, 0, w, h); return [c, x]; }; })();
/** 블록이 움직이는 범위까지 넉넉한 상자 [x, y, w, h] (영상 픽셀, 화면 안으로 자름) */
function reachBox(b, L, t) {
  const s = sizeData(), m = L.px * 1.6, [tx, ty] = trackAt(b, t);
  const x0 = Math.max(0, Math.floor(L.box[0] - m + tx)), y0 = Math.max(0, Math.floor(L.box[1] - m + ty));
  const x1 = Math.min(s.w, Math.ceil(L.box[0] + L.box[2] + m + tx)), y1 = Math.min(s.h, Math.ceil(L.box[1] + L.box[3] + m + ty));
  return [x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0)];
}
/** behind 블록을 앞 레이어에 맞춰 그린다 — ctx 의 (ox, oy) 가 영상 왼쪽 위 기준 자리 */
function paintBehind(ctx, b, L, t, matte, ox = 0, oy = 0) {
  const [x, y, w, h] = reachBox(b, L, t);
  const [c, cx] = scratch(w, h);
  if (!paintBlock(cx, b, L, t, x, y)) return;
  if (matte && (matte.ok || matte.readyState >= 2)) {
    const [mc, mx] = scratch2(w, h);
    mx.drawImage(matte, x, y, w, h, 0, 0, w, h);
    const T = cx.getImageData(0, 0, w, h), M = mx.getImageData(0, 0, w, h).data, d = T.data;
    for (let i = 3; i < d.length; i += 4) if (d[i]) { const m = M[i - 3]; if (m > 8) d[i] = d[i] * (255 - m) / 255; }
    cx.putImageData(T, 0, 0);
  }
  ctx.drawImage(c, x - ox, y - oy);
}

/**
 * 곁 영상(앞 레이어·제품 뺀 영상)을 바탕 영상 시간에 맞춰 따라가게 — 재생 중엔 다시 찾지 않고 속도를 살짝 조절 (찾는 동안 빈 프레임 → 깜빡임).
 * 마지막으로 제대로 나온 프레임을 cur[cacheKey] 캔버스에 붙잡아 두고 그걸 돌려준다 (준비 안 된 프레임에 빠지지 않게)
 */
/**
 * 덮개(스티커·제품 뺀 영상)가 화면 영상과 정말 같은 프레임인가 — 작게 줄여 스티커가 없는 칸끼리 비교한다.
 * 브라우저·디코더에 따라 시각은 같아도 덮개가 한 프레임 늦게 나올 때가 있어, 그 프레임으로 덮으면 덮은 자리만 어긋나 네모가 드러났다
 */
const AG_W = 54;
function framesAgree(video, empty, t) {
  const s = sizeData(), gw = AG_W, gh = Math.round(AG_W * s.h / s.w), k = gw / s.w;
  const c = cur.agreeCv ||= document.createElement('canvas');
  c.width = gw; c.height = gh * 2;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(video, 0, 0, gw, gh); x.drawImage(empty, 0, gh, gw, gh);
  const d = x.getImageData(0, 0, gw, gh * 2).data;
  // 스티커가 걸친 칸은 빼고 (두 영상이 원래 다른 곳)
  const skip = new Uint8Array(gw * gh);
  for (const st of stickersOf()) {
    const fr = stickerFrame(st, t); if (!fr) continue;
    const x0 = Math.max(0, Math.floor((fr[4] - 8) * k)), y0 = Math.max(0, Math.floor((fr[5] - 8) * k));
    const x1 = Math.min(gw, Math.ceil((fr[4] + fr[2] + 8) * k)), y1 = Math.min(gh, Math.ceil((fr[5] + fr[3] + 8) * k));
    for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) skip[yy * gw + xx] = 1;
  }
  let sum = 0, n = 0;
  for (let i = 0; i < gw * gh; i++) {
    if (skip[i]) continue;
    const a = i * 4, b = (i + gw * gh) * 4;
    sum += Math.abs(d[a] - d[b]) + Math.abs(d[a + 1] - d[b + 1]) + Math.abs(d[a + 2] - d[b + 2]); n += 3;
  }
  return !n || sum / n < 6;
}
function followVideo(mv, video, t, cacheKey) {
  const d = t - mv.currentTime;
  if (video.paused) {
    if (!mv.paused) mv.pause();
    const c = (frameIdx(t) + 0.5) / sizeData().fps; // 프레임 가운데 — 경계에 걸치면 두 영상이 서로 다른 프레임을 보인다
    if (Math.abs(c - mv.currentTime) > 0.004 && !mv.seeking) mv.currentTime = c;
  }
  else {
    if (mv.paused) void mv.play().catch(() => {});
    if (Math.abs(d) > 0.4 && !mv.seeking) mv.currentTime = t; // 잘라낸 구간 건너뛰기 등 크게 어긋날 때만
    else mv.playbackRate = Math.max(0.85, Math.min(1.15, 1 + d * 2));
  }
  const s = sizeData();
  let c = cur[cacheKey];
  if (!c || c.width !== s.w || c.height !== s.h) { c = cur[cacheKey] = document.createElement('canvas'); c.width = s.w; c.height = s.h; }
  if (mv.readyState >= 2 && !mv.seeking) { c.getContext('2d').drawImage(mv, 0, 0, s.w, s.h); c.ok = true; c.t = mv.currentTime; }
  return c.ok ? c : null;
}

function frame() {
  if (!cur) return;
  const video = $('#vdVideo'), cv = $('#vdOverlay');
  if (!video || !cv) return;
  const ctx = cv.getContext('2d');
  const t = viewT(video);
  ctx.clearRect(0, 0, cv.width, cv.height);
  const mv = $('#vdMatte');
  const matte = mv ? followVideo(mv, video, t, 'matteCache') : null;
  // 바꾼 칸 — 제품 뺀 영상으로 칸을 덮고 새 제품. 필요할 때만 따라 돌린다
  const slotSegs = liveSlotSegs(t);
  const ev = $('#vdEmpty');
  // 바꾼 칸이 있으면 늘 따라 돌린다 — 구간이 시작될 때 처음 찾으면 첫 프레임이 늦어 원래 제품이 비친다
  const follow = ev && (anySlotChanged() || anyStickerChanged());
  const clips = anyClip();
  // 붙잡아 둔 프레임이 지금 시각과 멀면(찾는 중·막 옮긴 뒤) 쓰지 않는다 — 이전 장면이 칸에 남는다. 그땐 paintSlot 이 깨끗한 빈 칸으로 덮는다
  let empty = follow ? followVideo(ev, video, t, 'emptyCache') : null;
  const emptyRaw = empty;
  // 스티커를 바꿨으면 — 스티커 없는 영상을 통째로 깔고 스티커를 전부 그 위에 얹는다 (덮개를 맞춰 덮지 않으니 어긋날 데가 없다)
  // 제품 칸이 있는 영상(Promotion)은 바탕이 제품까지 뺀 영상이라 통째로 깔면 제품이 사라진다 — 덮개로 스티커 자리만 덮는다
  const stkMode = !!(emptyRaw && !slotsOf().length && stickersOf().length && anyStickerChanged() && !cur.posterOn && stickersOf().every(st => stkImg(st) && (!st.occ || stkImg(st, st.occ))) && allKinds().every(k => stkImg(k.st)));
  if (empty && (video.paused ? frameIdx(empty.t) !== frameIdx(t) : Math.abs(empty.t - t) > 0.1)) empty = null;
  // 멈춰 있으면 화면 영상도 프레임 가운데로 — 프레임 경계에 멈추면 두 영상이 서로 다른 프레임을 보여 덮은 자리가 어긋났다
  if (follow && video.paused && !video.seeking && !cur.posterOn) {
    const c = (frameIdx(t) + 0.5) / sizeData().fps;
    if (Math.abs(c - video.currentTime) > 0.004) video.currentTime = c;
  }
  if (ev && !follow && !ev.paused) ev.pause();
  // 바꾼 칸이 있으면 바탕 영상도 캔버스에 그린다 — 화면의 <video> 는 맥 영상 레이어가 색을 보정해 그리고 캔버스는 그러지 않아,
  // 캔버스로 그린 칸만 몇 단계 어둡게 보였다 (영상 파일은 같은 색, 내보내기는 ffmpeg 라 상관없다). 같은 길로 그리면 색이 맞는다.
  // 프레임을 끌어 넘길 때는 덮개 영상이 한 박자 늦게 따라온다 — 그동안 다른 시각 프레임으로 칸을 덮으면 바탕 조명이 달라 칸이 드러났다.
  // 두 영상이 맞았던 마지막 화면(바탕+덮개 짝)을 붙잡아 두고, 덮개가 따라올 때까지 그 짝을 그린다 (칸만 어긋나는 대신 화면 전체가 잠깐 늦다)
  let slotT = t, slotList = slotSegs;
  if (stkMode) {
    ctx.drawImage(emptyRaw, 0, 0, cv.width, cv.height);
    slotT = emptyRaw.t; slotList = liveSlotSegs(slotT); empty = emptyRaw;
  } else if (follow && !cur.posterOn && video.paused) {
    // 멈춰 있을 때 — 같은 프레임의 바탕·덮개 짝을 한 번 붙잡아 두고 그 짝만 그린다.
    // 살아 있는 두 영상을 매번 그리면 덮개가 한 박자 늦거나 다시 찾는 동안 덮었다 말았다 해서 깜빡이고, 끄는 중에 바꾼 게 안 보였다
    const s = sizeData(), idx = frameIdx(t);
    const mk = () => { const c = document.createElement('canvas'); c.width = s.w; c.height = s.h; return c; };
    let pr = cur.pair;
    if (!pr || pr.w !== s.w || pr.h !== s.h) pr = cur.pair = { w: s.w, h: s.h, plate: mk(), empty: mk(), idx: -1, size: '' };
    const want = pr.idx !== idx || pr.size !== cur.size;
    if (want && ev && video.readyState >= 2 && ev.readyState >= 2 && !video.seeking && !ev.seeking
        && frameIdx(video.currentTime) === idx && frameIdx(ev.currentTime) === idx) {
      const tries = cur.pairTry?.idx === idx ? cur.pairTry.n : 0;
      if (tries < 3 && stickersOf().length && !framesAgree(video, ev, t)) {
        cur.pairTry = { idx, n: tries + 1 }; // 덮개가 다른 프레임을 내놨다 — 살짝 옮겨 다시 찾게
        const c = (idx + 0.5) / s.fps; ev.currentTime = c + (tries % 2 ? -0.003 : 0.003);
      } else {
        pr.plate.getContext('2d').drawImage(video, 0, 0, s.w, s.h);
        pr.empty.getContext('2d').drawImage(ev, 0, 0, s.w, s.h);
        pr.idx = idx; pr.size = cur.size; pr.t = (idx + 0.5) / s.fps; cur.pairTry = null;
      }
    }
    if (pr.idx >= 0 && pr.size === cur.size) {
      ctx.drawImage(pr.plate, 0, 0, cv.width, cv.height);
      empty = pr.empty; slotT = pr.t; slotList = liveSlotSegs(slotT);
    } else { ctx.drawImage(video, 0, 0, cv.width, cv.height); empty = null; }
  } else if (follow && !cur.posterOn && video.readyState >= 2) {
    ctx.drawImage(video, 0, 0, cv.width, cv.height); // 재생 중 — 덮개가 같은 시각일 때만 쓴다 (위에서 걸렀다)
  }
  if (clips) paintClips(ctx, video, slotT);
  for (const it of slotList) paintSlot(ctx, it, empty, slotT);
  if (stkMode) paintAllStickers(ctx, slotT);
  else if (stickersOf().length && empty) paintStickers(ctx, empty, slotT); // 덮개가 같은 시각일 때만 — 아니면 옮긴 스티커가 두 군데 보인다
  const sg = video.paused && stickerGuide(slotT);
  if (sg) paintStickerGuide(ctx, sg, cv.width / cv.getBoundingClientRect().width);
  const selSlot = cur.slotSel && !cur.guideOff && slotsOf().find(sl => sl.n === cur.slotSel);
  if (selSlot && video.paused && t < (selSlot.segs.at(-1)?.tOut ?? 0)) {
    const [x, y, w, h] = selSlot.rect, lw = Math.max(3, cv.width / 300);
    ctx.save();
    guideRect(ctx, x + lw, y + lw, w - lw * 2, h - lw * 2, lw, [lw * 4, lw * 3]);
    ctx.restore();
    const it = pickedSlotSeg(t);
    if (it) paintSlotSelection(ctx, it, cv.width / cv.getBoundingClientRect().width);
  }
  for (const b of sizeData().blocks) {
    const a = alphaAt(b, t);
    const L = layout(ctx, b);
    if (b.behind && mv) paintBehind(ctx, b, L, t, matte); else paintBlock(ctx, b, L, t);
    // 고른 줄은 멈춰 있을 때 점선 상자로
    if (cur.inplace?.id === b.id) paintInplace(ctx, b, L); // 고치는 중 — 커서 + 점선 상자는 그대로
    if (b.id === cur.sel && video.paused && (a > 0 || cur.inplace?.id === b.id)) {
      const [x, y, w, h] = L.box, pad = 10;
      ctx.save();
      guideRect(ctx, x - pad, y - pad, w + pad * 2, h + pad * 2, Math.max(2, cv.width / 400), [10, 8]);
      ctx.restore();
    }
  }
  // 잘라낸 구간은 재생 중 건너뛴다 — 결과 영상처럼 앞뒤가 이어져 보이게.
  // 브라우저(사파리 등)에 따라 재생 중 건너뛰면 멈춰 버려서, 건너뛴 뒤(seeked) 다시 재생한다
  const hitCut = !video.paused && !cur.skipping && cur.cuts.find(c => t >= c.in - 0.02 && t < c.out);
  if (hitCut) {
    cur.skipping = true;
    video.currentTime = hitCut.out;
  }
  syncAudio(video, t);
  syncHead(t);
  syncSelMarks();
  cur.raf = requestAnimationFrame(frame);
}

const ICON_PLAY = '<svg width="14" height="14" viewBox="0 0 14 14"><path d="M3 1.5v11l9-5.5z" fill="currentColor"/></svg>';
const ICON_PAUSE = '<svg width="14" height="14" viewBox="0 0 14 14"><path d="M3 1.5h3v11H3zM8 1.5h3v11H8z" fill="currentColor"/></svg>';

// ── 가운데: 미리보기 ──────────────────────────────────────

/** 장면 블록들의 보이는 구간 — 1초 넘게 떨어지면 따로 [[a, z], …] */
function sceneRanges(bl) {
  return [...bl].sort((p, q) => p.tIn - q.tIn).reduce((out, b) => {
    const last = out[out.length - 1];
    if (last && b.tIn <= last[1] + 1) last[1] = Math.max(last[1], b.tOut); else out.push([b.tIn, b.tOut]);
    return out;
  }, []);
}

function renderCanvasArea() {
  const s = sizeData();
  cur.matteCache = null; // 사이즈가 바뀌면 앞 레이어도 새로
  cur.emptyCache = null;
  const dur = s.dur;
  // 장면 구간 — 필름스트립 위에 띠. 누르면 오른쪽 Edit panel 에서 그 장면이 펼쳐진다
  // 한 장면 블록이 멀리 떨어져 있으면 (Pre KV 5번: 시작·끝 "Only at LG.com") 띠를 구간마다 따로 — 하나로 이으면 다른 장면을 덮는다
  const scenes = cur.data.scenes.flatMap(sc => sceneRanges(s.blocks.filter(b => b.scene === sc.n)).map(([a, z]) =>
    `<button type="button" class="vd-band" data-vd-band="${sc.n}" style="left:${a / dur * 100}%;width:${(z - a) / dur * 100}%" title="Scene ${sc.n} · ${fmt(a)} – ${fmt(z)}">${sc.n}</button>`)).join('');
  $('#canvas').innerHTML = `
    <div class="vd-wrap">
      <div class="vd-toolbar">
        <div class="vd-tool-group">
          <button type="button" class="vd-icon" id="vdUndo" title="Undo (⌘Z)" aria-label="Undo"><svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M5.5 3.5L2.5 6.5l3 3M2.5 6.5H10a3.5 3.5 0 010 7H7" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
          <button type="button" class="vd-icon" id="vdRedo" title="Redo (⇧⌘Z)" aria-label="Redo"><svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M10.5 3.5l3 3-3 3M13.5 6.5H6a3.5 3.5 0 000 7h3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
          <span class="vd-tool-sep"></span>
          <button type="button" class="vd-tool-btn" id="vdStartOver"><svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M2.5 8a5.5 5.5 0 105.5-5.5H5M5 .5l-2.5 2 2.5 2" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>Start over</button>
        </div>
        <div class="vd-tool-group">
          <button type="button" class="vd-icon" id="vdZoomOut" aria-label="Zoom out">−</button>
          <span class="vd-zoom-val" id="vdZoomVal">${cur.zoom}%</span>
          <button type="button" class="vd-icon" id="vdZoomIn" aria-label="Zoom in">+</button>
          <span class="vd-tool-sep"></span>
          <button type="button" class="vd-tool-btn" id="vdZoomReset">Reset zoom</button>
        </div>
      </div>
      <div class="vd-stage-box">
        <div class="vd-stage">
          <video id="vdVideo" src="${DIR}/${cur.type.key}/${s.plate}" playsinline preload="auto" muted></video>
          <audio id="vdAudio" src="${DIR}/${cur.type.key}/${s.plate}" preload="auto"></audio>
          ${s.matte ? `<video id="vdMatte" src="${DIR}/${cur.type.key}/${s.matte}" playsinline preload="auto" muted hidden></video>` : ''}
          ${s.empty ? `<video id="vdEmpty" src="${DIR}/${cur.type.key}/${s.empty}" playsinline preload="auto" muted hidden></video>` : ''}
          <canvas id="vdOverlay" width="${s.w}" height="${s.h}"></canvas>
        </div>
      </div>
      <div class="vd-timeline">
        <button type="button" class="vd-play" id="vdPlay" aria-label="Play / pause (Space)" title="Play / pause (Space)">${ICON_PLAY}</button>
        <div class="vd-tl">
          <div class="vd-bands">${scenes}</div>
          <div class="vd-strip" id="vdStrip">
            <div class="vd-frames" id="vdFrames"></div>
            <div class="vd-cuts" id="vdCuts"></div>
            <div class="vd-head" id="vdHead"></div>
          </div>
        </div>
      </div>
      <div class="vd-subbar">
        <button type="button" class="vd-cut-btn" id="vdCutAdd" title="Cut out a part at the playhead">✂ Cut</button>
        <span class="vd-cut-chip" id="vdCutCtl" hidden>
          <b id="vdCutName">✂</b>
          <span id="vdIn">0.00s</span> → <span id="vdOut">0.00s</span>
          <span class="vd-cut-len" id="vdCutLen"></span>
          <button type="button" class="vd-cut-del" id="vdCutRemove" title="Delete this cut" aria-label="Delete this cut"><svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        </span>
        <button type="button" class="vd-link" id="vdCutClear" hidden>Clear all</button>
        <span class="vd-hint" id="vdHint">Drag the yellow handles · ← → move 1 frame</span>
        <span class="vd-result">Video <b id="vdLen">0.00s</b></span>
        <button type="button" class="vd-mute" id="vdMute">${cur.muted === false ? 'Sound on' : 'Sound off'}</button>
      </div>
      <div class="vd-size-box">
        <p class="vd-size-label">SIZE</p>
        <div class="vd-sizes" role="tablist">
          ${SIZE_ORDER.filter(k => cur.data.sizes[k]).map(k => `<button type="button" class="${k === cur.size ? 'on' : ''}" data-vd-size="${k}">${k.replace('x', '×')}</button>`).join('')}
        </div>
      </div>
    </div>`;
  const video = $('#vdVideo');
  $('#vdAudio').muted = cur.muted !== false; // 사이즈를 바꿔도 소리 설정은 그대로 (영상은 늘 음소거 — 소리는 #vdAudio)
  // 처음 열면 0초부터 (재생 위치와 보이는 장면이 같게) — 전엔 마지막 장면(poster, 로고 컷)을 첫 화면으로 보이고 재생 위치도 끝에 두었다
  if (cur.time) video.currentTime = cur.time;
  cur.posterOn = false;
  const posterOff = () => { cur.posterOn = false; };
  video.addEventListener('play', posterOff, { once: true });
  video.addEventListener('seeking', posterOff, { once: true });
  fitStage();
  cur.ro?.disconnect();
  cur.ro = new ResizeObserver(() => { fitStage(); buildFrames(); });
  cur.ro.observe($('.vd-stage-box'));
  cur.ro.observe($('#vdStrip'));
  buildFrames();
  syncTrim();
  syncHead(video.currentTime);
  bindCanvas();
}

// ── 타임라인 (아이폰 편집처럼 — 필름스트립 + 노란 손잡이로 앞뒤 자르기) ──

const STRIP_N = 30; // strip-<size>.jpg 의 칸 수 (scripts 없이 ffmpeg 로 구움 — VIDEO-TEST-NOTES.md)
const frameDur = () => 1 / sizeData().fps;
const snap = t => Math.round(t * sizeData().fps) / sizeData().fps; // 프레임 단위로 맞춘다
const MIN_CUT = 0.1;    // 잘라낼 구간 최소 (초)
const MIN_KEEP = 1.0;   // 남는 영상 최소 (초)
const AUDIO_FADE = 1.0; // 결과 영상 끝 소리 페이드 아웃 (초) — 서버(videoRender.ts)와 같은 값

const cutLen = () => cur.cuts.reduce((n, c) => n + c.out - c.in, 0);
const outLen = () => sizeData().dur - cutLen();
/** 원본 시간 → 결과 영상 시간 (잘라낸 구간 안이면 잘린 자리) */
const outTime = t => cur.cuts.reduce((ot, c) => (t >= c.out ? ot - (c.out - c.in) : t > c.in ? ot - (t - c.in) : ot), t);
/** 남는 조각들 [[시작, 끝], …] */
const keeps = () => {
  const out = [];
  let a = 0;
  for (const c of cur.cuts) { if (c.in > a) out.push([a, c.in]); a = c.out; }
  if (sizeData().dur > a) out.push([a, sizeData().dur]);
  return out;
};

/**
 * 미리보기 소리 — 소리는 자르지 않는다: 음악 한 줄을 처음부터 이어서 틀고, 결과 영상 길이에서 끝 AUDIO_FADE 초만 페이드 아웃.
 * 영상이 잘린 구간을 건너뛰어도 소리(#vdAudio)는 결과 영상 시간(outTime)을 따라 그대로 흘러간다.
 */
function syncAudio(video, t) {
  const audio = $('#vdAudio');
  if (!audio) return;
  if (video.paused) { if (!audio.paused) audio.pause(); return; }
  const want = outTime(t);
  if (audio.paused) { audio.currentTime = want; void audio.play().catch(() => {}); }
  else if (!cur.skipping && Math.abs(audio.currentTime - want) > 0.25) audio.currentTime = want; // 많이 어긋났을 때만 맞춘다
  audio.volume = Math.max(0, Math.min(1, (outLen() - audio.currentTime) / AUDIO_FADE));
}

/** 필름스트립 — 칸 높이에 맞춘 원래 비율 썸네일을 폭만큼 이어 붙인다 */
function buildFrames() {
  const box = $('#vdFrames');
  if (!cur || !box) return;
  const s = sizeData();
  const W = box.clientWidth, H = box.clientHeight;
  if (!W || !H) return;
  const tw = H * s.w / s.h;
  const n = Math.ceil(W / tw);
  const url = `${DIR}/${cur.type.key}/strip-${cur.size}.jpg`;
  box.innerHTML = Array.from({ length: n }, (_, i) => {
    const t = (i + 0.5) * tw / W * s.dur;
    const k = Math.min(STRIP_N - 1, Math.floor(t / s.dur * STRIP_N));
    return `<span style="width:${tw}px;background-image:url('${url}');background-size:${tw * STRIP_N}px ${H}px;background-position:${-k * tw}px 0"></span>`;
  }).join('');
}

const HANDLE_IN = '<svg width="8" height="14" viewBox="0 0 8 14"><path d="M6 2L2 7l4 5" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const HANDLE_OUT = '<svg width="8" height="14" viewBox="0 0 8 14"><path d="M2 2l4 5-4 5" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/** 잘라낼 구간들 — 고른 구간(노란 테두리·손잡이)과 나머지(빗금만) */
function syncTrim() {
  if (!cur || !$('#vdCuts')) return;
  const { dur } = sizeData();
  if (cur.ac >= cur.cuts.length) cur.ac = cur.cuts.length - 1;
  $('#vdCuts').innerHTML = cur.cuts.map((c, i) => {
    const on = i === cur.ac;
    return `<div class="vd-trim${on ? ' active' : ''}" data-vd-cut="${i}" style="left:${c.in / dur * 100}%;width:${(c.out - c.in) / dur * 100}%" title="Cut ${i + 1} · ${fmt(c.in)} – ${fmt(c.out)}">
      <span class="vd-cut-label">✂${cur.cuts.length > 1 ? ` ${i + 1}` : ''}</span>
      ${on ? `<span class="vd-h" data-vd-h="in" title="Drag — start of the part to cut">${HANDLE_IN}</span><span class="vd-h" data-vd-h="out" title="Drag — end of the part to cut">${HANDLE_OUT}</span>` : ''}
    </div>`;
  }).join('');
  const c = cur.cuts[cur.ac];
  $('#vdCutCtl').hidden = !c;
  $('#vdCutClear').hidden = cur.cuts.length < 2;
  if (c) {
    $('#vdCutName').textContent = cur.cuts.length > 1 ? `✂ ${cur.ac + 1}` : '✂';
    $('#vdIn').textContent = fmt(c.in);
    $('#vdOut').textContent = fmt(c.out);
    $('#vdCutLen').textContent = `(${(c.out - c.in).toFixed(1)}s)`;
  }
  $('#vdHint').hidden = !c;
  $('#vdLen').textContent = fmt(outLen());
  syncCutScenes();
}

/** 문구가 통째로 잘려 나간 장면은 Edit panel 에 표시 */
function syncCutScenes() {
  const ks = keeps();
  const shown = b => ks.some(([a, z]) => Math.min(z, b.tOut) - Math.max(a, b.tIn) > 0.05);
  document.querySelectorAll('.vd-scene').forEach(el => {
    const bl = sizeData().blocks.filter(b => b.scene === Number(el.dataset.scene));
    el.classList.toggle('gone', cur.cuts.length > 0 && !bl.some(shown));
  });
}

function syncHead(t) {
  const head = $('#vdHead');
  if (!head) return;
  head.style.left = `${t / sizeData().dur * 100}%`;

}

function setTrim(which, t) {
  const { dur } = sizeData();
  const c = cur.cuts[cur.ac];
  if (!c) return;
  const prev = cur.cuts[cur.ac - 1], next = cur.cuts[cur.ac + 1];
  const others = cutLen() - (c.out - c.in);
  const maxLen = dur - MIN_KEEP - others; // 남는 영상이 MIN_KEEP 보다 짧아지지 않게
  // 옆 구간과 겹치지 않게
  if (which === 'in') c.in = Math.max(prev ? prev.out : 0, c.out - maxLen, Math.min(snap(t), c.out - MIN_CUT));
  else c.out = Math.min(next ? next.in : dur, c.in + maxLen, Math.max(snap(t), c.in + MIN_CUT));
  cur.lastH = which; // ← → 키가 움직일 쪽
  syncTrim();
  const video = $('#vdVideo');
  video.pause();
  video.currentTime = which === 'in' ? c.in : c.out; // 자르는 자리의 프레임을 미리보기에
}

/** ✂ Cut a part — 재생헤드 자리에 1초짜리 구간을 더한다 (이미 구간 안이면 그 구간을 고른다) */
function addCut() {
  const { dur } = sizeData();
  const t = snap($('#vdVideo')?.currentTime ?? 0);
  const inside = cur.cuts.findIndex(c => t >= c.in && t < c.out);
  if (inside >= 0) { cur.ac = inside; syncTrim(); return; }
  const next = cur.cuts.find(c => c.in > t);
  let a = Math.max(0, Math.min(dur - MIN_CUT, t));
  let z = Math.min(next ? next.in : dur, a + 1);
  if (z - a < MIN_CUT) return; // 바로 뒤에 구간이 붙어 있으면 자리가 없다
  if (outLen() - (z - a) < MIN_KEEP) return;
  cur.cuts.push({ in: snap(a), out: snap(z) });
  cur.cuts.sort((x, y) => x.in - y.in);
  cur.ac = cur.cuts.findIndex(c => c.in === snap(a));
  syncTrim();
  commit();
}

/** 재생 — 끝에 있으면 처음부터 (잘라낸 구간은 frame() 이 건너뛴다) */
function togglePlay() {
  const video = $('#vdVideo');
  if (!video) return;
  if (!video.paused) { video.pause(); return; }
  if (video.ended || video.currentTime >= sizeData().dur - frameDur()) video.currentTime = 0;
  void video.play();
  // 소리는 누른 순간에 같이 튼다 (사파리는 사용자 동작 안에서만 소리 재생을 허락한다)
  const audio = $('#vdAudio');
  if (audio) { audio.currentTime = outTime(video.currentTime); void audio.play().catch(() => {}); }
}

/** 장면 번호를 누르면 — 오른쪽에서 그 장면만 펼치고, 문구가 다 보이는 때로 */
function openScene(n) {
  cur.open = new Set([n]);
  document.querySelectorAll('.vd-scene').forEach(el => {
    const on = Number(el.dataset.scene) === n;
    el.classList.toggle('open', on);
    el.querySelector('.vd-scene-head')?.setAttribute('aria-expanded', String(on));
  });
  const first = sizeData().blocks.find(b => b.scene === n);
  if (first) selectBlock(first.id);
  document.querySelector(`.vd-scene[data-scene="${n}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

/** 미리보기 상자 안에 영상 비율 그대로 가장 크게 */
function fitStage() {
  const box = $('.vd-stage-box'), stage = $('.vd-stage');
  if (!cur || !box || !stage) return;
  const { w, h } = sizeData();
  const BASE = 0.94; // 기본(100%) = 상자에 꽉 맞춘 크기의 94% (2026-12-14 예전 130% 를 새 100% 로)
  const k = Math.min(box.clientWidth / w, box.clientHeight / h) * BASE * cur.zoom / 100;
  stage.style.width = `${Math.floor(w * k)}px`;
  stage.style.height = `${Math.floor(h * k)}px`;
  // 확대해서 상자보다 커지면 스크롤 — 가운데 정렬은 넘치지 않을 때만
  box.classList.toggle('over', w * k > box.clientWidth || h * k > box.clientHeight);
}

function bindCanvas() {
  const video = $('#vdVideo'), cv = $('#vdOverlay');
  const play = $('#vdPlay');
  // 아이콘은 재생·멈춤이 바뀔 때만 바꾼다 — 예전엔 매 프레임 갈아 끼워서 누르는 사이 버튼 속이 바뀌어 클릭이 씹혔다
  const icon = () => { play.innerHTML = video.paused ? ICON_PLAY : ICON_PAUSE; };
  video.addEventListener('play', icon);
  video.addEventListener('pause', icon);
  video.addEventListener('seeked', () => {
    if (!cur?.skipping) return;
    cur.skipping = false;
    if (video.paused) void video.play();
  });
  // 건너뛰는 사이에 사용자가 멈추면 다시 재생하지 않는다
  play.addEventListener('mousedown', () => { if (cur) cur.skipping = false; });
  play.addEventListener('mousedown', e => e.preventDefault()); // 포커스를 가져가지 않게 (Space 는 아래 키 처리로)
  play.addEventListener('click', togglePlay);
  const zoomTo = z => { cur.zoom = Math.max(50, Math.min(200, z)); $('#vdZoomVal').textContent = `${cur.zoom}%`; fitStage(); };
  $('#vdZoomOut').addEventListener('click', () => zoomTo(cur.zoom - 10));
  $('#vdZoomIn').addEventListener('click', () => zoomTo(cur.zoom + 10));
  $('#vdZoomReset').addEventListener('click', () => zoomTo(100));
  $('#vdUndo').addEventListener('click', () => stepHistory(-1));
  $('#vdRedo').addEventListener('click', () => stepHistory(1));
  $('#vdStartOver').addEventListener('click', () => {
    cur.edits = blankEdits();
    cur.cuts = [];
    cur.ac = -1;
    video.pause();
    video.currentTime = 0;
    renderEditArea();
    syncTrim();
    commit();
  });
  syncHistory();
  $('#vdCutAdd').addEventListener('click', addCut);
  $('#vdCutRemove').addEventListener('click', () => { cur.cuts.splice(cur.ac, 1); cur.ac = cur.cuts.length - 1; syncTrim(); commit(); });
  $('#vdCutClear').addEventListener('click', () => { cur.cuts = []; cur.ac = -1; syncTrim(); commit(); });
  document.querySelectorAll('[data-vd-nudge]').forEach(b => b.addEventListener('click', () => {
    const which = b.dataset.vdNudge;
    const c = cur.cuts[cur.ac];
    if (!c) return;
    setTrim(which, c[which] + Number(b.dataset.d) * frameDur());
    commit();
  }));
  document.querySelectorAll('[data-vd-band]').forEach(b => b.addEventListener('click', () => openScene(Number(b.dataset.vdBand))));
  // 필름스트립 — 손잡이를 끌면 잘라낼 구간 조절, 그 밖을 누르거나 끌면 재생헤드 이동 (잘라낸 구간도 볼 수 있다)
  const strip = $('#vdStrip');
  const timeAt = e => {
    const r = strip.getBoundingClientRect();
    return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * sizeData().dur;
  };
  strip.addEventListener('pointerdown', e => {
    const h = e.target.closest('[data-vd-h]');
    const box = e.target.closest('[data-vd-cut]');
    if (!h && box && Number(box.dataset.vdCut) !== cur.ac) { cur.ac = Number(box.dataset.vdCut); syncTrim(); }
    strip.setPointerCapture(e.pointerId);
    video.pause();
    cur.tlDrag = h ? h.dataset.vdH : 'head';
    if (!h) video.currentTime = snap(timeAt(e));
  });
  strip.addEventListener('pointermove', e => {
    if (!cur.tlDrag) return;
    if (cur.tlDrag === 'head') video.currentTime = snap(timeAt(e));
    else setTrim(cur.tlDrag, timeAt(e));
  });
  const tlEnd = () => { if (cur.tlDrag && cur.tlDrag !== 'head') commit(); cur.tlDrag = null; };
  strip.addEventListener('pointerup', tlEnd);
  strip.addEventListener('pointercancel', tlEnd);
  $('#vdMute').addEventListener('click', e => {
    const audio = $('#vdAudio');
    audio.muted = !audio.muted;
    cur.muted = audio.muted;
    e.currentTarget.textContent = audio.muted ? 'Sound off' : 'Sound on';
  });
  document.querySelectorAll('[data-vd-size]').forEach(btn => btn.addEventListener('click', () => {
    if (btn.dataset.vdSize === cur.size) return;
    cur.time = video.currentTime;
    cur.size = btn.dataset.vdSize;
    renderCanvasArea();
    renderEditArea();
    syncDownload();
  }));
  // 미리보기에서 글자를 끌어 옮긴다 (멈춘 상태로) — 지금 보이는 줄만 잡힌다
  const toVideo = e => {
    const r = cv.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width * cv.width, (e.clientY - r.top) / r.height * cv.height];
  };
  /** 누른 자리가 고른 칸 제품의 손잡이·몸통인가 → { it, mode: 'move' | 'nw'… } */
  const slotHit = (x, y) => {
    if (!video.paused) return null;
    const it = pickedSlotSeg(video.currentTime);
    if (!it) return null;
    const r = productRect(it.sl, it.g, it.P.img, it.key);
    const tol = 10 * cv.width / cv.getBoundingClientRect().width;
    for (const [m, [hx, hy]] of Object.entries(slotHandles(r))) if (Math.abs(x - hx) <= tol && Math.abs(y - hy) <= tol) return { it, mode: m, r };
    if (x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3]) return { it, mode: 'move', r };
    return null;
  };
  // 미리보기에서 바로 고치기 — 글자를 두 번 누르면 그 자리에서 고친다 (Enter 줄바꿈 · Esc·바깥 클릭 끝)
  cv.addEventListener('dblclick', e => {
    if (!cur || cur.slotDrag) return;
    if (cur.inplace) { e.preventDefault(); cur.inplace.ta.select(); return; } // 고치는 중 두 번 누르면 전체 선택
    const [x, y] = toVideo(e), t = viewT(video), pad = 16, ctx = cv.getContext('2d');
    const b = [...sizeData().blocks].reverse().find(q => {
      if (q.kind === 'counter' || alphaAt(q, t) <= 0) return false;
      const [bx, by, bw, bh] = layout(ctx, q).box;
      return x >= bx - pad && x <= bx + bw + pad && y >= by - pad && y <= by + bh + pad;
    });
    if (b) { e.preventDefault(); editInPlace(b); }
  });
  const editInPlace = b => {
    document.querySelector('.vd-inplace')?.remove();
    video.pause();
    selectBlock(b.id, false);
    const was = textOf(b);
    // 보이지 않는 입력칸 — 글자·커서·선택은 미리보기 캔버스에 영상 글꼴로 그린다 (paintInplace). 한글 조합(IME)도 이 칸이 받는다
    const ta = document.createElement('textarea');
    ta.className = 'vd-inplace';
    ta.value = was;
    ta.spellcheck = false;
    const L = layout(cv.getContext('2d'), b), R = cv.getBoundingClientRect(), k = R.width / cv.width;
    Object.assign(ta.style, { left: `${R.left + L.box[0] * k}px`, top: `${R.top + (L.box[1] + L.box[3]) * k}px` }); // 조합 후보 창이 글자 밑에 뜨게
    document.body.appendChild(ta);
    ta.focus();
    ta.setSelectionRange(was.length, was.length);
    cur.inplace = { id: b.id, ta, since: performance.now() };
    const panel = () => document.querySelector(`[data-vd-text="${b.id}"]`);
    const set = v => {
      cur.edits.text[b.id] = v;
      const p = panel();
      if (p && p.value !== v) { p.value = v; p.rows = Math.max(1, v.split('\n').length); }
      markChanged(b.id); syncSceneTitle(b.id);
    };
    let done = false;
    const finish = keep => {
      if (done) return; done = true;
      if (!keep) { if (was === b.text) delete cur.edits.text[b.id]; else cur.edits.text[b.id] = was; set(textOf(b)); }
      cur.inplace = null;
      ta.remove();
      commit();
    };
    cur.inplace.finish = finish;
    ta.addEventListener('input', () => { cur.inplace && (cur.inplace.since = performance.now()); set(ta.value); });
    ta.addEventListener('keydown', ev => {
      ev.stopPropagation(); // 스페이스(재생)·화살표(프레임) 단축키가 먹지 않게
      if (cur.inplace) cur.inplace.since = performance.now();
      // Enter = 줄바꿈 (입력칸 기본). Esc·⌘/Ctrl+Enter = 끝내기 (고친 그대로 — 되돌리기는 ⌘Z)
      if (ev.key === 'Escape' || (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey) && !ev.isComposing)) { ev.preventDefault(); finish(true); }
    });
    ta.addEventListener('blur', () => setTimeout(() => { if (cur?.inplace?.ta === ta && document.activeElement !== ta) finish(true); }, 0));
  };
  /** 고치는 중 — 누른 자리로 커서를 옮긴다 (글자 밖을 누르면 끝낸다). 처리했으면 true */
  const inplaceClick = e => {
    const ip = cur?.inplace;
    if (!ip) return false;
    const b = sizeData().blocks.find(q => q.id === ip.id);
    const [x, y] = toVideo(e);
    const L = layout(cv.getContext('2d'), b), pad = 16, [bx, by, bw, bh] = L.box;
    if (!(x >= bx - pad && x <= bx + bw + pad && y >= by - pad && y <= by + bh + pad)) { ip.finish(true); return false; }
    e.preventDefault();
    const i = rawIndexAt(cv.getContext('2d'), b, L, x, y);
    ip.ta.focus();
    ip.ta.setSelectionRange(i, i);
    ip.since = performance.now();
    return true;
  };
  cv.addEventListener('pointerdown', e => { if (inplaceClick(e)) e.stopImmediatePropagation(); }, true);
  // 영상 밖 회색 바탕을 눌러도 끈다
  $('.vd-stage-box').addEventListener('pointerdown', e => { if (e.target !== cv && cur) clearGuides(); });
  const CURSOR = { move: 'move', nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize' };
  cv.addEventListener('pointerdown', e => {
    const [x, y] = toVideo(e);
    const ctx = cv.getContext('2d');
    const t = viewT(video), pad = 16;
    // 다른 칸의 바꾼 제품을 눌렀으면 — 그 칸을 고르고 바로 잡는다
    const under = liveSlotSegs(t).find(it => { if (phaseAt(it.g, t) === 'hidden') return false; const r = productRect(it.sl, it.g, it.P.img, it.key); return x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3]; });
    if (under && (cur.slotSel !== under.sl.n || cur.guideOff)) { video.pause(); selectSlot(under.sl.n); focusPanel(`.vd-slot[data-slot="${under.sl.n}"]`); }
    // 스티커 — 고른 것의 × · 모서리 먼저, 그다음 누른 자리의 스티커 (위에 있는 것)
    const unit = cv.width / cv.getBoundingClientRect().width;
    const sg = video.paused && stickerGuide(t);
    if (sg) {
      const [lx, ly] = guideLocal(sg, x, y), [xx, xy] = stkXAt(sg.r, unit), [rx, ry] = stkRotAt(sg.r, unit);
      if (Math.hypot(lx - rx, ly - ry) <= 14 * unit) { // 돌리기 — 가운데 둘레로 끈 각도만큼
        cv.setPointerCapture(e.pointerId);
        const cx = sg.r[0] + sg.r[2] / 2, cy = sg.r[1] + sg.r[3] / 2;
        cur.stkDrag = { id: kid(sg.st.id), mode: 'rot', c: [cx, cy], a0: Math.atan2(y - cy, x - cx), rot: sg.rot };
        return;
      }
      if (Math.hypot(lx - xx, ly - xy) <= (STK_X + 4) * unit) { // 지우기
        cur.edits.stickerDel ||= {};
        cur.edits.stickerDel[kid(sg.st.id)] = true;
        cur.stickerSel = null;
        renderEditArea(); commit(); return;
      }
      const tol = 12 * unit;
      for (const [m, [hx, hy]] of Object.entries(slotHandles(sg.r))) if (Math.abs(lx - hx) <= tol && Math.abs(ly - hy) <= tol) {
        cv.setPointerCapture(e.pointerId);
        cur.stkDrag = { id: kid(sg.st.id), mode: m, rot: sg.rot, r: sg.r, scale: stkScale(sg.st.id), anchor: [sg.r[0] + sg.r[2] / 2, sg.r[1] + sg.r[3] / 2], corner: [hx, hy] };
        return;
      }
    }
    if (stickersOf().length) {
      const hitSt = liveStickers(t).find(({ st, fr }) => { const r = logoFit(st) || stkRect(st, fr), [px, py] = rotPt(x, y, r[0] + r[2] / 2, r[1] + r[3] / 2, -stkRot(st.id)); return px >= r[0] && px <= r[0] + r[2] && py >= r[1] && py <= r[1] + r[3]; });
      if (hitSt) {
        video.pause();
        cur.stickerSel = kid(hitSt.st.id); cur.guideOff = false; dropSlotSel();
        if (cur.sel) { cur.sel = null; document.querySelectorAll('.vd-block.sel').forEach(el => el.classList.remove('sel')); }
        cv.setPointerCapture(e.pointerId);
        cur.stkDrag = { id: kid(hitSt.st.id), mode: 'move', start: [x, y], off: [...stkOff(hitSt.st.id)] };
        syncStickerList(); focusStickers();
        return;
      }
    }
    const sh = slotHit(x, y);
    if (sh) { // 칸 제품 옮기기·크기
      const { it, mode, r } = sh;
      cv.setPointerCapture(e.pointerId);
      const [, , cw, ch] = it.sl.rect;
      cur.slotDrag = {
        key: it.key, mode, start: [x, y], r,
        off: [...(cur.edits.slotOff?.[it.key] || [0, 0])], scale: cur.edits.slotScale?.[it.key] ?? 100, cw, ch,
        // 크기 바꿀 때 고정할 가운데
        anchor: mode === 'move' ? null : [r[0] + r[2] / 2, r[1] + r[3] / 2],
      };
      return;
    }
    const hit = [...sizeData().blocks].reverse().find(b => {
      if (alphaAt(b, t) <= 0) return false;
      const [bx, by, bw, bh] = layout(ctx, b).box;
      return x >= bx - pad && x <= bx + bw + pad && y >= by - pad && y <= by + bh + pad;
    });
    if (!hit) { // 글자가 아니면 — 그리드 칸을 누른 것 (엔딩 화면 전까지)
      const sl = slotsOf().find(q => { const [sx, sy, sw, sh] = q.rect; return x >= sx && x < sx + sw && y >= sy && y < sy + sh; });
      const ce = sl && clipOn(sl.n), run = ce && clipRun(sl);
      if (run && t >= run.a && t < run.z) { // 바꾼 영상 칸 — 고르고 바로 끌어 옮긴다
        video.pause();
        if (cur.slotSel !== sl.n || cur.guideOff) { selectSlot(sl.n); focusPanel(`.vd-slot[data-slot="${sl.n}"]`); }
        cv.setPointerCapture(e.pointerId);
        cur.clipDrag = { n: sl.n, sl, start: [x, y], off: [...(ce.off || [0, 0])] };
        return;
      }
      // 이미 고른 칸의 빈 곳이나 칸 밖(바탕)을 누르면 가이드를 끈다
      if (sl && t < (sl.segs.at(-1)?.tOut ?? 0) && (cur.slotSel !== sl.n || cur.guideOff)) { video.pause(); selectSlot(sl.n); focusPanel(`.vd-slot[data-slot="${sl.n}"]`); } else clearGuides();
      return;
    }
    video.pause();
    if (cur.stickerSel) { cur.stickerSel = null; syncStickerList(); }
    selectBlock(hit.id, false);
    focusPanel(`.vd-block[data-vd-block="${hit.id}"]`);
    cv.setPointerCapture(e.pointerId);
    cur.drag = { id: hit.id, start: [x, y], off: [...offOf(hit)] };
  });
  cv.addEventListener('pointermove', e => {
    if (cur.stkDrag) {
      const d = cur.stkDrag, [x, y] = toVideo(e);
      if (d.mode === 'rot') { // 0·45·90… 근처(3도 안)면 딱 맞춘다
        let deg = d.rot + (Math.atan2(y - d.c[1], x - d.c[0]) - d.a0) * 180 / Math.PI;
        deg = ((Math.round(deg) % 360) + 540) % 360 - 180;
        const snap = Math.round(deg / 45) * 45;
        if (Math.abs(deg - snap) <= 3) deg = snap;
        cur.edits.stickerRot ||= {};
        if (deg) cur.edits.stickerRot[d.id] = deg; else delete cur.edits.stickerRot[d.id];
        return;
      }
      if (d.mode === 'move') {
        cur.edits.stickerOff ||= {};
        (cur.edits.stickerOff[cur.size] ||= {})[d.id] = [Math.round(d.off[0] + x - d.start[0]), Math.round(d.off[1] + y - d.start[1])];
      } else { // 크기 — 가운데 고정, 가운데에서 끈 거리만큼 (제품 칸과 같다)
        // 가운데→모서리 대각선 위로 내린 거리 비율 — 가로나 세로로만 끌어도 줄고 커진다 (전엔 큰 쪽만 봐서 안쪽으로 끌어도 잘 안 줄었다)
        const [ax, ay] = d.anchor, vx = d.corner[0] - ax, vy = d.corner[1] - ay, [qx, qy] = rotPt(x, y, ax, ay, -(d.rot || 0)); // 돌린 칸이면 돌리기 전 자리로
        const k = Math.max(0, ((qx - ax) * vx + (qy - ay) * vy) / (vx * vx + vy * vy || 1));
        cur.edits.stickerScale ||= {};
        cur.edits.stickerScale[d.id] = Math.round(Math.max(10, Math.min(400, d.scale * k)));
      }
      return;
    }
    if (cur.slotDrag) { dragSlot(...toVideo(e)); return; }
    if (cur.clipDrag) {
      const d = cur.clipDrag, c = cur.edits.clip[d.n], [x, y] = toVideo(e), [, , w, h] = d.sl.rect;
      if (!c) return;
      c.off = [d.off[0] + (x - d.start[0]) / w, d.off[1] + (y - d.start[1]) / h];
      clampClipOff(d.sl, c, clipItem(c.id));
      return;
    }
    if (!cur.drag) { // 손잡이 위에서 커서 모양
      const [x, y] = toVideo(e);
      const h = cur && slotHit(x, y);
      let c = h ? CURSOR[h.mode] : '';
      const sg = !c && video.paused && stickerGuide(viewT(video));
      if (sg) {
        const unit = cv.width / cv.getBoundingClientRect().width, [xx, xy] = stkXAt(sg.r, unit);
        if (Math.hypot(x - xx, y - xy) <= (STK_X + 4) * unit) c = 'pointer';
        else for (const [m, [hx, hy]] of Object.entries(slotHandles(sg.r))) if (Math.abs(x - hx) <= 12 * unit && Math.abs(y - hy) <= 12 * unit) c = CURSOR[m];
        if (!c && x >= sg.r[0] && x <= sg.r[0] + sg.r[2] && y >= sg.r[1] && y <= sg.r[1] + sg.r[3]) c = 'move';
      }
      cv.style.cursor = c;
      return;
    }
    const [x, y] = toVideo(e);
    const o = cur.drag.off;
    setOff(cur.drag.id, [Math.round(o[0] + x - cur.drag.start[0]), Math.round(o[1] + y - cur.drag.start[1])]);
  });
  const dragSlot = (x, y) => {
    const d = cur.slotDrag;
    const { sl, g } = segOf(d.key), P = slotProd(d.key);
    if (!sl || !P) return;
    cur.edits.slotOff ||= {};
    if (d.mode === 'move') {
      cur.edits.slotOff[d.key] = [d.off[0] + (x - d.start[0]) / d.cw, d.off[1] + (y - d.start[1]) / d.ch];
      return;
    }
    // 크기 — 가운데를 고정하고, 가운데에서 끈 거리만큼 (가로·세로 중 큰 쪽) 비율 그대로.
    // 자리는 가운데 기준이라 옮김(slotOff)은 그대로 두면 가운데가 제자리에 있다
    const [ax, ay] = d.anchor;
    const k = Math.max(Math.abs(x - ax) / (d.r[2] / 2), Math.abs(y - ay) / (d.r[3] / 2));
    const scale = Math.round(Math.max(SCALE_MIN, Math.min(SCALE_MAX, d.scale * k)));
    cur.edits.slotScale[d.key] = scale;
    const inp = document.querySelector(`[data-vd-seg-scale="${d.key}"]`);
    if (inp) inp.value = scale;
    const out = document.querySelector(`[data-vd-seg-scale-val="${d.key}"]`);
    if (out) out.textContent = `${scale}%`;
  };
  const end = () => {
    if (cur.slotDrag) { cur.slotDrag = null; renderEditArea(); commit(); return; }
    if (cur.clipDrag) { cur.clipDrag = null; renderEditArea(); commit(); return; }
    if (cur.stkDrag) { cur.stkDrag = null; syncStickerList(); commit(); return; }
    if (cur.drag) commit(); cur.drag = null;
  };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);
}

// ── 오른쪽: Edit panel ────────────────────────────────────

function renderEditArea() {
  const s = sizeData();
  const scenes = cur.data.scenes.map(sc => {
    const bl = s.blocks.filter(b => b.scene === sc.n);
    const rs = sceneRanges(bl);
    const when = rs.map(([a, z]) => `${fmt(a)} – ${fmt(z)}`).join(' · ');
    const a = rs.length ? rs.reduce((p, q) => (q[1] - q[0] > p[1] - p[0] ? q : p))[0] : 0; // Play this scene: 가장 긴 구간 처음부터
    return `
      <section class="vd-scene${cur.open.has(sc.n) ? ' open' : ''}" data-scene="${sc.n}">
        <header class="vd-scene-head" data-vd-toggle="${sc.n}" role="button" tabindex="0" aria-expanded="${cur.open.has(sc.n)}">
          <span class="vd-scene-num">${sc.n}</span>
          <span class="vd-scene-title">${esc(bl.map(b => textOf(b).replace(/\*\*/g, '').replace(/\n/g, ' ')).filter(Boolean).join(' / ') || '(empty)')}</span>
          <span class="vd-scene-time">${when}</span>
          <svg class="vd-chev" width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M3 4.5l3 3 3-3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </header>
        <div class="vd-scene-body">
          <button type="button" class="vd-jump" data-vd-jump="${a}">▶ Play this scene</button>
          ${bl.map(b => blockHtml(b)).join('')}
        </div>
      </section>`;
  }).join('');
  $('#editBody').innerHTML = `
    <div class="tb-edit-asset">
      <p class="name">${esc(cur.type.label)}</p>
      <p class="meta">Video · ${cur.size.replace('x', '×')} · ${s.dur.toFixed(1)}s</p>
    </div>
    <div class="vd-note">
      <p>Text appears at the original timing with a <b>fade in / out</b>.</p>
      <p>Text and size apply to every video size. <b>Double-click</b> text on the preview to edit it there (Enter = new line, Esc or click outside = done). Position is set per size — drag the text on the preview or use X / Y.</p>
      <p>Press <b>Enter</b> for a new line. Wrap words in <b>**double asterisks**</b> to make them bold.</p>
    </div>
    ${slotsHtml()}
    ${stickersHtml()}${stickersOf().length && !slotsOf().length ? '<p class="vd-section-label">Text</p>' : ''}
    <div class="vd-scenes">${scenes}</div>
    <button type="button" class="vd-reset-all" data-vd-reset-all>Reset all text</button>`;
  syncCutScenes();
  drawStrips($('#editBody'));
  drawStickerThumbs();
}

const FX_CHEV = '<svg class="vd-fx-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>';

/** Shadow 드롭다운 — 빌더 Product 의 Shadow 패널과 같은 구성 (지우개는 영상이라 뺐다) */
function fxPanelHtml(key, g) {
  const fx = fxOf(key, g);
  const seg = (name, opts) => `<div class="seg" data-vd-fx-seg="${name}">${opts.map(([v, l]) => `<button type="button" data-v="${v}"${fx[name] === v ? ' class="on"' : ''}>${l}</button>`).join('')}</div>`;
  const slider = (path, label, min = 0, max = 100) => {
    const v = getPath(fx, path);
    return `<label class="fx-slider"><span>${label}</span><input type="range" min="${min}" max="${max}" value="${v}" data-vd-fx="${path}" /><output>${v}</output></label>`;
  };
  const check = path => `<input type="checkbox" data-vd-fx="${path}"${getPath(fx, path) ? ' checked' : ''} />`;
  const floorSide = fx.surface !== 'wall', wallSide = fx.surface !== 'floor';
  return `
    <div class="tb-fx-drop vd-fx">
      <div class="field">
        <div class="field-row"><span>Surface</span></div>
        ${seg('surface', [['floor', 'Floor'], ['wall', 'Wall'], ['both', 'Floor + Wall']])}
        <p class="hint">${SURFACE_HINT[fx.surface]}</p>
      </div>
      <div class="field">
        <div class="field-row"><span>Shadow direction</span></div>
        ${seg('direction', [['left', '↙ Left'], ['center', 'Center'], ['right', 'Right ↘']])}
      </div>
      ${floorSide ? `
      <div class="fx-card${fx.contact.on ? '' : ' off'}">
        <label class="fx-head">${check('contact.on')} Contact shadow</label>
        ${slider('contact.strength', 'Strength')}
      </div>
      <div class="fx-card${fx.floor.on ? '' : ' off'}">
        <label class="fx-head">${check('floor.on')} Floor shadow</label>
        ${slider('floor.strength', 'Strength')}${slider('floor.softness', 'Softness')}${slider('floor.length', 'Length')}
      </div>` : ''}
      ${wallSide ? `
      <div class="fx-card">
        <p class="fx-head">Wall shadow</p>
        ${slider('wall.strength', 'Strength')}${slider('wall.depth', 'Depth')}${slider('wall.offsetY', 'Vertical', -50, 50)}
        <p class="hint">Depth = distance from the wall (product thickness). Vertical moves the shadow up (−) or down (+).</p>
      </div>` : ''}
      <div class="row">
        <button type="button" class="btn ghost" data-vd-fx-reset="${key}">Reset</button>
        <button type="button" class="btn ghost" style="flex:1" data-vd-fx-all="${key}">Apply to all</button>
      </div>
    </div>`;
}

/**
 * 구간 한 줄 — 빌더 Product 줄과 같은 모양: 썸네일 · URL Import · Upload · Shadow.
 * 클래스는 .product-row · .url-form 을 쓰지 않는다 — builder-app.js 의 제품 핸들러가 같은 #editBody 에서 그 이름으로 이벤트를 가로챈다
 */
function segRowHtml(sl, g, k) {
  const key = segKey(sl.n, k), P = slotProd(key);
  const name = P ? (P.product.meta?.name || 'New product') : g.name;
  const thumb = P ? P.product.src : `${DIR}/${cur.type.key}/seg-${sl.n}-${k}.jpg`;
  const time = `${fmt(g.tIn)} – ${fmt(g.tOut)}`;
  const run = g.kind === 'fixed' && clipRun(sl);
  if (run && k > run.k0 && k <= run.k1) return ''; // 이어진 영상 구간은 첫 줄 하나로
  if (run && k === run.k0) return clipRowHtml(sl, run);
  if (g.kind === 'fixed') {
    return `
      <div class="item vd-seg fixed" data-vd-seg="${key}">
        <div class="thumb"><button type="button" class="vd-thumb-btn" data-vd-seg-jump="${key}" title="Show this part"><img src="${thumb}" alt="" /></button></div>
        <div class="product-inputs">
          <p class="vd-seg-name">${esc(name)}</p>
          <p class="muted">${time} · Video shot — stays as it is</p>
        </div>
      </div>`;
  }
  const busy = cur.slotBusy === key;
  const sc = cur.edits.slotScale?.[key] ?? 100;
  const open = P && cur.fxOpen === key;
  return `
    <div class="item vd-seg${P ? ' changed' : ''}" data-vd-seg="${key}">
      <div class="thumb">
        <button type="button" class="vd-thumb-btn" data-vd-seg-jump="${key}" title="Show this part"><img src="${thumb}" alt="" /></button>
        ${P ? `<div class="thumb-actions">
          <button type="button" class="edit" data-vd-seg-edit="${key}" title="Edit (brush + crop)">Edit</button>
          <button type="button" class="remove" data-vd-seg-reset="${key}" title="Back to the original">×</button>
        </div>` : ''}
      </div>
      <div class="product-inputs">
        <p class="vd-seg-name">${esc(name)}${P ? '<span class="vd-seg-badge">Changed</span>' : ''}</p>
        <p class="muted">${time}${P ? ` · was ${esc(g.name)}` : ''}</p>
        <form class="row vd-url-form" data-vd-url="${key}">
          <input type="url" placeholder="Product URL" value="${esc(cur.slotUrl[key] || '')}" required ${busy ? 'disabled' : ''} />
          <button type="submit" ${busy ? 'disabled' : ''}>${busy ? 'Importing…' : 'Import'}</button>
        </form>
      </div>
      <div class="vd-seg-below">
        <div class="row">
          <label class="file-btn">Upload<input type="file" accept="image/*" data-vd-file="${key}" /></label>
        </div>
        ${P ? `<label class="fx-slider vd-size"><span>Size</span><input type="range" min="${SCALE_MIN}" max="${SCALE_MAX}" step="1" value="${sc}" data-vd-seg-scale="${key}" /><output data-vd-seg-scale-val="${key}">${sc}%</output></label>
        <p class="hint vd-seg-hint">Drag the product on the preview to move it — pull a corner to resize.${cur.edits.slotOff?.[key] ? ` <button type="button" class="link" data-vd-seg-place="${key}">Reset position</button>` : ''}</p>` : ''}
      </div>
      ${P ? `<button type="button" class="tb-fx-head${open ? ' open' : ''}" data-vd-fx-open="${key}"><span>Shadow</span>${FX_CHEV}</button>${open ? fxPanelHtml(key, g) : ''}` : ''}
    </div>`;
}

/** 스티커 — 작은 썸네일 판 + 고른 스티커 한 장만 자세히 (교체 드롭다운 · 지우기 · 되돌리기) */
function stickersHtml() {
  const sts = stickersOf();
  if (!sts.length) return '';
  return `
    <p class="vd-section-label">${sts.every(st => st.logo) ? 'Logo' : sts.some(st => st.logo) ? 'Logo & Stickers' : 'Stickers'}</p>
    <div class="vd-stk-wrap">${stickerBodyHtml()}</div>`;
}
function stickerBodyHtml() {
  const sts = stickersOf(), fps = sizeData().fps;
  const tiles = sts.filter(st => st.key === st.id).map(st => {
    const del = stkDel(st.id), ch = !del && stkChanged(st);
    // 번호·나오는 시각 + 바뀐 것 표시 (지움 / 교체 / 수정)
    const tag = del ? 'Deleted' : stkSwap(st.id) ? 'Replaced' : ch ? 'Edited' : '';
    return `<button type="button" class="vd-stk-tile${del ? ' del' : ''}${ch ? ' changed' : ''}${cur.stickerSel === st.id ? ' sel' : ''}" data-vd-stk-jump="${esc(st.id)}" title="${stkName(st)} · ${fmt(st.f0 / fps)}">
      <span class="vd-stk-thumb"><canvas width="80" height="80" data-vd-stk-thumb="${esc(st.id)}"></canvas>${tag ? `<em class="vd-stk-tag">${tag}</em>` : ''}</span>
      <span class="vd-stk-cap"><b>${st.logo ? stkName(st) : `#${st.dn}`}</b> · ${fmt(st.f0 / fps)}</span></button>`;
  }).join('');
  const st = sts.find(q => q.id === cur.stickerSel) || sts.find(q => q.id === cur.stkLast && stkDel(q.id));
  let card = '<p class="hint vd-stk-hint">Click a sticker on the preview (or above) — drag to move, pull a corner to resize, the top knob to rotate, <b>×</b> to delete.</p>';
  if (st) {
    const del = stkDel(st.id), ch = !del && stkChanged(st), sw = stkSwap(st.id);
    const a = st.f0 / fps, z = st.f1 / fps;
    const kinds = stkKinds(st);
    card = `
      <div class="vd-stk-card${del ? ' del' : ''}">
        <div class="vd-stk-head">
          <p class="vd-seg-name">${stkName(st)}${del ? '<span class="vd-seg-badge">Deleted</span>' : ch ? '<span class="vd-seg-badge">Changed</span>' : ''}</p>
          <p class="muted">${fmt(a)} – ${fmt(z)}${!del && stkScale(st.id) !== 100 ? ` · ${stkScale(st.id)}%` : ''}${!del && stkRot(st.id) ? ` · ${stkRot(st.id)}°` : ''}</p>
        </div>
        ${del ? '' : `
        <div class="vd-stk-dd">
          <button type="button" class="vd-stk-ddbtn" data-vd-stk-ddopen aria-expanded="${!!cur.stkDdOpen}">
            <canvas width="64" height="64" data-vd-stk-kind="${esc(sw || stkStem(st))}"></canvas>
            <span>${st.logo ? esc(kinds.find(k => k.stem === (sw || 'logo'))?.label || 'Logo') : sw ? 'Replaced sticker' : 'Original sticker'}</span>
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M3 4.5l3 3 3-3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </button>
          ${cur.stkDdOpen ? `
          <div class="vd-stk-menu${st.logo ? ' list' : ''}" role="listbox">
            ${kinds.map(k => {
              const on = (sw || stkStem(st)) === k.stem;
              return `<button type="button" class="vd-stk-opt${on ? ' on' : ''}" data-vd-stk-swap="${esc(k.stem === stkStem(st) ? '' : k.stem)}" title="${k.label ? esc(k.label) : k.stem === stkStem(st) ? 'Original' : esc(k.stem)}"><canvas width="64" height="64" data-vd-stk-kind="${esc(k.stem)}"></canvas>${k.name ? `<span class="vd-stk-optname"><b>${esc(k.name)}</b><small>${esc(k.sub)}</small></span>` : ''}</button>`;
            }).join('')}
          </div>` : ''}
        </div>`}
        <div class="vd-stk-acts">
          ${del ? `<button type="button" class="btn ghost vd-stk-act" data-vd-stk-restore="${esc(st.id)}">Restore</button>`
            : `${ch ? `<button type="button" class="btn ghost vd-stk-act" data-vd-stk-reset="${esc(st.id)}">Reset</button>` : ''}<button type="button" class="btn ghost vd-stk-act" data-vd-stk-del="${esc(st.id)}">Delete</button>`}
        </div>
      </div>`;
  }
  return `<div class="vd-stk-grid">${tiles}</div>${card}`;
}
/** 썸네일 판·카드만 다시 (끌 때마다 패널 전체를 다시 그리지 않게) */
function syncStickerList() {
  const box = document.querySelector('.vd-stk-wrap');
  if (!box) return;
  if (cur.stickerSel) cur.stkLast = cur.stickerSel;
  box.innerHTML = stickerBodyHtml();
  drawStickerThumbs();
}
/** 로고 썸네일 바탕 — 흰 로고는 빨간 바탕, 원래 로고가 색이 있으면(Countdown 빨간 로고) 흰 바탕에 그 색으로 */
const logoThumbBg = st => (st?.tint ? '#fff' : LOGO_BG);
function drawStickerThumbs() {
  const selSt = stickersOf().find(q => q.id === (cur.stickerSel || cur.stkLast)), tintSt = selSt?.logo && selSt.tint ? selSt : null;
  document.querySelectorAll('canvas[data-vd-stk-kind]').forEach(cv => {
    let k = kindOf(cv.dataset.vdStkKind);
    if (!k) return;
    if (k.stem === 'logo' && tintSt) k = { ...k, st: tintSt, fr: stkBest(tintSt) }; // 기본 모습은 고른 로고 그대로
    const im0 = stkImg(k.st);
    if (!im0) { cur.stkImgs.get(k.st.sheet)?.addEventListener('load', () => cur && drawStickerThumbs(), { once: true }); return; }
    const im = k.country && tintSt ? tinted(im0, tintSt.tint) : im0;
    const f = k.fr, ctx = cv.getContext('2d'), s = Math.min(cv.width / f[2], cv.height / f[3]) * (k.stem === 'logo' || k.country ? 0.86 : 1);
    ctx.clearRect(0, 0, cv.width, cv.height);
    if (k.stem === 'logo' || k.country) { ctx.fillStyle = logoThumbBg(tintSt); ctx.fillRect(0, 0, cv.width, cv.height); } // 흰 로고 — 빨간 바탕에
    ctx.drawImage(im, f[0], f[1], f[2], f[3], (cv.width - f[2] * s) / 2, (cv.height - f[3] * s) / 2, f[2] * s, f[3] * s);
  });
  document.querySelectorAll('canvas[data-vd-stk-thumb]').forEach(cv => {
    const st = stickersOf().find(q => q.id === cv.dataset.vdStkThumb);
    if (!st) return;
    // 교체했으면 바꾼 스티커 모습으로
    const kind = stkSwap(st.id) && kindOf(stkSwap(st.id)), src = kind ? kind.st : st;
    const im0 = stkImg(src);
    if (!im0) { cur.stkImgs.get(src.sheet)?.addEventListener('load', () => cur && drawStickerThumbs(), { once: true }); return; }
    const im = kind?.country && st.tint ? tinted(im0, st.tint) : im0;
    // 가장 크게 보이는 프레임
    const fr = kind ? kind.fr : stkBest(st);
    const ctx = cv.getContext('2d'), k = Math.min(cv.width / fr[2], cv.height / fr[3]) * (st.logo ? 0.86 : 1);
    ctx.clearRect(0, 0, cv.width, cv.height);
    if (st.logo) { ctx.fillStyle = logoThumbBg(st); ctx.fillRect(0, 0, cv.width, cv.height); }
    ctx.drawImage(im, fr[0], fr[1], fr[2], fr[3], (cv.width - fr[2] * k) / 2, (cv.height - fr[3] * k) / 2, fr[2] * k, fr[3] * k);
  });
}
function jumpSticker(id) {
  const st = stickersOf().find(q => q.id === id), video = $('#vdVideo');
  if (!st || !video) return;
  video.pause();
  // 가장 크게 보이는 프레임으로
  let best = 0;
  st.frames.forEach((f, i) => { if (f && f[2] * f[3] > (st.frames[best]?.[2] || 0) * (st.frames[best]?.[3] || 0)) best = i; });
  if (st.logo) best = logoBestIdx(st);
  video.currentTime = (st.f0 + best + 0.5) / sizeData().fps;
  cur.stickerSel = stkDel(id) ? null : id;
  cur.guideOff = false; dropSlotSel(); dropTextSel();
  syncStickerList();
}

/** 영상 구간 한 줄 — 목록에서 새 영상 고르기 + 보여 줄 구간(필름스트립 위 상자를 좌우로) + 크기 */
function clipRowHtml(sl, run) {
  const e = clipOn(sl.n), it = e && clipItem(e.id), cat = clipCatOf(sl.n);
  const L = run.z - run.a, time = `${fmt(run.a)} – ${fmt(run.z)}`;
  const thumb = it ? `${DIR}/${cur.type.key}/${it.thumb}` : `${DIR}/${cur.type.key}/seg-${sl.n}-${run.k0}.jpg`;
  const key = segKey(sl.n, run.k0);
  let trim = '';
  if (it) {
    const st = Math.min(e.start || 0, clipMaxStart(sl, it)), short = it.dur < L;
    const sc = e.scale || 100;
    trim = `
      <div class="vd-clip-trim${short ? ' short' : ''}" data-vd-clip-trim="${sl.n}" title="Drag the box to pick the part to show">
        <canvas class="vd-clip-strip" data-vd-strip="${DIR}/${cur.type.key}/${it.strip}"></canvas>
        <div class="vd-clip-win" style="left:${short ? 0 : st / it.dur * 100}%;width:${short ? 100 : L / it.dur * 100}%"></div>
      </div>
      <p class="muted vd-clip-range" data-vd-clip-range="${sl.n}">${short ? `Whole clip (${fmt(it.dur)}) — shorter than the slot, so it repeats` : `Shows ${fmt(st)} – ${fmt(st + L)} of ${fmt(it.dur)}`}</p>
      <label class="fx-slider vd-size"><span>Size</span><input type="range" min="100" max="300" step="1" value="${sc}" data-vd-clip-scale="${sl.n}" /><output data-vd-clip-scale-val="${sl.n}">${sc}%</output></label>
      <p class="hint vd-seg-hint">Drag the video on the preview to reposition it.${e.off && (e.off[0] || e.off[1]) ? ` <button type="button" class="link" data-vd-clip-place="${sl.n}">Reset position</button>` : ''}</p>`;
  }
  return `
    <div class="item vd-seg vd-clip${it ? ' changed' : ''}" data-vd-seg="${key}">
      <div class="thumb">
        <button type="button" class="vd-thumb-btn" data-vd-clip-jump="${sl.n}" title="Show this part"><img src="${thumb}" alt="" /></button>
        ${it ? `<div class="thumb-actions"><button type="button" class="remove" data-vd-clip-reset="${sl.n}" title="Back to the original">×</button></div>` : ''}
      </div>
      <div class="product-inputs">
        <p class="vd-seg-name">${esc(it ? it.name : 'Video')}${it ? '<span class="vd-seg-badge">Changed</span>' : ''}</p>
        <p class="muted">${time} · ${fmt(L)}</p>
        <div class="row"><button type="button" class="btn vd-clip-pick" data-vd-clip-pick="${sl.n}">${it ? 'Change video' : `Choose ${esc(cat.label)} video`}</button></div>
      </div>
      ${trim ? `<div class="vd-clip-edit">${trim}</div>` : ''}
    </div>`;
}

/**
 * 필름스트립 — clips.py 가 만든 12칸 띠(16:9 프레임)를 그대로 늘리면 납작해진다.
 * 상자 높이에 맞는 정사각 칸을 폭만큼 깔고, 칸마다 그 시각의 프레임 가운데를 잘라 넣는다 (시간 축은 그대로)
 */
const STRIP_FRAMES = 12;
const stripImgs = new Map();
function drawStrips(root = document) {
  root.querySelectorAll('canvas[data-vd-strip]').forEach(cv => {
    const src = cv.dataset.vdStrip;
    let img = stripImgs.get(src);
    if (!img) { img = new Image(); img.src = src; stripImgs.set(src, img); }
    const paint = () => {
      const r = cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
      if (!r.width) return;
      cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
      const ctx = cv.getContext('2d'), fw = img.width / STRIP_FRAMES, fh = img.height;
      const n = Math.max(1, Math.round(r.width / r.height)), cw = cv.width / n;
      const sw = Math.min(fw, fh * cw / cv.height); // 칸 비율로 가운데 자르기
      for (let i = 0; i < n; i++) {
        const f = Math.min(STRIP_FRAMES - 1, Math.floor((i + 0.5) / n * STRIP_FRAMES));
        ctx.drawImage(img, f * fw + (fw - sw) / 2, 0, sw, fh, Math.round(i * cw), 0, Math.ceil(cw), cv.height);
      }
    };
    if (img.complete && img.naturalWidth) paint(); else img.addEventListener('load', paint, { once: true });
  });
}

/** 영상 목록 창 — 그 칸 카테고리에서 하나 */
async function pickClip(n) {
  const sl = slotsOf().find(q => q.n === n), cat = clipCatOf(n), run = sl && clipRun(sl);
  if (!run) return;
  const L = run.z - run.a;
  const picks = await openAssetLibrary({
    title: cat.label, multi: false, use: 'Use this video',
    sub: `Pick a video for slot ${n} — it plays for ${fmt(L)}. Next, choose which part to show.`,
    selected: cur.edits.clip?.[n] ? [cur.edits.clip[n].id] : [],
    items: cat.items.map(it => ({ id: it.id, name: it.name, meta: `${fmt(it.dur)}${it.dur < L ? ' · repeats' : ''}`, thumb: `${DIR}/${cur.type.key}/${it.thumb}` })),
  });
  if (!picks?.length || !cur) return;
  const it = clipItem(picks[0].id), old = cur.edits.clip?.[n];
  if (old?.id === it.id) return;
  cur.edits.clip ||= {};
  // 처음엔 가운데 부분 — 영상 앞머리는 대개 준비 동작이라
  cur.edits.clip[n] = { id: it.id, start: Math.round(clipMaxStart(sl, it) / 2 * 100) / 100, scale: 100, off: [0, 0] };
  renderEditArea(); commit();
  jumpClip(n);
}
function jumpClip(n, at = 0.5) {
  const sl = slotsOf().find(q => q.n === n), run = sl && clipRun(sl), video = $('#vdVideo');
  if (!run || !video) return;
  video.pause();
  video.currentTime = snap(run.a + (run.z - run.a) * at);
  selectSlot(n);
}

/** 그리드 슬롯 — 칸마다 구간 목록. 제품 구간은 URL Import(크롤링)·Upload 로 바꾼다 */
function slotsHtml() {
  const sls = slotsOf();
  if (!sls.length) return '';
  const items = sls.map(sl => {
    const open = cur.slotSel === sl.n;
    const run = clipRun(sl), ce = clipOn(sl.n);
    const title = sl.segs.map((g, k) => {
      if (run && k > run.k0 && k <= run.k1) return null;
      if (run && k === run.k0 && ce) return clipItem(ce.id).name;
      return slotProd(segKey(sl.n, k)) ? (slotProd(segKey(sl.n, k)).product.meta?.name || 'New product') : g.name;
    }).filter(Boolean).join(' → ');
    const changed = sl.segs.some((g, k) => slotProd(segKey(sl.n, k))) || !!ce;
    return `
      <section class="vd-scene vd-slot${open ? ' open' : ''}${changed ? ' changed' : ''}" data-slot="${sl.n}">
        <header class="vd-scene-head" data-vd-slot-toggle="${sl.n}" role="button" tabindex="0" aria-expanded="${open}">
          <span class="vd-scene-num">${sl.n}</span>
          <span class="vd-scene-title">${esc(title)}</span>
          <svg class="vd-chev" width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M3 4.5l3 3 3-3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </header>
        <div class="vd-scene-body">${sl.segs.map((g, k) => segRowHtml(sl, g, k)).join('')}</div>
      </section>`;
  }).join('');
  return `
    ${isSpots() ? `<p class="vd-section-label">Product spots</p>
    <div class="vd-note"><p>Click a product on the preview to pick its spot. Paste an LG.com product URL and <b>Import</b>, or <b>Upload</b> an image — it takes the original's place and timing${slotsOf().some(sl => sl.segs[0]?.white != null) ? ' (a white silhouette until its turn, like the original)' : ''}. Then set the size and <b>Shadow</b>.</p></div>` : `<p class="vd-section-label">Grid slots</p>
    <div class="vd-note"><p>Click a cell on the preview to pick a slot. Product shots can be swapped — paste an LG.com product URL and <b>Import</b>, or <b>Upload</b> an image. Then set the size and <b>Shadow</b>. ${cur.clips ? 'Some video shots can be swapped too — <b>Choose video</b>, then drag the box on its filmstrip to pick the part to show.' : 'Video shots stay as they are.'}</p></div>`}
    <div class="vd-scenes vd-slots">${items}</div>
    <p class="vd-section-label">Text</p>`;
}

/** 미리보기 선택 표시를 모두 끈다 (칸 점선·제품 손잡이·문구 상자) — 오른쪽 패널에서 펼친 칸은 그대로 둔다 */
function clearGuides() {
  cur.guideOff = true;
  cur.stickerSel = null;
  if (cur.sel) {
    cur.sel = null;
    document.querySelectorAll('.vd-block.sel').forEach(el => el.classList.remove('sel'));
  }
}

/** 칸을 고른다 — 그 슬롯만 펼친다 (미리보기에서 칸을 누르거나 머리를 누르면) */
function selectSlot(n, toggle = false) {
  cur.slotSel = toggle && cur.slotSel === n ? null : n;
  cur.guideOff = false;
  if (cur.slotSel && cur.stickerSel) { cur.stickerSel = null; syncStickerList(); } // 칸과 스티커(로고)·문구를 같이 고르지 않게
  if (cur.slotSel) dropTextSel();
  document.querySelectorAll('.vd-slot').forEach(el => {
    const on = Number(el.dataset.slot) === cur.slotSel;
    el.classList.toggle('open', on);
    el.querySelector('.vd-scene-head')?.setAttribute('aria-expanded', String(on));
  });
  if (cur.slotSel) document.querySelector(`.vd-slot[data-slot="${n}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  drawStrips(document.querySelector(`.vd-slot[data-slot="${n}"]`) || document); // 접혀 있던 칸은 폭이 0 이라 펼칠 때 그린다
}

/** 오른쪽 패널 빨간 테두리 — 지금 고른 것 하나만 (문구 장면 · 제품 칸 · 로고/스티커). 화면에 보이는 장면이 아니라 고른 것 */
function syncSelMarks() {
  const off = cur.guideOff, selScene = cur.sel ? sizeData().blocks.find(b => b.id === cur.sel)?.scene : null;
  document.querySelectorAll('.vd-scene').forEach(el => {
    const on = el.classList.contains('vd-slot') ? !off && cur.slotSel === Number(el.dataset.slot) : selScene != null && Number(el.dataset.scene) === selScene;
    if (el.classList.contains('live') !== on) el.classList.toggle('live', on);
  });
  const sk = !off && cur.stickerSel;
  document.querySelectorAll('.vd-stk-tile').forEach(el => { const on = !!sk && el.dataset.vdStkJump === sk; if (el.classList.contains('sel') !== on) el.classList.toggle('sel', on); });
  document.querySelectorAll('.vd-stk-card').forEach(el => { if (el.classList.contains('sel') !== !!sk) el.classList.toggle('sel', !!sk); });
}
const dropTextSel = () => { if (!cur.sel) return; cur.sel = null; document.querySelectorAll('.vd-block.sel').forEach(el => el.classList.remove('sel')); };

/** 미리보기에서 누른 요소의 옵션을 오른쪽 패널 위쪽으로 — 패널을 내려 찾지 않게 (펼쳐지는 칸이 다 그려진 뒤에) */
function focusPanel(sel) {
  requestAnimationFrame(() => {
    const el = typeof sel === 'string' ? document.querySelector(sel) : sel;
    if (!el) return;
    let box = el.parentElement;
    while (box && !(/(auto|scroll)/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight)) box = box.parentElement;
    if (!box) return;
    const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 16;
    box.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  });
}
const focusStickers = () => focusPanel(document.querySelector('.vd-stk-wrap')?.previousElementSibling || '.vd-stk-wrap');

/** 고른 칸을 푼다 — 스티커(로고)를 고르면 (같이 골라진 채 남지 않게) */
function dropSlotSel() {
  if (!cur.slotSel) return;
  cur.slotSel = null;
  document.querySelectorAll('.vd-slot.open').forEach(el => { el.classList.remove('open'); el.querySelector('.vd-scene-head')?.setAttribute('aria-expanded', 'false'); });
}

/** 구간 가운데로 가서 멈춘다 */
function jumpSeg(key) {
  const [n, k] = key.split('-').map(Number);
  const g = slotsOf().find(sl => sl.n === n)?.segs[k];
  const video = $('#vdVideo');
  if (!g || !video) return;
  video.pause();
  video.currentTime = snap((g.tIn + g.tOut) / 2);
}

/** 제품 가져오기 (크롤링 갤러리 → 누끼 → 크롭 팝업) — 끝나면 그 구간에 넣는다 */
async function runSlotImport(key, fn) {
  if (cur.slotBusy) return;
  cur.slotBusy = key;
  renderEditArea();
  const me = cur;
  try {
    const product = await fn();
    if (!product || cur !== me) return;
    const img = await loadImage(product.src);
    const id = `p${++me.prodSeq}`;
    me.prods.set(id, { product, img });
    me.edits.slot[key] = id;
    me.fxOpen = key; // 넣자마자 Shadow 를 펼쳐 둔다
    commit();
    jumpSeg(key);
  } catch (err) {
    alert(`Import failed: ${err.message}`);
  } finally {
    if (cur === me) { me.slotBusy = null; renderEditArea(); }
  }
}

function blockHtml(b) {
  const [dx, dy] = offOf(b);
  const sc = scaleOf(b);
  const changed = textOf(b) !== b.text || sc !== 100 || dx || dy;
  return `
    <div class="vd-block${b.id === cur.sel ? ' sel' : ''}" data-vd-block="${b.id}">
      <div class="vd-block-top">
        <span class="vd-block-time">${fmt(b.tIn)} – ${fmt(b.tOut)}</span>
        <span class="vd-block-weight">${b.weight === 300 ? 'Light' : b.weight === 600 ? 'Semibold' : 'Regular'}</span>
        ${changed ? `<button type="button" class="vd-reset" data-vd-reset="${b.id}" title="Back to the original">Reset</button>` : ''}
      </div>
      ${b.kind === 'counter' ? '<p class="vd-hint">Rolling number — line 1: start, line 2: end</p>' : ''}
      <textarea class="vd-text" data-vd-text="${b.id}" rows="${textOf(b).split('\n').length}" placeholder="(empty — hidden)" spellcheck="false">${esc(textOf(b))}</textarea>
      <div class="vd-row">
        <label>Size</label>
        <input type="range" min="50" max="160" step="1" value="${sc}" data-vd-scale="${b.id}" />
        <span class="vd-val" data-vd-scale-val="${b.id}">${sc}%</span>
      </div>
      <div class="vd-row vd-xy">
        <label>X</label><input type="number" step="1" value="${dx}" data-vd-off="${b.id}" data-axis="0" />
        <label>Y</label><input type="number" step="1" value="${dy}" data-vd-off="${b.id}" data-axis="1" />
      </div>
    </div>`;
}

/** 장면 접기·펼치기 — 머리를 누르면 */
function toggleScene(n) {
  const open = !cur.open.has(n);
  open ? cur.open.add(n) : cur.open.delete(n);
  const el = document.querySelector(`.vd-scene[data-scene="${n}"]`);
  el?.classList.toggle('open', open);
  el?.querySelector('.vd-scene-head')?.setAttribute('aria-expanded', String(open));
}

function syncSceneTitle(id) {
  const b = sizeData().blocks.find(x => x.id === id);
  const el = b && document.querySelector(`.vd-scene[data-scene="${b.scene}"] .vd-scene-title`);
  if (el) el.textContent = sizeData().blocks.filter(x => x.scene === b.scene).map(x => textOf(x).replace(/\*\*/g, '').replace(/\n/g, ' ')).filter(Boolean).join(' / ') || '(empty)';
}

/** 줄을 고르면 그 줄이 보이는 시간으로 가서 멈춘다 */
function selectBlock(id, seek = true) {
  const sb = sizeData().blocks.find(x => x.id === id);
  if (sb && !cur.open.has(sb.scene)) toggleScene(sb.scene);
  if (cur.stickerSel) { cur.stickerSel = null; syncStickerList(); } // 문구를 고르면 스티커(로고)·제품 칸 가이드는 끈다
  dropSlotSel();
  if (cur.sel !== id) {
    cur.sel = id;
    document.querySelectorAll('.vd-block').forEach(el => el.classList.toggle('sel', el.dataset.vdBlock === id));
  }
  if (!seek) return;
  const b = sizeData().blocks.find(x => x.id === id);
  const video = $('#vdVideo');
  if (!b || !video) return;
  video.pause();
  const t = viewT(video);
  const f = cur.data.fade;
  if (t >= b.tIn + f && t <= b.tOut - f) return; // 이미 그 줄이 또렷이 보인다
  // 같은 장면의 줄이 모두 또렷이 보이는 때 — 마지막 줄이 다 나타난 직후 (장면 3 은 로고가 덮기 전)
  const scene = sizeData().blocks.filter(x => x.scene === b.scene);
  const from = Math.max(...scene.map(x => x.tIn)) + f + 0.15;
  const to = Math.min(...scene.map(x => x.tOut)) - f - 0.01;
  video.currentTime = from <= to ? from : Math.min(b.tOut - f - 0.01, (b.tIn + b.tOut) / 2);
}

function setOff(id, v) {
  (cur.edits.off[cur.size] ??= {})[id] = v;
  document.querySelectorAll(`[data-vd-off="${id}"]`).forEach(inp => { if (document.activeElement !== inp) inp.value = v[Number(inp.dataset.axis)]; });
  markChanged(id);
}

/** Reset 버튼만 다시 그린다 (입력칸은 그대로 — 쓰는 중에 포커스를 잃지 않게) */
function markChanged(id) {
  const b = sizeData().blocks.find(x => x.id === id);
  const el = document.querySelector(`[data-vd-block="${id}"]`);
  if (!b || !el) return;
  const [dx, dy] = offOf(b);
  const changed = textOf(b) !== b.text || scaleOf(b) !== 100 || dx || dy;
  const top = el.querySelector('.vd-block-top');
  const btn = top.querySelector('.vd-reset');
  if (changed && !btn) top.insertAdjacentHTML('beforeend', `<button type="button" class="vd-reset" data-vd-reset="${id}" title="Back to the original">Reset</button>`);
  if (!changed && btn) btn.remove();
}

function bindEdit() {
  const body = $('#editBody');
  const onInput = e => {
    if (!cur) return;
    const t = e.target;
    const urlForm = t.closest?.('[data-vd-url]');
    if (urlForm) { cur.slotUrl[urlForm.dataset.vdUrl] = t.value; return; }
    if (t.dataset.vdFx) {
      const key = t.closest('[data-vd-seg]').dataset.vdSeg;
      const fx = fxEdit(key, segOf(key).g);
      if (t.type === 'checkbox') {
        setPath(fx, t.dataset.vdFx, t.checked);
        t.closest('.fx-card')?.classList.toggle('off', !t.checked);
      } else {
        setPath(fx, t.dataset.vdFx, Number(t.value));
        const out = t.parentElement.querySelector('output');
        if (out) out.textContent = t.value;
      }
      return;
    }
    if (t.dataset.vdClipScale) {
      const n = t.dataset.vdClipScale, c = cur.edits.clip[n], sl = slotsOf().find(q => q.n === Number(n));
      if (!c || !sl) return;
      c.scale = Number(t.value);
      clampClipOff(sl, c, clipItem(c.id));
      const v = body.querySelector(`[data-vd-clip-scale-val="${n}"]`);
      if (v) v.textContent = `${t.value}%`;
      return;
    }
    if (t.dataset.vdSegScale) {
      cur.edits.slotScale[t.dataset.vdSegScale] = Number(t.value);
      const v = body.querySelector(`[data-vd-seg-scale-val="${t.dataset.vdSegScale}"]`);
      if (v) v.textContent = `${t.value}%`;
      return;
    }
    if (t.dataset.vdText) { t.rows = Math.max(1, t.value.split('\n').length); cur.edits.text[t.dataset.vdText] = t.value; markChanged(t.dataset.vdText); syncSceneTitle(t.dataset.vdText); }
    else if (t.dataset.vdScale) {
      cur.edits.scale[t.dataset.vdScale] = Number(t.value);
      const v = body.querySelector(`[data-vd-scale-val="${t.dataset.vdScale}"]`);
      if (v) v.textContent = `${t.value}%`;
      markChanged(t.dataset.vdScale);
    } else if (t.dataset.vdOff) {
      const id = t.dataset.vdOff;
      const b = sizeData().blocks.find(x => x.id === id);
      const o = [...offOf(b)];
      o[Number(t.dataset.axis)] = Math.round(Number(t.value) || 0);
      setOff(id, o);
    }
  };
  const onFocus = e => {
    if (!cur) return;
    const blk = e.target.closest?.('[data-vd-block]');
    if (blk) selectBlock(blk.dataset.vdBlock);
  };
  const onClick = e => {
    if (!cur) return;
    const stog = e.target.closest('[data-vd-slot-toggle]');
    if (stog) { selectSlot(Number(stog.dataset.vdSlotToggle), true); return; }
    const sj = e.target.closest('[data-vd-seg-jump]');
    if (sj) { jumpSeg(sj.dataset.vdSegJump); return; }
    const sj2 = e.target.closest('[data-vd-stk-jump]');
    if (sj2) { jumpSticker(sj2.dataset.vdStkJump); return; }
    const sdl = e.target.closest('[data-vd-stk-del]');
    if (sdl) { cur.edits.stickerDel ||= {}; cur.edits.stickerDel[sdl.dataset.vdStkDel] = true; cur.stkLast = sdl.dataset.vdStkDel; cur.stkDdOpen = false; if (cur.stickerSel === sdl.dataset.vdStkDel) cur.stickerSel = null; syncStickerList(); commit(); return; }
    const srs = e.target.closest('[data-vd-stk-restore]');
    if (srs) { delete cur.edits.stickerDel[srs.dataset.vdStkRestore]; jumpSticker(srs.dataset.vdStkRestore); commit(); return; }
    if (e.target.closest('[data-vd-stk-ddopen]')) { cur.stkDdOpen = !cur.stkDdOpen; syncStickerList(); return; }
    const ssw = e.target.closest('[data-vd-stk-swap]');
    if (ssw) {
      const id = cur.stickerSel || cur.stkLast;
      if (id) { cur.edits.stickerSwap ||= {}; if (ssw.dataset.vdStkSwap) cur.edits.stickerSwap[id] = ssw.dataset.vdStkSwap; else delete cur.edits.stickerSwap[id]; }
      cur.stkDdOpen = false; syncStickerList(); commit(); return;
    }
    const srt = e.target.closest('[data-vd-stk-reset]');
    if (srt) {
      const id = srt.dataset.vdStkReset;
      delete cur.edits.stickerScale?.[id];
      delete cur.edits.stickerSwap?.[id];
      delete cur.edits.stickerRot?.[id];
      for (const sz of Object.keys(cur.edits.stickerOff || {})) delete cur.edits.stickerOff[sz][id];
      syncStickerList(); commit(); return;
    }
    const cp = e.target.closest('[data-vd-clip-pick]');
    if (cp) { void pickClip(Number(cp.dataset.vdClipPick)); return; }
    const cj = e.target.closest('[data-vd-clip-jump]');
    if (cj) { jumpClip(Number(cj.dataset.vdClipJump)); return; }
    const cr = e.target.closest('[data-vd-clip-reset]');
    if (cr) { delete cur.edits.clip[cr.dataset.vdClipReset]; renderEditArea(); commit(); return; }
    const cpl = e.target.closest('[data-vd-clip-place]');
    if (cpl) { const c = cur.edits.clip[cpl.dataset.vdClipPlace]; if (c) c.off = [0, 0]; renderEditArea(); commit(); return; }
    const sr = e.target.closest('[data-vd-seg-reset]');
    if (sr) {
      const key = sr.dataset.vdSegReset;
      delete cur.edits.slot[key];
      delete cur.edits.slotScale[key];
      delete cur.edits.slotFx?.[key];
      delete cur.edits.slotOff?.[key];
      if (cur.fxOpen === key) cur.fxOpen = null;
      renderEditArea(); commit(); return;
    }
    const sp = e.target.closest('[data-vd-seg-place]');
    if (sp) { delete cur.edits.slotOff?.[sp.dataset.vdSegPlace]; renderEditArea(); commit(); return; }
    const fo = e.target.closest('[data-vd-fx-open]');
    if (fo) { cur.fxOpen = cur.fxOpen === fo.dataset.vdFxOpen ? null : fo.dataset.vdFxOpen; renderEditArea(); return; }
    const fs = e.target.closest('[data-vd-fx-seg] button');
    if (fs) {
      const key = fs.closest('[data-vd-seg]').dataset.vdSeg;
      fxEdit(key, segOf(key).g)[fs.parentElement.dataset.vdFxSeg] = fs.dataset.v;
      renderEditArea(); commit(); return;
    }
    const fr = e.target.closest('[data-vd-fx-reset]');
    if (fr) { delete cur.edits.slotFx?.[fr.dataset.vdFxReset]; renderEditArea(); commit(); return; }
    const fa = e.target.closest('[data-vd-fx-all]');
    if (fa) { // 바꾼 구간 모두에 같은 그림자
      const src = fxOf(fa.dataset.vdFxAll, segOf(fa.dataset.vdFxAll).g);
      for (const k of Object.keys(cur.edits.slot)) if (slotProd(k)) fxEdit(k, segOf(k).g) && (cur.edits.slotFx[k] = cloneFx(src));
      renderEditArea(); commit(); return;
    }
    const se = e.target.closest('[data-vd-seg-edit]');
    if (se) { const P = slotProd(se.dataset.vdSegEdit); if (P) runSlotImport(se.dataset.vdSegEdit, () => editProduct(P.product)); return; }
    const tog = e.target.closest('[data-vd-toggle]');
    if (tog) { toggleScene(Number(tog.dataset.vdToggle)); return; }
    const jump = e.target.closest('[data-vd-jump]');
    if (jump) {
      const video = $('#vdVideo');
      video.currentTime = Math.max(0, Number(jump.dataset.vdJump) - 0.3);
      void video.play();
      return;
    }
    const reset = e.target.closest('[data-vd-reset]');
    if (reset) {
      const id = reset.dataset.vdReset;
      delete cur.edits.text[id];
      delete cur.edits.scale[id];
      if (cur.edits.off[cur.size]) delete cur.edits.off[cur.size][id];
      renderEditArea();
      selectBlock(id, false);
      commit();
      return;
    }
    if (e.target.closest('[data-vd-reset-all]')) { // 문구만 — 바꾼 칸 제품은 그대로
      cur.edits = { ...blankEdits(), slot: cur.edits.slot, slotScale: cur.edits.slotScale, slotFx: cur.edits.slotFx, slotOff: cur.edits.slotOff, clip: cur.edits.clip,
        stickerDel: cur.edits.stickerDel, stickerScale: cur.edits.stickerScale, stickerOff: cur.edits.stickerOff, stickerSwap: cur.edits.stickerSwap, stickerRot: cur.edits.stickerRot };
      renderEditArea();
      commit();
      return;
    }
    const blk = e.target.closest('[data-vd-block]');
    if (blk) selectBlock(blk.dataset.vdBlock);
  };
  const onKey = e => {
    const tog = e.target.closest?.('[data-vd-toggle]');
    if (tog && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggleScene(Number(tog.dataset.vdToggle)); }
    const stog = e.target.closest?.('[data-vd-slot-toggle]');
    if (stog && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); selectSlot(Number(stog.dataset.vdSlotToggle), true); }
  };
  const onChange = e => { // 문구는 칸을 떠날 때, 막대는 손을 뗄 때, 숫자는 바뀔 때
    if (e.target.dataset?.vdFile) return;
    commit();
  };
  // 칸 Upload — 캡처 단계에서 먼저 받는다 (builder-app.js 의 change 핸들러가 모든 파일 입력 값을 비우므로)
  const onFile = e => {
    const f = e.target.dataset?.vdFile;
    if (!f || !cur) return;
    e.stopPropagation();
    const file = e.target.files[0];
    e.target.value = '';
    if (file) runSlotImport(f, () => importFromFile(file));
  };
  const onSubmit = e => {
    const form = e.target.closest('[data-vd-url]');
    if (!form || !cur) return;
    e.preventDefault();
    const key = form.dataset.vdUrl, url = form.querySelector('input').value.trim();
    if (!url) return;
    cur.slotUrl[key] = url;
    runSlotImport(key, () => importFromUrl(url));
  };
  // 영상 구간 고르기 — 필름스트립 위 상자를 좌우로. 끄는 동안 미리보기는 그 칸 구간 처음으로 (고른 시작 프레임이 보인다)
  const onTrimDown = e => {
    const box = e.target.closest?.('[data-vd-clip-trim]');
    if (!box || !cur || box.classList.contains('short')) return;
    const n = Number(box.dataset.vdClipTrim), c = cur.edits.clip?.[n], sl = slotsOf().find(q => q.n === n);
    const it = c && clipItem(c.id);
    if (!it) return;
    e.preventDefault();
    const win = box.querySelector('.vd-clip-win'), r = box.getBoundingClientRect();
    const max = clipMaxStart(sl, it), L = clipRun(sl).z - clipRun(sl).a;
    const at = ev => (ev.clientX - r.left) / r.width * it.dur;
    // 상자 안을 잡으면 잡은 자리 그대로, 밖을 누르면 그 자리가 가운데로
    const inWin = e.target === win;
    const grab = inWin ? at(e) - (c.start || 0) : L / 2;
    const video = $('#vdVideo');
    video?.pause();
    const run = clipRun(sl);
    if (video && (video.currentTime < run.a || video.currentTime >= run.z)) video.currentTime = run.a;
    const move = ev => {
      c.start = Math.round(Math.max(0, Math.min(max, at(ev) - grab)) * 100) / 100;
      win.style.left = `${c.start / it.dur * 100}%`;
      const lab = body.querySelector(`[data-vd-clip-range="${n}"]`);
      if (lab) lab.textContent = `Shows ${fmt(c.start)} – ${fmt(c.start + L)} of ${fmt(it.dur)}`;
      if (video) video.currentTime = run.a; // 구간 첫 프레임 = 고른 시작
    };
    move(e);
    box.setPointerCapture(e.pointerId);
    box.addEventListener('pointermove', move);
    const up = () => { box.removeEventListener('pointermove', move); box.removeEventListener('pointerup', up); box.removeEventListener('pointercancel', up); commit(); };
    box.addEventListener('pointerup', up);
    box.addEventListener('pointercancel', up);
  };
  body.addEventListener('pointerdown', onTrimDown);
  body.addEventListener('submit', onSubmit);
  body.addEventListener('keydown', onKey);
  body.addEventListener('change', onChange);
  body.addEventListener('change', onFile, true);
  body.addEventListener('input', onInput);
  body.addEventListener('focusin', onFocus);
  body.addEventListener('click', onClick);
  return () => {
    body.removeEventListener('pointerdown', onTrimDown);
    body.removeEventListener('submit', onSubmit);
    body.removeEventListener('keydown', onKey);
    body.removeEventListener('change', onChange);
    body.removeEventListener('change', onFile, true);
    body.removeEventListener('input', onInput);
    body.removeEventListener('focusin', onFocus);
    body.removeEventListener('click', onClick);
  };
}

function syncDownload() {
  const btn = $('#download');
  if (!btn) return;
  btn.disabled = !!cur?.exporting;
  $('#downloadLabel').textContent = cur?.exporting ? cur.exporting : 'Download MP4';
}

// ── 열기 / 닫기 ───────────────────────────────────────────

const snapshot = () => JSON.stringify({ edits: cur.edits, cuts: cur.cuts });

/** 바뀐 뒤 한 번 — 마지막 기록과 다르면 쌓는다 (입력 중에는 'change'·손 뗄 때 부른다) */
function commit() {
  if (!cur) return;
  const snap = snapshot();
  if (cur.hist[cur.hi] === snap) return;
  cur.hist = cur.hist.slice(0, cur.hi + 1);
  cur.hist.push(snap);
  if (cur.hist.length > 100) cur.hist.shift();
  cur.hi = cur.hist.length - 1;
  syncHistory();
}

function stepHistory(d) {
  if (!cur) return;
  commit(); // 아직 안 쌓인 변경(쓰는 중인 문구)이 있으면 먼저
  const i = cur.hi + d;
  if (i < 0 || i >= cur.hist.length) return;
  cur.hi = i;
  const { edits, cuts } = JSON.parse(cur.hist[i]);
  cur.edits = { ...blankEdits(), ...edits };
  cur.cuts = cuts;
  cur.ac = Math.min(cur.ac, cuts.length - 1);
  renderEditArea();
  syncTrim();
  syncHistory();
}

function syncHistory() {
  const u = $('#vdUndo'), r = $('#vdRedo');
  if (!u || !cur) return;
  u.disabled = cur.hi <= 0;
  r.disabled = cur.hi >= cur.hist.length - 1;
}

function onKeyDown(e) {
  if (!cur) return;
  const t = e.target;
  const typing = t.closest?.('input, textarea, select, [contenteditable="true"]');
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !typing) {
    e.preventDefault();
    stepHistory(e.shiftKey ? 1 : -1);
    return;
  }
  if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !typing) {
    e.preventDefault();
    const d = (e.key === 'ArrowLeft' ? -1 : 1) * frameDur() * (e.shiftKey ? 10 : 1); // Shift = 10 프레임
    const c = cur.cuts[cur.ac];
    if (c) { const w = cur.lastH || 'out'; setTrim(w, c[w] + d); clearTimeout(cur.arrowT); cur.arrowT = setTimeout(commit, 400); }
    else { const v = $('#vdVideo'); v.pause(); v.currentTime = snap(Math.max(0, Math.min(sizeData().dur, v.currentTime + d))); }
    return;
  }
  if (e.code !== 'Space' || e.repeat) return;
  if (t.closest?.('input, textarea, select, [contenteditable="true"], button, [role="button"]')) return;
  e.preventDefault();
  togglePlay();
}

export async function openVideo(id) {
  const type = VIDEO_TYPES.find(v => v.id === id);
  if (!type?.ready) return;
  const data = await loadData(type);
  const clips = data.sizes && Object.values(data.sizes).some(s => s.slots?.length)
    ? await fetch(`${DIR}/${type.key}/clips/clips.json`).then(r => (r.ok ? r.json() : null)).catch(() => null) : null;
  closeVideo();
  cur = {
    type, data, size: SIZE_ORDER.find(k => data.sizes[k]),
    edits: blankEdits(), sel: null, raf: 0, time: 0,
    prods: new Map(), prodSeq: 0, // 그리드 칸에 넣은 제품 이미지 (id → { product, img }) — 기록(hist)에는 id 만
    slotSel: null, slotUrl: {}, slotBusy: null, fxOpen: null, segBg: new Map(), // segBg: 그림자 바탕 (사이즈|구간 → bg)
    open: new Set(), // 펼친 장면 번호 — 처음엔 모두 접힘
    cuts: [], ac: -1, // 잘라낼 구간들 [{ in, out }] (초, 시간순) — 빼고 앞뒤를 이어 붙인다. 모든 사이즈 공통. ac = 고른 구간
    zoom: 100, // 미리보기 확대 % (100 = 기본 크기)
    muted: false, // 소리 기본 켜짐 (Sound on)
    hist: [], hi: -1, // 되돌리기 기록 (snapshot JSON)
    clips, clipVids: new Map(), // 영상 칸 바꾸기 목록 (clips/clips.json) · 칸마다 숨은 미리보기 영상
  };
  await Promise.all([300, 400, 600, 700].map(w => document.fonts.load(`${w} 40px ${FONT}`))).catch(() => {});
  document.body.classList.add('vd-on');
  renderCanvasArea();
  renderEditArea();
  cur.unbind = bindEdit();
  commit(); // 처음 상태를 기록의 첫 칸으로
  document.addEventListener('keydown', onKeyDown);
  syncDownload();
  cur.raf = requestAnimationFrame(frame);
}

export function closeVideo() {
  if (!cur) return;
  cancelAnimationFrame(cur.raf);
  cur.ro?.disconnect();
  cur.unbind?.();
  document.removeEventListener('keydown', onKeyDown);
  document.querySelector('.vd-inplace')?.remove();
  $('#vdVideo')?.pause();
  $('#vdAudio')?.pause();
  for (const v of cur.clipVids?.values() || []) { v.pause(); v.removeAttribute('src'); v.load(); }
  document.body.classList.remove('vd-on');
  cur = null;
}

/** 지금 사이즈의 mp4 — 문구마다 잘라낸 투명 PNG + 자리·시간을 서버로 */
/** 내보내기용 앞 레이어 영상 (미리보기와 따로 — 프레임마다 정확히 찾아간다) */
let exportMatte = null;
async function matteVideo() {
  const src = `${DIR}/${cur.type.key}/${sizeData().matte}`;
  if (exportMatte?.dataset.src === src) return exportMatte;
  const v = document.createElement('video');
  v.muted = true; v.preload = 'auto'; v.playsInline = true; v.dataset.src = src; v.src = src;
  await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = no; });
  return (exportMatte = v);
}
const seekTo = (v, t) => new Promise(ok => {
  if (Math.abs(v.currentTime - t) < 0.001 && v.readyState >= 2) return ok();
  const done = () => { v.removeEventListener('seeked', done); ok(); };
  v.addEventListener('seeked', done); v.currentTime = t + 0.001;
});

export async function downloadVideo() {
  if (!cur || cur.exporting) return;
  cur.exporting = 'Rendering…'; // 효과·앞 레이어 프레임을 만드는 동안에도 버튼에 표시
  syncDownload();
  try {
    const s = sizeData();
    const cv = document.createElement('canvas');
    const mctx = cv.getContext('2d');
    // 정지 구간: PNG 한 장 + 페이드(fi·fo 초, 0 = 바로). 효과 구간(animWindows): 프레임마다 PNG (seq) — 서버가 그 시간에 차례로 얹는다
    const overlays = [];
    const fps = s.fps;
    const merge = ws => ws.sort((p, q) => p[0] - q[0]).reduce((o, w) => { const l = o[o.length - 1]; if (l && w[0] <= l[1]) l[1] = Math.max(l[1], w[1]); else o.push([...w]); return o; }, []);
    // 바꾼 영상 칸 — 서버가 새 영상을 잘라(start) 칸에 깔고 흰 줄을 다시 긋는다
    for (const sl of slotsOf()) {
      const e = clipOn(sl.n), r = e && clipRun(sl);
      if (!r) continue;
      const it = clipItem(e.id), [x, y, w, h] = sl.rect, [cx, cy, dw, dh] = clipRect(sl, e, it);
      const pad = 1 / fps;
      overlays.push({ id: `clip-${sl.n}`, clip: it.src, x, y, w, h, tIn: Math.max(0, r.a - (r.a > 0 ? pad : 0)), tOut: r.z + pad,
        start: it.dur >= r.z - r.a ? Math.min(e.start || 0, clipMaxStart(sl, it)) : 0, loop: it.dur < r.z - r.a,
        dw: Math.round(dw), dh: Math.round(dh), cx: Math.round(x - cx), cy: Math.round(y - cy) });
    }
    // 바꾼 칸 — 칸 크기 투명 PNG (새 제품 + 그림자). 서버가 그 칸을 제품 뺀 영상으로 덮고 이 PNG 를 얹는다 (cell)
    for (const sl of slotsOf()) for (const [k, g] of sl.segs.entries()) {
      const key = segKey(sl.n, k), P = slotProd(key);
      if (!P) continue;
      const [x, y, w, h] = sl.rect;
      const [a, z] = segWin(sl, k);
      const it = { sl, g, key, P };
      if (g.show) {
        // 04 — 칸은 내내 덮고(덮개 영상에 카드가 있다), 제품은 카드가 걷힌 구간에만
        overlays.push({ id: `slot-${key}`, cell: true, png: slotWhitePng(it, true), x, y, w, h, tIn: a, tOut: z, fi: 0, fo: 0 });
        const png = await slotPng(it);
        for (const [s0, s1] of g.show) overlays.push({ id: `slot-${key}-${s0}`, png, x, y, tIn: s0, tOut: s1 - 0.5 / fps, fi: 0, fo: 0 });
      } else if (g.white != null) {
        // 03 — 차례 전엔 하얀 실루엣, 그 뒤 새 제품
        overlays.push({ id: `slot-${key}-w`, cell: true, png: slotWhitePng(it), x, y, w, h, tIn: a, tOut: g.white, fi: 0, fo: 0 });
        overlays.push({ id: `slot-${key}`, cell: true, png: await slotPng(it), x, y, w, h, tIn: g.white, tOut: z, fi: 0, fo: 0 });
      } else {
        overlays.push({ id: `slot-${key}`, cell: true, png: await slotPng(it), x, y, w, h, tIn: a, tOut: z, fi: 0, fo: 0 });
      }
      // 자리 — 시계바늘을 새 제품 위로 (서버가 제품 뺀 영상의 칸에서 어두운 픽셀만 얹는다)
      if (isSpots()) overlays.push({ id: `front-${key}`, front: true, x, y, w, h, tIn: a, tOut: z });
    }
    // 바꾼 스티커 — 시간이 겹치는 것끼리 묶어, 묶음마다 한 자리(U)를 덮개로 덮고 그 안의 스티커를 프레임마다 다시 그린 PNG 들 (cell + seq)
    const stks = stickersOf();
    if (stks.some(stkChanged)) {
      if (stks.some(st => st.logo && st.anim != null)) await logoAnimLoad();
      await Promise.all([...stks.map(st => [st, st.sheet]), ...stks.filter(st => st.occ).map(st => [st, st.occ]), ...allKinds().map(k => [k.st, k.st.sheet]),
        ...(stks.some(st => st.anim != null) ? allKinds().filter(k => k.country).map(k => [k.st, `../_logos/anim/${k.stem}.webp`]) : [])].map(([st, sh]) => new Promise(ok => { const im = stkImg(st, sh); if (im) ok(); else cur.stkImgs.get(sh).addEventListener('load', ok, { once: true }); })));
      const groups = [];
      for (const st of stks.filter(stkChanged).sort((a, b) => a.f0 - b.f0)) {
        const a = st.f0, z = st.f0 + st.frames.length - 1, g = groups.at(-1);
        if (g && a <= g.z + 1) { g.z = Math.max(g.z, z); g.list.push(st); } else groups.push({ a, z, list: [st] });
      }
      groups.forEach((g, gi) => {
        let x0 = s.w, y0 = s.h, x1 = 0, y1 = 0;
        const grow = ([x, y, w, h]) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + w); y1 = Math.max(y1, y + h); };
        for (const st of g.list) {
          st.frames.forEach((fr, i) => { if (!fr || stkHidden(fr)) return; grow([fr[4] - 2, fr[5] - 2, fr[2] + 4, fr[3] + 4]); if (!stkDel(st.id)) grow(rotBox(stkRect(st, fullFrames(st)[i]), stkRot(st.id))); });
          if (st.logo && !stkDel(st.id)) grow(rotBox(logoFit(st) || stkRect(st, stkBest(st)), stkRot(st.id))); // 로고는 다 나타난 자리 (바꿔 넣은 나라 로고는 그 자리)
        }
        x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(s.w, Math.ceil(x1)); y1 = Math.min(s.h, Math.ceil(y1));
        if (x1 - x0 < 2 || y1 - y0 < 2) return;
        const seq = [];
        for (let f = g.a; f <= g.z; f++) {
          const c = document.createElement('canvas');
          c.width = x1 - x0; c.height = y1 - y0;
          const cx = c.getContext('2d');
          cur.drawT = f / fps;
          for (const st of [...stks].sort((p, q) => q.z - p.z)) {
            const fr = st.frames[f - st.f0];
            if (!fr || stkHidden(fr) || stkDel(st.id)) continue;
            const ff = stkChanged(st) ? fullFrames(st)[f - st.f0] : fr;
            drawSticker(cx, st, ff, stkChanged(st) ? stkRect(st, ff) : [fr[4], fr[5], fr[2], fr[3]], x0, y0);
          }
          seq.push(c.toDataURL('image/png'));
        }
        overlays.push({ id: `stickers-${gi}`, cell: true, seq, x: x0, y: y0, w: x1 - x0, h: y1 - y0, tIn: g.a / fps, tOut: (g.z + 1) / fps });
      });
      // 자리(Countdown) — 바꿔 넣은 나라 로고 위로 시계바늘 (서버 front — 제품 뺀 영상에서 어두운 픽셀만)
      for (const st of stks) {
        const r = logoFrontRect(st); if (!r) continue;
        const [x, y, w, h] = r; overlays.push({ id: `front-${st.id}`, front: true, x, y, w, h, tIn: st.f0 / fps, tOut: (st.f0 + st.frames.length) / fps });
      }
    }
    for (const b of s.blocks) {
      if (!textOf(b).trim()) continue;
      const L = layout(mctx, b);
      const { in: I, out: O } = animOf(b);
      const wins = merge(animWindows(b));
      // 정지 구간 = 보이는 구간 − 효과 구간
      let at = b.tIn;
      const holds = [];
      for (const [a, z] of wins) { if (a - at > 0.01) holds.push([at, a]); at = Math.max(at, z); }
      if (b.tOut - at > 0.01) holds.push([at, b.tOut]);
      const pad = 8;
      for (const [a, z] of holds) {
        const x0 = Math.floor(L.box[0] - pad), y0 = Math.floor(L.box[1] - pad);
        const c = document.createElement('canvas');
        c.width = Math.ceil(L.box[2] + pad * 2); c.height = Math.ceil(L.box[3] + pad * 2);
        drawBlock(c.getContext('2d'), b, L, x0, y0);
        overlays.push({ id: b.id, png: c.toDataURL('image/png'), x: x0, y: y0, tIn: a, tOut: z,
          fi: a === b.tIn && I.type === 'fade' ? I.dur : 0, fo: z === b.tOut && O.type === 'fade' ? O.dur : 0 });
      }
      // 효과 구간 — 움직임이 상자 밖으로 나갈 수 있어 여유 있게 자른다
      for (const [a, z] of wins) {
        const mx = Math.ceil(L.px * 1.2), my = Math.ceil(L.px * 1.6);
        // track 으로 움직이는 블록은 움직이는 거리만큼 넓힌다 (화면 밖은 잘라낸다)
        const tr = (b.track || []).filter(k => k[0] <= z + 0.05);
        const tx0 = Math.min(0, ...tr.map(k => k[1])), tx1 = Math.max(0, ...tr.map(k => k[1]));
        const ty0 = Math.min(0, ...tr.map(k => k[2])), ty1 = Math.max(0, ...tr.map(k => k[2]));
        const x0 = Math.max(0, Math.floor(L.box[0] - mx + tx0)), y0 = Math.max(0, Math.floor(L.box[1] - my + ty0));
        const w = Math.min(s.w, Math.ceil(L.box[0] + L.box[2] + mx + tx1)) - x0, h = Math.min(s.h, Math.ceil(L.box[1] + L.box[3] + my + ty1)) - y0;
        const f0 = Math.ceil(a * fps - 0.05), f1 = Math.max(f0, Math.ceil(z * fps - 0.05) - 1); // 0.05 프레임 여유 — AE 시간 반올림 차이로 한 프레임 비지 않게
        const seq = [];
        const mv = b.behind && s.matte ? await matteVideo() : null;
        for (let f = f0; f <= f1; f++) {
          const c = document.createElement('canvas');
          c.width = w; c.height = h;
          const tt = Math.min(b.tOut, f / fps);
          if (mv) { await seekTo(mv, tt); paintBehind(c.getContext('2d'), b, L, tt, mv, x0, y0); }
          else paintBlock(c.getContext('2d'), b, L, tt, x0, y0);
          seq.push(c.toDataURL('image/png'));
        }
        overlays.push({ id: b.id, seq, x: x0, y: y0, tIn: f0 / fps, tOut: (f1 + 1) / fps });
      }
    }
    const res = await fetch('/api/video/render', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: cur.type.key, size: cur.size, fade: cur.data.fade, overlays, cuts: cur.cuts }),
    });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `memberdays-${cur.type.key}-${cur.size}.mp4`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  } catch (err) {
    alert(`Video export failed: ${err.message}`);
  } finally {
    if (cur) { cur.exporting = null; syncDownload(); }
  }
}
