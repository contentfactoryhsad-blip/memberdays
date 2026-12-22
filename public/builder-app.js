/**
 * New Year Builder (+ Lunar New Year).
 *
 * 11 Christmas 빌더를 틀째로 옮겨 왔다 — 흐름·합성·매체 사이즈·사용 기록은 그대로.
 * 다른 점은 에디션(EDITIONS) 하나: 왼쪽 패널 위 스위치로 New Year ↔ Lunar New Year 를 오간다.
 *   Lunar New Year = New Year 와 같은 구도 + 컬러 바꾼 바탕 컷(id 끝 -lunar) + 오브젝트 추가 + 글자 색 기본값.
 * ※ 에셋은 디자인 중 — 지금 그림은 scripts/make-placeholders.py 가 만든 임시 컷이고 자리 값도 임시다.
 *
 * BF Content Banner Builder 와 같은 흐름: 왼쪽 팔레트에서 에셋 하나를 고르면
 * 캔버스가 미리보기를, Edit panel 이 원본 프레임과 편집 항목을 보여준다.
 * 아트가 없는 에셋(`art: null`)은 빈 박스로 남는다. 아트는 원본을 그대로 쓰지
 * 않고 scripts/build-assets.sh 가 구운 thumb / preview / frame / stage 를 쓴다.
 *
 * Product & Shadow — studio.html(studio-app.js)의 제품 가져오기·배치·그림자를 옮겨 왔다.
 *   합성은 stage(원본 해상도)에 그리고, 캔버스에는 그중 미리보기 창(PREVIEW_ZOOM)만 보인다.
 *   Edit panel 프레임과 PNG 다운로드는 정사각 전체다. 셋 다 같은 #comp 캔버스에서 나온다.
 * Scene Color — studio.html 의 Color mood 를 옮겨 왔다. 화면은 바꾸지 않는다:
 *   제품 사진 속 영역(1: 화면 클릭 자동 감지 / 2: 네 점 직접 지정)을 잘라 그 색으로 배경을 물들인다.
 *   그리는 순서 (화면과 다운로드가 같은 paint() 를 쓴다):
 *     물든 배경 → 화면 빛 번짐 → (제품마다) 그림자 → 제품
 *   영역 네 모서리는 제품 사각형 기준(0~1)으로 저장해서 제품을 옮기거나 키워도 따라간다.
 */

import { blobToDataUrl, loadImage, trimTransparent } from './lib/productApi.js';
import { importFromUrl, importFromFile, editProduct } from './lib/productImportFlow.js';
import { DEFAULT_FX, cloneFx, createBackground, drawComposite } from './lib/composite.js';
import { newCopyState, renderCopyPanel, bindCopyPanel, openCopyGroups } from './lib/channelCopy.js';
import { slotsForChannel, drawSlot, logosReady, onIconLoad } from './lib/channelSlots.js';
import { openAssetLibrary } from './lib/assetLibrary.js';
import { KV_ART } from './lib/kvArt.js';
import { VIDEO_TYPES, VIDEO_CATS, isVideoId, openVideo, closeVideo, videoActive, currentVideoId, downloadVideo } from './lib/videoMode.js';
import { captureHubCountry, logUsage, makeThumb, thumbName, newOutputId, uploadOutput } from './lib/usageClient.js';

captureHubCountry();
import { orderQuad, warpInfill, colorField, detectObjects, adjustBackground, glowLayer } from './lib/infill.js';

/**
 * 에디션 — 같은 빌더에서 New Year 와 Lunar New Year 를 오간다 (왼쪽 패널 위 스위치, 주소 ?edition=lunar).
 * Lunar New Year 는 New Year 와 구도가 같고 아래만 다르다:
 *   suffix    : 컬러를 바꾼 바탕 컷 — 에셋 id 끝에 붙는다 (kv-01-lunar, pt-01-lunar-dark). build-assets.sh 와 맞춘다
 *   OBJECTS   : editions 에 'lunar' 만 있는 오브젝트가 Lunar 에서만 더 보인다 (오브젝트 추가)
 *   textStyle : Main Theme 글자를 처음 쓸 때의 색 (TEXT_STYLES key), text: 기본 문구
 *   file      : 받는 파일 이름 앞부분
 */
const EDITIONS = [
  { key: 'new-year', label: 'New Year', suffix: '', textStyle: 'ny-cream', text: 'Happy\nNew Year', file: 'new-year' },
  { key: 'lunar', label: 'Lunar New Year', suffix: '-lunar', textStyle: 'lunar-red', text: 'Happy Lunar New Year', file: 'lunar-new-year' },
];
const editionOf = key => EDITIONS.find(e => e.key === key) || EDITIONS[0];
const edition = () => editionOf(state.edition);

/**
 * 팔레트 줄 — id 는 굽는 이름의 줄기. 실제 에셋 id = <id><에디션 suffix><Dark 면 -dark> (예 pt-01-lunar-dark).
 * 그림이 있는지·원본 크기는 scripts/build-assets.sh 가 쓴 manifest.json 에서 읽는다 — 원본을 넣고 스크립트만 돌리면 박스가 채워진다.
 * ※ 에셋 디자인 중 — view·stage·text 자리는 임시 컷 기준 값이다. 확정 컷이 오면 Christmas 처럼 다시 잰다.
 *   banner : true 면 완성 KV 한 장 + 그 위에 Text (Main Theme). 바탕 image/<에셋 id>.jpg, 타일 image/<에셋 id>-thumb.jpg
 *   view   : 캔버스 미리보기 창 (바탕 대비 0~1) — build-assets.sh 의 VIEW 와 맞춘다. 팔레트 타일은 그 가운데 1200:718
 *   stage  : 제품을 처음 놓을 자리 — cx: 가로 중심, bottom: 발끝(바닥선), h: 제품 높이 (바탕 대비)
 *   examples: ['product', 'object'] 를 넣으면 미리보기 오른쪽 위에 예시 토글 — PRODUCT_EXAMPLE·OBJECT_EXAMPLE 자리를 잰 뒤에 켠다
 */
/**
 * 2026-12-17 Select Visual Type › Static 구성 — KV CONTENT · MODEL & PRODUCT · BENEFIT GRAPHICS.
 * 썸네일이 오기 전까지는 빨간 더미 칸(아이콘 + "Member Days"). 썸네일이 오면 그 칸의 draft 에
 * { src: '<public/assets/memberdays 안 파일>', w, h } 를 넣으면 더미 대신 이미지가 보인다.
 * Deal Type 은 17개 — 2026-12-17 사용자가 정한 이름·순서 (DEAL_TYPES 에서 바꾼다).
 */
const DUMMY_ICONS = {
  bag: '<path d="M6 8h12l-1 12H7L6 8z"/><path d="M9 8a3 3 0 0 1 6 0"/>',
  person: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  people: '<circle cx="9" cy="8" r="3"/><circle cx="16.5" cy="9" r="2.5"/><path d="M3 19a6 6 0 0 1 12 0M14 14.5a5 5 0 0 1 7 4.5"/>',
  tv: '<rect x="3" y="7" width="18" height="12" rx="1.5"/><path d="M8 3l4 4 4-4"/>',
  people_tv: '<circle cx="8" cy="8" r="3"/><path d="M2.5 19a5.5 5.5 0 0 1 11 0"/><rect x="14" y="9" width="8" height="6" rx="1"/><path d="M16 19h4"/>',
  box: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>',
  coupon: '<path d="M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4V7z"/><path d="M10 7v10" stroke-dasharray="2 2"/>',
  gift: '<rect x="4" y="10" width="16" height="10" rx="1"/><path d="M3 7h18v3H3zM12 7v13"/><path d="M12 7c-1.5-3-5-3-5-1s5 1 5 1 5-1 5-1-3.5-2-5 1z"/>',
  tag: '<path d="M3 12V4h8l10 10-8 8L3 12z"/><circle cx="7.5" cy="8.5" r="1.3"/>',
};
const dummyIcon = k => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${DUMMY_ICONS[k] || DUMMY_ICONS.tag}</svg>`;
const DEAL_TYPES = [
  { name: 'Time/Flash Deal', icon: 'tag' },
  { name: 'Weekend Deal', icon: 'tag' },
  { name: 'Special Deal', icon: 'tag' },
  { name: 'PTO', icon: 'tag' },
  { name: 'Bundle / BOGO', icon: 'box' },
  { name: 'Premium Deal', icon: 'tag' },
  { name: 'Online Exclusive Deal', icon: 'tag' },
  { name: 'Hot Deal', icon: 'tag' },
  { name: 'Max Benefit', icon: 'coupon' },
  { name: 'Trade in', icon: 'tv' },
  { name: 'OBS Value Props', icon: 'bag' },
  { name: 'Join Member', icon: 'people' },
  { name: 'Added Event', icon: 'gift' },
  { name: 'Review Event', icon: 'person' },
  { name: 'Lucky Draw', icon: 'gift' },
  { name: 'BigBig Deal', icon: 'tag' },
  { name: 'Quiz Event', icon: 'person' },
];
/**
 * Static 칸 하나 — 누르면 가운데 라이브러리 창에서 에셋을 고른다 (library 가 비면 빈 칸 10개).
 * more: { draft, library } — 썸네일(draft)과 라이브러리 에셋이 오면 넣는다
 */
const visualTile = (id, label, icon, more = {}) => ({ id: `st-${id}`, label, draft: null, plain: true, caption: true, dummy: icon, ratio: '16 / 9', library: [], ...more });
/**
 * KV 에셋 — Figma 「2027 MD Contents Builder」 KV Image 페이지 (4000×4000 프레임).
 *   Pre KV  = KV_01 (2026-12-21) · KV_02 · KV_03 (2026-12-22), Main KV = KV_02 (2026-12-22)
 * kv/<id>.jpg: 2000×2000 미리보기 (가운데 캔버스), <id>-card.jpg: 라이브러리 카드·Selected assets 4:3 (카드 칸 비율),
 * <id>-thumb.jpg: 왼쪽 칸 16:9. card·thumb 는 그림이 칸을 거의 채우게 가운데를 확대해 자른 것 (2026-12-22)
 */
// ground: KV 가장자리 바탕색 — 매체 판에서 KV 정사각이 다 덮지 못하는 곳(세로로 긴 배너 등)을 이 색으로 채운다
// logo: KV 그림과 따로 얹는 로고 자리 [x, y, w, h] (4000×4000 KV 기준, Figma KV 프레임의 logo 레이어). 없으면 로고가 그림에 들어 있는 KV
// fit: KV 안에서 사람(·제품)이 있는 정사각 [x, y, 한 변] (4000×4000 기준). 매체 판의 Safe Area 에 이 정사각을 꼭 맞춰 깐다 — kvFitArt
const kvItem = (id, name, ground, logo = null, fit = null) => ({ id, name, meta: '4000×4000', thumb: `assets/memberdays/kv/${id}.jpg`, card: `assets/memberdays/kv/${id}-card.jpg`, banner: { ground }, logo, fit });
/**
 * KV 가이드 맞추기 (2026-12-22 요청: 닷컴 배너 Safe Area 기준, KV 마다 너무 위 · 너무 아래에 있던 것).
 * Figma KV 프레임의 Guide › Safe Area 는 4000×4000 의 [1600, 1600, 800, 800] 이고, 매체 판의 Image 자리(KV_ART)에 KV 를 깔면
 * 그 Safe Area 가 판의 Safe Area 와 겹친다 (닷컴 1920×720 이면 942, 29, 662). 그런데 KV 마다 사람이 Safe Area 안에 다르게 들어가 있어서,
 * KV 의 fit 정사각(사람 범위)을 판의 Safe Area 에 꼭 맞도록 KV 를 옮기고 키운다. 로고도 그림과 같이 움직인다
 */
const KV_SAFE = [1600, 1600, 800];
function kvFitArt(kv, art) {
  if (!kv?.fit || !art) return art;
  const [ax, ay, as] = art, k = as / 4000;
  const [sx, sy, ss] = KV_SAFE.map(v => v * k); // 판에서 Safe Area 자리 (x, y 는 판 기준으로 아래서 더함)
  const [fx, fy, fs] = kv.fit;
  const ns = (ss * 4000) / fs; // fit 정사각이 Safe Area 한 변이 되는 KV 크기
  return [ax + sx - (fx / 4000) * ns, ay + sy - (fy / 4000) * ns, ns];
}
const kvThumb = id => ({ src: `kv/${id}-thumb.jpg`, w: 800, h: 450 });
// Pre KV — 2026-12-22 Figma 에서 그림(GPT 배경 확장)과 로고가 나뉘었다. 그림은 로고 없이, 로고는 Design 의 KV Logo 에서 고른다
// KV_03 · KV_02 (2026-12-22) 추가 — Figma PRE KV 프레임 KV_01 · KV_02 · KV_03 세 장
const PRE_KV_LIBRARY = [
  kvItem('pre-kv-01', 'KV 01', '#c13238', [1634, 2004, 716, 100], [1624, 1614, 756]),
  kvItem('pre-kv-02', 'KV 02', '#b72e32', [1619, 2094, 782, 109], [1619, 1763, 782]),
  kvItem('pre-kv-03', 'KV 03', '#b73235', [1619, 2094, 782, 109], [1619, 1742, 782]),
];
// Pre KV fit = 사람 범위(빨간 바탕이 아닌 곳의 테두리, 2000px 그림에서 잰 것)와 로고 자리를 합친 범위를 정사각으로 (4000 기준)
// Main KV 는 방 네 칸 틀이 이미 Safe Area 에 맞춰져 있어 fit 없이 그대로 깐다
const MAIN_KV_LIBRARY = [kvItem('main-kv-02', 'KV 02', '#bc4a4b')];
// 고른 에셋(저장된 것 포함) → KV 정의. 예전에 저장된 고른 목록에는 banner 가 없을 수 있어 id 로 찾는다
const KV_BY_ID = new Map([...PRE_KV_LIBRARY, ...MAIN_KV_LIBRARY].map(it => [it.id, it]));
const kvOf = pick => (pick && KV_BY_ID.get(pick.srcId || pick.id)) || null; // 고른 에셋 id 는 "칸/에셋", 원래 id 는 srcId

/**
 * KV 미리보기 기본 = 닷컴 메인 배너 PC 1920×720 (2026-12-22).
 * 카피(Eyebrow·Headline·Subcopy·CTA·T&C)는 왼쪽, KV 그림은 오른쪽 — 사이즈 미리보기와 같은 drawSlot 으로 그린다.
 * KV 자리는 매체 사이즈마다 Figma Banner 판의 Image 위치 그대로 (lib/kvArt.js KV_ART)
 */
const KV_BANNER = 'lgcom-ST0001-pc-1920x720';
const kvImages = new Map();
function kvLoad(src) {
  let p = kvImages.get(src);
  if (!p) {
    const img = new Image();
    p = { img, ready: new Promise(r => { img.onload = () => { r(img); renderKvBanner(); renderSlots(); }; img.onerror = () => r(null); }) };
    img.src = src;
    kvImages.set(src, p);
  }
  return p;
}
const kvImage = src => { const { img } = kvLoad(src); return img.complete && img.naturalWidth ? img : null; };

/**
 * KV Logo (2026-12-22) — 로고가 따로 있는 KV 는 그림 위에 고른 로고를 얹어 한 장(캔버스)으로 만든 뒤 사이즈마다 그린다.
 * 로고 목록은 Figma KV Image 페이지 LOGO 섹션(88:14069) 그대로 — 기본 4개(가로형·두줄형 × 흰색·빨강), 태국 2개, 헝가리 2개, 그리고 직접 올리는 로고.
 * 원래 로고 자리 가운데에, 원래 로고와 넓이가 같게 비율 맞춰 놓는다
 */
const KV_LOGO_DIR = 'assets/memberdays/kv/logo';
const KV_LOGO_GROUPS = [
  { title: 'Default', list: [
    // 기본 로고는 색마다 파일이 따로 있다 (Figma 그대로). 나라 로고는 빨강만 있어 흰색은 칠해서 만든다 (kvTint)
    { id: 'md-wide', label: 'LG Member Days', src: { white: `${KV_LOGO_DIR}/md-wide-white.svg`, red: `${KV_LOGO_DIR}/md-wide-red.svg` } },
    { id: 'md-stack', label: 'LG Member Days · 2 lines', src: { white: `${KV_LOGO_DIR}/md-stack-white.png`, red: `${KV_LOGO_DIR}/md-stack-red.png` } },
  ] },
  { title: 'Thailand', list: [
    { id: 'th-1', label: 'Thailand 1', src: `${KV_LOGO_DIR}/th-1.png`, native: 'red' },
    { id: 'th-2', label: 'Thailand 2', src: `${KV_LOGO_DIR}/th-2.png`, native: 'red' },
  ] },
  { title: 'Hungary', list: [
    { id: 'hu-1', label: 'Hungary 1', src: `${KV_LOGO_DIR}/hu-1.png`, native: 'red' },
    { id: 'hu-2', label: 'Hungary 2', src: `${KV_LOGO_DIR}/hu-2.png`, native: 'red' },
  ] },
];
// 로고 색 — 로고는 한 번씩만 보이고, 색은 따로 고른다 (2026-12-22). Original 은 올린 로고 그대로
const KV_LOGO_COLORS = { white: '#FFFFFF', red: '#EA1917' };
const KV_LOGOS = KV_LOGO_GROUPS.flatMap(g => g.list);
const KV_LOGO_SIZES = [60, 140]; // Size 칸 범위 (%)
const KV_LOGO_NUDGE = 0.5; // 상하좌우 버튼 한 번에 옮기는 양 (KV 한 변의 %)
// 숫자 칸(Size · Left·Right · Up·Down) — 가운데가 기본값. 칸을 누르거나 끌면 그 자리 값, 화살표 키 한 칸, 두 번 누르면 기본값
const KV_SCRUB = {
  size: { min: 60, max: 140, step: 5, def: 100, fmt: v => `${v}%` },
  x: { min: -10, max: 10, step: 0.25, def: 0, fmt: v => (v > 0 ? `+${v}` : `${v}`) },
  y: { min: -10, max: 10, step: 0.25, def: 0, fmt: v => (v > 0 ? `+${v}` : `${v}`) },
};
const KV_LOGO_MOVE = 10; // 위치 옮기기 범위 — KV 한 변의 ±10% (닷컴 배너에서 KV 한 변은 높이의 4.6배라 1% ≈ 33px)
function kvLogoSt() {
  const st = (state.copy.kvLogo ||= { on: true, id: KV_LOGOS[0].id, color: 'white', size: 100, upload: null });
  // 예전 저장본 — 색이 이름에 붙어 있던 id (md-wide-white 등)
  const m = /^(md-wide|md-stack)-(white|red)$/.exec(st.id);
  if (m) Object.assign(st, { id: m[1], color: m[2] });
  st.color ||= 'white';
  return st;
}
// upload: 직접 올린 로고 { name, src(data URL) } — 고르면 id 'upload'
const kvLogoOf = st => (st.id === 'upload' && st.upload ? { id: 'upload', label: st.upload.name, src: st.upload.src, native: 'original' } : KV_LOGOS.find(l => l.id === st.id) || KV_LOGOS[0]);
const kvColorOf = (st, l = kvLogoOf(st)) => (st.color === 'original' && l.native !== 'original' ? 'white' : st.color);
/** 그릴 파일과, 칠할 색(필요할 때만) */
function kvLogoPlan(st, l = kvLogoOf(st)) {
  const color = kvColorOf(st, l);
  if (typeof l.src !== 'string') return { src: l.src[color] || l.src.white, tint: null };
  return { src: l.src, tint: color === 'original' || color === l.native ? null : KV_LOGO_COLORS[color] };
}
/** 로고 한 색으로 칠하기 — 모양(투명도)은 그대로, 색만 바꾼다. 원본 크기 캔버스로 만들어 둔다 */
const kvTints = new Map();
function kvTint(img, color) {
  const key = `${img.src}|${color}`;
  let c = kvTints.get(key);
  if (c) return c;
  if (kvTints.size > 12) kvTints.clear();
  c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, c.width, c.height);
  kvTints.set(key, c);
  return c;
}
/**
 * 로고는 KV 그림에 미리 합치지 않고, 사이즈 캔버스마다 그 크기 그대로 그린다 (2026-12-22) —
 * 2000px 그림에 합쳐 두면 큰 사이즈에서 확대돼 흐려졌다. SVG 로고는 그릴 때 벡터 그대로 선명하다.
 * 그림 바로 위, 페이드·카피 아래에 그린다 (drawSlot opts.afterArt)
 */
/** 로고 자리가 그 사이즈의 카피 · CTA 자리(Figma)와 겹치나 — 겹치면 그 사이즈엔 로고를 그리지 않는다 (2026-12-22 요청: 옵션 없이 자동) */
function kvLogoHitsCopy(sl, [x, y, w, h]) {
  const boxes = [...(sl.rows || []).map(r => [r.x, r.y, r.w, r.h]), ...(sl.cta ? [sl.cta.b] : [])];
  return boxes.some(([bx, by, bw, bh]) => x < bx + bw && bx < x + w && y < by + bh && by < y + h);
}
function drawKvLogo(ctx, kv, logo, [ax, ay, as], sl = null) {
  const st = kvLogoSt();
  const k = as / 4000;
  const [bx, by, bw, bh] = kv.logo.map(v => v * k);
  const ar = (logo.naturalWidth || logo.width) / (logo.naturalHeight || logo.height);
  let w = Math.min(bw, Math.sqrt(bw * bh * ar)); // 원래 로고와 넓이가 같게, 폭은 원래 로고를 넘지 않게
  let h = w / ar;
  w *= st.size / 100;
  h *= st.size / 100;
  ctx.imageSmoothingQuality = 'high';
  // 위치 옮기기 — KV 정사각 한 변의 % (오른쪽·아래가 +). KV 기준이라 모든 사이즈에서 같은 자리로 옮겨진다
  const dx = ((st.x || 0) / 100) * as, dy = ((st.y || 0) / 100) * as;
  const rect = [ax + bx + bw / 2 - w / 2 + dx, ay + by + bh / 2 - h / 2 + dy, w, h];
  if (sl && kvLogoHitsCopy(sl, rect)) return;
  ctx.drawImage(logo, ...rect);
}
const kvLogoOn = kv => kv.logo && kvLogoSt().on;
/** 사이즈에 그릴 KV 그림 (로고 없는 것). 아직 안 불러졌으면 null (불러지면 다시 그린다) */
const kvArt = kv => kvImage(kv.thumb);
/** 지금 얹을 로고 이미지 — 끄면 false, 아직 안 불러졌으면 null */
function kvLogoImage(kv) {
  if (!kvLogoOn(kv)) return false;
  const { src, tint } = kvLogoPlan(kvLogoSt());
  const img = kvImage(src);
  return img && tint ? kvTint(img, tint) : img;
}
async function kvArtReady(kv) { return kvLoad(kv.thumb).ready; }
async function kvLogoReady(kv) {
  if (!kvLogoOn(kv)) return false;
  const { src, tint } = kvLogoPlan(kvLogoSt());
  const img = await kvLoad(src).ready;
  return img && tint ? kvTint(img, tint) : img;
}
// 썸네일도 지금 고른 색으로 — 칠해야 하는 로고는 CSS 필터로 흉내 (흰색: 밝기 0 → 반전, 빨강: 로고 원래 색)
const kvLogoBtn = (l, on) => {
  const { src, tint } = kvLogoPlan(kvLogoSt(), l);
  const tone = tint ? (tint === KV_LOGO_COLORS.white ? ' tint-white' : ' tint-red') : '';
  return `
  <button type="button" class="kvl-item${on ? ' on' : ''}" data-kvlogo="${l.id}" title="${esc(l.label)}" aria-label="${esc(l.label)}">
    <span class="kvl-thumb${tone}"><img src="${src}" alt="" draggable="false" /></span>
  </button>`;
};
function kvScrubFill(k, v) {
  const { min, max, def } = KV_SCRUB[k];
  const p = ((v - min) / (max - min)) * 100, d = ((def - min) / (max - min)) * 100;
  return `left:${Math.min(p, d)}%;width:${Math.abs(p - d)}%`;
}
function kvScrubHtml(k, label, v) {
  const { min, max, def, fmt } = KV_SCRUB[k];
  return `
          <div class="kvl-scrub" role="slider" tabindex="0" data-kvlogo-scrub="${k}" aria-label="KV logo ${label}" aria-valuemin="${min}" aria-valuemax="${max}" aria-valuenow="${v}" title="Drag or use arrow keys · double-click to reset">
            <span class="kvl-scrub-fill" style="${kvScrubFill(k, v)}"></span>
            <span class="kvl-scrub-mid" style="left:${((def - min) / (max - min)) * 100}%"></span>
            <span class="kvl-scrub-label">${label}</span><span class="kvl-scrub-val">${fmt(v)}</span>
          </div>`;
}
/** 숫자 칸 값 바꾸기 — 다시 그리지 않고 칸만 고친 뒤 사이즈를 다시 그린다 */
function kvScrubSet(k, v) {
  const { min, max, step, fmt } = KV_SCRUB[k];
  v = Math.min(max, Math.max(min, Math.round(v / step) * step));
  v = Math.round(v * 100) / 100;
  const st = kvLogoSt();
  if (st[k] === v) return;
  st[k] = v;
  const el = editBody.querySelector(`[data-kvlogo-scrub="${k}"]`);
  if (el) {
    el.setAttribute('aria-valuenow', v);
    el.querySelector('.kvl-scrub-fill').style.cssText = kvScrubFill(k, v);
    el.querySelector('.kvl-scrub-val').textContent = fmt(v);
  }
  const reset = editBody.querySelector('[data-kvlogo-reset]');
  if (reset) reset.disabled = st.size === 100 && !st.x && !st.y;
  renderSlots();
}
/** Design 맨 위 KV Logo 칸 — 켜고 끄기 · 로고 고르기(기본 · 태국 · 헝가리 · 업로드) · 크기 */
function kvLogoPanelHtml(kv) {
  if (!kv?.logo) return '';
  const st = kvLogoSt();
  // 보이는 탭 — 따로 안 골랐으면 지금 로고가 든 묶음
  const tab = st.tab || (st.id === 'upload' ? 'Upload' : KV_LOGO_GROUPS.find(g => g.list.some(l => l.id === kvLogoOf(st).id))?.title) || 'Default';
  return `
    <div class="cc-section kvl">
      <label class="cc-label-row cc-switch-row"><span class="cc-label">KV Logo</span><span class="cc-row-end"><input type="checkbox" role="switch" class="cc-check" data-kvlogo-on${st.on ? ' checked' : ''} aria-label="Show KV logo" /></span></label>
      ${st.on ? `
      <div class="cc-seg kvl-tabs">
        ${[...KV_LOGO_GROUPS.map(g => g.title), 'Upload'].map(t => `<button type="button" class="cc-seg-btn${tab === t ? ' on' : ''}" data-kvlogo-tab="${t}">${t}</button>`).join('')}
      </div>
      <div class="kvl-grid">
        ${tab === 'Upload'
          ? `${st.upload ? kvLogoBtn({ id: 'upload', label: st.upload.name, src: st.upload.src }, st.id === 'upload') : ''}
        <label class="kvl-upload" title="${st.upload ? 'Replace logo' : 'Upload logo'} — PNG or SVG with a transparent background">
          <input type="file" accept="image/png,image/svg+xml,image/webp" data-kvlogo-upload hidden />
          <span class="kvl-thumb kvl-plus">+</span>
        </label>`
          : KV_LOGO_GROUPS.find(g => g.title === tab).list.map(l => kvLogoBtn(l, kvLogoOf(st).id === l.id)).join('')}
      </div>
      <p class="cc-hint kvl-note">${tab === 'Upload' ? 'PNG or SVG with a transparent background.' : esc(kvLogoOf(st).label)}</p>
      <div class="cc-inline kvl-color">
        <span class="cc-small">Color</span>
        <div class="cc-seg">
          ${[['white', 'White'], ['red', 'Red'], ...(kvLogoOf(st).native === 'original' ? [['original', 'Original']] : [])].map(([c, t]) => `<button type="button" class="cc-seg-btn${kvColorOf(st) === c ? ' on' : ''}" data-kvlogo-color="${c}"><span class="cc-dot" style="background:${KV_LOGO_COLORS[c] || 'conic-gradient(#ea1917,#f5c400,#2f7bea,#ea1917)'}"></span>${t}</button>`).join('')}
        </div>
      </div>
      <div class="kvl-params">
        <div class="kvl-fields">
          ${kvScrubHtml('size', 'Size', st.size)}
          ${kvScrubHtml('x', 'Left · Right', st.x || 0)}
          ${kvScrubHtml('y', 'Up · Down', st.y || 0)}
        </div>
        <div class="kvl-pad" role="group" aria-label="Move KV logo">
          ${[['up', 0, -1, 'M4 10l4-4 4 4'], ['center', 0, 0, ''], ['down', 0, 1, 'M4 6l4 4 4-4']].map(([k, dx, dy, d]) => `
          <button type="button" class="kvl-pad-${k}" data-kvlogo-nudge="${dx},${dy}" title="${k === 'center' ? 'Back to center' : `Move ${k}`}" aria-label="${k === 'center' ? 'Back to center' : `Move ${k}`}">${d
            ? `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="${d}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`
            : '<span class="kvl-pad-dot"></span>'}</button>`).join('')}
        </div>
      </div>
      <button type="button" class="cc-reset kvl-reset" data-kvlogo-reset${st.size === 100 && !st.x && !st.y ? ' disabled' : ''}><svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2.5 8a5.5 5.5 0 1 0 1.6-3.9M2.5 2.5v3.2h3.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>Reset size & position</button>` : ''}
    </div>`;
}
/** KV 한 장을 매체 사이즈 하나에 그린다 — 바탕은 KV 가장자리 색, KV 정사각은 Figma 자리(없으면 사이즈 기본 자리) */
function drawKvSlot(ctx, sl, kv, img, opts = {}, logo = kvLogoImage(kv)) {
  const afterArt = logo ? (c, art) => drawKvLogo(c, kv, logo, art, sl) : null;
  // 로고를 켰는데 아직 안 불러졌으면 그림도 그리지 않는다 (로고 없는 KV 가 잠깐 보이지 않게) — 불러지면 다시 그린다
  drawSlot(ctx, { ...sl, bg: kv.banner.ground, fades: [], art: kvFitArt(kv, KV_ART[sl.key] || sl.art) }, logo === null ? null : img, state.copy, 'light', { ...opts, afterArt, mirror: true });
}
const kvBannerHtml = now => `<canvas id="kvBanner" class="tb-kv-banner" width="1920" height="720" aria-label="${esc(now.name)} — LG.com banner 1920×720"></canvas>`;
function renderKvBanner() {
  const c = $('#kvBanner');
  const asset = findAsset(state.selectedId)?.asset;
  const kv = asset?.library && kvOf(libraryNow(asset.id));
  if (!c || !kv) return;
  c.parentElement.style.aspectRatio = '1920 / 720';
  const slot = slotsForChannel('lg-com', 'main').find(s => s.key === KV_BANNER);
  if (!slot) return;
  const ctx = c.getContext('2d');
  ctx.setTransform(c.width / slot.w, 0, 0, c.height / slot.h, 0, 0);
  drawKvSlot(ctx, slot, kv, kvArt(kv));
}

const ASSET_GROUPS = [
  // 2026-12-01 시안 교체 중 — 에디션 탭 대신 에디션마다 한 줄 (Main Theme · Product Type).
  // draft: 시안 한 장 { src, w, h } — 미리보기만 보인다. null 이면 빈 칸 (Artwork coming soon).
  // 매체 사이즈 그리기는 시안이 확정되면 붙인다 (Pattern 배치 로직은 lib/patternLayout.js 에 남겨 둠)
  // 2026-12-14 New Year·Lunar 타일 4개(ny-main, ny-product, lny-main, lny-product) 제거 — Memberdays 에셋이 오면 여기 채운다
  // videos: 영상 타입 (lib/videoMode.js) — 고르면 가운데가 영상 미리보기, 오른쪽이 문구 편집으로 바뀐다
  // 2026-12-17 이미지 빌더 탭 기본 묶음 4개 (블프 빌더처럼 묶음 이름이 왼쪽 위, 그 아래 가로형 칸).
  // 썸네일은 draft 에 { src: '<public/assets/memberdays 안 파일>', w, h } 를 넣으면 보인다 (null = 빈 가로 칸).
  // plain: New Year 때의 Frame·Background·Text 고르기를 띄우지 않고 칸 아래 이름도 쓰지 않는다 (이름은 묶음 제목).
  // library: 누르면 가운데 라이브러리 창(lib/assetLibrary.js)에서 에셋을 고른다 — [{ id, name, meta?, thumb? }] (비면 빈 칸 10개). ratio: 칸 비율. wide: 칸이 패널 폭 끝까지
  { key: 'kv-content', label: 'KV CONTENT', edition: 'new-year', section: true, assets: [
    visualTile('pre-kv', 'Pre KV', 'bag', { draft: kvThumb('pre-kv-01'), library: PRE_KV_LIBRARY }),
    visualTile('main-kv', 'Main KV', 'bag', { draft: kvThumb('main-kv-02'), library: MAIN_KV_LIBRARY }),
  ] },
  { key: 'model-product', label: 'MODEL & PRODUCT', edition: 'new-year', section: true, assets: [
    visualTile('single-model', 'Single Model', 'person'),
    visualTile('group-model', 'Group Model', 'people'),
    visualTile('product-model', 'Product + Model', 'people_tv'),
  ] },
  { key: 'benefit-graphics', label: 'BENEFIT GRAPHICS', edition: 'new-year', section: true,
    assets: DEAL_TYPES.map((d, i) => visualTile(`deal-${String(i + 1).padStart(2, '0')}`, d.name, d.icon)) },
  { key: 'new-year', label: 'Dynamic Assets', edition: 'new-year', assets: [], videos: VIDEO_TYPES },
];
/**
 * 창 교체 — 에디션마다 고를 수 있는 창 모양 (Main Theme · Product Type 이 같이 쓴다).
 * 그 에디션 칸을 고르면 Edit panel 에 Frame 선택칸이 뜬다. 고른 값은 state.window[에디션]. 첫 번째가 기본값.
 * ※ 지금 시안은 합쳐진 한 장이라 미리보기는 그대로 — 레이어가 나뉜 확정 컷이 오면 고른 창으로 바꿔 그린다
 */
const WINDOWS = {
  'new-year': [
    { id: 'circle', label: 'Circle', src: 'window/ny-window-circle.jpg' },
    { id: 'arch', label: 'Arch', src: 'window/ny-window-arch.jpg' },
  ],
  lunar: [
    { id: 'quatrefoil', label: 'Quatrefoil', src: 'window/lny-window-quatrefoil.jpg' },
    { id: 'scallop', label: 'Scallop', src: 'window/lny-window-scallop.jpg' },
  ],
};
const windowOf = ed => state.window[ed] ?? WINDOWS[ed]?.[0]?.id ?? null;

/**
 * 시안 Edit panel 의 Frame 아래 두 칸 — 틀만 먼저 (에셋이 오면 src 를 채운다).
 * Background: 빈 상자 두 개. Text: 2027 / 에디션 이름 중 하나. 고른 값은 state.pick[에디션][kind], 첫 번째가 기본값
 */
const DRAFT_PICKS = ed => [
  { kind: 'background', label: 'Background', options: [
    { id: 'bg1', label: 'Background 1' },
    { id: 'bg2', label: 'Background 2' },
  ] },
  { kind: 'text', label: 'Text', options: [
    { id: '2027', label: '2027', text: '2027' },
    { id: 'title', label: editionOf(ed).label, text: editionOf(ed).label },
  ] },
];
const pickOf = (ed, kind) => state.pick[ed]?.[kind] ?? DRAFT_PICKS(ed).find(g => g.kind === kind)?.options[0]?.id ?? null;

/** 시안 칸 비율 — 팔레트 칸과 빈 칸은 이 비율로 맞추고, 미리보기·Edit panel 은 시안 제 비율로 */
const DRAFT_RATIO = '1644 / 594';
const draftRatio = a => (a.draft ? `${a.draft.w} / ${a.draft.h}` : DRAFT_RATIO);

/** manifest.json — 구워 둔 에셋 id → 원본 크기. 없으면 그 박스는 빈 박스. */
let manifest = new Map();
let exporting = false; // 사이즈 묶음을 만드는 중 — 다운로드 버튼에 n / 전체 를 보인다
/** 바 옆 값 칸 — 바 바로 다음이 + 버튼일 수 있어서 줄 안의 output 을 찾는다 */
const outOf = input => input.closest('.fx-slider').querySelector('output');

/**
 * 톤 — 팔레트에서 에셋마다 Light 칸과 Dark 칸이 나란히 놓인다 (캡션 = 톤 아이콘 + 이름).
 * Dark 에셋 id 는 끝에 -dark (build-assets.sh 와 맞춘다). 아직 없으면 빈 칸으로 자리만 잡아 둔다.
 */
const TONES = [
  { key: 'light', label: 'Light', icon: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>' },
  { key: 'dark', label: 'Dark', icon: '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M20.5 14.6A8.5 8.5 0 0 1 9.4 3.5a8.5 8.5 0 1 0 11.1 11.1z"/></svg>' },
];
const toneOf = key => TONES.find(t => t.key === key);

/** 팔레트 줄 — 에셋마다 Light·Dark 두 칸으로 펴고, 지금 에디션의 id, 그림 유무, 원본 크기를 입힌다. */
const groupsFor = () => ASSET_GROUPS.map(g => ({
  ...g,
  assets: g.assets.flatMap(a => a.draft !== undefined ? [{ ...a, def: a.id, base: a.id, tone: 'light', edition: g.edition, art: !!a.draft,
    ...(a.textEdit && a.draft ? { banner: { src: a.draft.src, w: a.draft.w, h: a.draft.h }, size: [a.draft.w, a.draft.h] } : {}) }] : a.pattern ? [{ ...a, def: a.id, base: a.id, tone: 'light', edition: edition().key, art: true }] : TONES.map(({ key: tone }) => {
    const ed = edition();
    const stem = `${a.id}${ed.suffix}`; // base — 텍스트 설정은 에디션마다 따로 (Light·Dark 는 같이)
    const id = `${stem}${tone === 'dark' ? '-dark' : ''}`;
    const m = manifest.get(id);
    const base = { ...a, def: a.id, base: stem, id, tone, edition: ed.key, art: !!m, size: m ? [m.w, m.h] : null };
    // 배너 컷 — 아직 없으면 빈 박스 (banner 가 없으니 Product Type 처럼 "Artwork coming soon")
    if (a.banner) return { ...base, banner: m ? { src: `image/${id}.jpg`, thumb: `image/${id}-thumb.jpg`, w: m.w, h: m.h } : undefined };
    return base;
  })),
}));
/** 미리보기·Edit panel 아래 한 줄 — 에디션 · 비주얼 타입 · 톤 */
const metaOf = (group, asset) => asset.plain ? 'Visual type' : asset.custom ? esc(group.label) : asset.draft !== undefined
  ? `${esc(editionOf(asset.edition).label)} · ${esc(asset.label)}`
  : `${esc(editionOf(asset.edition).label)} · ${esc(group.label)} · ${toneOf(asset.tone).label}`;

const ASSET_DIR = 'assets/memberdays'; // 2026-12-14 New Year 에셋 폴더 삭제 — 이미지 에셋(manifest 등)은 아직 없다
/** 줌 컷의 팔레트 타일 비율 — 미리보기 창(view) 가운데를 같은 높이로 자른다 */
const TILE_RATIO = 1200 / 718;
/** view 창의 가로:세로 (픽셀 기준) — 없으면 바탕 전체 */
const viewRatio = a => {
  const [w, h] = a.banner ? [a.banner.w, a.banner.h] : a.size || [1, 1];
  return a.view ? (a.view.w * w) / (a.view.h * h) : w / h;
};
const thumbUrl = a => (a.draft ? `${ASSET_DIR}/${a.draft.src}` : a.pattern ? `${ASSET_DIR}/${a.pattern.src}` : a.banner ? `${ASSET_DIR}/${a.banner.thumb}` : `${ASSET_DIR}/${a.id}-thumb.jpg`);
const previewUrl = a => `${ASSET_DIR}/${a.id}-preview.jpg`;
const frameUrl = a => `${ASSET_DIR}/${a.id}-frame.jpg`;
const stageUrl = a => `${ASSET_DIR}/${a.id}-stage.jpg`;
/** 합성 예시 토글 — 베이스에 제품·오브젝트를 어떻게 얹는지 보여 주는 완성 컷 */
const EXAMPLE_LABEL = { product: 'Product', object: 'Object' };
/**
 * Object 예시 — 그림을 띄우지 않고 예시 컷(object-light.png)과 같은 자리에 오브젝트 슬롯을 깐다. 그대로 옮기고·키우고·지울 수 있다.
 * 자리는 예시 컷에 오브젝트 PNG 를 맞대어 잰 뒤, 빌더에서 손본 화면(2026-10-28)에 다시 맞대어 고쳤다 (3000² 바탕, 제품 자리 stage {cx .5, bottom .538, h .08} 기준 — productRect 와 같은 셈)
 *   scale: 높이 / stage.h, dx·dy: 발끝 가운데가 stage 자리에서 얼마나 떨어졌나
 *   fx: Shadow 기본값과 다른 것만 (DEFAULT_FX 위에 덮는다)
 *   erase: 미리 지워 둘 그림자 자리 — [x, y, w, h] 오브젝트 상자 대비 비율 (0,0 = 왼쪽 위, 1 = 상자 폭·높이), 가장자리는 부드럽게
 */
/**
 * ※ 아래 두 예시 자리는 Christmas KV 에 맞춰 잰 값 — New Year 컷이 확정되면 다시 재고 ASSET_GROUPS 의 examples 를 켠다.
 * Product 예시 — source/{tv,wm,ac,ref}.png (build-assets.sh 가 assets/new-year/product/ 로). 자리는 제품 있는 컷(product-light.png)에
 * 제품 PNG 를 맞대어 쟀다. 셈·fx·erase 는 OBJECT_EXAMPLE 과 같다. 놓는 순서 = 그리는 순서 (뒤에 놓은 게 위)
 */
const PRODUCT_EXAMPLE = [
  { id: 'ref', label: 'Refrigerator', src: 'product/ref.png', place: { scale: 0.9708, dx: -0.08, dy: -0.0023 },
    fx: { surface: 'both', direction: 'right', contact: { strength: 78 }, wall: { strength: 98, depth: 13, offsetY: -6 } },
    // 벽 그림자가 냉장고 뒤 빈 벽으로 삐져나온 부분 — 윗면 위, 왼쪽 옆, 오른쪽 초록 상자와의 틈 (빨간 상자 윗면 높이까지)
    // 가장자리 흐림이 그림자 띠로 남지 않게 각 영역을 냉장고 안쪽까지 겹친다
    erase: [[-0.5, -0.5, 2, 0.62], [-0.6, -0.1, 0.72, 1], [0.88, -0.1, 0.32, 0.56]] },
  { id: 'ac', label: 'Air conditioner', src: 'product/ac.png', place: { scale: 0.2333, dx: -0.0257, dy: -0.0827 },
    fx: { surface: 'wall', direction: 'right', wall: { strength: 100, depth: 22, offsetY: -24 } },
    // 벽 그림자가 에어컨 위·아래로 보이는 부분 (에어컨이 납작해서 상자 높이 대비 크게). 가장자리 흐림이 비치지 않게 제품 안쪽까지 겹친다
    // 아래는 왼쪽부터 폭의 85% 까지만 — 오른쪽 아래 빨간 벽에 지는 그림자는 남긴다
    erase: [[-0.3, -1.6, 1.6, 1.75], [-0.3, 0.85, 1.15, 1.2]] },
  { id: 'wm', label: 'Washing machine', src: 'product/wm.png', place: { scale: 0.5625, dx: 0.0605, dy: -0.0447 },
    fx: { surface: 'both', direction: 'left', wall: { strength: 24, depth: 30, offsetY: -15 } },
    // 위로 올린 벽 그림자가 세탁기 윗면 위로 보이는 부분
    erase: [[-0.5, -0.6, 2, 0.62]] },
  { id: 'tv', label: 'TV', src: 'product/tv.png', place: { scale: 0.4542, dx: 0.0108, dy: -0.0023 },
    fx: { surface: 'both', direction: 'right', wall: { strength: 96, depth: 22, offsetY: -2 } } },
];

const OBJECT_EXAMPLE = []; // New Year 오브젝트가 확정되면 { id, place, fx, erase } 로 채운다

/** 캔버스 미리보기 창 — 980:464 박스에 원본 높이의 1/3.3 (build-assets.sh 의 preview 와 같은 값). */
const PREVIEW_ZOOM = 3.3;
const PREVIEW_RATIO = 980 / 464;
const MAX_PRODUCTS = 6;
const MAX_OBJECTS = 6;
/** 제품마다 손잡이·탭 색 — 여러 개를 놓아도 어느 게 몇 번인지 보이게 (studio 와 같은 순서) */
const COLORS = ['#FD312E', '#2F6FE4', '#1F9D6B', '#8A5CF6', '#F08C00', '#0E9AAE'];
const colorOf = i => COLORS[i % COLORS.length];

/** 슬롯 종류별 번호 — 탭·목록·문구는 Product 1, 2… / Object 1, 2… 로 따로 센다 */
const KIND_LABEL = { product: 'Product', object: 'Object' };
const slotsOf = kind => state.slots.map((s, i) => (s.kind === kind ? i : -1)).filter(i => i >= 0);
const kindNo = i => slotsOf(state.slots[i].kind).indexOf(i) + 1;
const slotLabel = i => `${KIND_LABEL[state.slots[i].kind]} ${kindNo(i)}`;

/** 매체 — 두 줄로 놓는다: 윗줄 ALL·LG.com·주요 매체, 아랫줄 제휴 매체 (ALL = 전부). 사이즈 정의는 아직 없다 */
const CHANNEL_ROWS = [
  ['ALL', 'LG.com', 'ThinQ', 'Criteo', 'DV360', 'Pmax', 'META', 'Google SEM', 'Twitch', 'Quantcast', 'ECRM'],
  ['Rakuten', 'Venngo', 'Perkopolis', 'Awin', 'Data Audience', 'Vase kupony', 'Plna penezenka', 'Tipli', 'Taiwan Affiliate', 'Telus Health'],
].map(row => row.map(label => ({ key: label.toLowerCase().replace(/[^a-z0-9]+/g, '-'), label })));

// 헤더 Working Files 버튼 링크 — 비어 있으면 흐린 채로 눌리지 않는다
const WORKING_FILES_URL = ''; // New Year 작업 파일 링크가 나오면 넣는다

/** 상단 진행 표시 — 보기만 한다 (눌리지 않음). 3 은 매체 고르기와 카피 편집을 같이 한다 */
// 4 번째 Final 은 OK 를 눌러 끝냈을 때 — 그 전까지는 매체를 고르는 3 단계에서도 Copy · Design 을 계속 고칠 수 있다 (2026-12-18)
const STEPS = ['Select Visual Type', 'Edit Image & Copy', 'Select Channel', 'Final']; // 3 단계는 매체 고르기 — 'Select Channel' (2026-12-22 요청, 전에는 2 단계와 같은 이름)

/**
 * 오브젝트 — 고르면 오브젝트 슬롯(kind: 'object')이 하나 생겨서 제품과 똑같이 옮기고·키우고·그림자를 준다.
 * 제품 링크·업로드는 제품 슬롯 전용이다.
 * 오브젝트 PNG — source/object/*.png 를 build-assets.sh 가 긴 변 800 으로 줄여 assets/new-year/object/ 에 둔다.
 *   scale    : 처음 놓을 크기 — 제품 자리 높이(stage.h) 대비
 *   editions : 보이는 에디션. 'lunar' 만 있으면 Lunar New Year 에서만 더해지는 오브젝트
 *   bright   : (선택) 불러올 때 밝기 배율
 * ※ 디자인 중 — id·이름은 임시. 확정되면 파일 이름에 맞춰 바꾼다 (지금 그림은 make-placeholders.py 의 임시 컷)
 */
const OBJECTS = [
  // New Year · Lunar 공통
  { id: 'ny-01', label: 'New Year 1', src: 'object/ny-01.png', scale: 0.6, editions: ['new-year', 'lunar'] },
  { id: 'ny-02', label: 'New Year 2', src: 'object/ny-02.png', scale: 0.6, editions: ['new-year', 'lunar'] },
  { id: 'ny-03', label: 'New Year 3', src: 'object/ny-03.png', scale: 0.5, editions: ['new-year', 'lunar'] },
  { id: 'ny-04', label: 'New Year 4', src: 'object/ny-04.png', scale: 0.5, editions: ['new-year', 'lunar'] },
  // Lunar New Year 에서만 추가
  { id: 'lny-01', label: 'Lunar 1', src: 'object/lny-01.png', scale: 0.6, editions: ['lunar'] },
  { id: 'lny-02', label: 'Lunar 2', src: 'object/lny-02.png', scale: 0.6, editions: ['lunar'] },
  { id: 'lny-03', label: 'Lunar 3', src: 'object/lny-03.png', scale: 0.5, editions: ['lunar'] },
];
/** 지금 에디션에서 고를 수 있는 오브젝트 */
const objectsFor = () => OBJECTS.filter(o => o.editions.includes(state.edition));

/**
 * UPLOAD IMAGE — 사용자가 올린 완성 정사각 한 장 (크리스마스 빌더와 같다).
 * Main Theme 배너처럼 #bannerComp 에 그려 'main' 보드 자리로 사이즈를 만든다. 합성(제품·오브젝트)은 없다.
 * 톤은 light, 글자는 빈 값이라 텍스트 층은 그리지 않는다. 에디션 줄(groupsFor) 밖 — 팔레트 맨 아래 따로
 */
const UPLOAD_ID = 'upload';
const SHOW_UPLOAD = false; // 왼쪽 바 UPLOAD IMAGE 란 — 당분간 숨김 (2026-12-17). 다시 쓰려면 true
const UPLOAD_GROUP = { key: 'upload', label: 'Upload Image' };
let uploadAsset = null; // 올리기 전엔 null — { id, base, label, tone, custom, art, banner: { src: dataURL, w, h }, size, text, ground, view }
const bannerSrc = a => (a.custom ? a.banner.src : `${ASSET_DIR}/${a.banner.src}`);

/**
 * 라이브러리 칸에서 고른 에셋들 — state.libraryPick[칸 id] (고른 순서), 지금 보는 것 state.libraryIdx[칸 id].
 * 위 미리보기에서 화살표로 넘겨 보는 에셋 = 아래 채널 사이즈에 쓰는 에셋 (libraryNow). 넘기면 채널 사이즈도 다시 그린다
 */
const LIB_MAX = 10; // 한 칸에 고를 수 있는 에셋 — 최대 10개
/**
 * 에셋은 칸(Single Model · Group Model …)이 아니라 **카테고리**(KV Content · Model & Product · Benefit Graphics) 단위로 모은다.
 * 같은 카테고리의 다른 칸에서 고른 에셋도 한 목록에 쌓이고, 카테고리마다 최대 LIB_MAX 개 (2026-12-17)
 */
const libKey = id => findAsset(id)?.group.key ?? id;
const libPicks = id => state.libraryPick?.[libKey(id)] || [];
const setPicks = (id, picks) => { state.libraryPick = { ...state.libraryPick, [libKey(id)]: picks }; };
const setIdx = (id, i) => { state.libraryIdx = { ...state.libraryIdx, [libKey(id)]: i }; };
/** 파이널 — OK 를 누르거나 Final 칸으로 끌어다 놓은 에셋 id (칸별). 파이널인 에셋을 보고 있으면 Copy · Design 이 잠긴다 */
const libFinal = id => state.libraryFinal?.[libKey(id)] || [];
const setLibFinal = (id, ids) => { state.libraryFinal = { ...state.libraryFinal, [libKey(id)]: ids }; };
const pruneFinal = id => setLibFinal(id, libFinal(id).filter(x => libPicks(id).some(p => p.id === x)));
/**
 * 미리보기에 보이는 에셋이 바뀌면 단계도 그 에셋에 맞춘다 (2026-12-17)
 *  - 아직 고치는 중인 에셋 → Select Channel 단계 앞으로 (매체는 비우고, 버튼 "Select Channel" 부터 다시)
 *  - Final 에셋 → OK 를 눌렀을 때 고른 매체와 함께 매체 단계로
 */
// OK 를 누르기 전에도 에셋마다 고른 매체·단계를 기억한다 — 다른 에셋을 눌렀다가 돌아오면 그 상태 그대로 (2026-12-18)
const viewDraft = {};
let lastViewed = null; // { k: '묶음:에셋id', libKey, id } — 직전에 보던 에셋
function syncViewedAsset(cellId) {
  const now = libraryNow(cellId);
  if (!now) return;
  const k = `${libKey(cellId)}:${now.id}`;
  // 떠나는 에셋이 아직 Final 이 아니면 그 에셋의 매체·단계를 적어 둔다 (Final 은 libraryChannel 에 따로 남는다)
  if (lastViewed && lastViewed.k !== k && !(state.libraryFinal?.[lastViewed.libKey] || []).includes(lastViewed.id)) {
    viewDraft[lastViewed.k] = { channels: [...state.channels], step: state.step };
  }
  if (libFinal(cellId).includes(now.id)) {
    state.channels = state.libraryChannel?.[libKey(cellId)]?.[now.id] ?? state.channels;
    state.step = 2;
    delete viewDraft[k];
  } else {
    // 처음 보는 에셋은 바로 3 단계(Select Channel) — 매체 목록이 바로 보이고 LG.com 이 골라져 있다 (2026-12-22 요청: Edit Image & Copy 안내 화면 없이)
    const d = viewDraft[k];
    state.channels = d ? [...d.channels] : [DEFAULT_CHANNEL];
    state.step = d ? d.step : 2;
  }
  lastViewed = { k, libKey: libKey(cellId), id: now.id };
  $('#canvas')?.querySelectorAll('[data-channel]').forEach(b => b.classList.toggle('on', state.channels.includes(b.dataset.channel)));
}
/** Final 로 보낼 때 그 에셋의 매체를 기억해 둔다 */
const rememberChannel = (cellId, pickId) => { const k = libKey(cellId); state.libraryChannel = { ...state.libraryChannel, [k]: { ...state.libraryChannel?.[k], [pickId]: [...state.channels] } }; };
/** 지금 미리보기에 보이는 에셋이 파이널인가 (라이브러리 칸이 아니면 false) */
function nowIsFinal() {
  const a = findAsset(state.selectedId)?.asset;
  const now = a?.library ? libraryNow(a.id) : null;
  return !!now && libFinal(a.id).includes(now.id);
}
const libIndex = id => Math.min(state.libraryIdx?.[libKey(id)] || 0, Math.max(0, libPicks(id).length - 1));
const libraryNow = id => libPicks(id)[libIndex(id)] || null;
const LIB_ARROW = d => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d < 0 ? 'M15 18l-6-6 6-6' : 'M9 18l6-6-6-6'}"/></svg>`;
/** 미리보기 안 — 지금 에셋(썸네일 또는 빈 칸) + 좌우 화살표 + 몇 번째 */
/**
 * 화살표·몇 번째는 지금 보는 에셋이 속한 목록 안에서만 돈다 — Selected assets 를 보고 있으면 Selected 끼리, Final 이면 Final 끼리 (2026-12-17).
 * 돌려주는 값: 그 목록의 에셋 인덱스(전체 picks 기준) 배열과 지금 것의 자리
 */
