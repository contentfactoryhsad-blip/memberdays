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

const DIR = 'assets/memberdays/video';
const FONT = '"LGEI Headline"';
const SIZE_ORDER = ['1080x1920', '1080x1350', '1080x1080', '1920x1080'];

/**
 * 영상 목록 — source/<번호>-<이름> 폴더 순서 그대로 (왼쪽 Dynamic Assets 에 01 부터 가로 버튼으로).
 * key 가 있는 것만 열린다 (public/assets/memberdays/video/<key>/ 를 만든 것). 없으면 "Coming soon"
 */
export const VIDEO_TYPES = [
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
].map(v => ({ ...v, id: `video-${v.no}-${v.name}`, label: v.label || v.name, ready: !!v.key }));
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
const textOf = b => cur.edits.text[b.id] ?? b.text;
const scaleOf = b => cur.edits.scale[b.id] ?? 100;
const offOf = b => cur.edits.off[cur.size]?.[b.id] ?? [0, 0];
const alphaAt = (b, t) => {
  const f = cur.data.fade;
  const toEnd = b.tOut >= sizeData().dur - 0.05; // 영상 끝까지 나오는 문구는 끝에서 흐려지지 않는다 (원본처럼 그대로)
  return clamp01((t - b.tIn) / f) * (toEnd ? (t <= b.tOut ? 1 : 0) : clamp01((b.tOut - t) / f));
};