function libraryRing(id) {
  const picks = libPicks(id), fin = libFinal(id), now = libraryNow(id);
  const isFin = p => fin.includes(p.id), wantFin = !!now && isFin(now);
  const ring = picks.map((p, i) => i).filter(i => isFin(picks[i]) === wantFin);
  return { ring, pos: Math.max(0, ring.indexOf(libIndex(id))) };
}
function libraryArtHtml(asset) {
  const now = libraryNow(asset.id), { ring, pos } = libraryRing(asset.id), n = ring.length;
  const art = kvOf(now) ? kvBannerHtml(now)
    : now?.thumb ? `<img src="${esc(now.thumb)}" alt="${esc(now.name)}" draggable="false" />`
    : `${IMAGE_ICON}<span>${now ? 'Artwork coming soon' : 'Click the box on the left to pick assets'}</span>${now ? `<span class="tb-lib-name">${esc(now.name)}</span>` : ''}`;
  return `${art}
    ${n > 1 ? `
      <button type="button" class="tb-lib-nav prev" data-lib-nav="-1" aria-label="Previous asset">${LIB_ARROW(-1)}</button>
      <button type="button" class="tb-lib-nav next" data-lib-nav="1" aria-label="Next asset">${LIB_ARROW(1)}</button>
      <span class="tb-lib-count">${pos + 1} / ${n}</span>` : ''}`;
}
/** 고른 에셋 넘기기 (d = ±1, 끝에서 처음으로 돈다) — 미리보기·패널·채널 사이즈를 그 에셋으로 */
function libraryNav(d) {
  const asset = findAsset(state.selectedId)?.asset;
  const { ring, pos } = asset?.library ? libraryRing(asset.id) : { ring: [], pos: 0 };
  const n = ring.length;
  if (n < 2) return;
  setIdx(asset.id, ring[(pos + d + n) % n]);
  const art = $('#libArt');
  if (art) art.innerHTML = libraryArtHtml(asset);
  const nm = $('#libName');
  if (nm) nm.textContent = `${libraryNow(asset.id).cellLabel || asset.label} · ${libraryNow(asset.id).name}`;
  syncViewedAsset(asset.id);
  renderSteps();
  renderEdit();
  renderSlots(); // 사이즈들도 지금 에셋으로
}

/** 라이브러리 창을 열어 그 칸의 에셋을 (다시) 고른다 — 왼쪽 칸 · Edit panel 의 Change 가 같이 쓴다 */
/** 경고 팝업 — "다른 이미지를 수정할까요?" 예(Yes)면 true, 아니오·Esc·바깥 클릭이면 false */
/**
 * 경고 팝업 — 돌려주는 값: 'save' (지금 것을 저장해 두고 넘어간다) · 'reset' (저장 없이 리셋하고 넘어간다) · false (취소·Esc·바깥 클릭)
 * opts.canSave 가 false 면 저장 버튼이 없다 (같은 묶음을 다시 열 때처럼 저장할 자리가 겹칠 때)
 */
function confirmSwitch(opts = {}) {
  const { canSave = true, title = 'Edit a different category?', text = 'Only assets from the same category can be added together. The image you were editing will be reset.', yes = 'Edit another image' } = opts;
  return new Promise(resolve => {
    const root = document.createElement('div');
    root.className = 'al-backdrop';
    root.innerHTML = `
      <div class="tb-warn" role="alertdialog" aria-modal="true" aria-labelledby="warnTitle">
        <p class="tb-warn-icon" aria-hidden="true">!</p>
        <p class="tb-warn-title" id="warnTitle">${esc(title)}</p>
        <p class="tb-warn-text">${esc(text)}${canSave ? ' Save it first to pick it up again later.' : ''}</p>
        <div class="tb-warn-actions${canSave ? ' three' : ''}">
          <button type="button" class="tb-warn-no">Cancel</button>
          <button type="button" class="tb-warn-${canSave ? 'reset' : 'yes'}">${canSave ? 'Reset' : esc(yes)}</button>
          ${canSave ? '<button type="button" class="tb-warn-yes tb-warn-save">Save &amp; continue</button>' : ''}
        </div>
      </div>`;
    const done = v => { document.removeEventListener('keydown', onKey, true); root.remove(); document.body.classList.remove('al-open'); resolve(v); };
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); done(false); } };
    root.addEventListener('click', e => { if (e.target === root) done(false); });
    root.querySelector('.tb-warn-no').addEventListener('click', () => done(false));
    root.querySelector('.tb-warn-reset')?.addEventListener('click', () => done('reset'));
    root.querySelector('.tb-warn-yes').addEventListener('click', () => done(canSave ? 'save' : 'reset'));
    document.addEventListener('keydown', onKey, true);
    document.body.classList.add('al-open');
    document.body.appendChild(root);
    root.querySelector('.tb-warn-yes').focus();
  });
}
/** 지금 고치던 이미지(라이브러리 칸)를 처음 상태로 — 고른 에셋·Copy·Design·매체를 비우고 빈 화면으로 */
/**
 * 고치던 것 저장 (2026-12-18) — 다른 묶음(KV Content · Model & Product · Benefit Graphics)으로 넘어가기 전에 지금 상태를 묶음마다 한 자리씩 보관한다.
 * 에셋 목록·Final·보던 자리·고른 매체·Copy/Design 값·단계까지 담고, 아래 Saved work 칩을 누르면 그 상태에서 다시 이어 고친다. 새로고침해도 남는다(localStorage)
 */
const SAVED_KEY = 'md-saved-work-v1';
let savedWork = {};
let savedOpen = false; // 왼쪽 아래 Saved work 배너를 펼쳐 뒀나 — 저장하면 펼쳐서 보여 준다
try {
  const raw = JSON.parse(localStorage.getItem(SAVED_KEY) || '{}');
  if (raw && typeof raw === 'object') savedWork = raw;
} catch { savedWork = {}; }
const persistSaved = () => { try { localStorage.setItem(SAVED_KEY, JSON.stringify(savedWork)); } catch { /* 저장 공간이 없으면 이번 화면에서만 */ } };
/** 지금 고치던 묶음을 저장 — 라이브러리 칸에서 에셋을 골라 둔 상태일 때만. 같은 묶음에 먼저 저장해 둔 것은 덮어쓴다 */
function saveWork() {
  const hit = findAsset(state.selectedId), a = hit?.asset;
  if (!a?.library || !libPicks(a.id).length) return false;
  const key = libKey(a.id);
  savedWork[key] = JSON.parse(JSON.stringify({
    key, label: a.label, group: hit.group.label, cellId: a.id, picks: libPicks(a.id), idx: libIndex(a.id), final: libFinal(a.id),
    channelMap: state.libraryChannel?.[key] || {}, channels: state.channels, step: state.step, copy: state.copy, savedAt: Date.now(),
  }));
  persistSaved();
  savedOpen = true;
  renderSavedDock();
  return true;
}
/** 저장해 둔 것을 지금 화면으로 — 칩에서는 지운다 (이제 고치는 중이니까) */
function restoreWork(key) {
  const w = savedWork[key];
  if (!w || !findAsset(w.cellId)) { delete savedWork[key]; persistSaved(); renderSavedDock(); return; }
  setPicks(w.cellId, w.picks);
  setIdx(w.cellId, w.idx);
  setLibFinal(w.cellId, w.final);
  state.libraryChannel = { ...state.libraryChannel, [key]: w.channelMap };
  state.copy = w.copy;
  state.channels = [...w.channels];
  delete savedWork[key];
  persistSaved();
  selectAsset(w.cellId);
  state.step = w.step; // selectAsset 은 1 단계로 두니, 저장할 때 단계로
  state.slotTab = 'all';
  renderCanvas(); renderEdit(); renderSteps(); renderPalette(); update();
  renderSavedDock();
}
/** 칩을 눌렀을 때 — 지금 고치던 것이 있으면 먼저 묻는다 (다른 묶음이면 저장하고 열 수도 있다) */
function openSavedWork(key) {
  const w = savedWork[key];
  if (!w) return;
  const editing = findAsset(state.selectedId)?.asset;
  if (!editing?.library || !libPicks(editing.id).length) { restoreWork(key); return; }
  const sameKey = libKey(editing.id) === key;
  void confirmSwitch({
    canSave: !sameKey,
    title: 'Open saved work?',
    text: sameKey ? 'The work you are editing in this category will be replaced.' : 'The work you are editing will be reset.',
    yes: 'Replace',
  }).then(choice => {
    if (!choice) return;
    if (choice === 'save') saveWork();
    resetEditing();
    restoreWork(key);
  });
}
/** 배너는 가운데 캔버스의 왼쪽 아래 모서리에 — 왼쪽 패널 오른쪽 끝에 맞춘다 */
function placeSavedDock() {
  const dock = $('#savedDock'), canvas = $('#canvas');
  if (dock && canvas) dock.style.left = `${Math.round(canvas.getBoundingClientRect().left) + 16}px`;
}
window.addEventListener('resize', placeSavedDock);
/** 저장한 때 — "Dec 18 · 2:41 PM" (올해가 아니면 연도도) */
function savedTime(t) {
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) return '';
  const day = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
  return `${day} · ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
}
function renderSavedDock() {
  let dock = $('#savedDock');
  if (!dock) {
    dock = document.createElement('div');
    dock.id = 'savedDock';
    dock.className = 'tb-saved';
    document.body.appendChild(dock);
    dock.addEventListener('click', e => {
      if (e.target.closest('[data-saved-toggle]')) { savedOpen = !savedOpen; renderSavedDock(); return; }
      const del = e.target.closest('[data-saved-del]');
      if (del) { e.stopPropagation(); delete savedWork[del.dataset.savedDel]; persistSaved(); renderSavedDock(); return; }
      const chip = e.target.closest('[data-saved]');
      if (chip) openSavedWork(chip.dataset.saved);
    });
  }
  const list = Object.values(savedWork).filter(w => findAsset(w.cellId));
  document.body.classList.toggle('has-saved', list.length > 0);
  dock.hidden = !list.length;
  dock.classList.toggle('open', savedOpen);
  placeSavedDock();
  dock.innerHTML = list.length ? `<button type="button" class="tb-saved-head" data-saved-toggle aria-expanded="${savedOpen}">
      <span class="tb-saved-title">Saved work</span><span class="tb-saved-count">${list.length}</span>
      <svg class="tb-saved-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>
    </button>
    <div class="tb-saved-list">${list.sort((a, b) => b.savedAt - a.savedAt).map(w => {
      const n = w.picks.length, f = w.final.length;
      // 홈 화면의 Saved work 목록과 같은 모양·글 — 썸네일 · 이름 · "묶음 · Selected N · Final M" · 단계 · 시각
      return `<div class="tb-saved-chip" role="button" tabindex="0" data-saved="${esc(w.key)}" title="${esc(w.group || '')} — open and keep editing">
        <span class="tb-saved-thumb"></span>
        <span class="tb-saved-text">
          <span class="tb-saved-name">${esc(w.label)}</span>
          <span class="tb-saved-meta">${esc(w.group || '')} · Selected ${n} · Final ${f}</span>
          <span class="tb-saved-time">${esc(STEPS[w.step] || 'Edit Image & Copy')} · ${esc(savedTime(w.savedAt))}</span>
        </span>
        <button type="button" class="tb-saved-del" data-saved-del="${esc(w.key)}" aria-label="Delete saved work" title="Delete">×</button>
      </div>`;
    }).join('')}</div>` : '';
}
function resetEditing() {
  const prev = findAsset(state.selectedId)?.asset;
  if (prev?.library) {
    setPicks(prev.id, []);
    setIdx(prev.id, 0);
    setLibFinal(prev.id, []);
  }
  state.copy = newCopyState();
  state.channels = [];
  selectAsset(null);
}

function pickLibrary(lib) {
  const all = libPicks(lib.id);
  const mine = all.filter(p => p.cell === lib.id), others = all.length - mine.length;
  const max = Math.max(0, LIB_MAX - others); // 같은 카테고리의 다른 칸에서 고른 만큼은 빼고
  const sub = others ? `${others} already picked from other items in this category — up to ${LIB_MAX} in total.` : `Check up to ${LIB_MAX} assets, then use them together.`;
  void openAssetLibrary({ title: lib.label, items: lib.library, selected: mine.map(p => p.srcId), max, sub, limitText: `You can select up to ${LIB_MAX} assets.` }).then(picks => {
    if (!picks) return;
    if (videoActive()) closeVideo();
    const was = libraryNow(lib.id);
    const keep = new Set(picks.map(it => it.id));
    // 이 칸에서 빠진 것만 빼고, 다른 칸 것·이미 있던 것은 자리 그대로 — 새로 고른 것은 뒤에 붙인다
    const next = all.filter(p => p.cell !== lib.id || keep.has(p.srcId));
    for (const it of picks) if (!next.some(p => p.cell === lib.id && p.srcId === it.id)) next.push({ ...it, id: `${lib.id}/${it.id}`, srcId: it.id, cell: lib.id, cellLabel: lib.label });
    setPicks(lib.id, next);
    // 보던 에셋이 남아 있으면 그 자리를 그대로 — 새로 고른 칸이면 그 칸의 첫 에셋부터
    const i = next.findIndex(p => p.id === was?.id);
    setIdx(lib.id, i >= 0 ? i : Math.max(0, next.findIndex(p => p.cell === lib.id)));
    pruneFinal(lib.id);
    if (state.selectedId !== lib.id) { selectAsset(lib.id); openCopyGroups($('#editBody')); } else refreshLibrary(); // 처음 고르면 우측 Copy · Design 을 펼쳐 둔다 (예전 Edit Image & Copy 버튼과 같게)
  });
}
/** 고른 에셋이 바뀐 뒤 — 미리보기·Edit panel·(채널을 골라 뒀으면) 사이즈를 다시 그린다 */
function refreshLibrary() {
  const asset = findAsset(state.selectedId)?.asset, art = $('#libArt');
  if (asset?.library && art) {
    // 미리보기 안쪽만 바꾼다 — 채널 목록·고른 채널·사이즈는 그대로 (채널을 고른 뒤에도 에셋을 고칠 수 있다)
    art.innerHTML = libraryArtHtml(asset);
    const now = libraryNow(asset.id), nm = $('#libName');
    if (nm) nm.textContent = `${now?.cellLabel || asset.label}${now ? ` · ${now.name}` : ''}`;
    renderSteps(); // 파이널 여부에 따라 매체 아래 OK 가 바뀐다
    renderEdit();
    renderSlots();
    return;
  }
  renderCanvas(); renderEdit(); renderSteps();
}
/** Edit panel 의 고른 에셋 목록 — Selected assets (고치는 중) 아래에 Final (끝낸 것). 끌어서 옮기면 다시 고칠 수 있다 (2026-12-17) */
function libraryListHtml(asset) {
  const picks = libPicks(asset.id), cur = libIndex(asset.id), fin = libFinal(asset.id);
  const row = (p, i) => `
        <li class="tb-lib-row${i === cur ? ' on' : ''}${fin.includes(p.id) ? ' final' : ''}" draggable="true" data-id="${esc(p.id)}">
          <button type="button" class="tb-lib-show" data-lib-act="show" data-i="${i}" aria-current="${i === cur}">
            <span class="tb-lib-no">${fin.includes(p.id) ? '✓' : i + 1}</span>
            <span class="tb-lib-thumb">${p.card || p.thumb ? `<img src="${esc(p.card || p.thumb)}" alt="" draggable="false" />` : ''}</span>
            <span class="tb-lib-label">${esc(p.name)}${p.cellLabel ? `<small class="tb-lib-src">${esc(p.cellLabel)}</small>` : ''}</span>
          </button>
          <button type="button" class="tb-lib-remove" data-lib-act="remove" data-i="${i}" aria-label="Remove ${esc(p.name)}">×</button>
        </li>`;
  const pending = picks.map((p, i) => ({ p, i })).filter(({ p }) => !fin.includes(p.id));
  const done = picks.map((p, i) => ({ p, i })).filter(({ p }) => fin.includes(p.id));
  return `
    <div class="tb-lib-picks">
      <div class="tb-lib-picks-head">
        <p class="tb-lib-picks-title">Selected assets · ${pending.length}</p>
        <button type="button" class="tb-lib-change" data-lib-act="change">${picks.length ? 'Change' : 'Pick assets'}</button>
      </div>
      <div class="tb-lib-zone" data-zone="selected">
        ${pending.length ? `<ul class="tb-lib-list">${pending.map(({ p, i }) => row(p, i)).join('')}</ul>`
          : `<p class="tb-lib-none">${picks.length ? 'Drag a Final asset back here to edit it again.' : 'No assets selected.'}</p>`}
      </div>
      ${picks.length ? `<p class="tb-lib-picks-title tb-lib-final-title">Final · ${done.length}</p>
      <div class="tb-lib-zone final" data-zone="final">
        ${done.length ? `<ul class="tb-lib-list">${done.map(({ p, i }) => row(p, i)).join('')}</ul>`
          : '<p class="tb-lib-none">Press OK to finalize, or drag an asset here.</p>'}
      </div>
      <button type="button" class="tb-lib-clear" data-lib-act="clear">Remove all</button>` : ''}
    </div>`;
}
/** 에셋 하나를 Final ↔ Selected 로 옮긴다 — 옮긴 에셋을 바로 보여 준다 (Final 이면 잠긴 채, Selected 로 돌아오면 다시 고칠 수 있다) */
function libraryMove(id, pickId, toFinal) {
  const rest = libFinal(id).filter(x => x !== pickId);
  setLibFinal(id, toFinal ? [...rest, pickId] : rest);
  if (toFinal) rememberChannel(id, pickId);
  const i = libPicks(id).findIndex(p => p.id === pickId);
  if (i >= 0) setIdx(id, i);
  syncViewedAsset(id);
  refreshLibrary();
}
/** 고른 에셋 하나 빼기 — 보던 것보다 앞을 빼면 보던 에셋을 그대로 유지한다 */
function libraryRemove(id, i) {
  const picks = libPicks(id).filter((_, k) => k !== i);
  const cur = libIndex(id);
  setPicks(id, picks);
  setIdx(id, Math.max(0, Math.min(i < cur ? cur - 1 : cur, picks.length - 1)));
  pruneFinal(id);
  refreshLibrary();
}

const findAsset = id => {
  if (!id) return null;
  if (id === UPLOAD_ID) return uploadAsset ? { asset: uploadAsset, group: UPLOAD_GROUP } : null;
  for (const g of groupsFor()) {
    const a = g.assets.find(x => x.id === id);
    if (a) return { asset: a, group: g };
  }
  return null;
};

/** 늘 펼쳐 두는 박스 — Main Theme 의 Text, Product Type 의 Product & Object. 머리를 눌러도 접히지 않는다 */
const PINNED = new Set(['text', 'product']);

/** Edit panel 의 접이식 기능 박스. */
const EDIT_SECTIONS = [
  { key: 'product', title: 'Product & Object', desc: 'Import products, pick objects, place them on the stage and add a ground shadow.' },
  // 숨김 — New Year 도 Christmas 처럼 제품·오브젝트 합성만 쓴다. 기능 코드는 그대로 두었다 (hidden 을 지우면 다시 보인다)
  { key: 'scene', hidden: true, title: 'Scene Color', badge: '보류중 - 배경 컬러 선택방식으로 교체중', desc: 'Fill the TV screen and tint the background to match it.' },
];

/** 배너 컷의 Edit panel — 텍스트 하나만 다룬다. */
/**
 * i 동그라미 안내 (블프 빌더의 ? 안내와 같은 쓰임) — 올리면 그림 + 제목 + 설명 창이 뜨고, 누르면 고정된다.
 * img·video: 안내 그림·영상 경로 (assets/new-year/ 기준, 영상은 소리 없이 반복). 둘 다 없으면 회색 자리만 보인다
 * New Year 안내 영상은 아직 없다 — 생기면 video: 'info/<이름>.mp4' 로 넣는다.
 * 영상 원본은 source/<이름>.mov — ffmpeg 로 폭 640·30fps·소리 없는 mp4 로 줄여 info/ 에 둔다
 */
const INFO = {
  copy: { title: 'Copy', video: null, img: null, text: 'Type any text you like — in your local language, too. Choose a font, then play freely with size, width, spacing, depth, shadow, rotate and slant.' },
  product: { title: 'Product image', video: null, img: null, text: 'Paste an LG.com product URL and the product image is fetched from the page for you. You can then move, resize and add shadows to it freely — on the preview and in the Edit panel on the right.' },
  object: { title: 'Object', video: null, img: null, text: 'Pick any object in the Object section of the Edit panel on the right to add it. You can resize it on the preview, and open Shadow under each one to fine-tune its shadow.' },
};
const infoDot = key => `<span class="tb-info" data-info="${key}" role="button" tabindex="0" aria-label="About ${esc(INFO[key].title)}">i</span>`;

const BANNER_SECTIONS = [
  { key: 'text', title: 'TEXT', info: 'copy', desc: 'Write your own text on the visual — font, color, size, light and shadow.' },
];

/**
 * 텍스트 글꼴 — Google Fonts·Adobe Fonts 에서 읽는다 (builder.html). 종류마다 한 벌씩만, 목록에는 이름만 보인다.
 * style·weight 는 캔버스 font 문자열에 그대로 들어간다.
 * 맨 위 Benton Modern Display 가 메인 (Adobe Fonts 웹 프로젝트 xum4tfv)
 */
const FONTS = [
  // New Year 시안의 2027 · New Year 글자와 닮은 디도네(가는 획 대비가 큰 세리프) 계열 — Google Fonts (builder.html)
  { key: 'gloock', label: 'Gloock', family: 'Gloock', style: 'normal', weight: 400 },
  { key: 'bodoni', label: 'Bodoni Moda', family: 'Bodoni Moda', style: 'normal', weight: 400 },
  { key: 'playfair', label: 'Playfair Display', family: 'Playfair Display', style: 'normal', weight: 400 },
  { key: 'cormorant', label: 'Cormorant Garamond', family: 'Cormorant Garamond', style: 'normal', weight: 500 },
  // LG EI Headline — style.css 의 @font-face (fonts/LGEIHeadlineTTF-*.ttf)
  { key: 'lg-headline', label: 'LG EI Headline Semibold', family: 'LGEI Headline', style: 'normal', weight: 600 },
  { key: 'lg-headline-bold', label: 'LG EI Headline Bold', family: 'LGEI Headline', style: 'normal', weight: 700 },
];
const fontOf = t => FONTS.find(f => f.key === t.font) || FONTS[0];
const fontSpec = (t, px) => { const f = fontOf(t); return `${f.style} ${f.weight} ${px}px "${f.family}"`; };

/**
 * 글자 색 — 앞면은 위(밝음) → 아래(어두움) 그라데이션, 두께(Depth)는 side 색으로 겹쳐 쌓는다.
 * custom 은 고른 색 하나에서 밝기만 바꿔 만든다.
 */
const TEXT_STYLES = [
  // KV 기본 글자색 — 시안 2027 에서 뽑았다. New Year 는 크림 종이, Lunar New Year 는 빨강 (에디션 textStyle 기본값)
  { key: 'ny-cream', label: 'New Year Cream', face: ['#F3ECE6', '#D9CEC5', '#B4A79C'], side: '#8E8076' },
  { key: 'lunar-red', label: 'Lunar Red', face: ['#DA3A33', '#B8161B', '#8A0A0E'], side: '#5A0608' },
  { key: 'gold', label: 'Gold', face: ['#FFF4D8', '#EFD29A', '#C3924F'], side: '#8C6232' },
  { key: 'cream', label: 'Cream', face: ['#FFFBF3', '#F3E5CF', '#D9C2A0'], side: '#A88B64' },
  { key: 'white', label: 'White', face: ['#FFFFFF', '#F4F4F4', '#D9D9D9'], side: '#9E9E9E' },
  { key: 'red', label: 'Red', face: ['#F2545A', '#D3232B', '#9E0F18'], side: '#5E0A0F' },
  { key: 'green', label: 'Green', face: ['#4F9A7A', '#2E6E55', '#1D4D3B'], side: '#11301F' },
  // Lunar New Year 컬러 (임시 — 확정 팔레트가 오면 바꾼다)
  { key: 'lunar-gold', label: 'Lunar Gold', face: ['#FFF1C4', '#F5C85A', '#C98A1E'], side: '#8E1B12' },
];

/** 16진 색의 밝기를 k 만큼 옮긴다 (-1 검정 ~ 1 흰색) */
function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const ch = [n >> 16, (n >> 8) & 255, n & 255].map(c => Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k));
  return `#${ch.map(c => c.toString(16).padStart(2, '0')).join('')}`;
}
/** 두 색 사이 — k 0 이면 a, 1 이면 b */
function mixHex(a, b, k) {
  const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `#${x.map((v, i) => Math.max(0, Math.min(255, Math.round(v + (y[i] - v) * k))).toString(16).padStart(2, '0')).join('')}`;
}

function textColors(t) {
  if (t.style !== 'custom') return TEXT_STYLES.find(s => s.key === t.style) || TEXT_STYLES[0];
  return { face: [shade(t.color, 0.45), t.color, shade(t.color, -0.25)], side: shade(t.color, -0.55) };
}

/**
 * 배너 텍스트 기본값 — x, y: 글자 가운데 (바탕 대비 0~1), size: 글자 크기 (바탕 높이의 %), width: 글자 폭 (%, 100 = 원래),
 * rotate·slant: 도, spacing: 글자 사이 (크기의 %), depth: 입체 두께, shadow: 아래 그림자 (0~100)
 */
const newText = (asset, carry) => {
  const ed = editionOf(asset.edition);
  const t = {
    value: 'Text', font: 'gloock', style: 'gold', color: '#C8A062',
    // 정면 글자 (화각·투시 없음) — rotate·slant 0, depth 0. light: 빛감, gradient: 색 그라데이션 세기, floor: 바닥 그림자, shadow: 벽 그림자
    x: 0.5, y: 0.5, size: 18, width: 100, rotate: 0, slant: 0, spacing: 0, depth: 0, shadow: 90, floor: 0, light: 35, gradient: 25,
    ...asset.text, style: ed.textStyle, value: ed.text,
  };
  if (asset.custom) return { ...t, value: '' }; // 올린 그림은 글자 없이 그대로
  if (!carry) return t;
  // 다른 에디션에서 쓰던 글자가 있으면 자리·크기·글꼴은 이어 받고 색은 이 에디션 기본으로.
  // 문구는 손대지 않은 기본 문구였으면 이 에디션 기본 문구로, 고쳐 쓴 문구면 그대로
  const edited = !EDITIONS.some(e => e.text === carry.value);
  return { ...carry, style: t.style, value: edited ? carry.value : t.value };
};
/** 같은 컷의 다른 에디션 텍스트 — 에디션을 바꿔도 쓰던 글자를 이어 가게 */
const carryText = asset => EDITIONS.map(e => state.texts[`${asset.def}${e.suffix}`]).find(Boolean);

/**
 * 슬롯 — 제품 하나 또는 오브젝트 하나. 위치는 배경 대비 비율(dx, dy)로 들고 있어서 다른 에셋으로 바꿔도 자리가 이어진다.
 * eraser 만 배경 픽셀 좌표라 에셋을 바꾸면 버린다. i 는 같은 종류 안에서 몇 번째인지 (놓을 자리를 비키는 데 쓴다).
 * 그리는 순서는 state.slots 순서 그대로 — 제품·오브젝트가 섞여 있다.
 */