/** **굵게** 를 나눈 조각 [{ s, w }] */
function runs(text, weight) {
  return text.split(/(\*\*[^*]+\*\*)/).filter(Boolean)
    .map(p => (p.startsWith('**') && p.endsWith('**') ? { s: p.slice(2, -2), w: 600 } : { s: p, w: weight }));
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

function layout(ctx, b) {
  const px = b.px * scaleOf(b) / 100;
  const [dx, dy0] = offOf(b);
  const dy = dy0 + pushDown(b);
  const lines = textOf(b).split('\n').map((text, i) => {
    const parts = runs(text, b.weight).map(r => {
      ctx.font = `${r.w} ${px}px ${FONT}`;
      const m = ctx.measureText(r.s);
      return { ...r, width: m.width, asc: m.actualBoundingBoxAscent, desc: m.actualBoundingBoxDescent };
    });
    const width = parts.reduce((a, p) => a + p.width, 0);
    const y = b.baseline + dy + i * px * (b.lh || LINE_HEIGHT); // lh: 원본 여러 줄 문구의 줄 간격 (data.json)
    return { parts, width, x: b.cx + dx - width / 2, y, asc: Math.max(0, ...parts.map(p => p.asc)), desc: Math.max(0, ...parts.map(p => p.desc)) };
  });
  const ink = lines.filter(l => l.width > 0);
  if (!ink.length) return { px, lines, box: [b.cx + dx, b.baseline + dy, 0, 0] };
  const x0 = Math.min(...ink.map(l => l.x)), x1 = Math.max(...ink.map(l => l.x + l.width));
  const y0 = Math.min(...ink.map(l => l.y - l.asc)), y1 = Math.max(...ink.map(l => l.y + l.desc));
  return { px, lines, box: [x0, y0, x1 - x0, y1 - y0] };
}

function drawBlock(ctx, b, L, ox = 0, oy = 0) {
  ctx.fillStyle = b.color || '#fff'; // color: AE 글자색 (흰색이 아닐 때만 data.json 에 있다)
  ctx.textBaseline = 'alphabetic';
  for (const line of L.lines) {
    let x = line.x - ox;
    for (const p of line.parts) {
      ctx.font = `${p.w} ${L.px}px ${FONT}`;
      ctx.fillText(p.s, x, line.y - oy);
      x += p.width;
    }
  }
}

// ── 그리기 ────────────────────────────────────────────────

function frame() {
  if (!cur) return;
  const video = $('#vdVideo'), cv = $('#vdOverlay');
  if (!video || !cv) return;
  const ctx = cv.getContext('2d');
  const t = video.currentTime;
  ctx.clearRect(0, 0, cv.width, cv.height);
  for (const b of sizeData().blocks) {
    const a = alphaAt(b, t);
    const L = layout(ctx, b);
    if (a > 0) {
      ctx.globalAlpha = a;
      drawBlock(ctx, b, L);
      ctx.globalAlpha = 1;
    }
    // 고른 줄은 멈춰 있을 때 점선 상자로
    if (b.id === cur.sel && video.paused && a > 0) {
      const [x, y, w, h] = L.box, pad = 10;
      ctx.save();
      ctx.setLineDash([10, 8]);
      ctx.lineWidth = Math.max(2, cv.width / 400);
      ctx.strokeStyle = 'rgba(255,255,255,.9)';
      ctx.strokeRect(x - pad, y - pad, w + pad * 2, h + pad * 2);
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
  // 지금 보이는 장면을 Edit panel 에 표시
  document.querySelectorAll('.vd-scene').forEach(el => {
    const n = Number(el.dataset.scene);
    const on = sizeData().blocks.some(b => b.scene === n && alphaAt(b, t) > 0);
    el.classList.toggle('live', on);
  });
  cur.raf = requestAnimationFrame(frame);
}

const ICON_PLAY = '<svg width="14" height="14" viewBox="0 0 14 14"><path d="M3 1.5v11l9-5.5z" fill="currentColor"/></svg>';
const ICON_PAUSE = '<svg width="14" height="14" viewBox="0 0 14 14"><path d="M3 1.5h3v11H3zM8 1.5h3v11H8z" fill="currentColor"/></svg>';

// ── 가운데: 미리보기 ──────────────────────────────────────

function renderCanvasArea() {
  const s = sizeData();
  const dur = s.dur;
  // 장면 구간 — 필름스트립 위에 띠. 누르면 오른쪽 Edit panel 에서 그 장면이 펼쳐진다
  const scenes = cur.data.scenes.map(sc => {
    const bl = s.blocks.filter(b => b.scene === sc.n);
    const a = Math.min(...bl.map(b => b.tIn)), z = Math.max(...bl.map(b => b.tOut));
    return `<button type="button" class="vd-band" data-vd-band="${sc.n}" style="left:${a / dur * 100}%;width:${(z - a) / dur * 100}%" title="Scene ${sc.n} · ${fmt(a)} – ${fmt(z)}">${sc.n}</button>`;
  }).join('');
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
          <video id="vdVideo" src="${DIR}/${cur.type.key}/${s.plate}" poster="${DIR}/${cur.type.key}/${s.poster}" playsinline preload="auto" muted></video>
          <audio id="vdAudio" src="${DIR}/${cur.type.key}/${s.plate}" preload="auto"></audio>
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
  if (cur.time) video.currentTime = cur.time; // 처음엔 그대로 — poster(마지막 로고 컷)가 첫 화면으로 보이게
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
    cur.edits = { text: {}, scale: {}, off: {} };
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
  cv.addEventListener('pointerdown', e => {
    const [x, y] = toVideo(e);
    const ctx = cv.getContext('2d');
    const t = video.currentTime, pad = 16;
    const hit = [...sizeData().blocks].reverse().find(b => {
      if (alphaAt(b, t) <= 0) return false;
      const [bx, by, bw, bh] = layout(ctx, b).box;
      return x >= bx - pad && x <= bx + bw + pad && y >= by - pad && y <= by + bh + pad;
    });
    if (!hit) return;
    video.pause();
    selectBlock(hit.id, false);
    cv.setPointerCapture(e.pointerId);
    cur.drag = { id: hit.id, start: [x, y], off: [...offOf(hit)] };
  });
  cv.addEventListener('pointermove', e => {
    if (!cur.drag) return;
    const [x, y] = toVideo(e);
    const o = cur.drag.off;
    setOff(cur.drag.id, [Math.round(o[0] + x - cur.drag.start[0]), Math.round(o[1] + y - cur.drag.start[1])]);
  });
  const end = () => { if (cur.drag) commit(); cur.drag = null; };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);
}

// ── 오른쪽: Edit panel ────────────────────────────────────

function renderEditArea() {
  const s = sizeData();
  const scenes = cur.data.scenes.map(sc => {
    const bl = s.blocks.filter(b => b.scene === sc.n);
    const a = Math.min(...bl.map(b => b.tIn)), z = Math.max(...bl.map(b => b.tOut));
    return `
      <section class="vd-scene${cur.open.has(sc.n) ? ' open' : ''}" data-scene="${sc.n}">
        <header class="vd-scene-head" data-vd-toggle="${sc.n}" role="button" tabindex="0" aria-expanded="${cur.open.has(sc.n)}">
          <span class="vd-scene-num">${sc.n}</span>
          <span class="vd-scene-title">${esc(bl.map(b => textOf(b).replace(/\*\*/g, '').replace(/\n/g, ' ')).filter(Boolean).join(' / ') || '(empty)')}</span>
          <span class="vd-scene-time">${fmt(a)} – ${fmt(z)}</span>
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
      <p>Text and size apply to every video size. Position is set per size — drag the text on the preview or use X / Y.</p>
      <p>Press <b>Enter</b> for a new line. Wrap words in <b>**double asterisks**</b> to make them bold.</p>
    </div>
    <div class="vd-scenes">${scenes}</div>
    <button type="button" class="vd-reset-all" data-vd-reset-all>Reset all text</button>`;
  syncCutScenes();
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
  if (cur.sel !== id) {
    cur.sel = id;
    document.querySelectorAll('.vd-block').forEach(el => el.classList.toggle('sel', el.dataset.vdBlock === id));
  }
  if (!seek) return;
  const b = sizeData().blocks.find(x => x.id === id);
  const video = $('#vdVideo');
  if (!b || !video) return;
  video.pause();
  const t = video.currentTime;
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
    if (e.target.closest('[data-vd-reset-all]')) {
      cur.edits = { text: {}, scale: {}, off: {} };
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
  };
  const onChange = () => commit(); // 문구는 칸을 떠날 때, 막대는 손을 뗄 때, 숫자는 바뀔 때
  body.addEventListener('keydown', onKey);
  body.addEventListener('change', onChange);
  body.addEventListener('input', onInput);
  body.addEventListener('focusin', onFocus);
  body.addEventListener('click', onClick);
  return () => {
    body.removeEventListener('keydown', onKey);
    body.removeEventListener('change', onChange);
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
  cur.edits = edits;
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
  closeVideo();
  cur = {
    type, data, size: SIZE_ORDER.find(k => data.sizes[k]),
    edits: { text: {}, scale: {}, off: {} }, sel: null, raf: 0, time: 0,
    open: new Set(), // 펼친 장면 번호 — 처음엔 모두 접힘
    cuts: [], ac: -1, // 잘라낼 구간들 [{ in, out }] (초, 시간순) — 빼고 앞뒤를 이어 붙인다. 모든 사이즈 공통. ac = 고른 구간
    zoom: 100, // 미리보기 확대 % (100 = 기본 크기)
    muted: false, // 소리 기본 켜짐 (Sound on)
    hist: [], hi: -1, // 되돌리기 기록 (snapshot JSON)
  };
  await Promise.all([300, 400, 600].map(w => document.fonts.load(`${w} 40px ${FONT}`))).catch(() => {});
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
  $('#vdVideo')?.pause();
  $('#vdAudio')?.pause();
  document.body.classList.remove('vd-on');
  cur = null;
}

/** 지금 사이즈의 mp4 — 문구마다 잘라낸 투명 PNG + 자리·시간을 서버로 */
export async function downloadVideo() {
  if (!cur || cur.exporting) return;
  const s = sizeData();
  const cv = document.createElement('canvas');
  const mctx = cv.getContext('2d');
  const overlays = [];
  for (const b of s.blocks) {
    if (!textOf(b).trim()) continue;
    const L = layout(mctx, b);
    const pad = 8;
    const x0 = Math.floor(L.box[0] - pad), y0 = Math.floor(L.box[1] - pad);
    const w = Math.ceil(L.box[2] + pad * 2), h = Math.ceil(L.box[3] + pad * 2);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    drawBlock(c.getContext('2d'), b, L, x0, y0);
    overlays.push({ id: b.id, png: c.toDataURL('image/png'), x: x0, y: y0, tIn: b.tIn, tOut: b.tOut });
  }
  cur.exporting = 'Rendering…';
  syncDownload();
  try {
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