const newSlot = (i, kind = 'product') => ({
  kind,            // 'product' (링크·업로드) | 'object' (OBJECTS 에서 고름)
  object: null,    // 오브젝트 슬롯이면 OBJECTS 항목
  product: null,   // ProductImage (productImportFlow.js) + img — 오브젝트도 같은 모양으로 담는다
  url: '',
  // 둘째부터는 좌우로 번갈아 비켜 놓는다 — 한자리에 겹쳐 나오면 뒤엣것을 못 찾는다
  place: { scale: 1, dx: i ? (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.1 : 0, dy: 0 },
  fx: cloneFx(DEFAULT_FX),
  eraser: null,
  // 색 소스 영역. quadN: 제품 사각형 기준 0~1 네 점, infill: 그 영역을 제품 사진에서 펴서 잘라낸 것,
  // method: 1(화면 클릭 자동 감지) | 2(네 점 직접) — 패널에서 어느 카드에 불을 켤지
  screen: { quadN: null, infill: null, infillId: 0, method: null },
});

/**
 * open    : 펼쳐진 기능 박스 key — 둘 다 동시에 열어둘 수 있다.
 * bg      : 지금 에셋의 합성 바탕 { assetId, id, w, h, px, scene }
 *           px: createBackground() 결과, scene: 색 보정이 읽는 형태 (infill.js readImage 와 같은 모양)
 * active  : Placement · Shadow · Screen 이 다루는 슬롯
 * picking : 화면 모서리를 찍는 중인 슬롯 번호, pickPts: 찍은 점 (배경 좌표)
 * objects : 배경 속 오브젝트(단상·소품) 마스크 캔버스 — 알파 = 오브젝트. 에셋을 고를 때 자동 감지하고,
 *           Object tint 만큼만 물든다 (손으로 고치는 브러시는 뺐다)
 * 색 소스 화면 영역은 한 번에 하나 — 다른 제품에서 고르면 이전 것은 지운다
 */
const state = {
  edition: editionOf(new URLSearchParams(location.search).get('edition')).key, // EDITIONS key — 주소 ?edition=lunar 로 바로 열 수 있다
  selectedId: null,
  slotTab: 'all', // 사이즈 미리보기 탭 — 'all' 이거나 고른 채널 key
  channels: [], // 고른 매체 key 들 (CHANNEL_ROWS) — 여러 개를 고를 수 있다. 한 번 더 누르면 그 매체만 해제. ALL 은 다른 매체와 같이 고르지 않는다
  step: 0, // 상단 스텝 (0 부터) — 에셋을 고르면 1, 매체를 고르면 2
  copy: newCopyState(), // 매체를 고르면 Edit panel 에 뜨는 Copy 값 (lib/channelCopy.js) — 매체를 바꿔도 이어진다
  open: new Set(),
  bg: null,
  slots: [newSlot(0)],
  guide: false, // 프리뷰에서 고른 제품·오브젝트에 크기 조절 상자를 띄웠나 (배경을 누르면 끈다)
  fxOpen: false, // 고른 제품·오브젝트 줄 아래 Shadow 드롭다운을 펼쳤나
  preset: { product: false, object: false }, // 미리보기 오른쪽 위 Product / Object — 켜면 예시 자리대로 슬롯을 깔아 둔 상태
  active: 0,
  erasing: false,
  eraseMode: 'erase',
  eraseSize: 40,
  picking: null,
  pickPts: [],
  sampling: false, // 제품 화면을 클릭해 색 소스로 잡는 중
  mood: { on: true, strength: 60, vivid: 30, objectAmount: 15, glow: 25, centerClear: 50, floorAmount: 30 },
  objects: null,
  objVersion: 0,
  banner: null, // 배너 컷 바탕 { assetId, img, w, h }
  texts: {},    // 배너 에셋 id(톤 끝붙이 없는) → 텍스트 설정. 다른 컷을 보고 와도 남아 있다
  window: {},   // 에디션 key → 고른 창 id (WINDOWS). 없으면 첫 번째
  pick: {},     // 에디션 key → { background, text } (DRAFT_PICKS). 없으면 첫 번째
  textIdx: 0,     // TEXT 카피 레이어 — 지금 고친 칸 (0 | 1). 두 번째는 state.texts[base + TEXT2]
  textOpen: true, // 고친 칸이 펼쳐져 있는지
  draftObjects: [], // 시안(objects: true)에서 고른 오브젝트 id — 고른 순서대로, 같은 것을 여러 번 놓을 수 있다
};

/** 고른 매체 — ALL 이 있으면 ALL 하나로 본다 */
const chKeys = () => (state.channels.includes('all') ? ['all'] : state.channels);
/** Copy 패널·안내 문구에 쓰는 고른 매체 정보 { key, keys, label } — 하나도 안 골랐으면 null */
function channelInfo() {
  const keys = chKeys();
  if (!keys.length) return null;
  const labels = keys.map(k => CHANNEL_ROWS.flat().find(c => c.key === k)?.label || k);
  return { key: keys.length === 1 ? keys[0] : 'multi', keys, label: labels.length > 3 ? `${labels.length} channels` : labels.join(' · ') };
}
const $ = sel => document.querySelector(sel);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const IMAGE_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/></svg>';
const CHEVRON = '<svg class="tb-acc-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>';

/** where: 'product' | 'object' | 'scene' — 메시지는 그 칸 아래에 뜬다 */
function setStatus(msg, isError = false, where = 'product') {
  const el = $({ scene: '#sceneStatus', object: '#objectStatus' }[where] || '#status');
  if (!el) return;
  el.textContent = msg || '';
  el.classList.toggle('error', isError);
}

// ── 배치 계산 ─────────────────────────────────────────────

/**
 * 제품이 놓일 사각형 (배경 픽셀). 발끝을 바닥선에 맞추고 가로 중심에 세운다.
 * 크기를 바꾸면 발끝이 그대로인 채 커지고 작아진다 — 단상 위에 선 채로.
 */
function productRect(slot) {
  const hit = findAsset(state.selectedId);
  if (!state.bg || !slot.product || !hit?.asset.stage) return null;
  const { w: W, h: H } = state.bg;
  const st = hit.asset.stage;
  const h = st.h * H * slot.place.scale;
  const w = h * (slot.product.w / slot.product.h);
  const cx = (st.cx + slot.place.dx) * W;
  const bottom = (st.bottom + slot.place.dy) * H;
  return { x: cx - w / 2, y: bottom - h, w, h };
}

/** 미리보기 창 (배경 픽셀) — 가운데에서 원본 높이의 1/PREVIEW_ZOOM. view 가 있으면 그 창, full 컷은 한 장 전체. */
function previewWindow() {
  const { w, h } = state.bg;
  const asset = findAsset(state.selectedId)?.asset;
  if (asset?.view) return { x: asset.view.x * w, y: asset.view.y * h, w: asset.view.w * w, h: asset.view.h * h };
  if (asset?.full) return { x: 0, y: 0, w, h };
  const ch = h / PREVIEW_ZOOM;
  const cw = Math.min(w, ch * PREVIEW_RATIO);
  return { x: (w - cw) / 2, y: (h - ch) / 2, w: cw, h: ch };
}

// ── 렌더 (에셋을 고를 때 화면 뼈대를 다시 만든다) ─────────────────

/**
 * 모든 에셋이 Final 인가 (2026-12-18) — 고른 에셋이 하나 이상 있고, 어느 묶음에도 아직 고치는 중인(Selected) 에셋이 없을 때.
 * 이때 맨 위 Working Files · Download ZIP 이 켜진다
 */
function allFinal() {
  let n = 0;
  for (const [k, picks] of Object.entries(state.libraryPick || {})) {
    if (!picks.length) continue;
    const fin = state.libraryFinal?.[k] || [];
    if (!picks.every(pk => fin.includes(pk.id))) return false;
    n += picks.length;
  }
  return n > 0;
}
/** 맨 위 두 버튼 — 모두 Final 이면 켠다. 풀리면 원래 규칙(update)대로 되돌린다 */
function syncReadyButtons() {
  if (videoActive()) return;
  const ready = allFinal(), dl = $('#download'), wf = $('#workingFiles');
  if (!dl || !wf) return;
  if (ready) wf.removeAttribute('aria-disabled'); else if (!WORKING_FILES_URL) wf.setAttribute('aria-disabled', 'true');
  if (ready) {
    dl.disabled = exporting;
    if (!exporting) $('#downloadLabel').textContent = 'Download ZIP';
  } else if (dl.dataset.ready) {
    delete dl.dataset.ready;
    update();
    return;
  }
  dl.dataset.ready = ready ? '1' : '';
}
function renderSteps() {
  // 지금 보는 에셋이 Final 이면 진행 표시는 끝까지 (모두 체크)
  const active = state.selectedId ? (nowIsFinal() ? STEPS.length : state.step) : 0;
  $('#bannerOverlay')?.classList.toggle('locked', state.step !== 1);
  $('#overlay')?.classList.toggle('locked', state.step !== 1);
  // 매체 목록은 3 단계(Select Channel)부터 — 그 전에는 Channel List 버튼만
  const gate = $('#channelGate'), body = $('#channelBody');
  if (gate && body) { gate.hidden = state.step >= 2; body.hidden = state.step < 2; }
  // 매체 목록 아래 OK — 매체를 골라야 눌린다. 누르면 최종 이미지 확인 (Copy · Design 잠금)
  const ok = $('.tb-channel-ok');
  if (ok) {
    const isLib = !!findAsset(state.selectedId)?.asset.library, fin = nowIsFinal();
    ok.hidden = !isLib;
    ok.disabled = !state.channels.length || fin;
    ok.title = !state.channels.length ? 'Pick a channel first' : '';
    ok.classList.toggle('done', fin);
    ok.textContent = fin ? 'Final ✓' : 'OK';
  }
  syncReadyButtons();
  // 맨 위 진행 표시 — 눌러도 아무 일도 없다 (보기만). 동그라미를 선으로 이어, 지나온 단계는 체크, 지금 단계는 번호
  const CHECK = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
  $('#steps').innerHTML = `<ol class="tb-step-row">${STEPS.map((label, i) => `
    <li class="tb-step${i < active ? ' done' : ''}${i === active ? ' active' : ''}"${i === active ? ' aria-current="step"' : ''}>
      <span class="tb-step-num">${i < active ? CHECK : i + 1}</span>
      <span class="tb-step-label">${esc(label)}</span>
    </li>`).join('')}</ol>`;
}

/** 스텝을 누르면 그 화면으로 — 1 팔레트, 2 Edit panel 의 편집 박스, 3 미리보기 아래 매체 */
// 3 단계(Select Channel)에 들어왔는데 고른 매체가 없으면 LG.com 을 기본으로 골라 둔다 — 미리보기(닷컴 1920×720)와 같은 매체 (2026-12-22 요청)
const DEFAULT_CHANNEL = 'lg-com';
function goStep(i) {
  const panelChanged = (state.step >= 2) !== (i >= 2);
  const defaulted = i === 2 && !state.channels.length;
  if (defaulted) {
    state.channels = [DEFAULT_CHANNEL];
    $('#canvas')?.querySelectorAll('[data-channel]').forEach(b => b.classList.toggle('on', state.channels.includes(b.dataset.channel)));
  }
  state.step = i;
  renderSteps();
  // 2 ↔ 3·4 를 오가면 Edit panel 이 편집 박스 ↔ Copy 패널로 바뀐다 (기본 매체를 골랐으면 사이즈 미리보기도 다시 그린다)
  if ((panelChanged || defaulted) && state.selectedId) { renderEdit(); buildProductList(); update(); }
  const hit = findAsset(state.selectedId);
  if (i === 0) {
    const cell = $('#palette .tb-cell.selected') || $('#palette .tb-cell');
    cell?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    cell?.focus({ preventScroll: true });
  } else if (i === 1 && hit) {
    const key = hit.asset.banner ? 'text' : 'product';
    const sec = $(`#editBody .tb-acc[data-key="${key}"]`);
    if (!sec) return;
    sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } else if (i === 2) {
    const box = $('.tb-channels');
    box?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    box?.classList.remove('flash');
    void box?.offsetWidth; // 애니메이션을 다시 걸려고 한 번 읽는다
    box?.classList.add('flash');
  }
}
if (WORKING_FILES_URL) {
  const wf = $('#workingFiles');
  Object.assign(wf, { href: WORKING_FILES_URL, title: '' });
  wf.removeAttribute('aria-disabled');
}
// Back — 매체 고르기(3 단계)에서는 한 단계 앞으로, 그 앞(에셋 고르기·Edit)에서는 홈으로.
// 고르던 에셋이 있으면 Saved work 에 먼저 저장해 두니, 홈의 목록에서 그대로 이어 열 수 있다
$('#stepBack').addEventListener('click', () => {
  if (state.selectedId && state.step >= 2) { goStep(state.step - 1); return; }
  try { saveWork(); } catch { /* 저장 못 해도 홈으로는 간다 */ }
  location.href = 'home.html';
});

/** 에디션 — 탭은 없앴다 (2026-12-01). 고른 칸의 에디션을 body 에만 남긴다 (Lunar 색 등 CSS 가 본다) */
function renderEdition() {
  document.body.dataset.edition = state.edition;
}

/**
 * 왼쪽 탭 (2026-12-17) — 영상(Dynamic Assets)을 따로 탭으로 뺐다: 이미지 빌더 탭은 이미지 에셋만, Dynamic Assets 탭은 영상만.
 * 다시 한 탭으로 합치려면 SPLIT_VIDEO_TAB = false (탭 버튼도 숨는다). 고른 탭은 새로고침해도 그대로
 */
const SPLIT_VIDEO_TAB = true;
// 2026-12-17 — 영상은 Select Visual Type › Video 에서만 연다. 왼쪽 바 Dynamic Assets 탭은 숨긴다 (다시 보이려면 true)
const SHOW_VIDEO_RAIL = false;
let leftTab = SPLIT_VIDEO_TAB ? (SHOW_VIDEO_RAIL && localStorage.getItem('md-left-tab') === 'video' ? 'video' : 'builder') : null;
function syncRail() {
  document.querySelectorAll('[data-rail]').forEach(b => {
    b.hidden = (!SPLIT_VIDEO_TAB || !SHOW_VIDEO_RAIL) && b.dataset.rail === 'video';
    b.classList.toggle('active', (leftTab || 'builder') === b.dataset.rail);
  });
  const title = document.querySelector('#leftPanel .tb-side-title');
  if (title) title.textContent = leftTab === 'video' ? 'Dynamic Assets' : 'Select Visual Type';
}
document.querySelector('.tb-rail')?.addEventListener('click', e => {
  const b = e.target.closest('[data-rail]');
  if (!b || !SPLIT_VIDEO_TAB || (!SHOW_VIDEO_RAIL && b.dataset.rail === 'video')) return;
  leftTab = b.dataset.rail;
  localStorage.setItem('md-left-tab', leftTab);
  renderPalette();
});

/**
 * Select Visual Type 안의 Static · Video 전환 (2026-12-17) — Static 은 이미지 칸, Video 는 영상 목록
 * (왼쪽 바의 Dynamic Assets 탭과 같은 목록). 고른 쪽은 새로고침해도 그대로
 */
let visualKind = localStorage.getItem('md-visual-kind') === 'video' ? 'video' : 'static';

/** 접은 팔레트 묶음 (Dynamic Assets 머리 오른쪽 화살표) — 새로고침해도 그대로 */
const collapsedGroups = new Set(JSON.parse(localStorage.getItem('md-collapsed-groups') || '[]'));

function renderPalette() {
  syncRail();
  // 탭으로 나눴으면 — builder 탭은 이미지 에셋만, video 탭은 영상만
  // Select Visual Type 탭에서 Video 를 고르면 Dynamic Assets 탭과 같은 영상 목록
  const showKind = leftTab !== 'video';
  const view = leftTab === 'video' || (showKind && visualKind === 'video') ? 'video' : leftTab;
  const groups = groupsFor().flatMap(g => {
    if (!view) return [g];
    if (view === 'video') return g.videos ? [{ ...g, assets: [] }] : [];
    return g.assets.length ? [{ ...g, videos: null }] : [];
  });
  const kindBar = showKind ? `
    <div class="tb-kind" role="tablist">
      ${[['static', 'Static'], ['video', 'Video']].map(([k, l]) => `<button type="button" role="tab" class="tb-kind-btn${visualKind === k ? ' active' : ''}" data-kind="${k}" aria-selected="${visualKind === k}">${l}</button>`).join('')}
    </div>` : '';
  if (!groups.length && !SHOW_UPLOAD) {
    $('#palette').innerHTML = kindBar + '<p class="tb-palette-empty">Visual types will appear here. Videos are under <b>Video</b> above.</p>';
    return;
  }
  $('#palette').innerHTML = kindBar + groups.map(g => `
    <section class="tb-group${g.section ? ' tb-section' : ''}${g.videos && view !== 'video' && collapsedGroups.has(g.key) ? ' collapsed' : ''}">
      ${view === 'video' ? '' /* 영상 목록 — 묶음 머리는 뺀다 */ : g.videos ? `
      <button type="button" class="tb-group-head" data-act="group-toggle" data-group="${g.key}" aria-expanded="${!collapsedGroups.has(g.key)}">
        <span class="tb-group-label">${esc(g.label)}</span>
        <svg class="tb-group-chev" width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M3 4.5l3 3 3-3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>` : g.label ? `<p class="tb-group-label">${esc(g.label)}</p>` : ''}
      <div class="tb-grid${g.wide ? ' tb-grid-wide' : ''}${g.section ? ' tb-grid-fill' : ''}">
        ${g.assets.map(a => `
          <button type="button" class="tb-cell${state.selectedId === a.id ? ' selected' : ''}" data-id="${a.id}">
            <span class="tb-tile${a.art ? ' has-art' : a.dummy ? ' tb-dummy' : ''}"${a.view ? ` style="height:auto;aspect-ratio:${TILE_RATIO}"` : a.pattern ? ` style="height:auto;aspect-ratio:${a.pattern.w} / ${a.pattern.h}"` : a.draft !== undefined ? ` style="width:100%;height:auto;aspect-ratio:${a.ratio || DRAFT_RATIO}"` : ''}>${a.art ? `<img src="${thumbUrl(a)}" alt="${esc(`${a.label} ${toneOf(a.tone).label}`)}" loading="lazy" draggable="false" />` : a.dummy ? `${dummyIcon(a.dummy)}<span>Member Days</span>` : ''}</span>
            ${a.plain ? (a.caption ? `<span class="tb-caption">${esc(a.label)}</span>` : '') : a.draft !== undefined
              ? `<span class="tb-caption">${esc(a.label)}</span>`
              : `<span class="tb-caption tb-tone tb-tone-${a.tone}"><span class="tb-tone-dot">${toneOf(a.tone).icon}</span>${toneOf(a.tone).label}</span>`}
          </button>`).join('')}
      </div>
      ${g.videos ? `
      <div class="vd-cats">
        ${VIDEO_CATS.map(c => {
          const vs = g.videos.filter(v => v.cat === c.key), ck = `cat-${c.key}`, shut = collapsedGroups.has(ck);
          return `
        <div class="vd-cat${shut ? ' collapsed' : ''}">
          <button type="button" class="vd-cat-head" data-act="group-toggle" data-group="${ck}" aria-expanded="${!shut}">
            <span class="vd-cat-label">${esc(c.label)}</span>
            <span class="vd-cat-count">${vs.length}</span>
            <svg class="tb-group-chev" width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M3 4.5l3 3 3-3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </button>
          <div class="vd-list">
            ${vs.map(v => `
            <button type="button" class="tb-cell vd-item${currentVideoId() === v.id ? ' selected' : ''}" data-id="${v.id}"${v.ready ? '' : ' disabled title="Coming soon"'}>
              <span class="vd-item-name">${esc(c.key === 'shorts' ? `${v.no}-${v.name}` : `${v.no}-${v.label}`)}</span>
              ${v.ready ? '' : '<span class="vd-item-soon">Soon</span>'}
            </button>`).join('')}
          </div>
        </div>`; }).join('')}
      </div>` : ''}
    </section>`).join('') + (SHOW_UPLOAD ? uploadSection() : '');
}

const UPLOAD_ICON = '<svg width="16" height="16" viewBox="0 0 14 14" fill="none"><path d="M7 9V1M4 4l3-3 3 3M2 11h10" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/**
 * 팔레트 맨 아래 UPLOAD IMAGE — 크리스마스 빌더와 같은 모양·문구. 올린 뒤에는 썸네일(.tb-cell, 다른 타일처럼 눌러서 고른다) + Replace.
 * 오른쪽 ! Creation Guide 에 올리면 Safe Area 안내 카드가 뜬다
 */
function uploadSection() {
  const sel = state.selectedId === UPLOAD_ID;
  const tile = `style="height:auto;aspect-ratio:${TILE_RATIO}"`;
  return `
    <section class="tb-group tb-upload">
      <div>
        <p class="tb-group-label">UPLOAD IMAGE</p>
        <p class="tb-upload-sub">Please upload your finished image.</p>
      </div>
      <input type="file" accept="image/*" id="uploadInput" hidden />
      <div class="tb-upload-row">
        ${uploadAsset ? `
          <div class="tb-upload-done">
            <button type="button" class="tb-cell${sel ? ' selected' : ''}" data-id="${UPLOAD_ID}">
              <span class="tb-tile has-art tb-upload-thumb" ${tile}><img src="${uploadAsset.banner.src}" alt="Uploaded image" draggable="false" /></span>
            </button>
            <button type="button" class="tb-upload-replace" data-act="upload-pick">Replace</button>
          </div>` : `
          <button type="button" class="tb-upload-box" data-act="upload-pick" ${tile}>
            ${UPLOAD_ICON}<span>3000×3000</span>
          </button>`}
        <div class="tb-upload-help">
          <span class="tb-upload-bang">!</span>
          <span class="tb-upload-guide">Creation Guide</span>
          <div class="tb-upload-card">
            <p class="title">Safe Area (center 1080 × 1080px of 3000 × 3000px)</p>
            <p class="body">Keep the main visual inside the Safe Area so the image is not cropped when varied across sizes.</p>
          </div>
        </div>
      </div>
    </section>`;
}

/** 그림 가장자리 평균색 (#RRGGBB) — 64² 로 줄여 테두리 한 줄씩 (BF sampleEdgeColor 와 같다) */
function edgeColor(img) {
  try {
    const N = 64;
    const c = document.createElement('canvas');
    c.width = c.height = N;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, N, N);
    const d = ctx.getImageData(0, 0, N, N).data;
    let r = 0, g = 0, b = 0, n = 0;
    const px = (x, y) => { const i = (y * N + x) * 4; r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; };
    for (let i = 0; i < N; i++) { px(i, 0); px(i, N - 1); px(0, i); px(N - 1, i); }
    const hex = v => Math.round(v / n).toString(16).padStart(2, '0');
    return `#${hex(r)}${hex(g)}${hex(b)}`.toUpperCase();
  } catch { return '#000000'; }
}

/** 올린 파일 — dataURL 로 읽고, 정사각(오차 1%)만 받는다. 받으면 바로 고른다 (BF handleUploadFile 과 같다) */
function handleUploadFile(file) {
  const reader = new FileReader();
  reader.onload = () => {
    const url = String(reader.result);
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth, h = img.naturalHeight;
      // Main 보드 자리는 정사각을 놓는다 — 아니면 찌그러진다
      if (Math.abs(w - h) > w * 0.01) {
        window.alert('Please upload a square image (3000×3000).');
        return;
      }
      // ground: 사이즈 판의 바탕색 — KV 용 베이지·그라데이션 대신 (channelSlots.js drawSlot opts.ground)
      uploadAsset = {
        id: UPLOAD_ID, base: UPLOAD_ID, label: 'Uploaded Image', tone: 'light', custom: true, art: true,
        banner: { src: url, w, h }, size: [w, h], text: { value: '' }, ground: edgeColor(img),
        // 미리보기는 블프 빌더처럼 폭을 꽉 채우고 위아래만 가운데로 자른다 (980:464 object-cover) — 3000² 전체는 Edit panel 에서 본다
        view: { x: 0, y: (1 - 464 / 980) / 2, w: 1, h: 464 / 980 },
      };
      // 바꿔 올리면 예전 판은 버린다 — loadBanner 가 새 그림으로 다시 읽는다
      if (state.banner?.assetId === UPLOAD_ID) state.banner = null;
      state.texts[UPLOAD_ID] = newText(uploadAsset);
      if (state.selectedId === UPLOAD_ID) commitSelect(UPLOAD_ID, null);
      else selectAsset(UPLOAD_ID);
    };
    img.onerror = () => window.alert('That file could not be read as an image.');
    img.src = url;
  };
  reader.readAsDataURL(file);
}

/** 시안 Edit panel 의 Frame · Background · Text 선택칸 (TEXT 입력이 붙은 시안은 그 아래에 둔다) */
function draftPickers(asset) {
  return `
      ${WINDOWS[asset.edition] ? `
      <div class="tb-window">
        <p class="tb-window-label">Frame</p>
        <div class="tb-window-grid" role="radiogroup" aria-label="Frame">
          ${WINDOWS[asset.edition].map(w => {
            const on = windowOf(asset.edition) === w.id;
            return `
            <button type="button" class="tb-window-opt${on ? ' on' : ''}" role="radio" aria-checked="${on}" data-window="${w.id}">
              <span class="tb-window-thumb"><img src="${ASSET_DIR}/${w.src}" alt="${esc(w.label)}" draggable="false" /></span>
              <span class="tb-window-name">${esc(w.label)}</span>
            </button>`;
          }).join('')}
        </div>
      </div>` : ''}
      ${DRAFT_PICKS(asset.edition).map(g => `
      <div class="tb-window">
        <p class="tb-window-label">${esc(g.label)}</p>
        <div class="tb-window-grid" role="radiogroup" aria-label="${esc(g.label)}">
          ${g.options.map(o => {
            const on = pickOf(asset.edition, g.kind) === o.id;
            return `
            <button type="button" class="tb-window-opt${on ? ' on' : ''}" role="radio" aria-checked="${on}" data-pick="${g.kind}" data-pick-id="${o.id}">
              <span class="tb-window-thumb tb-pick-${g.kind}">${o.src ? `<img src="${ASSET_DIR}/${o.src}" alt="${esc(o.label)}" draggable="false" />` : o.text ? `<span class="tb-pick-label">${esc(o.text)}</span>` : ''}</span>
              <span class="tb-window-name">${esc(o.label)}</span>
            </button>`;
          }).join('')}
        </div>
      </div>`).join('')}`;
}

function renderCanvas() {
  const hit = findAsset(state.selectedId);
  if (!hit) {
    $('#canvas').innerHTML = `
      <div class="tb-empty">
        <div>
          <p class="tb-empty-title">Canvas</p>
          <p>Pick an asset on the left to preview it.</p>
          <p>You can preview the image being edited.</p>
        </div>
      </div>`;
    return;
  }
  const { asset, group } = hit;
  if (asset.draft !== undefined && !asset.banner) {
    // 시안 — 한 장을 그대로 보인다. 아직 없으면 빈 박스
    const now = asset.library && libraryNow(asset.id);
    $('#canvas').innerHTML = `
      <div class="tb-preview">
        <div class="tb-preview-art"${asset.library ? ' id="libArt"' : ''} style="aspect-ratio:${draftRatio(asset)}">
          ${asset.library ? libraryArtHtml(asset) : asset.draft ? `<img src="${ASSET_DIR}/${asset.draft.src}" alt="${esc(asset.label)}" draggable="false" />` : `${IMAGE_ICON}<span>Artwork coming soon</span>`}
        </div>
        <div class="tb-preview-foot">
          <p class="name"${asset.library ? ' id="libName"' : ''}>${esc(now?.cellLabel || asset.label)}${now ? ` · ${esc(now.name)}` : ''}</p>
          <p class="meta">${metaOf(group, asset)}</p>
        </div>
      </div>
      ${channelPicker()}`;
    productEls.length = 0;
    return;
  }
  if (asset.pattern) {
    // Pattern — 미리보기는 시안 한 장. 실제 배치는 매체를 고르면 사이즈마다 새로 깐다
    $('#canvas').innerHTML = `
      <div class="tb-preview">
        <div class="tb-preview-art" style="aspect-ratio:${asset.pattern.w} / ${asset.pattern.h}">
          <img src="${ASSET_DIR}/${asset.pattern.src}" alt="${esc(asset.label)}" draggable="false" />
        </div>
        <div class="tb-preview-foot">
          <p class="name">${esc(asset.label)}</p>
          <p class="meta">${metaOf(group, asset)}</p>
        </div>
      </div>
      ${channelPicker()}`;
    productEls.length = 0;
    return;
  }
  if (asset.banner) {
    // 배너 컷 — view 창만큼 줌해서 보여 준다. 바탕 전체 크기 판을 창 밖으로 키워 놓고 당겨 넣어서
    // 글자 상자·끌기 좌표는 그대로 바탕 대비 비율로 쓴다
    const v = asset.view || { x: 0, y: 0, w: 1, h: 1 };
    const board = `width:${100 / v.w}%;height:${100 / v.h}%;left:${(-v.x / v.w) * 100}%;top:${(-v.y / v.h) * 100}%`;
    $('#canvas').innerHTML = `
      <div class="tb-preview">
        <div class="tb-preview-art" style="aspect-ratio:${viewRatio(asset)}">
          <canvas id="bannerView" hidden></canvas>
          <div class="tb-banner" style="${board}">
            <img src="${bannerSrc(asset)}" alt="${esc(asset.label)}" draggable="false" />
            <canvas id="bannerComp" width="${asset.banner.w}" height="${asset.banner.h}" hidden></canvas>
            <div class="tb-banner-overlay" id="bannerOverlay"><div class="tb-text-box" id="textBox" title="Drag to move"></div></div>
          </div>
        </div>
        <div class="tb-preview-foot">
          <p class="name">${esc(asset.label)}</p>
          <p class="meta">${metaOf(group, asset)}</p>
        </div>
      </div>
      ${channelPicker()}`;
    productEls.length = 0;
    return;
  }
  // 합성 바탕이 뜨기 전까지는 구워 둔 미리보기 이미지가 자리를 지킨다. full 컷은 박스를 원본 비율로
  const ratio = asset.size && (asset.view || asset.full) ? ` style="aspect-ratio:${viewRatio(asset)}"` : '';
  $('#canvas').innerHTML = `
    <div class="tb-preview">
      <div class="tb-preview-art"${ratio}>
        ${asset.art
          ? `<img src="${previewUrl(asset)}" alt="${esc(asset.label)}" draggable="false" />
             <div class="tb-scene" id="scene" hidden>
               <canvas id="comp"></canvas>
               <div class="overlay" id="overlay">
                 <canvas id="eraseView"></canvas>
                 <svg id="quadSvg" preserveAspectRatio="none"><polygon /></svg>
                 <div id="handles"></div>
                 <div id="brushCursor" hidden></div>
               </div>
             </div>
             ${asset.examples ? `
               <div class="tb-example-toggle" role="group" aria-label="Example">
                 ${asset.examples.map(k => `<button type="button" data-example="${k}"${state.preset[k] ? ' class="on"' : ''}>${EXAMPLE_LABEL[k]}</button>`).join('')}
               </div>` : ''}`
          : `${IMAGE_ICON}<span>Artwork coming soon</span>`}
      </div>
      <div class="tb-preview-foot">
        <p class="name">${esc(asset.label)}</p>
        <p class="meta">${metaOf(group, asset)}</p>
      </div>
    </div>
    ${channelPicker()}`;
  productEls.length = 0;
}

/**
 * 매체(Channel) 고르기 — 미리보기 아래 알약 버튼 (BF 빌더 OutputPicker 와 같은 모양).
 * 매체별 사이즈 작업 전이라 지금은 고르는 표시만 한다. 목록은 Sales Builder 매체 그대로.
 */
function channelPicker() {
  return `
    <div class="tb-channels">
      <p class="tb-channels-label">Channel</p>
      <div class="tb-channel-gate" id="channelGate">
        <p class="tb-channels-note">When you finish editing Copy and Design in the Edit panel on the right, press the button below to pick channels.</p>
        <button type="button" class="btn tb-channel-open" data-act="open-channels">Edit Image &amp; Copy</button>
      </div>
      <div class="tb-channels-body" id="channelBody">
      <div class="tb-channels-list">
        ${CHANNEL_ROWS.map(row => `
          <div class="tb-channels-row">
            ${row.map(c => `<button type="button" class="tb-channel${state.channels.includes(c.key) ? ' on' : ''}" data-channel="${c.key}">${esc(c.label)}</button>`).join('')}
          </div>`).join('')}
      </div>
      <p class="tb-channels-note tb-channels-ok-note">You can keep editing Copy and Design while you look at the channels. Press OK when it is final.</p>
      <button type="button" class="btn tb-channel-ok" data-act="confirm-channel" disabled>OK</button>
      <p class="tb-channels-note">For LG.com, files are downloaded to match the image upload guide — every size is exported without copy, CTA, and indicators (icons and disclaimer included).</p>
      </div>
    </div>
    <div class="tb-slots" id="slots" hidden></div>`;
}

/**
 * 매체 사이즈 미리보기 — 3 단계에서 고른 매체의 사이즈를 미리보기 아래에 모두 그린다 (lib/channelSlots.js).
 * Main Theme 은 Figma Main Theme 보드, Product Type 은 Product Type 보드 값. ALL 은 매체별로 묶어 다 보인다.
 * 바탕은 3000² 완성 컷 — Main Theme 은 Text 까지 그린 #bannerComp, Product Type 은 제품·오브젝트까지 합성한 #comp. 카피는 Copy 패널 값.
 * 화면에서는 사이즈마다 긴 변 360 안으로 줄여 보이고 (BF 처럼 한 비율로 줄이지 않는다 — 한눈에 다 보이게),
 * 캔버스도 보이는 크기 × 화면 배율로만 만든다 (원래 픽셀로 만들면 ALL 에서 수백 MB 가 된다)
 */
// 매체 사이즈 미리보기 — 매체 목록 전부 공개 (ALL 은 모든 매체를 이어 붙인다). 숨길 매체는 여기서 빼면 된다
const SHOW_SLOTS = true;
// LG.com 은 히어로 두 장(1920×720 → 720×960)을 맨 앞에
const HERO_PC = 'lgcom-ST0001-pc-1920x720', HERO_MO = 'lgcom-ST0001-mo-720x960';
const heroFirst = list => [...list.filter(s => s.key === HERO_PC), ...list.filter(s => s.key === HERO_MO), ...list.filter(s => s.key !== HERO_PC && s.key !== HERO_MO)];
const PUBLIC_SLOTS = new Set(CHANNEL_ROWS.flat().map(c => c.key).filter(k => k !== 'all'));
// 고른 매체를 채널별 사이즈 묶음으로 — 2 개 이상이면 위에 탭(All · 채널별)을 달아 한 채널씩도 볼 수 있다
function slotGroups(board) {
  const keys = chKeys()[0] === 'all' ? [...PUBLIC_SLOTS] : chKeys().filter(k => PUBLIC_SLOTS.has(k));
  const groups = keys.map(k => ({ k, label: CHANNEL_ROWS.flat().find(c => c.key === k)?.label || k, list: heroFirst(slotsForChannel(k, board)) })).filter(g => g.list.length);
  const tabbed = groups.length > 1;
  if (!tabbed || (state.slotTab !== 'all' && !groups.some(g => g.k !== undefined && g.k === state.slotTab))) state.slotTab = 'all';
  return { groups, tabbed, shown: groups.filter(g => state.slotTab === 'all' || g.k === state.slotTab) };
}
const slotTabsHtml = groups => `<div class="tb-slot-tabs" role="tablist">
  <button type="button" class="tb-slot-tab${state.slotTab === 'all' ? ' on' : ''}" role="tab" data-slot-tab="all">All <i>${groups.length}</i></button>
  ${groups.map(g => `<button type="button" class="tb-slot-tab${state.slotTab === g.k ? ' on' : ''}" role="tab" data-slot-tab="${g.k}">${esc(g.label)}${chKeys()[0] === 'all' ? '' : `<span class="tb-slot-x" data-channel="${g.k}" role="button" aria-label="Remove ${esc(g.label)}" title="Remove">×</span>`}</button>`).join('')}
</div>`;
let slotsQueued = false;
function renderSlots() {
  if (slotsQueued) return;
  slotsQueued = true;
  requestAnimationFrame(() => {
    slotsQueued = false;
    renderKvBanner(); // KV 미리보기(닷컴 배너)도 카피·에셋이 바뀔 때마다 다시 그린다
    const box = $('#slots');
    if (!box) return;
    const hit = findAsset(state.selectedId);
    const on = SHOW_SLOTS && state.step >= 2 && state.channels.length && hit && (hit.asset.banner || hit.asset.art || (hit.asset.library && libPicks(hit.asset.id).length));
    const pattern = hit?.asset.pattern ? { seed: state.copy.patternSeed } : null;
    box.hidden = !on;
    if (!on) return;
    if (hit.asset.draft !== undefined) {
      // 라이브러리 칸 — 위에서 넘겨 보는 에셋(libraryNow)으로 사이즈를 그린다. 에셋 이미지가 오면 여기서 drawSlot 에 넘긴다
      const now = hit.asset.library && libraryNow(hit.asset.id);
      const { groups, tabbed, shown } = slotGroups('main');
      const kv = kvOf(now);
      if (kv && groups.length) {
        // KV — Figma Banner 판처럼 매체 사이즈마다 KV 를 깔고 Copy 를 얹는다 (LG.com 히어로 두 장은 한 줄에 나란히)
        const slots = shown.flatMap(g => g.list);
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const avail = Math.min(1200, box.clientWidth || 900);
        const heroH = Math.min(720, (avail - 16) / (1920 / 720 + 720 / 960));
        const keys = `kv|${kv.id}|${dpr}|${Math.round(heroH)}|${state.slotTab}|${groups.map(g => g.k).join()}`;
        if (box.dataset.keys !== keys) {
          box.dataset.keys = keys;
          box.innerHTML = (tabbed ? slotTabsHtml(groups) : '') + slots.map((sl, i) => {
            const hero = sl.key === HERO_PC || sl.key === HERO_MO;
            const k = hero ? heroH / sl.h : Math.min(1, 360 / Math.max(sl.w, sl.h));
            const head = tabbed && state.slotTab === 'all' && sl.label !== slots[i - 1]?.label ? `<p class="tb-slots-group">${esc(sl.label)}</p>` : '';
            return `${head}
            <figure class="tb-slot">
              <canvas width="${Math.round(sl.w * k * dpr)}" height="${Math.round(sl.h * k * dpr)}" data-slot="${sl.key}" style="width:${sl.w * k}px"></canvas>
              <figcaption>${sl.key}</figcaption>
            </figure>${sl.key === HERO_MO ? '<div class="tb-slots-break"></div>' : ''}`;
          }).join('');
        }
        const img = kvArt(kv);
        slots.forEach(sl => box.querySelectorAll(`[data-slot="${sl.key}"]`).forEach(c => {
          const ctx = c.getContext('2d');
          ctx.setTransform(c.width / sl.w, 0, 0, c.height / sl.h, 0, 0);
          drawKvSlot(ctx, sl, kv, img);
        }));
        return;
      }
      if (!groups.length) {
        box.innerHTML = `<p class="tb-slots-empty">Channel sizes for ${now ? `<b>${esc(now.name)}</b>` : 'this visual'} are coming soon.</p>`;
        box.dataset.keys = '';
        return;
      }
      // 에셋 이미지가 오기 전까지는 사이즈 틀만 — 고른 매체마다 탭으로 넘겨 볼 수 있다
      const keys = `draft|${state.slotTab}|${groups.map(g => g.k).join()}`;
      if (box.dataset.keys !== keys) {
        box.dataset.keys = keys;
        box.innerHTML = (tabbed ? slotTabsHtml(groups) : '') + shown.map(g => `${tabbed && state.slotTab === 'all' ? `<p class="tb-slots-group">${esc(g.label)}</p>` : ''}${g.list.map(sl => {
          const k = Math.min(1, 240 / Math.max(sl.w, sl.h));
          return `<figure class="tb-slot"><div class="tb-slot-ph" style="width:${Math.round(sl.w * k)}px;height:${Math.round(sl.h * k)}px">${sl.w}×${sl.h}</div><figcaption>${sl.key}</figcaption></figure>`;
        }).join('')}`).join('');
      }
      return;
    }
    const board = hit.asset.banner || pattern ? 'main' : 'product';
    // 고른 매체마다 사이즈를 이어 붙인다 (ALL 은 모든 매체)
    const { groups, tabbed, shown } = slotGroups(board);
    const slots = shown.flatMap(g => g.list);
    if (!slots.length) {
      box.innerHTML = '<p class="tb-slots-empty">Sizes for this channel are coming soon.</p>';
      box.dataset.keys = '';
      return;
    }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    // LG.com 히어로 두 장(1920×720 · 720×960)은 같은 높이로 한 줄에 나란히 — 미리보기 폭에 꽉 차게
    const avail = Math.min(1200, box.clientWidth || 900);
    const heroH = Math.min(720, (avail - 16) / (1920 / 720 + 720 / 960));
    const keys = `${board}|${dpr}|${Math.round(heroH)}|${state.slotTab}|${groups.map(g => g.k).join()}|${slots.map(sl => sl.key).join()}`;
    if (box.dataset.keys !== keys) {
      box.dataset.keys = keys;
      box.innerHTML = (tabbed ? slotTabsHtml(groups) : '') + slots.map((sl, i) => {
        const hero = sl.key === HERO_PC || sl.key === HERO_MO;
        const k = hero ? heroH / sl.h : Math.min(1, 360 / Math.max(sl.w, sl.h));
        const head = tabbed && state.slotTab === 'all' && sl.label !== slots[i - 1]?.label ? `<p class="tb-slots-group">${esc(sl.label)}</p>` : '';
        return `${head}
        <figure class="tb-slot">
          <canvas width="${Math.round(sl.w * k * dpr)}" height="${Math.round(sl.h * k * dpr)}" data-slot="${sl.key}" style="width:${sl.w * k}px"></canvas>
          <figcaption>${sl.key}</figcaption>
        </figure>${sl.key === HERO_MO ? '<div class="tb-slots-break"></div>' : ''}`;
      }).join('');
    }
    const art = hit.asset.banner
      ? (state.banner?.assetId === state.selectedId ? $('#bannerComp') : null)
      : (state.bg?.assetId === state.selectedId ? $('#comp') : null);
    slots.forEach(sl => box.querySelectorAll(`[data-slot="${sl.key}"]`).forEach(c => {
      const ctx = c.getContext('2d');
      ctx.setTransform(c.width / sl.w, 0, 0, c.height / sl.h, 0, 0);
      drawSlot(ctx, sl, art, state.copy, hit.asset.tone, { pattern, ground: hit.asset.ground });
    }));
  });
}
// 사이즈 탭 — All 이면 고른 매체를 이어서, 채널 이름이면 그 채널 것만
document.addEventListener('click', e => {
  const t = e.target.closest?.('[data-slot-tab]');
  if (!t || e.target.closest('.tb-slot-x')) return; // × 는 매체를 빼는 것 — 매체 알약 핸들러가 처리한다
  state.slotTab = t.dataset.slotTab;
  $('#slots').dataset.keys = '';
  renderSlots();
});
// 배너 글꼴·로고가 늦게 읽히면 한 번 더
Promise.all([document.fonts.load('400 40px "Bodoni Moda"').catch(() => null), document.fonts.load('600 20px "LGEI Headline"'), document.fonts.load('400 20px "LGEI Text"'), document.fonts.load('600 20px "LGEI Text"'), logosReady()]).then(() => renderSlots());
onIconLoad(() => renderSlots());

// Copy · Design 카드를 읽기 전용으로 — inert 라 입력·체크·콤보·Reset 이 모두 막히고, 접고 펼치는 summary 는 그대로 눌린다
function lockCopyPanel(root, why = 'Final') {
  const groups = root.querySelectorAll('.cc-group');
  if (!groups.length) return;
  groups.forEach(g => g.querySelector('.cc-group-body')?.setAttribute('inert', ''));
  const note = document.createElement('p');
  note.className = 'cc-locked-note';
  note.textContent = why === 'Final'
    ? 'Final — Copy and Design are locked. Drag this asset back to Selected assets to change them.'
    : 'Copy and Design are locked.';
  groups[0].before(note);
}

function renderEdit() {
  const hit = findAsset(state.selectedId);
  if (!hit) {
    $('#editBody').innerHTML = '';
    return;
  }
  // 라이브러리 칸 — 에셋을 고르면 바로 목록 + Copy · Design (접힌 채로). 다 고친 뒤 미리보기 아래 Select Channel 을 눌러야 매체가 나온다.
  // 매체를 고른 뒤에는 그 매체 이름으로 "Applies to every ○○ size" 만 바뀌고 목록·카드는 그대로
  if (hit.asset.library) {
    // 지금 보는 에셋을 적어 둔다 — 다른 에셋으로 옮길 때 이 에셋의 매체·단계를 기억하려고 (syncViewedAsset)
    const viewing = libraryNow(hit.asset.id);
    if (viewing) lastViewed = { k: `${libKey(hit.asset.id)}:${viewing.id}`, libKey: libKey(hit.asset.id), id: viewing.id };
    const ch = (state.step >= 2 && channelInfo()) || { key: 'all', label: '' };
    $('#editBody').innerHTML = libraryListHtml(hit.asset) + renderCopyPanel(state.copy, ch, kvLogoPanelHtml(kvOf(viewing)));
    // 매체를 고른 뒤에도 Copy · Design 은 계속 고칠 수 있다 — 사이즈들을 보면서 다듬고, 마지막에 OK. OK 를 누른 뒤(Final)는 최종 이미지 확인이라 읽기만 된다
    // (펼쳐서 보는 건 가능). Selected assets 로 되돌리면 다시 고칠 수 있다
    if (nowIsFinal()) lockCopyPanel($('#editBody'), 'Final');
    return;
  }
  // 매체를 골라 3 단계에 있으면 Edit panel 은 그 매체의 Copy 패널 (BF Content Builder 와 같다)
  const channel = state.step >= 2 && channelInfo();
  if (channel) {
    $('#editBody').innerHTML = renderCopyPanel(state.copy, channel);
    return;
  }
  const { asset, group } = hit;
  if (asset.draft !== undefined && !asset.banner) {
    $('#editBody').innerHTML = `
      <div class="tb-edit-asset">
        <p class="name">${esc(asset.label)}</p>
        ${asset.plain ? (libPicks(asset.id).length ? `<p class="meta">${libPicks(asset.id).length} asset${libPicks(asset.id).length > 1 ? 's' : ''} picked · now ${esc(libraryNow(asset.id).name)} (${libIndex(asset.id) + 1}/${libPicks(asset.id).length})</p>` : '') : `<p class="meta">${metaOf(group, asset)}</p>`}
        ${asset.draft ? `<div class="tb-edit-frame" style="aspect-ratio:${draftRatio(asset)}"><img src="${ASSET_DIR}/${asset.draft.src}" alt="${esc(asset.label)}" draggable="false" /></div>` : ''}
        <p class="hint">${asset.draft ? 'Draft visual — editing tools come with the final artwork.' : 'Artwork coming soon.'}</p>
      </div>
      ${asset.library ? libraryListHtml(asset) : ''}
      ${asset.plain ? '' : draftPickers(asset)}
      ${asset.objects ? draftObjectPanel() : ''}`;
    return;
  }
  if (asset.pattern) {
    $('#editBody').innerHTML = `
      <div class="tb-edit-asset">
        <p class="name">${esc(asset.label)}</p>
        <p class="meta">${metaOf(group, asset)}</p>
        <div class="tb-edit-frame" style="aspect-ratio:${asset.pattern.w} / ${asset.pattern.h}"><img src="${ASSET_DIR}/${asset.pattern.src}" alt="${esc(asset.label)}" draggable="false" /></div>
        <p class="hint">Nothing to edit here. Press OK and pick a channel — for every size, the 2027 block and the pattern blocks are placed around your copy automatically.</p>
      </div>`;
    return;
  }
  if (asset.banner) {
    $('#editBody').innerHTML = `
      <div class="tb-edit-asset">
        <p class="name">${esc(asset.label)}</p>
        <p class="meta">${metaOf(group, asset)} · ${asset.size[0]} × ${asset.size[1]}</p>
        <div class="tb-edit-frame" style="aspect-ratio:${asset.banner.w} / ${asset.banner.h}"><img src="${bannerSrc(asset)}" alt="${esc(asset.label)}" draggable="false" /><canvas id="bannerFull" hidden></canvas></div>
        ${asset.custom ? '<p class="hint tb-upload-note">Your uploaded image is used as is. Press OK under the preview to pick channels.</p>' : ''}
      </div>
      ${asset.custom ? '' : BANNER_SECTIONS.map(sec => `
        <section class="tb-acc${state.open.has(sec.key) ? ' open' : ''}${PINNED.has(sec.key) ? ' pinned' : ''}" data-key="${sec.key}">
          <button type="button" class="tb-acc-head" aria-expanded="${state.open.has(sec.key)}">
            <span class="tb-acc-text">
              <span class="tb-acc-title">${esc(sec.title)}${sec.info ? infoDot(sec.info) : ''}</span>
              <span class="tb-acc-desc">${esc(sec.desc)}</span>
            </span>
            ${CHEVRON}
          </button>
          <div class="tb-acc-body"><div class="tb-acc-inner">${textLayersHtml()}</div></div>
        </section>`).join('')}
      ${asset.draft ? draftPickers(asset) : ''}${asset.objects ? draftObjectPanel() : ''}`;
    return;
  }
  $('#editBody').innerHTML = `
    <div class="tb-edit-asset">
      <p class="name">${esc(asset.label)}</p>
      <p class="meta">${metaOf(group, asset)}${asset.size ? ` · ${asset.size[0]} × ${asset.size[1]}` : ''}</p>
      ${asset.art ? `<div class="tb-edit-frame"${asset.full ? ` style="aspect-ratio:${asset.size[0]} / ${asset.size[1]}"` : ''}><img src="${frameUrl(asset)}" alt="${esc(asset.label)}" draggable="false" /><canvas id="frameView" hidden></canvas></div>` : ''}
    </div>
    ${EDIT_SECTIONS.filter(sec => !sec.hidden).map(sec => `
      <section class="tb-acc${state.open.has(sec.key) ? ' open' : ''}${PINNED.has(sec.key) ? ' pinned' : ''}" data-key="${sec.key}">
        <button type="button" class="tb-acc-head" aria-expanded="${state.open.has(sec.key)}">
          <span class="tb-acc-text">
            <span class="tb-acc-title">${esc(sec.title)}</span>
            ${sec.badge ? `<span class="tb-acc-badge">${esc(sec.badge)}</span>` : ''}
            <span class="tb-acc-desc">${esc(sec.desc)}</span>
          </span>
          ${CHEVRON}
        </button>
        <div class="tb-acc-body"><div class="tb-acc-inner">
          ${!asset.art
            ? '<div class="tb-acc-item"><div class="tb-acc-slot">Available once the artwork lands.</div></div>'
            : sec.key === 'product' ? productPanel() : SCENE_PANEL}
        </div></div>
      </section>`).join('')}`;
}

/**
 * 시안 Object 선택칸 — Christmas 의 Object 칸과 같은 모양 (On stage 목록 + Add object 목록).
 * 지금 시안은 합쳐진 한 장이라 미리보기에 얹지는 않고 고른 목록만 든다 — 확정 컷이 오면 무대 합성으로 잇는다
 */
const draftObjectPanel = () => {
  const placed = state.draftObjects.map(id => OBJECTS.find(o => o.id === id)).filter(Boolean);
  const full = placed.length >= MAX_OBJECTS;
  return `
    <div class="tb-window tb-draft-obj">
      <p class="tb-window-label">Object</p>
      ${placed.length ? `
      <div class="tb-obj-stage">
        <p class="tb-obj-head"><span>On stage</span><span class="tb-obj-count">${placed.length} / ${MAX_OBJECTS}</span></p>
        <div class="tb-draft-placed">
          ${placed.map((o, n) => `
            <div class="tb-draft-placed-item">
              <span class="tb-draft-placed-thumb"><img src="${ASSET_DIR}/${o.src}" alt="" draggable="false" /></span>
              <span class="tb-draft-placed-name">${esc(o.label)}</span>
              <button type="button" class="tb-draft-placed-remove" data-draft-drop="${n}" title="Remove">×</button>
            </div>`).join('')}
        </div>
      </div>` : ''}
      <p class="tb-obj-head tb-obj-lib-head"><span>Add object</span><span class="tb-obj-count">${full ? `Max ${MAX_OBJECTS}` : ''}</span></p>
      <div class="tb-objects${full ? ' full' : ''}">
        ${objectsFor().map(o => `
          <button type="button" class="tb-object" data-draft-object="${o.id}" title="${esc(o.label)}"${full ? ' disabled' : ''}>
            <img src="${ASSET_DIR}/${o.src}" alt="${esc(o.label)}" loading="lazy" draggable="false" />
          </button>`).join('')}
      </div>
      <p class="hint">Placeholder objects — they will be swapped for the final designs.</p>
    </div>`;
};

/**
 * Product & Object 박스 안 — Product Image / Object / Placement.
 * Shadow 패널(#fxPanel)은 하나만 두고, 고른 제품·오브젝트 줄 바로 아래로 옮겨 드롭다운처럼 펼친다 (placeFxPanel)
 */
const productPanel = () => `
  <div class="tb-acc-item">
    <p class="tb-acc-item-label">Product image${infoDot('product')}</p>
    <div class="list" id="productList"></div>
    <button type="button" class="btn ghost full" data-act="add-product">+ Add product</button>
    <p class="status" id="status"></p>
  </div>

  <div class="tb-acc-item">
    <p class="tb-acc-item-label">Object${infoDot('object')}</p>
    <div class="tb-obj-stage" id="objectStage" hidden>
      <p class="tb-obj-head"><span>On stage</span><span class="tb-obj-count" id="objectCount"></span></p>
      <div class="tb-placed" id="objectList"></div>
    </div>
    <p class="tb-obj-head tb-obj-lib-head"><span>Add object</span><span class="tb-obj-count" id="objectLibNote"></span></p>
    <div class="tb-objects" id="objectLib">
      ${objectsFor().map(o => `
        <button type="button" class="tb-object" data-object="${o.id}" title="${esc(o.label)}">
          <img src="${ASSET_DIR}/${o.src}" alt="${esc(o.label)}" loading="lazy" draggable="false" />
        </button>`).join('')}
    </div>
    <p class="hint">Pick an object to add it to the stage. On the preview, drag to move — click once to show the resize box, click the background to hide it.</p>
    <p class="status" id="objectStatus"></p>
  </div>

  <div id="fxPark" hidden></div>

  <div class="tb-fx-drop" id="fxPanel" hidden>

    <div class="field">
      <div class="field-row"><span>Surface</span></div>
      <div class="seg" data-seg="surface">
        <button type="button" data-v="floor">Floor</button>
        <button type="button" data-v="wall">Wall</button>
        <button type="button" data-v="both">Floor + Wall</button>
      </div>
      <p class="hint" id="surfaceHint"></p>
    </div>

    <div class="field">
      <div class="field-row"><span>Shadow direction</span></div>
      <div class="seg" data-seg="direction">
        <button type="button" data-v="left">↙ Left</button>
        <button type="button" data-v="center">Center</button>
        <button type="button" data-v="right">Right ↘</button>
      </div>
    </div>

    <div class="fx-card" data-show="floor" data-toggle="contact.on">
      <label class="fx-head"><input type="checkbox" data-fx="contact.on" /> Contact shadow</label>
      <label class="fx-slider"><span>Strength</span><input type="range" min="0" max="100" data-fx="contact.strength" /><output></output></label>
    </div>

    <div class="fx-card" data-show="floor" data-toggle="floor.on">
      <label class="fx-head"><input type="checkbox" data-fx="floor.on" /> Floor shadow</label>
      <label class="fx-slider"><span>Strength</span><input type="range" min="0" max="100" data-fx="floor.strength" /><output></output></label>
      <label class="fx-slider"><span>Softness</span><input type="range" min="0" max="100" data-fx="floor.softness" /><output></output></label>
      <label class="fx-slider"><span>Length</span><input type="range" min="0" max="100" data-fx="floor.length" /><output></output></label>
    </div>

    <div class="fx-card" data-show="wall">
      <p class="fx-head">Wall shadow</p>
      <label class="fx-slider"><span>Strength</span><input type="range" min="0" max="100" data-fx="wall.strength" /><output></output></label>
      <label class="fx-slider"><span>Depth</span><input type="range" min="0" max="100" data-fx="wall.depth" /><output></output></label>
      <label class="fx-slider"><span>Vertical</span><input type="range" min="-50" max="50" data-fx="wall.offsetY" /><output></output></label>
      <p class="hint">Depth = distance from the wall (product thickness). Vertical moves the shadow up (−) or down (+).</p>
    </div>

    <div class="fx-card" id="eraserCard">
      <p class="fx-head">Shadow eraser</p>
      <button id="eraseToggle" type="button" class="btn ghost full" data-act="erase-toggle">Paint to erase shadow</button>
      <div class="seg" id="eraseMode">
        <button type="button" data-v="erase">Erase</button>
        <button type="button" data-v="restore">Restore</button>
      </div>
      <label class="fx-slider"><span>Brush</span><input id="eraseSize" type="range" min="5" max="200" value="40" /><output></output></label>
      <button id="eraseClear" type="button" class="link" data-act="erase-clear">Clear erased areas</button>
      <p class="hint">Erased areas stay fixed on the background — move the product and they still block the shadow there.</p>
    </div>

    <div class="row">
      <button type="button" class="btn ghost" data-act="fx-reset">Reset</button>
      <button type="button" class="btn ghost" style="flex:1" data-act="fx-all">Apply to all</button>
    </div>
  </div>`;


/** Scene Color 박스 안 — studio.html 의 Screen infill / Color mood / Background objects 와 같은 구성. */
const SCENE_PANEL = `
  <div class="tb-acc-item" id="screenPanel">
    <div class="group-row">
      <p class="tb-acc-item-label">Screen area</p>
      <span class="fx-for"><b id="screenFor">Product 1</b></span>
    </div>
    <!-- 화면을 고르는 두 방법 — 지금 쓰는 쪽 카드에 불이 들어온다 -->
    <div class="tb-method" id="method1">
      <div class="tb-method-head"><span class="tb-method-num">1</span><p>Screen Select 1 <span>· Keep the product screen</span></p></div>
      <p class="hint">Click the TV screen on the canvas. The background takes its colors — the screen itself is kept as is.</p>
      <button id="sampleScreen" type="button" class="btn ghost full" data-act="sample-screen">Click the screen</button>
    </div>
    <div class="tb-method" id="method2">
      <div class="tb-method-head"><span class="tb-method-num">2</span><p>Screen Select 2 <span>· Mark the area by hand</span></p></div>
      <p class="hint">Click four corners on the canvas to mark the area yourself. The background takes the colors inside it — nothing is replaced. Drag the points to adjust.</p>
      <button id="setCorners" type="button" class="btn ghost full" data-act="set-corners">Set four points</button>
    </div>
    <button type="button" class="link tb-clear-screen" data-act="clear-screen">Clear screen</button>
    <p class="status" id="sceneStatus"></p>
  </div>

  <div class="tb-acc-item" id="moodPanel">
    <div class="group-row">
      <p class="tb-acc-item-label">Color mood</p>
      <!-- 물들이기 전/후 비교 — Before 는 원래 무대, 영역·설정은 그대로 남는다 -->
      <div class="seg tb-ba" data-mseg="on" title="Compare the background before and after coloring">
        <button type="button" data-v="before">Before</button>
        <button type="button" data-v="after">After</button>
      </div>
    </div>
    <p class="hint" id="moodSourceHint">Pick a screen area (Screen Select 1 or 2 above) to color the background from it.</p>
    <label class="fx-slider"><span>Strength</span><input type="range" min="0" max="100" data-m="strength" /><output></output></label>
    <label class="fx-slider"><span>Vividness</span><input type="range" min="0" max="100" data-m="vivid" /><output></output></label>
    <label class="fx-slider"><span>Object tint</span><input type="range" min="0" max="100" data-m="objectAmount" /><output></output></label>
    <label class="fx-slider"><span>Screen glow</span><input type="range" min="0" max="100" data-m="glow" /><output></output></label>
    <label class="fx-slider"><span>Center clear</span><input type="range" min="0" max="100" data-m="centerClear" /><output></output></label>
    <label class="fx-slider"><span>Floor tint</span><input type="range" min="0" max="100" data-m="floorAmount" /><output></output></label>
    <p class="hint">Object tint = how much the stands and props take the color. Center clear keeps the area around the screen clean; Floor tint colors the floor below the product.</p>
  </div>`;

/** Text 박스 안 — 글자 / 모양 / 자리 */
/**
 * TEXT 안 카피 칸들 — 칸마다 머리(이름 · 문구 · 접기)를 두고, 고친 칸만 펼쳐 TEXT_PANEL 을 넣는다 (입력칸은 늘 한 벌).
 * 둘째 칸은 지울 수 있다. 아래 + Add text 는 MAX_TEXTS 까지
 */
function textLayersHtml() {
  const layers = textLayers();
  const cur = Math.min(state.textIdx, layers.length - 1);
  return `${layers.map((t, i) => {
    const open = i === cur && state.textOpen;
    const sum = String(t.value || '').replace(/\s+/g, ' ').trim() || 'Empty';
    return `
    <div class="tb-tlayer${open ? ' open' : ''}${i === cur ? ' on' : ''}">
      <div class="tb-tlayer-head">
        <button type="button" class="tb-tlayer-toggle" data-tlayer="${i}" aria-expanded="${open}">
          <span class="tb-tlayer-name">Text ${i + 1}</span>
          <span class="tb-tlayer-sum">${esc(sum)}</span>
          ${CHEVRON}
        </button>
        ${i > 0 ? `<button type="button" class="tb-tlayer-del" data-act="text-remove" title="Remove text" aria-label="Remove text ${i + 1}">×</button>` : ''}
      </div>
      ${open ? `<div class="tb-tlayer-body">${TEXT_PANEL}</div>` : ''}
    </div>`;
  }).join('')}
    ${layers.length < MAX_TEXTS ? '<div class="tb-acc-item"><button type="button" class="btn ghost full tb-text-add" data-act="text-add">+ Add text</button></div>' : ''}`;
}

const TEXT_PANEL = `
  <div class="tb-acc-item" id="textPanel">
    <p class="tb-acc-item-label">Copy</p>
    <textarea class="tb-text-input" data-t="value" rows="2" spellcheck="false" placeholder="Type your text"></textarea>
    <p class="hint">Press Enter for a new line.</p>
    <div class="field">
      <div class="field-row"><span>Font</span></div>
      <select class="tb-select" data-t="font">${FONTS.map(f => `<option value="${f.key}">${esc(f.label)}</option>`).join('')}</select>
    </div>
  </div>

  <div class="tb-acc-item">
    <p class="tb-acc-item-label">Color</p>
    <div class="tb-swatches">
      ${TEXT_STYLES.map(s => `<button type="button" class="tb-swatch" data-tstyle="${s.key}" title="${s.label}" style="--a:${s.face[0]};--b:${s.face[2]}"></button>`).join('')}
      <label class="tb-swatch custom" data-tstyle="custom" title="Custom color"><input type="color" data-t="color" /></label>
    </div>
    <label class="fx-slider"><span>Gradient</span><span class="tb-range"><i class="tb-tick"></i><input type="range" min="0" max="200" data-t="gradient" /></span><output></output></label>
    <p class="hint">Gradient 0 is one flat color; higher blends light to dark from top to bottom.</p>
  </div>

  <div class="tb-acc-item">
    <p class="tb-acc-item-label">Size</p>
    <label class="fx-slider"><span>Size</span><span class="tb-range"><i class="tb-tick"></i><input type="range" min="1.5" max="40" step="0.1" data-t="size" /></span><output></output></label>
    <label class="fx-slider"><span>Width</span><span class="tb-range"><i class="tb-tick"></i><input type="range" min="30" max="200" data-t="width" /></span><output></output></label>
    <label class="fx-slider"><span>Spacing</span><span class="tb-range"><i class="tb-tick"></i><input type="range" min="-20" max="80" data-t="spacing" /></span><output></output></label>
    <label class="fx-slider"><span>Depth</span><span class="tb-range"><i class="tb-tick"></i><input type="range" min="0" max="200" data-t="depth" /></span><output></output></label>
  </div>

  <div class="tb-acc-item">
    <p class="tb-acc-item-label">Light &amp; shadow</p>
    <label class="fx-slider"><span>Light</span><span class="tb-range"><i class="tb-tick"></i><input type="range" min="0" max="200" data-t="light" /></span><output></output></label>
    <label class="fx-slider"><span>Floor shadow</span><span class="tb-range"><i class="tb-tick"></i><input type="range" min="0" max="200" data-t="floor" /></span><output></output></label>
    <label class="fx-slider"><span>Wall shadow</span><span class="tb-range"><i class="tb-tick"></i><input type="range" min="0" max="200" data-t="shadow" /></span><output></output></label>
    <p class="hint">Light adds a soft sheen from the top left. Floor shadow sits under the text; wall shadow falls behind it.</p>
    <button type="button" class="btn ghost full" data-act="text-reset">Reset text</button>
    <p class="hint">Drag the text on the canvas to move it.</p>
  </div>`;

/**
 * 에셋을 고르거나 풀 때 — 화면 뼈대를 다시 만들고 합성 바탕을 불러온다.
 * 합성 컷(Product Type)은 새 바탕·이미지를 다 준비한 다음에 한 번에 바꾼다 — 그 사이엔 지금 화면을 둔다
 * (뼈대를 먼저 비우면 라이트 ↔ 다크 전환이 깜빡이면서 두 번에 걸쳐 바뀐다)
 */
function selectAsset(id) {
  const hit = findAsset(id);
  const ticket = ++selectTicket;
  if (hit?.asset.art && !hit.asset.banner && !hit.asset.pattern && hit.asset.draft === undefined && state.bg?.assetId !== id && $('#canvas .tb-preview')) {
    const { asset } = hit;
    const urls = [previewUrl(asset), frameUrl(asset)];
    void Promise.all([prepareStage(asset), ...urls.map(u => loadImage(u).then(img => img.decode()).catch(() => null))])
      .then(([bg]) => { if (ticket === selectTicket) commitSelect(id, bg); });
    return;
  }
  commitSelect(id, null);
}
let selectTicket = 0;

function commitSelect(id, bg) {
  if (id && videoActive()) closeVideo(); // 이미지 에셋(업로드 포함)을 고르면 영상 모드를 닫는다
  // 다른 비주얼 타입(Main Theme ↔ Product Type)으로 바꾸면 2 단계(Image Edit)부터 — 새 이미지를 먼저 손보게.
  // 같은 타입의 Light ↔ Dark 는 보던 단계 그대로. 카피(state.copy)와 고른 매체는 어느 쪽이든 그대로 둔다
  const prevGroup = findAsset(state.selectedId)?.group.key;
  const nextGroup = findAsset(id)?.group.key;
  const sameType = prevGroup && prevGroup === nextGroup;
  state.selectedId = id;
  // 에디션은 고른 칸을 따른다 (탭은 없앴다) — 파일 이름·Lunar 오브젝트·글자 기본값이 이걸 본다
  const nextEdition = findAsset(id)?.asset.edition;
  if (nextEdition && nextEdition !== state.edition) { state.edition = nextEdition; renderEdition(); }
  if (bg) applyStage(bg);
  state.step = state.channels.length && sameType ? Math.max(state.step, 1) : 1;
  // KV 라이브러리 칸은 고르자마자 3 단계(Select Channel) — 매체 목록이 바로 보이고 LG.com 이 골라져 있다 (2026-12-22 요청)
  if (findAsset(id)?.asset.library && state.step < 2) {
    if (!state.channels.length) state.channels = [DEFAULT_CHANNEL];
    state.step = 2;
  }
  state.erasing = false;
  state.sampling = false;
  state.picking = null;
  state.pickPts = [];
  renderSteps();
  renderPalette();
  renderCanvas();
  const hit = findAsset(id);
  // 배너 컷은 Text 박스를 펼쳐 둔다 — 고르자마자 글자를 고칠 수 있게 (PINNED 라 접히지도 않는다)
  if (hit?.asset.banner) state.texts[hit.asset.base] ??= newText(hit.asset, carryText(hit.asset));
  PINNED.forEach(k => state.open.add(k));
  renderEdit();
  buildProductList();
  update();
  if (hit?.asset.banner) void loadBanner(hit.asset);
  else if (hit?.asset.art && !hit.asset.pattern && hit.asset.draft === undefined) void loadStage(hit.asset);
}

/** 합성 바탕(원본 해상도)을 읽고 그늘색 지도까지 만들어 둔다. */
async function loadStage(asset) {
  if (state.bg?.assetId === asset.id) return showScene();
  const bg = await prepareStage(asset);
  if (!bg || state.selectedId !== asset.id) return; // 읽는 사이 다른 에셋을 골랐다
  applyStage(bg);
  showScene();
}

/** 바탕을 읽어 그늘색 지도·속 오브젝트까지 만든다 — state 는 건드리지 않는다 (실패하면 null) */
async function prepareStage(asset) {
  try {
    const img = await loadImage(stageUrl(asset));
    const w = img.naturalWidth, h = img.naturalHeight;
    const px = createBackground(img);
    const bg = { assetId: asset.id, id: Date.now(), w, h, px };
    // 색 보정이 읽을 형태 (readImage 와 같은 모양)
    bg.scene = { canvas: img, w, h, data: new ImageData(new Uint8ClampedArray(px.data), w, h) };
    // 단상·소품 같은 배경 속 오브젝트를 바로 한 번 나눠 둔다
    bg.objects = detectObjects(bg.scene, null);
    return bg;
  } catch (err) {
    console.error(err);
    setStatus(`Could not load the stage image: ${err.message}`, true);
    return null;
  }
}

function applyStage(bg) {
  // 지운 자리는 배경 좌표라 다른 배경에서는 의미가 없다
  if (state.bg) state.slots.forEach(s => { s.eraser = null; });
  const { objects, ...rest } = bg;
  state.bg = rest;
  // 예시로 미리 지워 둔 자리는 새 바탕에서도 다시 칠한다 (라이트·다크 바탕은 같은 구도)
  state.slots.forEach(applyPresetErase);
  state.objects = objects;
  state.objVersion++;
}

/** 합성 캔버스를 바탕 크기로 맞추고 미리보기 창만큼 잘라 보이게 놓는다. */
function showScene() {
  const scene = $('#scene');
  if (!scene || !state.bg) return;
  const { w, h } = state.bg;
  for (const c of [$('#comp'), $('#eraseView')]) { c.width = w; c.height = h; }
  // 박스(= 창) 기준 %로 장면 전체를 키워 놓고 창 위치만큼 당긴다
  const win = previewWindow();
  Object.assign(scene.style, {
    width: `${(w / win.w) * 100}%`,
    height: `${(h / win.h) * 100}%`,
    left: `${(-win.x / win.w) * 100}%`,
    top: `${(-win.y / win.h) * 100}%`,
  });
  scene.hidden = false;
  update();
}

// ── 갱신 (제품·설정이 바뀔 때 — 뼈대는 그대로 두고 값만 맞춘다) ─────────

const productEls = [];

function update() {
  renderSteps();
  if (videoActive()) return; // 영상 모드 — 다운로드 버튼은 videoMode 가 맞춘다
  const isPattern = !!findAsset(state.selectedId)?.asset.pattern;
  const isDraft = findAsset(state.selectedId)?.asset.draft !== undefined;
  $('#download').disabled = allFinal() ? exporting : exporting || isDraft || (isPattern ? !(state.step >= 2 && state.channels.length) : state.banner?.assetId === state.selectedId ? false : !state.bg || state.bg.assetId !== state.selectedId);
  // 3 단계에서 매체를 고르면 사이즈 묶음(ZIP), 아니면 원본 한 장(PNG) — 받는 중에는 몇 장째인지 (블프 빌더와 같다)
  if (!exporting) $('#downloadLabel').textContent = allFinal() || (state.step >= 2 && state.channels.length && SHOW_SLOTS) ? 'Download ZIP' : 'Download PNG';
  syncText();
  syncHandles();
  syncProductList();
  placeFxPanel();
  syncFxPanel();
  syncScene();
  scheduleDraw();
  renderSlots();
}

function pct(v, total) { return `${(v / total) * 100}%`; }

// 크기 조절 상자 네 모서리 — 끌면 맞은편 모서리를 붙든 채 원래 비율로만 커지고 작아진다
const RESIZE_KNOBS = ['nw', 'ne', 'sw', 'se'].map(c => `<i class="tb-rs" data-c="${c}"></i>`).join('') +
  '<i class="tb-rs-del" title="Delete" aria-label="Delete"></i>'; // 오른쪽 위 빨간 동그라미 — 누르면 바로 지운다

/** 캔버스가 그린 제품 위에 얹는 투명 손잡이 — 끌어서 옮긴다. 고른 것에는 크기 조절 상자(.guide)를 띄운다 */
function syncHandles() {
  const overlay = $('#overlay');
  if (!overlay) return;
  const n = state.slots.length;
  while (productEls.length < n) {
    const el = document.createElement('div');
    el.className = 'product';
    overlay.append(el);
    productEls.push(el);
  }
  while (productEls.length > n) productEls.pop().remove();
  state.slots.forEach((slot, i) => {
    const el = productEls[i];
    const r = productRect(slot);
    el.hidden = !r;
    if (!r) return;
    el.dataset.i = i;
    el.classList.toggle('active', i === state.active);
    el.classList.toggle('guide', state.guide && i === state.active);
    if (!el.firstChild) el.innerHTML = RESIZE_KNOBS;
    el.style.setProperty('--c', colorOf(i));
    const { w, h } = state.bg;
    Object.assign(el.style, { left: pct(r.x, w), top: pct(r.y, h), width: pct(r.w, w), height: pct(r.h, h) });
  });
  overlay.classList.toggle('erasing', state.erasing);
}

/**
 * 제품 행 목록 + 놓인 오브젝트 목록 — 슬롯 수가 바뀔 때만 다시 만든다 (입력 중인 URL 이 날아가지 않게).
 * data-i 는 state.slots 의 자리, 화면에 보이는 번호는 종류별 번호.
 */
function buildProductList() {
  const list = $('#productList');
  if (!list) return;
  $('#fxPark')?.append($('#fxPanel'));
  const products = slotsOf('product');
  list.innerHTML = products.map(i => state.slots[i]).map((slot, n) => {
    const i = products[n];
    return `
    <div class="item product-row" data-i="${i}">
      <div class="thumb">
        <span class="tag" style="--c:${colorOf(i)}">${n + 1}</span>
        <img alt="" hidden />
        <div class="thumb-actions" hidden>
          <button type="button" class="edit" data-act="edit" title="Edit (brush + crop)">Edit</button>
          <button type="button" class="remove" data-act="remove" title="Remove">×</button>
        </div>
      </div>
      <div class="product-inputs">
        <form class="row url-form">
          <input type="url" placeholder="LG.com product URL" value="${esc(slot.url)}" required />
          <button type="submit">Import</button>
        </form>
        <div class="row">
          <label class="file-btn ghost-btn">Upload<input type="file" accept="image/*" /></label>
          <button type="button" class="link change" data-act="change" hidden>Change from imported images</button>
          ${products.length > 1 ? '<button type="button" class="link tb-drop-slot" data-act="drop-slot">Delete</button>' : ''}
        </div>
        <p class="muted meta"></p>
      </div>
      ${SHADOW_HEAD}
    </div>`;
  }).join('');

  // 놓인 것(On stage)과 고르는 목록(Add object)을 나눠 보인다 — 다 차면 목록을 흐리게
  const placed = slotsOf('object');
  $('#objectStage').hidden = !placed.length;
  $('#objectCount').textContent = `${placed.length} / ${MAX_OBJECTS}`;
  $('#objectLib').classList.toggle('full', placed.length >= MAX_OBJECTS);
  $('#objectLibNote').textContent = placed.length >= MAX_OBJECTS ? `Max ${MAX_OBJECTS}` : '';
  $('#objectList').innerHTML = placed.map((i, n) => `
    <div class="tb-placed-item" data-i="${i}">
      <div class="tb-placed-row">
        <button type="button" class="tb-placed-pick" data-tab="${i}" title="${esc(state.slots[i].object.label)}">
          <img src="${ASSET_DIR}/${state.slots[i].object.src}" alt="${esc(state.slots[i].object.label)}" draggable="false" />
          <span class="tag" style="--c:${colorOf(i)}">${n + 1}</span>
        </button>
        <span class="tb-placed-name">${esc(state.slots[i].object.label)}</span>
        <button type="button" class="tb-placed-remove" data-act="drop-object" title="Remove">×</button>
      </div>
      ${SHADOW_HEAD}
    </div>`).join('');
  placeFxPanel();
}

/** 제품·오브젝트 줄 아래 Shadow 드롭다운 머리 — 누르면 그 줄을 고르고 #fxPanel 을 그 아래로 펼친다 */
const SHADOW_HEAD = `<button type="button" class="tb-fx-head" data-act="fx-open"><span>Shadow</span>${CHEVRON}</button><div class="tb-fx-slot"></div>`;

/**
 * Shadow 패널을 고른 줄 아래로 옮긴다. 줄 목록을 다시 만들기 전에는 박스 끝 자리(#fxPark)로 빼 둬야 같이 지워지지 않는다
 * state.fxOpen 이면 고른 슬롯(state.active)의 줄에서 펼친다
 */
function placeFxPanel() {
  const panel = $('#fxPanel');
  if (!panel) return;
  const row = document.querySelector(`.product-row[data-i="${state.active}"], .tb-placed-item[data-i="${state.active}"]`);
  document.querySelectorAll('.tb-fx-head').forEach(h => {
    const open = state.fxOpen && h.closest('[data-i]') === row;
    h.classList.toggle('open', open);
    h.setAttribute('aria-expanded', open);
  });
  const home = state.fxOpen && row ? row.querySelector('.tb-fx-slot') : $('#fxPark');
  if (panel.parentElement !== home) home.append(panel);
  panel.hidden = !(state.fxOpen && row);
}

function syncProductList() {
  const list = $('#productList');
  if (!list) return;
  list.querySelectorAll('.item').forEach(row => {
    const p = state.slots[Number(row.dataset.i)]?.product;
    const img = row.querySelector('.thumb img');
    img.hidden = !p;
    if (p && img.getAttribute('src') !== p.src) img.src = p.src;
    row.querySelector('.thumb-actions').hidden = !p;
    row.querySelector('.change').hidden = !(p?.images?.length);
    row.querySelector('.meta').textContent = p?.meta ? [p.meta.name, p.meta.model].filter(Boolean).join(' · ') : '';
  });
  const add = $('[data-act="add-product"]');
  if (add) add.disabled = slotsOf('product').length >= MAX_PRODUCTS;
  document.querySelectorAll('.tb-placed-item').forEach(el => el.classList.toggle('on', Number(el.dataset.i) === state.active));
}

// ── 합성 그리기 ───────────────────────────────────────────

let drawQueued = false;
function scheduleDraw() {
  if (drawQueued) return;
  drawQueued = true;
  requestAnimationFrame(() => {
    drawQueued = false;
    const comp = $('#comp');
    if (!state.bg || !comp || state.bg.assetId !== state.selectedId) return;
    paint(comp.getContext('2d'));
    // Edit panel 프레임은 같은 합성의 전체를 줄여 보여준다.
    // 크기는 그릴 때마다 맞춘다 — 단계를 오가며 Edit panel 을 다시 그리면 캔버스가 기본 300×150 으로 새로 생겨 찌그러졌다
    const frame = $('#frameView');
    if (frame) {
      const fh = Math.round((800 * state.bg.h) / state.bg.w);
      if (frame.width !== 800 || frame.height !== fh) { frame.width = 800; frame.height = fh; }
      frame.getContext('2d').drawImage(comp, 0, 0, frame.width, frame.height);
      if (frame.hidden) {
        frame.hidden = false;
        frame.previousElementSibling.hidden = true;
      }
    }
    drawEraseView();
  });
}

/** 최종 이미지를 ctx 에 그린다. 화면과 다운로드가 같이 쓴다. */
function paint(ctx) {
  const items = state.slots
    .map(slot => ({ slot, rect: productRect(slot) }))
    .filter(({ slot, rect }) => rect && slot.product.img)
    .map(({ slot, rect }) => {
      const scr = screenLayer(slot, rect);
      return {
        image: slot.product.img, rect, fx: slot.fx, eraser: slot.eraser,
        glow: scr && scr.glow && { canvas: scr.glow, x: Math.round(rect.x) - scr.pad, y: Math.round(rect.y) - scr.pad },
      };
    });
  drawComposite(ctx, coloredBackground() || state.bg.px, items, {
    // 화면 빛은 배경 위·그림자와 제품 아래에 번진다
    afterBackground: c => {
      if (!state.mood.on || !state.mood.glow) return;
      c.globalCompositeOperation = 'screen';
      c.globalAlpha = state.mood.glow / 100;
      for (const it of items) if (it.glow) c.drawImage(it.glow.canvas, it.glow.x, it.glow.y);
    },
  });
}

// ── 배너 텍스트 ───────────────────────────────────────────

/** 지금 고른 배너 컷의 텍스트 설정 (배너가 아니면 null) */
/** 지금 Main Theme 의 글자 기본값 하나 (Reset text 가 돌아가는 값) */
function textDefault(k) {
  const hit = findAsset(state.selectedId);
  if (!hit?.asset.banner) return null;
  return (state.textIdx === 1 && textLayers()[1] ? newText2(hit.asset) : newText(hit.asset))[k];
}

/** 카피 레이어 — 최대 2 개. 첫째는 state.texts[base], 둘째는 state.texts[base + TEXT2] */
const TEXT2 = '#2';
const MAX_TEXTS = 2;
function textLayers() {
  const hit = findAsset(state.selectedId);
  if (!hit?.asset.banner) return [];
  return [state.texts[hit.asset.base], state.texts[hit.asset.base + TEXT2]].filter(Boolean);
}
/** 두 번째 카피 기본값 — 첫째와 같은 모양, 문구는 2027, 자리는 첫째 아래 */
function newText2(asset) {
  const first = state.texts[asset.base] || newText(asset);
  return { ...newText(asset), value: '2027', x: first.x, y: Math.min(0.9, first.y + 0.4) };
}

function activeText() {
  const list = textLayers();
  return list[Math.min(state.textIdx, list.length - 1)] || null;
}

/** 배너 바탕을 읽는다. 글꼴도 같이 기다려야 첫 그림부터 제 글꼴로 나온다. */
async function loadBanner(asset) {
  try {
    const t = state.texts[asset.base];
    const [img] = await Promise.all([
      loadImage(bannerSrc(asset)),
      document.fonts.load(fontSpec(t, 64), t.value).catch(() => null),
    ]);
    if (state.selectedId !== asset.id) return;
    state.banner = { assetId: asset.id, img, w: img.naturalWidth, h: img.naturalHeight };
    update();
  } catch (err) {
    console.error(err);
  }
}

/** 텍스트 한 덩어리의 크기 (회전 전, 바탕 픽셀). 줄마다 가운데 정렬 */
function measureText(ctx, t, H) {
  const px = (t.size / 100) * H;
  ctx.font = fontSpec(t, px);
  ctx.letterSpacing = `${(t.spacing / 100) * px}px`;
  const lines = String(t.value || '').split('\n');
  const lh = px * 1.08;
  const w = Math.max(1, ...lines.map(l => ctx.measureText(l).width));
  return { px, lines, lh, w, h: lh * lines.length };
}

/**
 * 바탕 위에 텍스트를 그린다 — 화면과 다운로드가 같이 쓴다.
 * 순서: 그림자 → 두께(뒤에서 앞으로 겹쳐 쌓기) → 앞면 그라데이션 → 윗가장자리 하이라이트
 */
function drawBannerText(ctx, t, W, H) {
  if (!String(t.value || '').trim()) return;
  // 그림자 흐림·거리는 변환을 안 따라가서 화면 배율만큼 곱한다 (미리보기 창은 키워서 그린다)
  const k = Math.hypot(ctx.getTransform().a, ctx.getTransform().b);
  ctx.save();
  const m = measureText(ctx, t, H);
  const col = textColors(t);
  ctx.translate(t.x * W, t.y * H);
  ctx.rotate((t.rotate * Math.PI) / 180);
  ctx.transform(1, 0, Math.tan((-t.slant * Math.PI) / 180), 1, 0, 0);
  // 글자 폭 — 글자 하나하나를 가로로 늘이고 줄인다 (100 = 원래 폭). 높이는 그대로
  ctx.scale((t.width ?? 100) / 100, 1);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const y0 = -m.h / 2 + m.lh / 2;
  const each = fn => m.lines.forEach((l, i) => fn(l, y0 + i * m.lh));
  // 두께는 아래·조금 오른쪽으로 — 원래 컷의 빛이 왼쪽 위에서 온다
  const steps = Math.round((t.depth / 100) * m.px * 0.09);
  const dir = { x: 0.35, y: 0.94 };

  // 바닥 그림자 — 글자 덩어리 아래에 납작한 타원 (정면 글자가 바닥에 서 있는 느낌)
  const floor = t.floor ?? 0;
  if (floor > 0) {
    ctx.save();
    const fy = m.h / 2 + m.px * 0.06, rx = (m.w / 2) * 1.05, ry = m.px * 0.09;
    ctx.translate(0, fy);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, `rgba(40, 25, 15, ${(floor / 100) * 0.55})`);
    g.addColorStop(0.55, `rgba(40, 25, 15, ${(floor / 100) * 0.25})`);
    g.addColorStop(1, 'rgba(40, 25, 15, 0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  // 벽 그림자 — KV 2027 처럼 또렷하게: 글자 모양이 살아 있는 짧은 그림자(가까운 층) + 아주 옅은 번짐(먼 층).
  // 빛이 왼쪽 위에서 와서 오른쪽 아래로 떨어진다. 그림자만 남기려고 글자는 판 밖에 그리고 offset 으로 끌어온다
  if (t.shadow > 0) {
    const a = t.shadow / 100;
    const reach = Math.max(1, a); // 100 을 넘기면 진해지면서 조금 더 멀리 떨어진다
    const far = 100000;
    const layers = [
      { blur: 0.06, dx: 0.045 * reach, dy: 0.06 * reach, alpha: Math.min(1, 0.22 * a) }, // 먼 층 — 살짝만 번진다
      { blur: 0.012, dx: 0.022 * reach, dy: 0.03 * reach, alpha: Math.min(1, 0.5 * a) }, // 가까운 층 — 글자 가장자리가 보이는 그림자
    ];
    for (const L of layers) {
      ctx.save();
      ctx.shadowColor = `rgba(60, 40, 25, ${L.alpha})`;
      ctx.shadowBlur = m.px * L.blur * k;
      ctx.shadowOffsetX = (m.px * L.dx + far) * k;
      ctx.shadowOffsetY = m.px * L.dy * k;
      ctx.fillStyle = '#000';
      each((l, y) => ctx.fillText(l, -far, y));
      ctx.restore();
    }
  }
  ctx.fillStyle = col.side;
  for (let i = steps; i >= 1; i--) each((l, y) => ctx.fillText(l, i * dir.x, y + i * dir.y));

  // 앞면 — Gradient 0 이면 가운데 색 한 가지, 100 이면 위 밝게 → 아래 어둡게 세 단계
  const gk = (t.gradient ?? 100) / 100;
  const stops = [col.face[0], col.face[1], col.face[2]].map(c => mixHex(col.face[1], c, gk));
  // 빛감·하이라이트는 글자 안쪽에만 — 따로 판에 그려 붙인다 (바탕 위에 source-atop 하면 바탕까지 밝아진다)
  const light = (t.light ?? 0) / 100;
  const pad = m.px;
  const lw = Math.ceil((m.w + pad * 2) * k), lh = Math.ceil((m.h + pad * 2) * k);
  const lay = document.createElement('canvas');
  lay.width = Math.max(1, lw); lay.height = Math.max(1, lh);
  const lc = lay.getContext('2d');
  lc.scale(k, k);
  lc.translate(m.w / 2 + pad, m.h / 2 + pad);
  lc.font = ctx.font; lc.letterSpacing = ctx.letterSpacing;
  lc.textAlign = 'center'; lc.textBaseline = 'middle';
  m.lines.forEach((l, i) => {
    const y = y0 + i * m.lh;
    const g = lc.createLinearGradient(0, y - m.px * 0.45, 0, y + m.px * 0.45);
    g.addColorStop(0, stops[0]); g.addColorStop(0.5, stops[1]); g.addColorStop(1, stops[2]);
    lc.fillStyle = g;
    lc.fillText(l, 0, y);
  });
  if (light > 0) {
    lc.globalCompositeOperation = 'source-atop';
    // 왼쪽 위에서 오는 빛 — 비스듬한 흰 광택
    const sh = lc.createLinearGradient(-m.w / 2, -m.h / 2, m.w / 2, m.h / 2);
    sh.addColorStop(0, `rgba(255,255,255,${light * 0.55})`);
    sh.addColorStop(0.45, `rgba(255,255,255,${light * 0.12})`);
    sh.addColorStop(1, 'rgba(255,255,255,0)');
    lc.fillStyle = sh;
    lc.fillRect(-m.w / 2 - pad, -m.h / 2 - pad, m.w + pad * 2, m.h + pad * 2);
    // 윗가장자리 하이라이트 — 종이·금속 모서리처럼
    lc.strokeStyle = `rgba(255,255,255,${light * 0.7})`;
    lc.lineWidth = Math.max(1, m.px * 0.014);
    m.lines.forEach((l, i) => lc.strokeText(l, -m.px * 0.008, y0 + i * m.lh - m.px * 0.012));
  }
  ctx.save();
  ctx.scale(1 / k, 1 / k);
  ctx.drawImage(lay, -(m.w / 2 + pad) * k, -(m.h / 2 + pad) * k);
  ctx.restore();
  ctx.restore();
}

function paintBanner(ctx) {
  const { img, w, h } = state.banner;
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  for (const t of textLayers()) drawBannerText(ctx, t, w, h);
}

/** Text 패널 값 · 캔버스 위 끌기 상자를 맞추고 다시 그린다. */
function syncText() {
  const t = activeText();
  if (!t) return;
  const panel = $('#textPanel')?.closest('.tb-acc-inner');
  if (panel) {
    panel.querySelectorAll('[data-t]').forEach(input => {
      const v = t[input.dataset.t];
      // 입력 중인 칸은 건드리지 않는다 — 커서가 튀지 않게
      if (document.activeElement !== input && String(input.value) !== String(v)) input.value = v;
      if (input.type === 'range') {
        input.closest('.fx-slider').querySelector('output').textContent = v;
        // 기본값 자리 — 세로 막대
        const d = textDefault(input.dataset.t);
        input.parentElement.querySelector('.tb-tick').style.setProperty('--p', (d - input.min) / (input.max - input.min));
      }
    });
    panel.querySelectorAll('[data-tstyle]').forEach(b => b.classList.toggle('on', b.dataset.tstyle === t.style));
    panel.querySelector('.tb-swatch.custom').style.setProperty('--c', t.color);
  }
  const ov = $('#bannerOverlay');
  const comp = $('#bannerComp');
  if (!ov || !comp || state.banner?.assetId !== state.selectedId) return;
  const { w: W, h: H } = state.banner;
  // 카피 레이어마다 끌기 상자 하나 — 누르면 그 레이어를 고르고 끈다
  const layers = textLayers();
  while (ov.children.length < layers.length) ov.insertAdjacentHTML('beforeend', '<div class="tb-text-box" title="Drag to move"></div>');
  [...ov.children].forEach((box, i) => {
    const tx = layers[i];
    box.dataset.layer = i;
    box.id = i === Math.min(state.textIdx, layers.length - 1) ? 'textBox' : '';
    if (!tx) { box.hidden = true; return; }
    const m = measureText(comp.getContext('2d'), tx, H);
    const pad = m.px * 0.12;
    Object.assign(box.style, {
      left: pct(tx.x * W, W), top: pct(tx.y * H, H),
      width: pct((m.w * (tx.width ?? 100)) / 100 + pad * 2, W), height: pct(m.h + pad * 2, H),
      transform: `translate(-50%, -50%) rotate(${tx.rotate}deg) skewX(${-tx.slant}deg)`,
    });
    box.hidden = !String(tx.value || '').trim();
  });
  $('#bannerOverlay').classList.toggle('guides', state.open.has('text'));
  $('#bannerOverlay').classList.toggle('locked', state.step !== 1);
  paintBanner(comp.getContext('2d'));
  paintBannerView();
  // Edit panel — 같은 그림을 줄여서 전체로
  const full = $('#bannerFull');
  if (full) {
    const k = Math.min(1, 1200 / Math.max(W, H));
    if (full.width !== Math.round(W * k)) { full.width = Math.round(W * k); full.height = Math.round(H * k); }
    full.getContext('2d').drawImage(comp, 0, 0, full.width, full.height);
    if (full.hidden) { full.hidden = false; full.previousElementSibling.hidden = true; }
  }
}

/**
 * 캔버스 미리보기 — 원본 판(3000²)을 줄였다 키웠다 하면 글자가 뭉개지므로, 보이는 창만 화면 픽셀(× devicePixelRatio)로 바로 그린다.
 * 원본 판(#bannerComp)은 다운로드·Edit panel 용으로 숨겨 둔다.
 */
function paintBannerView() {
  const view = $('#bannerView');
  const asset = findAsset(state.selectedId)?.asset;
  if (!view || !asset || !state.banner) return;
  const { w: W, h: H } = state.banner;
  const v = asset.view || { x: 0, y: 0, w: 1, h: 1 };
  const box = view.parentElement;
  const cw = Math.round(box.clientWidth * (window.devicePixelRatio || 1));
  const ch = Math.round(box.clientHeight * (window.devicePixelRatio || 1));
  if (!cw || !ch) return;
  if (view.width !== cw || view.height !== ch) { view.width = cw; view.height = ch; }
  const ctx = view.getContext('2d');
  const s = cw / (v.w * W);
  ctx.setTransform(s, 0, 0, s, -v.x * W * s, -v.y * H * s);
  ctx.imageSmoothingQuality = 'high';
  paintBanner(ctx);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (view.hidden) { view.hidden = false; $('.tb-banner img')?.setAttribute('hidden', ''); }
}
window.addEventListener('resize', () => { paintBannerView(); renderSlots(); });

/** 글꼴을 바꾸면 읽힌 뒤에 한 번 더 그린다 (처음 쓰는 글꼴은 바로는 없다) */
function ensureFont(t) {
  document.fonts.load(fontSpec(t, 64), t.value || 'A').then(() => update()).catch(() => {});
}

// ── 제품 가져오기 ─────────────────────────────────────────

/**
 * 팝업 흐름 하나를 돌려 슬롯에 넣는다. 취소하면 아무것도 안 바꾼다.
 * keep 을 주면 결과에 빠진 정보(메타·이미지 목록)를 이전 것에서 이어받는다.
 */
async function runImport(i, flow, keep) {
  setStatus('');
  try {
    const out = await flow();
    if (!out) return;
    const slot = state.slots[i];
    if (!slot) return; // 그새 슬롯을 지웠다
    // 합성 엔진은 이미지 요소로 그리므로 미리 디코드해 둔다
    const img = await loadImage(out.src);
    slot.product = { ...out, img, meta: out.meta ?? keep?.meta, images: out.images ?? keep?.images };
    // 제품 사진이 바뀌었으니 화면 영역의 색도 새 사진에서 다시 읽는다
    if (slot.screen.quadN) sampleQuad(slot);
    applyPresetErase(slot);
    state.active = i;
    update();
    const m = slot.product.meta;
    if (slot.kind === 'object') setStatus(`${slotLabel(i)} placed · ${slot.object.label}`, false, 'object');
    else setStatus(`${slotLabel(i)} placed · ${out.w} × ${out.h}px${m?.model ? ` · ${m.model}` : ''}`);
  } catch (err) {
    console.error(err);
    setStatus(`Image processing failed: ${err.message}`, true, state.slots[i]?.kind);
  }
}

/**
 * 오브젝트 슬롯을 하나 더 만들어 넣는다. 누끼·크롭 팝업 없이 투명 여백만 자른다.
 */
/**
 * 프리뷰에서 지우기 — 오브젝트는 칸째로, 제품은 칸이 여럿이면 칸째로, 하나뿐이면 사진만 비운다 (링크·업로드 자리는 남긴다)
 */
function removeSlot(i) {
  const slot = state.slots[i];
  if (!slot) return;
  if (slot.kind === 'product' && slotsOf('product').length === 1) slot.product = null;
  else state.slots.splice(i, 1);
  state.guide = false;
  if (state.active >= state.slots.length || state.active > i) state.active = Math.max(0, state.active - 1);
  setStatus('', false, slot.kind);
  buildProductList();
  update();
}

/** Product 예시 제품 하나를 n 번째 제품 칸으로 깐다 — 업로드한 제품과 똑같이 옮기고·키우고·그림자를 준다 */
function placePresetProduct(ex, n) {
  const slot = newSlot(n);
  Object.assign(slot.place, ex.place);
  slot.presetErase = ex.erase || null;
  if (ex.fx) for (const [k, v] of Object.entries(ex.fx)) slot.fx[k] = v && typeof v === 'object' ? { ...slot.fx[k], ...v } : v;
  // 제품 칸은 오브젝트보다 앞에 둔다 (목록·그리는 순서)
  const at = slotsOf('product').length;
  state.slots.splice(at, 0, slot);
  buildProductList();
  update();
  runImport(at, async () => {
    const res = await fetch(`${ASSET_DIR}/${ex.src}`);
    if (!res.ok) throw new Error(`Product load failed (${res.status})`);
    const original = await blobToDataUrl(await res.blob());
    const t = await trimTransparent(original);
    return { original, brushed: original, cropRect: null, src: t.dataUrl, w: t.width, h: t.height, meta: { name: ex.label, model: 'Example' } };
  });
}

/** PNG 밝기를 k 배로 (투명은 그대로) */
async function brighten(dataUrl, k) {
  const img = await loadImage(dataUrl);
  const c = document.createElement('canvas');
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const ctx = c.getContext('2d');
  ctx.filter = `brightness(${k})`;
  ctx.drawImage(img, 0, 0);
  return c.toDataURL('image/png');
}

function placeObject(o, place, fx, erase) {
  const n = slotsOf('object').length;
  if (n >= MAX_OBJECTS) return setStatus(`Up to ${MAX_OBJECTS} objects — remove one first.`, true, 'object');
  const slot = newSlot(n, 'object');
  slot.object = o;
  slot.place.scale = o.scale;
  if (place) Object.assign(slot.place, place);
  else {
    // 하나씩 추가할 때는 미리보기 창 정가운데에 — 어차피 원하는 곳으로 옮겨 쓴다 (예전엔 좌우로 번갈아 비켜 놓았다)
    const asset = findAsset(state.selectedId)?.asset;
    const st = asset?.stage, v = asset?.view;
    if (st && v) Object.assign(slot.place, {
      dx: v.x + v.w / 2 - st.cx,
      dy: v.y + v.h / 2 + (st.h * o.scale) / 2 - st.bottom,
    });
  }
  slot.presetErase = erase || null;
  // fx 는 한 겹 깊이까지 덮는다 (wall: {…} 처럼 묶음 안의 값만 바꿔도 나머지는 기본값)
  if (fx) for (const [k, v] of Object.entries(fx)) slot.fx[k] = v && typeof v === 'object' ? { ...slot.fx[k], ...v } : v;
  state.slots.push(slot);
  const i = state.slots.length - 1;
  state.active = i;
  buildProductList();
  update();
  runImport(i, async () => {
    const res = await fetch(`${ASSET_DIR}/${o.src}`);
    if (!res.ok) throw new Error(`Object load failed (${res.status})`);
    let original = await blobToDataUrl(await res.blob());
    if (o.bright) original = await brighten(original, o.bright);
    const t = await trimTransparent(original);
    return { original, brushed: original, cropRect: null, src: t.dataUrl, w: t.width, h: t.height, meta: { name: o.label, model: 'Object' } };
  });
}

// ── 그림자 · 톤 ───────────────────────────────────────────

const SURFACE_HINT = {
  floor: 'Standing on the floor — fridges, washers, TVs on a stand.',
  wall: 'Mounted on the wall — wall TVs, air conditioners.',
  both: 'Standing on the floor in front of a wall.',
};
const activeFx = () => state.slots[state.active].fx;
const getPath = (o, path) => path.split('.').reduce((v, k) => v?.[k], o);
function setPath(o, path, v) {
  const keys = path.split('.');
  const last = keys.pop();
  keys.reduce((v2, k) => v2[k], o)[last] = v;
}

/** 패널을 활성 제품의 fx 값으로 맞춘다. */
function syncFxPanel() {
  const panel = $('#fxPanel');
  if (!panel) return;
  const fx = activeFx();
  panel.querySelectorAll('[data-seg]').forEach(seg => {
    seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === fx[seg.dataset.seg]));
  });
  $('#surfaceHint').textContent = SURFACE_HINT[fx.surface];
  panel.querySelectorAll('[data-fx]').forEach(input => {
    const v = getPath(fx, input.dataset.fx);
    if (input.type === 'checkbox') input.checked = !!v;
    else {
      input.value = v;
      outOf(input).textContent = v;
    }
  });
  // 바닥 쪽 카드는 Wall 에서, 벽 카드는 Floor 에서 숨긴다
  panel.querySelectorAll('[data-show]').forEach(card => {
    card.hidden = card.dataset.show === 'floor' ? fx.surface === 'wall' : fx.surface === 'floor';
  });
  panel.querySelectorAll('[data-toggle]').forEach(card => card.classList.toggle('off', !getPath(fx, card.dataset.toggle)));

  $('#eraseToggle').classList.toggle('active', state.erasing);
  $('#eraseToggle').textContent = state.erasing ? 'Done erasing' : 'Paint to erase shadow';
  $('#eraseMode').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === state.eraseMode));
  $('#eraseSize').value = state.eraseSize;
  outOf($('#eraseSize')).textContent = state.eraseSize;
  $('#eraseClear').hidden = !state.slots[state.active].eraser;
  const cursor = $('#brushCursor');
  if (cursor) cursor.classList.toggle('restore', state.eraseMode === 'restore');
}

// ── 그림자 지우개 ─────────────────────────────────────────

/** 예시 오브젝트의 미리 지울 자리(slot.presetErase)를 지우개 캔버스에 칠한다 — 지금 놓인 상자 기준 */
function applyPresetErase(slot) {
  if (!slot.presetErase || !slot.product || !state.bg) return;
  const r = productRect(slot);
  if (!r) return;
  const c = document.createElement('canvas');
  c.width = state.bg.w;
  c.height = state.bg.h;
  const ctx = c.getContext('2d');
  ctx.filter = `blur(${Math.round(r.h * 0.06)}px)`;
  ctx.fillStyle = '#000';
  slot.presetErase.forEach(([x, y, w, h]) => ctx.fillRect(r.x + x * r.w, r.y + y * r.h, w * r.w, h * r.h));
  slot.eraser = c;
}

/** 활성 제품의 지우개 캔버스 (없으면 만든다). */
function activeEraser() {
  const slot = state.slots[state.active];
  if (!slot.eraser) {
    const c = document.createElement('canvas');
    c.width = state.bg.w;
    c.height = state.bg.h;
    slot.eraser = c;
  }
  return slot.eraser;
}

/** a → b 선을 따라 부드러운 원형 브러시로 칠한다. Erase 는 알파를 더하고, Restore 는 뺀다. */
function paintEraser(a, b) {
  const ctx = activeEraser().getContext('2d');
  const r = state.eraseSize / 2;
  ctx.globalCompositeOperation = state.eraseMode === 'erase' ? 'source-over' : 'destination-out';
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  const steps = Math.max(1, Math.ceil(dist / Math.max(1, r * 0.25)));
  for (let i = 0; i <= steps; i++) {
    const x = a.x + ((b.x - a.x) * i) / steps;
    const y = a.y + ((b.y - a.y) * i) / steps;
    const g = ctx.createRadialGradient(x, y, r * 0.55, x, y, r);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  update();
}

/** 지우개 모드일 때 지운 자리를 붉게 비춰 보여준다. */
function drawEraseView() {
  const view = $('#eraseView');
  if (!view || !state.erasing) return;
  const ctx = view.getContext('2d');
  ctx.clearRect(0, 0, view.width, view.height);
  const er = state.slots[state.active].eraser;
  if (!er) return;
  ctx.drawImage(er, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = 'rgba(253, 49, 46, 0.35)';
  ctx.fillRect(0, 0, view.width, view.height);
  ctx.globalCompositeOperation = 'source-over';
}

function moveBrushCursor(e) {
  const overlay = $('#overlay');
  const rect = overlay.getBoundingClientRect();
  const d = state.eraseSize * (rect.width / state.bg.w);
  Object.assign($('#brushCursor').style, {
    left: `${e.clientX - rect.left}px`, top: `${e.clientY - rect.top}px`, width: `${d}px`, height: `${d}px`,
  });
  $('#brushCursor').hidden = false;
}

function setErasing(on) {
  if (on && !state.slots[state.active].product) return setStatus(`Add product ${state.active + 1} first.`, true);
  state.erasing = on;
  if (on) { state.picking = null; state.pickPts = []; state.sampling = false; }
  const cursor = $('#brushCursor');
  if (cursor) cursor.hidden = true;
  update();
  if (on) setStatus(`Erasing shadow of product ${state.active + 1}. Paint on the canvas, then click Done erasing (Esc).`);
}

// ── 화면 인필 ─────────────────────────────────────────────

const screenCache = new Map(); // 슬롯 → { key, layer, glow, pad }

/**
 * 화면 빛 번짐. 잘라 둔 영역을 제자리(quad)에 다시 끼운 레이어를 크게 흐린다 — 화면 자체는 그리지 않는다.
 * 제품이 같은 크기로 움직이는 동안은 다시 계산하지 않고 위치만 옮겨 그린다.
 */
function screenLayer(slot, rect) {
  const sc = slot.screen;
  if (!sc.quadN || !sc.infill) return null;
  const w = Math.max(1, Math.round(rect.w)), h = Math.max(1, Math.round(rect.h));
  const key = JSON.stringify([sc.infillId, w, h, sc.quadN.map(p => [p.x.toFixed(4), p.y.toFixed(4)])]);
  const hit = screenCache.get(slot);
  if (hit && hit.key === key) return hit;
  const quad = sc.quadN.map(p => ({ x: p.x * w, y: p.y * h }));
  const { layer } = warpInfill({ w, h }, sc.infill, quad, 'stretch');
  // 번짐은 제품 밖으로 퍼져야 하므로 여백을 둔 캔버스에서 만든다
  const pad = Math.round(Math.max(w, h) * 0.8);
  const padded = document.createElement('canvas');
  padded.width = w + pad * 2; padded.height = h + pad * 2;
  padded.getContext('2d').drawImage(layer, pad, pad);
  const out = { key, layer, glow: glowLayer(padded, 0.5), pad };
  screenCache.set(slot, out);
  return out;
}

/** 슬롯의 화면 네 모서리 (배경 좌표). 없으면 null */
function screenQuad(slot) {
  const r = productRect(slot);
  if (!r || !slot.screen.quadN) return null;
  return slot.screen.quadN.map(p => ({ x: r.x + p.x * r.w, y: r.y + p.y * r.h }));
}

/** 색 소스는 한 번에 하나 — 이 슬롯 말고 다른 제품에 잡힌 영역은 지운다. */
function keepOnlyScreen(slot) {
  for (const s of state.slots) if (s !== slot) Object.assign(s.screen, { quadN: null, infill: null, method: null });
}

/**
 * 슬롯의 영역(quadN)을 제품 사진에서 반듯한 사각형으로 펴서 잘라 색 소스(infill)로 둔다.
 * 네 모서리를 쌍선형으로 이어 픽셀을 집는다 — 비스듬히 찍어도 둘레의 베젤·배경이 덜 섞인다.
 */
function sampleQuad(slot) {
  const img = slot.product?.img, q = slot.screen.quadN;
  if (!img || !q) return;
  const iw = img.naturalWidth, ih = img.naturalHeight;
  const src = document.createElement('canvas');
  src.width = iw; src.height = ih;
  const sctx = src.getContext('2d', { willReadFrequently: true });
  sctx.drawImage(img, 0, 0);
  const sd = sctx.getImageData(0, 0, iw, ih).data;
  // 결과 크기 — 위·왼쪽 변 길이 비율 그대로, 긴 쪽 400px (색 배치만 쓰므로 충분)
  const top = Math.hypot((q[1].x - q[0].x) * iw, (q[1].y - q[0].y) * ih);
  const left = Math.hypot((q[3].x - q[0].x) * iw, (q[3].y - q[0].y) * ih);
  const k = 400 / Math.max(top, left, 1);
  const w = Math.max(2, Math.round(top * k)), h = Math.max(2, Math.round(left * k));
  const out = new ImageData(w, h);
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const px = ((1 - u) * (1 - v) * q[0].x + u * (1 - v) * q[1].x + u * v * q[2].x + (1 - u) * v * q[3].x) * iw;
      const py = ((1 - u) * (1 - v) * q[0].y + u * (1 - v) * q[1].y + u * v * q[2].y + (1 - u) * v * q[3].y) * ih;
      const sx = Math.min(iw - 1, Math.max(0, Math.round(px))), sy = Math.min(ih - 1, Math.max(0, Math.round(py)));
      const si = (sy * iw + sx) * 4, oi = (y * w + x) * 4;
      out.data[oi] = sd[si]; out.data[oi + 1] = sd[si + 1]; out.data[oi + 2] = sd[si + 2]; out.data[oi + 3] = 255;
    }
  }
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').putImageData(out, 0, 0);
  slot.screen.infill = { canvas: c, w, h, data: out };
  slot.screen.infillId = Date.now();
}

function pickCorner(p) {
  state.pickPts.push(p);
  if (state.pickPts.length === 4) {
    const i = state.picking;
    const slot = state.slots[i];
    const r = productRect(slot);
    slot.screen.quadN = orderQuad(state.pickPts).map(q => ({ x: (q.x - r.x) / r.w, y: (q.y - r.y) / r.h }));
    slot.screen.method = 2;
    sampleQuad(slot);
    keepOnlyScreen(slot);
    state.picking = null;
    state.pickPts = [];
    setStatus(`Background now takes its colors from the marked area of product ${i + 1}.`, false, 'scene');
  }
  update();
}

function setPicking(on) {
  const slot = state.slots[state.active];
  if (on && !productRect(slot)) return setStatus(`Place product ${state.active + 1} first (Product & Shadow).`, true, 'scene');
  state.picking = on ? state.active : null;
  state.pickPts = [];
  if (on) { state.erasing = false; state.sampling = false; }
  update();
  if (on) setStatus(`Click four corners of the area on product ${state.active + 1} (any order). Esc cancels.`, false, 'scene');
}

/**
 * 제품 사진 속 화면 영역 찾기. 클릭한 점에서 시작해 "베젤이 아닌" 픽셀(밝거나 색이 있는)을
 * 이어 칠하고, 그 범위를 화면으로 본다 — 둘레의 검은 베젤에서 번짐이 멈춘다.
 * u, v: 제품 이미지 기준 0~1 클릭 위치. @returns 0~1 사각형 { x0, y0, x1, y1 } 또는 null
 */
function detectScreen(img, u, v) {
  const iw = img.naturalWidth, ih = img.naturalHeight;
  const S = Math.min(1, 500 / Math.max(iw, ih));
  const w = Math.max(8, Math.round(iw * S)), h = Math.max(8, Math.round(ih * S));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const ok = i => {
    const p = i * 4;
    if (d[p + 3] < 200) return false;
    const r = d[p], g = d[p + 1], b = d[p + 2];
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    return 0.299 * r + 0.587 * g + 0.114 * b > 40 || mx - mn > 40;
  };
  // 찍은 자리가 하필 어두운 픽셀이면 가까운 밝은 픽셀에서 시작한다
  let sx = Math.min(w - 1, Math.max(0, Math.round(u * w))), sy = Math.min(h - 1, Math.max(0, Math.round(v * h)));
  if (!ok(sy * w + sx)) {
    let best = null;
    const R = Math.round(Math.max(w, h) * 0.05);
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const x = sx + dx, y = sy + dy;
      if (x < 0 || y < 0 || x >= w || y >= h || !ok(y * w + x)) continue;
      const dist = dx * dx + dy * dy;
      if (!best || dist < best.dist) best = { x, y, dist };
    }
    if (!best) return null;
    sx = best.x; sy = best.y;
  }
  const seen = new Uint8Array(w * h);
  const stack = [sy * w + sx];
  seen[stack[0]] = 1;
  let x0 = sx, x1 = sx, y0 = sy, y1 = sy, n = 0;
  while (stack.length) {
    const i = stack.pop();
    const x = i % w, y = (i - x) / w;
    n++;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) {
      if (j >= 0 && !seen[j] && ok(j)) { seen[j] = 1; stack.push(j); }
    }
  }
  // 너무 작으면 화면이 아니라 반사광 같은 조각을 찍은 것
  if (n < w * h * 0.02) return null;
  // 가장자리 안티에일리어싱 줄은 살짝 안으로
  const ix = (x1 - x0) * 0.01, iy = (y1 - y0) * 0.01;
  return { x0: (x0 + ix) / w, y0: (y0 + iy) / h, x1: (x1 + 1 - ix) / w, y1: (y1 + 1 - iy) / h };
}

/** 클릭한 제품의 화면을 찾아 그 화면 자체를 색 소스(인필)로 잡는다. 화면은 바꾸지 않는다. */
function sampleScreen(p) {
  // 위에 그려진(뒷번호) 제품부터 — 겹쳐 있으면 보이는 쪽을 집는다
  let i = -1, r = null;
  for (let k = state.slots.length - 1; k >= 0; k--) {
    const rk = productRect(state.slots[k]);
    if (rk && p.x >= rk.x && p.x <= rk.x + rk.w && p.y >= rk.y && p.y <= rk.y + rk.h) { i = k; r = rk; break; }
  }
  if (i < 0) return setStatus('Click on the screen of a product.', true, 'scene');
  const slot = state.slots[i];
  const img = slot.product.img;
  const box = detectScreen(img, (p.x - r.x) / r.w, (p.y - r.y) / r.h);
  if (!box) return setStatus('Could not find a screen there. Click the middle of the TV screen, or mark it with Screen Select 2.', true, 'scene');
  slot.screen.quadN = [{ x: box.x0, y: box.y0 }, { x: box.x1, y: box.y0 }, { x: box.x1, y: box.y1 }, { x: box.x0, y: box.y1 }];
  slot.screen.method = 1;
  sampleQuad(slot);
  keepOnlyScreen(slot);
  state.active = i;
  state.sampling = false;
  update();
  setStatus(`Background now takes its colors from ${slotLabel(i)}'s screen.`, false, 'scene');
}

function setSampling(on) {
  if (on && !state.slots.some(s => productRect(s))) return setStatus('Place a product first (Product & Shadow).', true, 'scene');
  state.sampling = on;
  if (on) { state.erasing = false; state.picking = null; state.pickPts = []; }
  update();
  if (on) setStatus('Click the TV screen on the canvas. Esc cancels.', false, 'scene');
}

// ── 배경 컬러 (Color mood) ────────────────────────────────

/** 색을 가져올 슬롯 — 화면 영역이 잡힌 제품 (한 번에 하나뿐이다) */
function moodSourceSlot() {
  return state.slots.find(s => s.screen.infill && s.screen.quadN && productRect(s)) || null;
}

const moodCache = { key: null, bg: null, fieldKey: null, field: null, objKey: null, objData: null };

/**
 * 인필 색으로 물든 배경 (createBackground 형태 — 그림자 색도 물든 배경을 따른다).
 * 바뀐 입력이 없으면 캐시를 그대로 쓴다. 색을 뽑는 TV 를 끄는 동안(드래그)은 다시 계산하지
 * 않고, 손을 뗄 때 한 번 계산한다 — 2~3백 ms 걸려서 드래그가 끊기면 안 되기 때문.
 */
function coloredBackground() {
  const m = state.mood;
  const src = m.on ? moodSourceSlot() : null;
  if (!src || m.strength <= 0) return null;
  const { w, h } = state.bg;
  const quad = screenQuad(src);
  const cx = quad.reduce((a, p) => a + p.x, 0) / 4, cy = quad.reduce((a, p) => a + p.y, 0) / 4;
  const srcRect = productRect(src);
  const key = JSON.stringify([
    state.bg.id, src.screen.infillId, m.strength, m.vivid, m.objectAmount, state.objVersion,
    Math.round(cx / 8), Math.round(cy / 8), m.centerClear, m.floorAmount, Math.round((srcRect.y + srcRect.h) / 8),
  ]);
  if (key === moodCache.key) return moodCache.bg;
  if (gesture && gesture.kind === 'move' && moodCache.bg && moodCache.srcId === src.screen.infillId && moodCache.bgId === state.bg.id) return moodCache.bg;

  const fk = `${src.screen.infillId}:${m.vivid}:${state.bg.id}`;
  if (fk !== moodCache.fieldKey) { moodCache.fieldKey = fk; moodCache.field = colorField(src.screen.infill, w, h, m.vivid / 100); }
  if (moodCache.objKey !== state.objVersion) {
    moodCache.objKey = state.objVersion;
    moodCache.objData = state.objects ? state.objects.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data : null;
  }
  const data = adjustBackground(state.bg.scene, {
    mode: 'palette', strength: m.strength / 100, saturation: 0, protectNeutrals: true,
    from: { h: 0, s: 0 }, to: { h: 0, s: 0 },
    field: moodCache.field,
    objectAmount: m.objectAmount / 100,
    weightMap: null,
    center: { x: cx, y: cy, r: (m.centerClear / 100) * 0.7 * Math.hypot(w, h) },
    // 바닥선 = 색을 뽑는 제품의 발끝. 그 아래(바닥)는 Floor tint 만큼만
    floor: { y: srcRect.y + srcRect.h, amount: m.floorAmount / 100 },
  }, null, moodCache.objData);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').putImageData(data, 0, 0);
  moodCache.key = key;
  moodCache.srcId = src.screen.infillId;
  moodCache.bgId = state.bg.id;
  moodCache.bg = createBackground(c);
  return moodCache.bg;
}

/** Scene Color 패널 · 화면 모서리 핸들을 지금 상태로 맞춘다. */
function syncScene() {
  const ov = $('#overlay');
  if (ov) {
    ov.classList.toggle('picking', state.picking !== null || state.sampling);
    // 화면 모서리 핸들 — 찍는 중이면 찍은 점, 아니면 활성 제품의 네 점
    const slot = state.slots[state.active];
    const pts = state.picking !== null ? state.pickPts : (screenQuad(slot) || []);
    const handles = $('#handles');
    while (handles.children.length < pts.length) { const hd = document.createElement('div'); hd.className = 'handle'; handles.append(hd); }
    while (handles.children.length > pts.length) handles.lastElementChild.remove();
    if (state.bg) {
      pts.forEach((p, k) => {
        const hd = handles.children[k];
        hd.dataset.k = k;
        hd.textContent = state.picking === null ? k + 1 : '';
        hd.style.left = pct(p.x, state.bg.w);
        hd.style.top = pct(p.y, state.bg.h);
      });
      // 가이드 사각형은 Scene Color 박스가 열려 있을 때만 — 결과를 볼 때 거슬리지 않게
      ov.classList.toggle('screen-guides', state.open.has('scene') || state.picking !== null);
      $('#quadSvg').setAttribute('viewBox', `0 0 ${state.bg.w} ${state.bg.h}`);
      $('#quadSvg polygon').setAttribute('points', pts.map(p => `${p.x},${p.y}`).join(' '));
    }
  }

  if (!$('#screenPanel')) return;
  const sc = state.slots[state.active].screen;
  $('#screenFor').textContent = slotLabel(state.active);
  $('#sampleScreen').classList.toggle('active', state.sampling);
  $('#sampleScreen').textContent = state.sampling ? 'Click the TV screen on the canvas…' : sc.method === 1 ? 'Click the screen again' : 'Click the screen';
  $('#setCorners').classList.toggle('active', state.picking !== null);
  $('#setCorners').textContent = state.picking !== null ? `Click point ${state.pickPts.length + 1} of 4…` : sc.method === 2 ? 'Set four points again' : 'Set four points';
  // 지금 쓰는 방법의 카드에 불 — 고르는 중이면 그 방법
  const on = state.sampling ? 1 : state.picking !== null ? 2 : sc.method;
  $('#method1').classList.toggle('on', on === 1);
  $('#method2').classList.toggle('on', on === 2);
  $('.tb-clear-screen').hidden = !(sc.quadN || sc.infill);

  const m = state.mood;
  $('#moodPanel').classList.toggle('off', !m.on);
  document.querySelectorAll('[data-mseg="on"] button').forEach(b => b.classList.toggle('on', (b.dataset.v === 'after') === m.on));
  $('#moodSourceHint').hidden = !!moodSourceSlot();
  document.querySelectorAll('[data-m]').forEach(input => { input.value = m[input.dataset.m]; outOf(input).textContent = m[input.dataset.m]; });
}

// ── 이벤트: 팔레트 · 기능 박스 ────────────────────────────

$('#palette').addEventListener('click', e => {
  if (e.target.closest('[data-act="upload-pick"]')) { $('#uploadInput')?.click(); return; }
  const kind = e.target.closest('[data-kind]');
  if (kind) {
    visualKind = kind.dataset.kind;
    localStorage.setItem('md-visual-kind', visualKind);
    // Video 에서 영상을 보다가 Static 으로 오면 영상 창을 닫고 빈 화면으로 (고른 이미지도 없다)
    if (visualKind === 'static' && videoActive()) { closeVideo(); renderCanvas(); renderEdit(); update(); }
    renderPalette();
    return;
  }
  const tog = e.target.closest('[data-act="group-toggle"]');
  if (tog) {
    const k = tog.dataset.group;
    collapsedGroups.has(k) ? collapsedGroups.delete(k) : collapsedGroups.add(k);
    localStorage.setItem('md-collapsed-groups', JSON.stringify([...collapsedGroups]));
    renderPalette();
    return;
  }
  const cell = e.target.closest('.tb-cell');
  if (!cell) return;
  // 이미지를 고치던 중에 다른 칸을 누르면 — 지금 고치던 것은 리셋된다고 먼저 묻는다 (같은 칸을 다시 누르면 그냥 지나간다)
  // 같은 묶음(KV Content · Model & Product · Benefit Graphics) 안에서 옮길 때는 묻지 않는다 — 묶음이 바뀔 때만
  const editingHit = findAsset(state.selectedId), editing = editingHit?.asset;
  const sameGroup = !!editingHit && editingHit.group.key === findAsset(cell.dataset.id)?.group.key;
  if (editing?.library && libPicks(editing.id).length && cell.dataset.id !== editing.id && !sameGroup && !cell.disabled) {
    const nextId = cell.dataset.id;
    void confirmSwitch({ canSave: true }).then(choice => {
      if (!choice) return;
      if (choice === 'save') saveWork();
      resetEditing();
      // 비워 둔 상태에서 눌렀던 칸을 다시 누른다 — 이번엔 묻지 않는다 (팔레트를 다시 그렸으니 id 로 새로 찾는다)
      $(`#palette .tb-cell[data-id="${nextId}"]`)?.click();
    });
    return;
  }
  // 영상 타입 — 이미지 선택을 비우고 영상 모드로 (같은 타일을 다시 누르면 닫는다)
  if (isVideoId(cell.dataset.id)) {
    const same = currentVideoId() === cell.dataset.id;
    if (state.selectedId) selectAsset(null);
    if (same) { closeVideo(); renderCanvas(); renderEdit(); renderPalette(); update(); }
    else void openVideo(cell.dataset.id).then(renderPalette);
    return;
  }
  // 라이브러리가 있는 칸 — 가운데 창에서 에셋을 고르면 그 칸을 고른다 (닫으면 그대로)
  const lib = findAsset(cell.dataset.id)?.asset;
  if (lib?.library) {
    pickLibrary(lib);
    return;
  }
  if (videoActive()) closeVideo();
  // 같은 타일을 다시 누르면 선택 해제 (BF 와 동일)
  selectAsset(state.selectedId === cell.dataset.id ? null : cell.dataset.id);
});

// 미리보기 좌우 화살표 · 키보드 ←/→ — 고른 에셋 넘겨 보기
$('#canvas').addEventListener('click', e => {
  const b = e.target.closest('[data-lib-nav]');
  if (b) libraryNav(Number(b.dataset.libNav));
});
document.addEventListener('keydown', e => {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  if (videoActive() || document.querySelector('.al-backdrop, .pi-backdrop') || e.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
  if (!findAsset(state.selectedId)?.asset.library) return;
  e.preventDefault();
  libraryNav(e.key === 'ArrowLeft' ? -1 : 1);
});

$('#palette').addEventListener('change', e => {
  if (e.target.id !== 'uploadInput') return;
  const f = e.target.files?.[0];
  if (f) handleUploadFile(f);
  e.target.value = '';
});

const editBody = $('#editBody');

/**
 * 가로 바 양옆 − / + — 누르면 한 칸씩, 누르고 있으면 계속. 바가 새로 그려질 때마다 붙인다 (Edit panel 을 다시 그리면 사라지니까)
 * 눌러서 바꿀 때는 기본값 막대에 붙는 동작(snap)을 끈다 — 기본값 바로 옆 칸으로도 갈 수 있게
 */
let stepping = false;
function addSteppers(root) {
  root.querySelectorAll('.fx-slider input[type=range]').forEach(input => {
    const label = input.closest('.fx-slider');
    if (label.querySelector('.tb-step-btn')) return;
    const anchor = input.closest('.tb-range') || input;
    const mk = (dir, text) => {
      // <button> 은 쓰지 않는다 — 바가 <label> 안이라 라벨의 대상이 맨 앞 − 버튼이 되어, 줄 어디에 마우스를 올려도 − 에 불이 들어왔다
      const b = document.createElement('span');
      b.setAttribute('role', 'button');
      b.className = 'tb-step-btn';
      b.textContent = text;
      b.setAttribute('aria-label', dir > 0 ? 'Increase' : 'Decrease');
      b.dataset.dir = dir;
      return b;
    };
    anchor.before(mk(-1, '−'));
    anchor.after(mk(1, '+'));
  });
}
function nudge(input, dir) {
  const before = input.value;
  dir > 0 ? input.stepUp() : input.stepDown();
  if (input.value === before) return;
  stepping = true;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  stepping = false;
}
let holdTimer = null;
editBody.addEventListener('pointerdown', e => {
  const b = e.target.closest('.tb-step-btn');
  if (!b) return;
  e.preventDefault(); // 라벨 안이라 바에 포커스·클릭이 넘어가지 않게
  const input = b.closest('.fx-slider').querySelector('input[type=range]');
  if (input.disabled) return;
  const dir = Number(b.dataset.dir);
  nudge(input, dir);
  let delay = 400;
  const repeat = () => { nudge(input, dir); delay = Math.max(40, delay * 0.8); holdTimer = setTimeout(repeat, delay); };
  holdTimer = setTimeout(repeat, delay);
  const stop = () => { clearTimeout(holdTimer); window.removeEventListener('pointerup', stop); window.removeEventListener('pointercancel', stop); };
  window.addEventListener('pointerup', stop);
  window.addEventListener('pointercancel', stop);
});
// 라벨 안 버튼을 눌러도 라벨이 바를 누른 것처럼 처리하지 않게
editBody.addEventListener('click', e => { if (e.target.closest('.tb-step-btn')) e.preventDefault(); }, true);
// 고른 에셋 목록 — 보기 · 빼기 · 모두 빼기 · 다시 고르기
editBody.addEventListener('click', e => {
  const b = e.target.closest('[data-lib-act]');
  const asset = b && findAsset(state.selectedId)?.asset;
  if (!asset?.library) return;
  const i = Number(b.dataset.i), act = b.dataset.libAct;
  if (act === 'change') pickLibrary(asset);
  else if (act === 'remove') libraryRemove(asset.id, i);
  else if (act === 'clear') { setPicks(asset.id, []); setLibFinal(asset.id, []); setIdx(asset.id, 0); refreshLibrary(); }
  else if (act === 'show' && i !== libIndex(asset.id)) { setIdx(asset.id, i); syncViewedAsset(asset.id); refreshLibrary(); }
});
// Final ↔ Selected assets — 끌어서 옮긴다
let dragPick = null;
editBody.addEventListener('dragstart', e => {
  const li = e.target.closest?.('.tb-lib-row[data-id]');
  if (!li) return;
  dragPick = li.dataset.id;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', dragPick);
  li.classList.add('dragging');
});
editBody.addEventListener('dragend', () => {
  dragPick = null;
  editBody.querySelectorAll('.dragging, .drop-on').forEach(el => el.classList.remove('dragging', 'drop-on'));
});
editBody.addEventListener('dragover', e => {
  const z = dragPick && e.target.closest?.('.tb-lib-zone');
  if (!z) return;
  e.preventDefault();
  z.classList.add('drop-on');
});
editBody.addEventListener('dragleave', e => {
  const z = e.target.closest?.('.tb-lib-zone');
  if (z && !z.contains(e.relatedTarget)) z.classList.remove('drop-on');
});
editBody.addEventListener('drop', e => {
  const z = e.target.closest?.('.tb-lib-zone'), asset = findAsset(state.selectedId)?.asset;
  if (!z || !dragPick || !asset?.library) return;
  e.preventDefault();
  const id = dragPick; dragPick = null;
  libraryMove(asset.id, id, z.dataset.zone === 'final');
});
new MutationObserver(() => addSteppers(editBody)).observe(editBody, { childList: true, subtree: true });

// Copy 패널 입력 — 다시 그릴 때마다 묶지 않도록 editBody 에 한 번만 건다 (안에서 .cc 만 본다)
// 시안 Object 선택칸 — 더하기 / 빼기
editBody.addEventListener('click', e => {
  const add = e.target.closest('[data-draft-object]');
  const drop = e.target.closest('[data-draft-drop]');
  if (add && state.draftObjects.length < MAX_OBJECTS) state.draftObjects.push(add.dataset.draftObject);
  else if (drop) state.draftObjects.splice(Number(drop.dataset.draftDrop), 1);
  else return;
  renderEdit();
});
// TEXT 카피 칸 머리 — 다른 칸을 누르면 그 칸을 펴고, 펼친 칸을 누르면 접는다
editBody.addEventListener('click', e => {
  const head = e.target.closest('[data-tlayer]');
  if (!head) return;
  const i = Number(head.dataset.tlayer);
  if (i === state.textIdx) state.textOpen = !state.textOpen;
  else { state.textIdx = i; state.textOpen = true; }
  renderEdit(); update();
});
// 창 교체 — 시안 Edit panel 의 Window 선택칸
editBody.addEventListener('click', e => {
  const btn = e.target.closest('[data-window]');
  const asset = btn && findAsset(state.selectedId)?.asset;
  if (!asset) return;
  state.window[asset.edition] = btn.dataset.window;
  renderEdit();
});
// Background · Text — Frame 아래 두 칸 (틀만, 미리보기는 아직 그대로)
editBody.addEventListener('click', e => {
  const btn = e.target.closest('[data-pick]');
  const asset = btn && findAsset(state.selectedId)?.asset;
  if (!asset) return;
  (state.pick[asset.edition] ??= {})[btn.dataset.pick] = btn.dataset.pickId;
  renderEdit();
});
bindCopyPanel(editBody, state.copy, () => { renderEdit(); renderSlots(); }, () => renderSlots());
// KV Logo 칸 (kvLogoPanelHtml) — 켜고 끄기 · 로고 고르기 · 크기
editBody.addEventListener('change', e => {
  if (e.target.hasAttribute?.('data-kvlogo-upload')) {
    const file = e.target.files?.[0];
    if (!file) return;
    const rd = new FileReader();
    rd.onload = () => {
      Object.assign(kvLogoSt(), { upload: { name: file.name.replace(/\.[^.]+$/, ''), src: rd.result }, id: 'upload', color: 'original' });
      renderEdit();
      renderSlots();
    };
    rd.readAsDataURL(file);
    return;
  }
  if (!e.target.hasAttribute?.('data-kvlogo-on')) return;
  kvLogoSt().on = e.target.checked;
  renderEdit();
  renderSlots();
});
// 숫자 칸 — 누르거나 끌면 그 자리 값 (칸 폭 = 최소~최대), 화살표 키 한 칸(Shift 는 4칸), 두 번 누르면 기본값
let kvScrubbing = null;
const kvScrubAt = (el, e) => {
  const { min, max } = KV_SCRUB[el.dataset.kvlogoScrub];
  const r = el.getBoundingClientRect();
  kvScrubSet(el.dataset.kvlogoScrub, min + Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * (max - min));
};
editBody.addEventListener('pointerdown', e => {
  const el = e.target.closest('[data-kvlogo-scrub]');
  if (!el || e.button !== 0) return;
  kvScrubbing = el;
  el.setPointerCapture(e.pointerId);
  el.classList.add('dragging');
  kvScrubAt(el, e);
});
editBody.addEventListener('pointermove', e => { if (kvScrubbing) kvScrubAt(kvScrubbing, e); });
const kvScrubEnd = () => { kvScrubbing?.classList.remove('dragging'); kvScrubbing = null; };
editBody.addEventListener('pointerup', kvScrubEnd);
editBody.addEventListener('pointercancel', kvScrubEnd);
editBody.addEventListener('dblclick', e => {
  const el = e.target.closest('[data-kvlogo-scrub]');
  if (el) kvScrubSet(el.dataset.kvlogoScrub, KV_SCRUB[el.dataset.kvlogoScrub].def);
});
editBody.addEventListener('keydown', e => {
  const el = e.target.closest?.('[data-kvlogo-scrub]');
  const dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
  if (!el || !dir) return;
  e.preventDefault();
  const k = el.dataset.kvlogoScrub;
  kvScrubSet(k, (kvLogoSt()[k] ?? KV_SCRUB[k].def) + dir * KV_SCRUB[k].step * (e.shiftKey ? 4 : 1));
});
editBody.addEventListener('click', e => {
  if (e.target.closest('[data-kvlogo-reset]')) { Object.assign(kvLogoSt(), { size: 100, x: 0, y: 0 }); renderEdit(); renderSlots(); return; }
  const nudge = e.target.closest('[data-kvlogo-nudge]');
  if (nudge) {
    const [dx, dy] = nudge.dataset.kvlogoNudge.split(',').map(Number);
    const st = kvLogoSt();
    if (!dx && !dy) { kvScrubSet('x', 0); kvScrubSet('y', 0); return; } // 가운데 = 원래 자리
    if (dx) kvScrubSet('x', (st.x || 0) + dx * KV_LOGO_NUDGE);
    if (dy) kvScrubSet('y', (st.y || 0) + dy * KV_LOGO_NUDGE);
    return;
  }
  const col = e.target.closest('[data-kvlogo-color]');
  if (col) { kvLogoSt().color = col.dataset.kvlogoColor; renderEdit(); renderSlots(); return; }
  const t = e.target.closest('[data-kvlogo-tab]');
  if (t) { kvLogoSt().tab = t.dataset.kvlogoTab; renderEdit(); return; }
  const b = e.target.closest('[data-kvlogo]');
  if (!b || b.disabled) return;
  kvLogoSt().id = b.dataset.kvlogo;
  renderEdit();
  renderSlots();
});

editBody.addEventListener('click', e => {
  // 기능 박스 펼치기/접기 — 다시 그리지 않고 클래스만 바꿔야 높이 전환이 보인다
  const head = e.target.closest('.tb-acc-head');
  if (head) {
    const sec = head.parentElement;
    const key = sec.dataset.key;
    if (PINNED.has(key)) return;
    const open = !state.open.has(key);
    if (open) state.open.add(key); else state.open.delete(key);
    sec.classList.toggle('open', open);
    head.setAttribute('aria-expanded', String(open));
    syncScene();
    syncText();
    return;
  }

  const tab = e.target.closest('[data-tab]');
  if (tab) { state.active = Number(tab.dataset.tab); update(); return; }

  const segBtn = e.target.closest('#fxPanel [data-seg] button');
  if (segBtn) { activeFx()[segBtn.closest('[data-seg]').dataset.seg] = segBtn.dataset.v; update(); return; }

  const modeBtn = e.target.closest('#eraseMode button');
  if (modeBtn) { state.eraseMode = modeBtn.dataset.v; update(); return; }

  const baBtn = e.target.closest('[data-mseg="on"] button');
  if (baBtn) { state.mood.on = baBtn.dataset.v === 'after'; update(); return; }

  // 글자 색 — 색 견본. Custom 은 안의 색 고르개가 열리고 값은 input 이벤트로 들어온다
  const sw = e.target.closest('[data-tstyle]');
  if (sw && activeText()) { activeText().style = sw.dataset.tstyle; update(); return; }


  const ob = e.target.closest('[data-object]');
  if (ob) { placeObject(OBJECTS.find(o => o.id === ob.dataset.object)); return; }

  const act = e.target.closest('[data-act]')?.dataset.act;
  if (!act) return;
  const row = e.target.closest('.product-row, .tb-placed-item');
  const i = row ? Number(row.dataset.i) : state.active;
  const slot = state.slots[i];
  switch (act) {
    case 'add-product': {
      const n = slotsOf('product').length;
      if (n >= MAX_PRODUCTS) return;
      state.slots.push(newSlot(n));
      state.active = state.slots.length - 1;
      buildProductList();
      update();
      break;
    }
    case 'drop-slot':
    case 'drop-object':
      if (act === 'drop-slot' && slot.product && !confirm(`Remove ${slotLabel(i)}?`)) return;
      state.slots.splice(i, 1);
      // 지운 자리 뒤를 고르고 있었으면 한 칸 당겨진다
      if (state.active > i) state.active--;
      state.active = Math.min(state.active, state.slots.length - 1);
      // 번호가 당겨지니 "Object 3 placed" 같은 지난 문구는 지운다
      setStatus('', false, slot.kind);
      buildProductList();
      update();
      break;
    case 'edit':
      if (slot.product) runImport(i, () => editProduct(slot.product), slot.product);
      break;
    case 'remove':
      slot.product = null;
      update();
      break;
    case 'change':
      runImport(i, () => importFromUrl(slot.url, { images: slot.product?.images }), slot.product);
      break;
    case 'fx-open':
      // 같은 줄을 다시 누르면 접는다, 다른 줄이면 그 줄을 고르고 펼친다
      state.fxOpen = !(state.fxOpen && state.active === i);
      state.active = i;
      update();
      break;
    case 'fx-reset':
      state.slots[state.active].fx = cloneFx(DEFAULT_FX);
      update();
      break;
    case 'fx-all': {
      const src = activeFx();
      state.slots.forEach(s => { s.fx = cloneFx(src); });
      update();
      setStatus(`Shadow & tone settings of ${slotLabel(state.active)} applied to all ${state.slots.length} products and objects.`);
      break;
    }
    case 'erase-toggle':
      setErasing(!state.erasing);
      break;
    case 'erase-clear':
      state.slots[state.active].eraser = null;
      update();
      break;
    case 'sample-screen':
      setSampling(!state.sampling);
      break;
    case 'set-corners':
      setPicking(state.picking === null);
      break;
    case 'text-add': {
      const hit = findAsset(state.selectedId);
      if (!hit?.asset.banner || textLayers().length >= MAX_TEXTS) break;
      state.texts[hit.asset.base + TEXT2] = newText2(hit.asset);
      state.textIdx = 1; state.textOpen = true;
      ensureFont(activeText()); renderEdit(); update();
      break;
    }
    case 'text-remove': {
      const hit = findAsset(state.selectedId);
      if (!hit?.asset.banner) break;
      delete state.texts[hit.asset.base + TEXT2];
      state.textIdx = 0; state.textOpen = true;
      $('#bannerOverlay')?.querySelectorAll('.tb-text-box').forEach((b, i) => { if (i > 0) b.remove(); });
      renderEdit(); update();
      break;
    }
    case 'text-reset': {
      const hit = findAsset(state.selectedId);
      if (hit?.asset.banner) {
        if (state.textIdx === 1 && textLayers()[1]) state.texts[hit.asset.base + TEXT2] = newText2(hit.asset);
        else state.texts[hit.asset.base] = newText(hit.asset);
        ensureFont(activeText()); update();
      }
      break;
    }
    case 'clear-screen':
      Object.assign(state.slots[state.active].screen, { quadN: null, infill: null, method: null });
      state.picking = null;
      state.pickPts = [];
      update();
      break;
  }
});

editBody.addEventListener('submit', e => {
  const form = e.target.closest('.url-form');
  if (!form) return;
  e.preventDefault();
  const i = Number(form.closest('.product-row').dataset.i);
  runImport(i, () => importFromUrl(form.querySelector('input').value.trim()));
});

editBody.addEventListener('input', e => {
  const t = e.target;
  if (t.matches('.url-form input')) {
    const slot = state.slots[Number(t.closest('.product-row').dataset.i)];
    slot.url = t.value;
    // URL 을 바꾸면 이전 크롤링 목록은 더 이상 이 URL 것이 아니다
    if (slot.product) slot.product.images = null;
    syncProductList();
    return;
  }
  if (t.dataset.t && activeText()) {
    const tx = activeText();
    const k = t.dataset.t;
    tx[k] = t.type === 'range' ? Number(t.value) : t.value;
    // 기본값 막대 근처(폭의 2%)에 오면 기본값에 딱 붙인다 — 움직여도 원래 값으로 쉽게 돌아오게
    if (t.type === 'range' && !stepping) {
      const d = textDefault(k);
      if (d != null && Math.abs(tx[k] - d) <= (t.max - t.min) * 0.02) { tx[k] = d; t.value = d; }
    }
    if (k === 'color') tx.style = 'custom';
    if (k === 'font' || k === 'value') ensureFont(tx);
    if (k === 'value') { const sum = t.closest('.tb-tlayer')?.querySelector('.tb-tlayer-sum'); if (sum) sum.textContent = String(tx.value || '').replace(/\s+/g, ' ').trim() || 'Empty'; }
    update();
    return;
  }
  if (t.id === 'eraseSize') { state.eraseSize = Number(t.value); update(); return; }
  if (t.dataset.m) { state.mood[t.dataset.m] = Number(t.value); update(); return; }
  const path = t.dataset.fx;
  if (path) { setPath(activeFx(), path, t.type === 'checkbox' ? t.checked : Number(t.value)); update(); }
});

// 글자 슬라이더를 더블클릭하면 그 값만 기본값으로
editBody.addEventListener('dblclick', e => {
  const t = e.target.closest('input[type=range][data-t]');
  const d = t && textDefault(t.dataset.t);
  if (d == null || !activeText()) return;
  activeText()[t.dataset.t] = d;
  t.value = d;
  update();
});

editBody.addEventListener('change', async e => {
  const t = e.target;
  if (t.type !== 'file') return;
  const file = t.files[0];
  t.value = '';
  if (!file) return;
  if (t.closest('.product-row')) {
    runImport(Number(t.closest('.product-row').dataset.i), () => importFromFile(file));
  }
});

// ── 이벤트: 캔버스 (제품 끌기 · 지우개) ───────────────────

/** 화면 좌표 → 배경 픽셀 좌표 (장면이 창보다 커서 잘려 있어도 그대로 맞는다) */
function toBg(e) {
  const rect = $('#overlay').getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(state.bg.w, (e.clientX - rect.left) * (state.bg.w / rect.width))),
    y: Math.max(0, Math.min(state.bg.h, (e.clientY - rect.top) * (state.bg.h / rect.height))),
  };
}

let gesture = null; // { kind: 'move', i, from, dx, dy } | { kind: 'erase', last } | { kind: 'corner', i, k }

const canvasEl = $('#canvas');
// Channel List 버튼 — 이미지 편집을 마치고 누르면 3 단계(Select Channel)로 넘어가 매체 목록이 열린다
canvasEl.addEventListener('click', e => {
  if (e.target.closest('[data-act="open-channels"]')) { goStep(2); openCopyGroups($('#editBody')); } // 우측 패널(Copy · Design)이 펼쳐진다
  if (e.target.closest('[data-act="confirm-channel"]')) {
    const a = findAsset(state.selectedId)?.asset, now = a?.library ? libraryNow(a.id) : null;
    if (!state.channels.length || !now || libFinal(a.id).includes(now.id)) return;
    // 지금 보던 에셋을 Final 로 — 다음 고칠 에셋이 남아 있으면 그쪽을 보여 준다
    setLibFinal(a.id, [...libFinal(a.id), now.id]);
    rememberChannel(a.id, now.id);
    const picks = libPicks(a.id), cur = libIndex(a.id), fin = libFinal(a.id);
    const next = [...picks.keys()].map(k => (cur + 1 + k) % picks.length).find(k => !fin.includes(picks[k].id));
    if (next !== undefined) { setIdx(a.id, next); syncViewedAsset(a.id); }
    refreshLibrary();
    return;
  }
});

// 매체 알약 — 하나만 고른다, 한 번 더 누르면 해제
canvasEl.addEventListener('click', e => {
  const btn = e.target.closest('[data-channel]');
  if (!btn) return;
  // 매체는 여러 개를 고를 수 있다 — 누르면 더하고, 한 번 더 누르면 그 매체만 뺀다. ALL 을 누르면 ALL 만, 다른 매체를 누르면 ALL 은 빠진다
  const k = btn.dataset.channel;
  state.channels = state.channels.includes(k) ? state.channels.filter(x => x !== k)
    : k === 'all' ? ['all'] : [...state.channels.filter(x => x !== 'all'), k];
  canvasEl.querySelectorAll('[data-channel]').forEach(b => b.classList.toggle('on', state.channels.includes(b.dataset.channel)));
  // 고르든 풀든 3 (Select Channel) 에 머문다
  state.step = 2;
  renderSteps();
  renderEdit();
  buildProductList();
  update();
});

// 합성 예시 토글 — 누르면 그 예시 컷을 미리보기·Edit panel 위에 덮고, 한 번 더 누르면 편집 화면으로 돌아온다
canvasEl.addEventListener('click', e => {
  const btn = e.target.closest('[data-example]');
  if (!btn) return;
  togglePreset(btn.dataset.example);
});

/**
 * Product / Object 예시 — 켜면 그 종류 슬롯을 비우고 예시 자리대로 깔고, 끄면 그 종류를 다 거둔다 (다른 종류는 그대로).
 * 제품을 다 거두면 빈 제품 칸 하나를 남긴다 (링크·업로드를 넣을 자리)
 */
function togglePreset(kind) {
  const on = !state.preset[kind];
  // Product / Object 예시는 하나만 — 하나를 켜면 다른 쪽 예시는 거둔다 (둘이 겹쳐 보이지 않게)
  const other = kind === 'product' ? 'object' : 'product';
  if (on && state.preset[other]) {
    state.slots = state.slots.filter(sl => sl.kind !== other);
    state.preset[other] = false;
    canvasEl.querySelector(`[data-example="${other}"]`)?.classList.remove('on');
  }
  state.slots = state.slots.filter(sl => sl.kind !== kind);
  // 예시 제품을 깔지 않을 때는 빈 제품 칸이 늘 하나는 있게
  if (!(kind === 'product' && on) && !slotsOf('product').length) state.slots.unshift(newSlot(0));
  state.active = 0;
  state.preset[kind] = on;
  setStatus('', false, kind);
  if (on && kind === 'object') OBJECT_EXAMPLE.forEach(ex => placeObject(OBJECTS.find(o => o.id === ex.id), ex.place, ex.fx, ex.erase));
  else if (on) PRODUCT_EXAMPLE.forEach((ex, n) => placePresetProduct(ex, n));
  else { buildProductList(); update(); }
  canvasEl.querySelector(`[data-example="${kind}"]`)?.classList.toggle('on', on);
}

// 배너 텍스트 끌기 — 자리는 바탕 대비 비율. 2 단계(Image Edit)에서만 — 3 단계부터는 자리가 고정된다
canvasEl.addEventListener('pointerdown', e => {
  const box = e.target.closest('.tb-text-box');
  if (!box || !state.banner || state.step !== 1) return;
  // 다른 카피를 누르면 그 카피로 바꾸고 패널도 그 칸을 편다
  const li = Number(box.dataset.layer || 0);
  if (li !== state.textIdx) { state.textIdx = li; state.textOpen = true; renderEdit(); }
  const t = activeText();
  if (!t) return;
  e.preventDefault();
  const ov = $('#bannerOverlay');
  ov.setPointerCapture(e.pointerId);
  const r = ov.getBoundingClientRect();
  const move = ev => {
    t.x = Math.min(1, Math.max(0, x0 + (ev.clientX - e.clientX) / r.width));
    t.y = Math.min(1, Math.max(0, y0 + (ev.clientY - e.clientY) / r.height));
    update();
  };
  const x0 = t.x, y0 = t.y;
  const up = () => { ov.removeEventListener('pointermove', move); ov.removeEventListener('pointerup', up); ov.classList.remove('dragging'); };
  ov.classList.add('dragging');
  ov.addEventListener('pointermove', move);
  ov.addEventListener('pointerup', up);
});

canvasEl.addEventListener('pointerdown', e => {
  const overlay = e.target.closest('#overlay');
  // 제품·오브젝트도 2 단계(Image Edit)에서만 옮긴다
  if (!overlay || !state.bg || state.step !== 1) return;
  if (state.sampling) {
    sampleScreen(toBg(e));
    return;
  }
  if (state.picking !== null) {
    pickCorner(toBg(e));
    return;
  }
  const handle = e.target.closest('.handle');
  if (handle) {
    e.preventDefault();
    overlay.setPointerCapture(e.pointerId);
    gesture = { kind: 'corner', i: state.active, k: Number(handle.dataset.k) };
    return;
  }
  if (state.erasing) {
    e.preventDefault();
    overlay.setPointerCapture(e.pointerId);
    const p = toBg(e);
    gesture = { kind: 'erase', last: p };
    paintEraser(p, p);
    return;
  }
  const del = e.target.closest('.tb-rs-del');
  if (del) {
    e.preventDefault();
    removeSlot(Number(del.parentElement.dataset.i));
    return;
  }
  const knob = e.target.closest('.tb-rs');
  if (knob) {
    e.preventDefault();
    overlay.setPointerCapture(e.pointerId);
    const i = Number(knob.parentElement.dataset.i);
    const r = productRect(state.slots[i]);
    const c = knob.dataset.c;
    // 맞은편 모서리 (배경 픽셀) — 이 점을 붙든 채 키운다
    const anchor = { x: c.includes('w') ? r.x + r.w : r.x, y: c.includes('n') ? r.y + r.h : r.y };
    const p = toBg(e);
    gesture = { kind: 'scale', i, c, anchor, d0: Math.hypot(p.x - anchor.x, p.y - anchor.y), s0: state.slots[i].place.scale };
    return;
  }
  const target = e.target.closest('.product');
  // 빈 바탕을 누르면 크기 조절 상자를 끈다
  if (!target) {
    if (state.guide) { state.guide = false; update(); }
    return;
  }
  e.preventDefault();
  overlay.setPointerCapture(e.pointerId);
  const i = Number(target.dataset.i);
  const { dx, dy } = state.slots[i].place;
  gesture = { kind: 'move', i, from: toBg(e), dx, dy };
  state.active = i;
  state.guide = true;
  update();
});

canvasEl.addEventListener('pointermove', e => {
  if (!e.target.closest('#overlay') || !state.bg) return;
  if (state.erasing) moveBrushCursor(e);
  if (!gesture) return;
  const p = toBg(e);
  if (gesture.kind === 'corner') {
    const slot = state.slots[gesture.i];
    const r = productRect(slot);
    if (r) slot.screen.quadN[gesture.k] = { x: (p.x - r.x) / r.w, y: (p.y - r.y) / r.h };
    update();
    return;
  }
  if (gesture.kind === 'erase') {
    paintEraser(gesture.last, p);
    gesture.last = p;
    return;
  }
  if (gesture.kind === 'scale') {
    // 맞은편 모서리에서 손까지 거리 비로 키운다 — 가로세로 같은 비율
    const { i, c, anchor, d0, s0 } = gesture;
    const slot = state.slots[i];
    const st = findAsset(state.selectedId).asset.stage;
    const { w: W, h: H } = state.bg;
    const scale = Math.min(3, Math.max(0.1, s0 * Math.hypot(p.x - anchor.x, p.y - anchor.y) / Math.max(1, d0)));
    const h = st.h * H * scale;
    const w = h * (slot.product.w / slot.product.h);
    const x = c.includes('w') ? anchor.x - w : anchor.x;
    const y = c.includes('n') ? anchor.y - h : anchor.y;
    Object.assign(slot.place, { scale, dx: (x + w / 2) / W - st.cx, dy: (y + h) / H - st.bottom });
    update();
    return;
  }
  // 위치는 배경 대비 비율로 — 다른 에셋으로 바꿔도 같은 자리에 선다
  const place = state.slots[gesture.i].place;
  place.dx = gesture.dx + (p.x - gesture.from.x) / state.bg.w;
  place.dy = gesture.dy + (p.y - gesture.from.y) / state.bg.h;
  update();
});

canvasEl.addEventListener('pointerup', () => {
  const moved = gesture?.kind === 'move' || gesture?.kind === 'scale';
  if (gesture?.kind === 'corner') {
    const slot = state.slots[gesture.i];
    slot.screen.method = 2; // 손으로 고친 영역
    sampleQuad(slot);
    gesture = null;
    update();
    return;
  }
  gesture = null;
  // 끄는 동안 미뤄 둔 배경 색 계산을 손을 뗄 때 한 번 한다
  if (moved) update();
});
canvasEl.addEventListener('pointerleave', () => { const c = $('#brushCursor'); if (c) c.hidden = true; }, true);

// i 안내 창 — 하나를 body 에 두고 아이콘 옆에 띄운다 (Edit panel 은 넘치면 잘려서 그 안에 못 둔다)
const infoPop = document.createElement('div');
infoPop.className = 'tb-info-pop';
infoPop.hidden = true;
document.body.append(infoPop);
let infoPinned = null;
function showInfo(dot) {
  const info = INFO[dot.dataset.info];
  if (!info) return;
  infoPop.innerHTML = `
    <div class="tb-info-img${info.video ? ' video' : ''}">${info.video
      ? `<video src="${ASSET_DIR}/${info.video}" autoplay muted loop playsinline></video>`
      : info.img ? `<img src="${ASSET_DIR}/${info.img}" alt="" draggable="false" />` : ''}</div>
    <p class="tb-info-title">${esc(info.title)}</p>
    <p class="tb-info-text">${esc(info.text)}</p>`;
  infoPop.hidden = false;
  placeInfo(dot);
  // 영상은 크기를 읽은 뒤에야 창 높이가 정해진다 — 그때 한 번 더 자리를 잡는다
  infoPop.querySelector('video')?.addEventListener('loadedmetadata', () => placeInfo(dot), { once: true });
}
function placeInfo(dot) {
  // 아이콘 아래, 넘치면 위로. 화면 오른쪽 끝을 넘지 않게
  const r = dot.getBoundingClientRect();
  const w = infoPop.offsetWidth, h = infoPop.offsetHeight;
  const left = Math.max(12, Math.min(r.left - 12, innerWidth - w - 12));
  const top = r.bottom + 8 + h > innerHeight - 12 ? r.top - 8 - h : r.bottom + 8;
  Object.assign(infoPop.style, { left: `${left}px`, top: `${Math.max(12, top)}px` });
}
function hideInfo() { infoPop.hidden = true; infoPinned = null; }
document.addEventListener('mouseover', e => {
  const dot = e.target.closest('.tb-info');
  if (dot && !infoPinned) showInfo(dot);
});
document.addEventListener('mouseout', e => {
  const dot = e.target.closest('.tb-info');
  if (dot && !infoPinned && !dot.contains(e.relatedTarget)) infoPop.hidden = true;
});
// 누르면 고정, 다시 누르거나 바깥을 누르면 닫는다. 아코디언 머리 안에 있어도 머리는 안 눌리게
document.addEventListener('click', e => {
  const dot = e.target.closest('.tb-info');
  if (dot) {
    e.preventDefault();
    e.stopPropagation();
    if (infoPinned === dot) return hideInfo();
    infoPinned = dot;
    showInfo(dot);
    return;
  }
  if (infoPinned && !infoPop.contains(e.target)) hideInfo();
}, true);

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !infoPop.hidden) hideInfo();
  if (e.key !== 'Escape' || document.querySelector('.pi-backdrop')) return;
  if (state.erasing) setErasing(false);
  if (state.picking !== null) { state.picking = null; state.pickPts = []; update(); }
  if (state.sampling) setSampling(false);
});

// ── 다운로드 — 정사각 전체를 원본 해상도로 ───────────────────

/**
 * 3 단계에서 매체를 골랐으면 그 매체 사이즈 전부를 원래 픽셀로 그려 zip 하나로 받는다 (ALL 은 매체별 폴더).
 * LG.com 은 이미지 업로드 가이드대로 카피·CTA 없이 (아이콘·디스클레이머만)
 */
/** 받는 파일 이름 앞부분 — <new-year|lunar-new-year>-<maintheme|producttype>-<light|dark> */
function fileStem() {
  const hit = findAsset(state.selectedId);
  if (hit?.asset.custom) return `${edition().file}-upload`;
  const type = (hit?.group.label || 'visual').toLowerCase().replace(/[^a-z0-9]+/g, '');
  return `${edition().file}-${type}-${hit?.asset.tone || 'light'}`;
}

/**
 * 저장 — 블프 빌더(fileSaver.ts)와 같은 브라우저 기본 다운로드. 저장 위치는 Chrome 설정
 * "다운로드 전에 각 파일의 저장 위치 확인" 이 켜져 있을 때만 한 번 묻는다.
 * showSaveFilePicker 는 쓰지 않는다 — 블프에서 0 바이트 파일·겹치는 저장 창 문제가 있었다.
 * 저장 위치를 고르는 동안에도 받을 수 있게 주소는 60 초 뒤에 거둔다 (2 초면 고르는 사이에 끊겼다)
 */
/** 사용 기록 + 결과 썸네일 — 저장이 끝난 뒤, 실패해도 조용히 (관리자 화면 stats.html 이 본다) */
async function recordDownload(detail, pngs) {
  const output = newOutputId();
  await logUsage({ item: fileStem(), detail, files: pngs.length, output });
  const thumbs = [];
  for (const p of pngs) {
    const blob = await makeThumb(p.blob);
    if (blob) thumbs.push({ name: p.name, blob });
  }
  await uploadOutput(output, thumbs);
}

function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/**
 * 모두 Final 일 때의 Download ZIP — 묶음 › 에셋 › 매체 › 사이즈.png 로 담는다.
 * 매체는 각 에셋을 Final 로 보낼 때 고른 것. KV 는 Figma Banner 판 자리에 KV 를 깔고 (drawKvSlot), 이미지가 아직 없는 에셋은 사이즈 틀에 Copy 값만 그린다
 */
async function downloadFinalZip() {
  const safe = t => String(t).replace(/[\\/:*?"<>|]/g, '-').trim() || 'untitled';
  const zip = new JSZip(), btn = $('#download'), label = $('#downloadLabel');
  const jobs = [];
  for (const [key, picks] of Object.entries(state.libraryPick || {})) {
    const group = ASSET_GROUPS.find(g => g.key === key);
    for (const pk of picks) {
      const chans = state.libraryChannel?.[key]?.[pk.id] || [];
      const keys = chans[0] === 'all' ? [...PUBLIC_SLOTS] : chans.filter(k => PUBLIC_SLOTS.has(k));
      for (const ck of keys) for (const sl of slotsForChannel(ck, 'main')) jobs.push({ group: group?.label || key, pk, ck, sl });
    }
  }
  if (!jobs.length) return;
  let done = 0;
  exporting = true;
  btn.disabled = true;
  label.textContent = `0 / ${jobs.length}`;
  try {
    for (const { group, pk, ck, sl } of jobs) {
      const c = document.createElement('canvas');
      c.width = sl.w;
      c.height = sl.h;
      const kv = kvOf(pk);
      if (kv) drawKvSlot(c.getContext('2d'), sl, kv, await kvArtReady(kv), { imageOnly: ck === 'lg-com' }, await kvLogoReady(kv));
      else drawSlot(c.getContext('2d'), sl, null, state.copy, 'light', { imageOnly: ck === 'lg-com' });
      const blob = await new Promise(r => c.toBlob(r, 'image/png'));
      const ch = CHANNEL_ROWS.flat().find(x => x.key === ck)?.label || ck;
      zip.file(`${safe(group)}/${safe(pk.name)}/${safe(ch)}/${sl.key}.png`, blob);
      label.textContent = `${++done} / ${jobs.length}`;
    }
    saveBlob(await zip.generateAsync({ type: 'blob' }), `memberdays-final-${new Date().toISOString().slice(0, 10)}.zip`);
  } finally {
    exporting = false;
    btn.disabled = false;
    update();
  }
}

async function downloadSlots() {
  const hit = findAsset(state.selectedId);
  const pattern = hit.asset.pattern ? { seed: state.copy.patternSeed } : null;
  const board = hit.asset.banner || pattern ? 'main' : 'product';
  const art = pattern ? null : hit.asset.banner ? $('#bannerComp') : $('#comp');
  const keys = chKeys()[0] === 'all' ? [...PUBLIC_SLOTS] : chKeys();
  const zip = new JSZip();
  const btn = $('#download');
  const label = $('#downloadLabel');
  const total = keys.reduce((n, key) => n + slotsForChannel(key, board).length, 0);
  let done = 0;
  exporting = true;
  btn.disabled = true;
  label.textContent = `0 / ${total}`;
  const pngs = []; // 다운로드가 끝난 뒤 썸네일로 올린다
  try {
    for (const key of keys) {
      const folder = CHANNEL_ROWS.flat().find(c => c.key === key)?.label || key;
      for (const sl of slotsForChannel(key, board)) {
        const c = document.createElement('canvas');
        c.width = sl.w;
        c.height = sl.h;
        drawSlot(c.getContext('2d'), sl, art, state.copy, hit.asset.tone, { imageOnly: key === 'lg-com', pattern, ground: hit.asset.ground });
        const blob = await new Promise(r => c.toBlob(r, 'image/png'));
        (keys.length > 1 ? zip.folder(folder) : zip).file(`${sl.key}.png`, blob);
        pngs.push({ name: thumbName(sl.key), blob });
        label.textContent = `${++done} / ${total}`;
      }
    }
    const tag = chKeys()[0] === 'all' ? 'all' : chKeys().join('+');
    saveBlob(await zip.generateAsync({ type: 'blob' }), `${fileStem()}-${tag}.zip`);
    void recordDownload(tag, pngs);
  } finally {
    exporting = false;
    btn.disabled = false;
    update();
  }
}

$('#download').addEventListener('click', async () => {
  if (videoActive()) { void downloadVideo(); return; }
  if (allFinal() && window.JSZip) { void downloadFinalZip(); return; }
  if (state.step >= 2 && state.channels.length && SHOW_SLOTS && window.JSZip) { void downloadSlots(); return; }
  if (findAsset(state.selectedId)?.asset.pattern) return; // Pattern 은 매체 사이즈 묶음으로만 받는다
  const isBanner = activeText() && state.banner?.assetId === state.selectedId;
  if (!isBanner && (!$('#comp') || !state.bg)) return;
  // 화면용 캔버스를 그대로 쓰면 지우개 표시 등과 섞일 일이 없도록 새로 그린다
  const out = document.createElement('canvas');
  if (isBanner) {
    out.width = state.banner.w;
    out.height = state.banner.h;
    paintBanner(out.getContext('2d'));
  } else {
    out.width = state.bg.w;
    out.height = state.bg.h;
    paint(out.getContext('2d'));
  }
  const blob = await new Promise(r => out.toBlob(r, 'image/png'));
  if (blob) {
    saveBlob(blob, `${fileStem()}.png`);
    void recordDownload('visual', [{ name: thumbName(fileStem()), blob }]);
  }
});

/**
 * 사이드바 폭 드래그 — 값은 localStorage 에 남기고, 더블클릭하면 기본값으로.
 * side: 오른쪽으로 끌 때 폭이 늘어나는 쪽이 'left'.
 */
function dragWidth(panel, handle, key, initial, min, max, side) {
  const apply = w => { panel.style.width = `${w}px`; };
  let w = initial;
  try {
    const saved = Number(localStorage.getItem(key));
    if (saved >= min && saved <= max) w = saved;
  } catch { /* storage unavailable */ }
  apply(w);
  const save = () => { try { localStorage.setItem(key, String(w)); } catch { /* ignore */ } };

  handle.addEventListener('mousedown', e => {
    e.preventDefault();
    const x0 = e.clientX;
    const w0 = w;
    handle.classList.add('dragging');
    const move = ev => {
      const d = ev.clientX - x0;
      w = Math.min(max, Math.max(min, side === 'left' ? w0 + d : w0 - d));
      apply(w);
    };
    const up = () => {
      handle.classList.remove('dragging');
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      save();
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  });
  handle.addEventListener('dblclick', () => { w = initial; apply(w); save(); });
}

dragWidth($('#leftPanel'), $('#leftDrag'), 'tib.leftW', 320, 256, 520, 'left');
dragWidth($('#rightPanel'), $('#rightDrag'), 'tib.rightW', 384, 300, 640, 'right');

renderEdition();
selectAsset(null);
renderSavedDock();
// 홈 화면에서 저장된 작업을 눌러 들어왔으면 그 상태로 바로 이어서 연다
try {
  const openKey = localStorage.getItem('md-open-saved');
  if (openKey) { localStorage.removeItem('md-open-saved'); if (savedWork[openKey]) restoreWork(openKey); }
} catch { /* 저장소를 못 읽으면 그냥 빌더만 */ }

// 구워 둔 에셋 목록을 읽고 팔레트를 다시 그린다 (스크립트를 다시 돌린 뒤 새로고침하면 반영)
fetch(`${ASSET_DIR}/manifest.json`, { cache: 'no-cache' })
  .then(r => (r.ok ? r.json() : []))
  .then(list => {
    manifest = new Map(list.map(m => [m.id, m]));
    renderPalette();
  })
  .catch(err => console.error('[manifest]', err));
