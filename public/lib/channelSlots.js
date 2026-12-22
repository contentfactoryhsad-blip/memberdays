/**
 * 매체별 배너 사이즈 — 데이터는 lib/channelSlotData.js (Figma 에서 뽑은 값).
 * Main Theme 과 Product Type 이 각자 보드를 쓴다 (board: 'main' | 'product').
 *
 *   art   : [x, y, 한 변] — 빌더의 3000² 완성 컷을 그대로 이 자리에 놓는다
 *   fades : KV 를 바탕으로 녹이는 그라데이션 — box 안을 p0 → p1 방향으로 stops 대로 칠한다.
 *           text 표시가 붙은 건 Product Type 라이트의 텍스트 그라데이션 — 다크에서는 안 그린다
 *   rows  : Eyebrow·Headline·Subcopy — Figma 자리에서 시작해 위 줄이 늘면 그만큼 아래로 민다
 *   cta   : stack 이면 마지막 보이는 카피 아래 Figma 와 같은 간격 (줄을 끄면 당겨 붙는다), 아니면 b 자리 고정 (가로 띠)
 *   disc  : Disclaimer — 왼쪽 x, 바닥에서 bottom 위, 폭 w. 흰 빛 + 검은 그림자 두 겹 (Figma 효과 그대로, Dark 글자 모드는 반대)
 * 줄 높이는 Figma 와 같이 글자 크기의 106%, CTA 는 100%.
 */
import { UPLOAD_ART } from './uploadArt.js';
import { SLOT_DATA } from './channelSlotData.js';
import { ICON_LIST, iconSvg, splitLabel } from './icons.js';
import { drawPattern } from './patternLayout.js';

/*
  아이콘 줄 — LG.com 히어로 두 사이즈(ST0001 1920×720 · 720×960)에만. 자리는 블프 빌더 lgcomSlots.ts 와 같다.
  Copy 패널의 Icons 를 켜면 그린다 (종류 Solid/Line · 색 · 1~3 개 · 아이콘·캡션). LG.com 다운로드에도 남는다
*/
const ICON_ROWS = {
  'lgcom-ST0001-pc-1920x720': { x: 240, y: 486, w: 424, h: 60 },
  'lgcom-ST0001-mo-720x960': { x: 34, y: 762, w: 510, h: 72 },
};
/*
  카피 없는 사이즈 — 로고·카피·CTA·고지문 없이 배경(+그라데이션)만. 세일즈 배너 빌더와 같은 판들 (Figma 에서도 카피 인스턴스를 숨겼다, 2026-11-02)
*/
const NO_COPY = new Set(['thinq-1000x800', 'telus-health-1080x720', 'telus-health-1000x1000', 'plna-penezenka-330x135', 'taiwan-affiliate-1500x1000']);
const iconCache = new Map();
let iconRedraw = () => {};
/** 아이콘 SVG 를 처음 읽으면 다시 그리게 — builder-app 이 renderSlots 를 넘긴다 */
export const onIconLoad = fn => { iconRedraw = fn; };
function iconImage(id, style, size) {
  const k = `${id}|${style}`;
  if (!iconCache.has(k)) {
    const img = new Image();
    img.onload = () => iconRedraw();
    // 투명도는 Figma 아이콘 그대로 (Solid 의 동그란 바탕 opacity 0.8)
    const svg = iconSvg(id, style, size).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ');
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    iconCache.set(k, img);
  }
  const img = iconCache.get(k);
  return img.complete && img.naturalWidth ? img : null;
}

/** 블프 IconRowInline 을 캔버스로 — 비율은 모두 줄 높이에서 나온다 */
function drawIconRow(ctx, box, ic) {
  const kind = ic.kind === 'line' ? 'line' : 'solid';
  const style = `${kind}-${ic.color}`;
  const isWhite = ic.color === 'white', isLine = kind === 'line';
  const h = box.h, fs = h * 0.2333, lh = fs * 1.14;
  const gap = isLine ? h * 0.195 : h * 0.293;
  const itemGap = isLine ? 0 : h * 0.1667;
  const ink = isWhite ? '#FFFFFF' : '#141414', halo = isWhite ? '#000000' : '#FFFFFF';
  const items = ic.ids[kind].slice(0, ic.count).map((id, i) => ({ id, item: ICON_LIST.find(x => x.id === id), custom: ic.labels[kind][i]?.trim() || null })).filter(x => x.item);
  ctx.save();
  ctx.font = `600 ${fs}px "LGEI Text", sans-serif`;
  ctx.letterSpacing = `${fs * 0.02}px`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  let x = box.x;
  const cy = box.y + h / 2;
  // Line 은 줄 전체에 흐린 테두리(drop-shadow), Solid 는 글자에만 — 블프와 같은 효과를 두 겹 그림자로
  const shadow = (blur) => { ctx.shadowColor = halo; ctx.shadowBlur = blur * Math.hypot(ctx.getTransform().a, ctx.getTransform().b); };
  items.forEach(({ id, item, custom }, i) => {
    const [l1, l2] = custom?.includes('\n') ? [custom.split('\n')[0], custom.split('\n').slice(1).join(' ')] : splitLabel(custom ?? item.label);
    const img = iconImage(id, style, 60);
    for (const blur of isLine ? [h * 0.061, h * 0.183] : [0]) {
      if (isLine) shadow(blur); else ctx.shadowBlur = 0;
      if (img) ctx.drawImage(img, x, box.y, h, h);
    }
    let tx = x + h + itemGap;
    const lines = l2 ? [l1, l2] : [l1];
    const top = cy - (lines.length * lh) / 2 + lh / 2;
    for (const blur of isLine ? [h * 0.061, h * 0.183] : [h * 0.366, h * 0.122]) {
      shadow(blur);
      ctx.fillStyle = ink;
      lines.forEach((t, n) => ctx.fillText(t, tx, top + n * lh));
    }
    ctx.shadowBlur = 0;
    const tw = Math.max(...lines.map(t => ctx.measureText(t).width));
    x = tx + tw + (isLine ? h * 0.1 : 0);
    if (isLine && i < items.length - 1) {
      x += gap;
      const dl = h * 0.6667, dt = Math.max(1, h * 0.0167);
      for (const blur of [h * 0.061, h * 0.183]) { shadow(blur); ctx.fillStyle = ink; ctx.fillRect(x, cy - dl / 2, dt, dl); }
      ctx.shadowBlur = 0;
      x += dt + gap;
    } else x += gap;
  });
  ctx.restore();
}

// 다크 톤 — 라이트 KV 의 베이지(#9c9185 등)로 칠한 바탕·그라데이션을 다크 KV 의 같은 자리 색으로 바꾼다
// (#182a24 — 라이트 KV 에서 그 색인 자리들을 다크 KV 에서 읽은 평균, 자리마다 차이 ±3 안쪽). 검정은 그대로
const DARK = '#182a24';
const toneColor = (hex, tone) => (tone === 'dark' && hex !== '#000000' ? DARK : hex);

/** 매체 key → 사이즈 목록. 'all' 은 모든 매체를 이어 붙인다. 아직 없는 매체는 빈 배열 */
/*
  ThinQ — Trade In-Up 빌더에서 더한 매체 (1000×800 한 판, 카피 없이 이미지만). KV 자리는 Trade In-Up Figma 값 그대로 — New Year 템플릿이 나오면 다시 잰다
*/
const EXTRA_SLOTS = {
  thinq: [{ key: 'thinq-1000x800', label: 'ThinQ', w: 1000, h: 800, bg: '#000000', art: [-721, -796, 2440] }],
};

export function slotsForChannel(key, board = 'main') {
  const set = { ...(SLOT_DATA[board] || {}) };
  for (const [k, list] of Object.entries(EXTRA_SLOTS)) set[k] ??= list;
  return key === 'all' ? Object.values(set).flat() : set[key] || [];
}

const HEAD = '"LGEI Headline", sans-serif';
const TEXT = '"LGEI Text", sans-serif';
const LOGOS = { white: 'assets/memberdays/logo/lg-logo-white.svg', black: 'assets/memberdays/logo/lg-logo-black.svg', og: 'assets/memberdays/logo/lg-logo-og.svg', ogwhite: 'assets/memberdays/logo/lg-logo-ogwhite.svg' };

/** 글 상자 폭에 맞춰 줄을 나눈다 — 줄바꿈(Enter)은 그대로, 넘치면 단어 단위로. maxLines 를 넘으면 마지막 줄 끝을 … 로 */
function wrap(ctx, text, maxW, maxLines = Infinity) {
  const out = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > maxW) { out.push(line); line = word; } else line = next;
    }
    out.push(line);
  }
  if (out.length <= maxLines) return out;
  const kept = out.slice(0, maxLines);
  let last = `${kept[maxLines - 1]} ${out[maxLines]}`;
  while (last && ctx.measureText(`${last}…`).width > maxW) last = last.slice(0, -1).trimEnd();
  kept[maxLines - 1] = `${last}…`;
  return kept;
}

const logoCache = new Map();
function logoImage(id) {
  const src = LOGOS[id] || LOGOS.white;
  if (!logoCache.has(src)) {
    const img = new Image();
    img.src = src;
    logoCache.set(src, img);
  }
  return logoCache.get(src);
}
/** 로고 SVG 가 아직 안 읽혔으면 읽힌 뒤 한 번 더 그리게 */
export const logosReady = () => Promise.all(Object.keys(LOGOS).map(id => {
  const img = logoImage(id);
  return img.complete ? null : new Promise(r => { img.onload = img.onerror = r; });
}));

/**
 * 사이즈 하나를 ctx 에 slot.w × slot.h 좌표로 그린다 (미리보기는 바깥에서 ctx 를 줄여 둔다).
 * art: 3000² 완성 컷 캔버스(또는 이미지), cs: lib/channelCopy.js 의 Copy 상태, tone: 'light' | 'dark'
 */
/**
 * 올린 이미지(UPLOAD IMAGE) 전용 — 블프 빌더 MirrorFill 과 같다 (배너 자동화 플러그인 "Color Expand").
 * 컷이 못 덮는 곳은 컷 가장자리 띠(한 변의 1% — 3000 이면 30px)를 바깥으로 뒤집어 늘려 채운다 (모서리는 두 방향으로 뒤집는다).
 * 뒤집어야 맞닿는 줄이 컷 가장자리 그 픽셀이라 이음매가 안 보인다. 1px 줄을 늘리는 drawArtFilled 는 사진에서 줄무늬로 번져서 쓰지 않는다
 */
const MIRROR_INSET = 0.01;
function drawArtMirrored(ctx, art, [ax, ay, as], W, H) {
  const nw = art.naturalWidth || art.width, nh = art.naturalHeight || art.height;
  const gapT = Math.max(0, ay), gapB = Math.max(0, H - (ay + as)), gapL = Math.max(0, ax), gapR = Math.max(0, W - (ax + as));
  const fx = Math.max(1, Math.round(nw * MIRROR_INSET)), fy = Math.max(1, Math.round(nh * MIRROR_INSET));
  const OV = 2; // 컷 밑으로 2px 겹쳐 그린다 — 반 픽셀 차이로 바탕색 줄이 비치지 않게
  const x1 = ax + as - OV, y1 = ay + as - OV;
  const draw = (sx, sy, sw, sh, dx, dy, dw, dh, flipX, flipY) => {
    ctx.save();
    ctx.translate(dx + (flipX ? dw : 0), dy + (flipY ? dh : 0));
    ctx.scale(flipX ? -1 : 1, flipY ? -1 : 1);
    ctx.drawImage(art, sx, sy, sw, sh, 0, 0, dw, dh);
    ctx.restore();
  };
  ctx.imageSmoothingQuality = 'high';
  if (gapT > 0) draw(0, 0, nw, fy, ax, 0, as, gapT + OV, false, true);
  if (gapB > 0) draw(0, nh - fy, nw, fy, ax, y1, as, gapB + OV, false, true);
  if (gapL > 0) draw(0, 0, fx, nh, 0, ay, gapL + OV, as, true, false);
  if (gapR > 0) draw(nw - fx, 0, fx, nh, x1, ay, gapR + OV, as, true, false);
  if (gapT > 0 && gapL > 0) draw(0, 0, fx, fy, 0, 0, gapL + OV, gapT + OV, true, true);
  if (gapT > 0 && gapR > 0) draw(nw - fx, 0, fx, fy, x1, 0, gapR + OV, gapT + OV, true, true);
  if (gapB > 0 && gapL > 0) draw(0, nh - fy, fx, fy, 0, y1, gapL + OV, gapB + OV, true, true);
  if (gapB > 0 && gapR > 0) draw(nw - fx, nh - fy, fx, fy, x1, y1, gapR + OV, gapB + OV, true, true);
  ctx.drawImage(art, ax, ay, as, as);
}

/** 밝은 색인지 — 올린 그림 바탕이 밝으면 글자는 #111, 로고는 OG */
const isLightHex = hex => {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255) > 150;
};

/**
 * opts.imageOnly: LG.com 다운로드용 — 카피·CTA 없이 (이미지 업로드 가이드: 아이콘·디스클레이머만 남긴다)
 * opts.pattern : { seed } — Pattern 비주얼. KV 대신 카피 자리를 먼저 재고 남은 칸에 블록을 깐다 (lib/patternLayout.js).
 *                바탕이 밝아서 글자는 검정, 로고는 기본 LG OG
 */
export function drawSlot(ctx, slot, art, cs, tone = 'light', opts = {}) {
  if (NO_COPY.has(slot.key)) slot = { ...slot, logo: null, rows: [], cta: null, disc: null };
  const { w: W, h: H } = slot;
  const show = cs.show;
  const pattern = opts.pattern;
  // ground: UPLOAD IMAGE 바탕색 (가장자리 평균) — KV 용 바탕·그라데이션 대신 이 색 + 거울 채우기 (크리스마스 빌더와 같다)
  const ground = pattern ? null : opts.ground || null;
  // 글자 모드 — Light 는 흰 글자, Dark 는 검은 글자 (카피·동그란 CTA·Disclaimer). Pattern 은 늘 검정
  const dark = pattern ? true : ground ? isLightHex(ground) || cs.textMode === 'dark' : cs.textMode === 'dark';
  const ink = pattern ? '#141414' : ground && isLightHex(ground) ? '#111111' : dark ? '#000' : '#fff';
  ctx.save();
  ctx.clearRect(0, 0, W, H);

  const lay = layoutCopy(ctx, slot, cs, opts);
  if (pattern) {
    drawPattern(ctx, W, H, lay.blocked, pattern.seed);
  } else {
    ctx.fillStyle = ground || toneColor(slot.bg || '#000000', tone);
    ctx.fillRect(0, 0, W, H);
    if (art && slot.art && ground) drawArtMirrored(ctx, art, UPLOAD_ART[slot.key] || slot.art, W, H);
    else if (art && slot.art) {
      const [ax, ay, as] = slot.art;
      ctx.imageSmoothingQuality = 'high';
      // opts.mirror: 그림 밖(바탕)을 그림 가장자리를 뒤집어 늘려 채운다 — KV 정사각 끝이 바탕 단색과 경계로 보이지 않게 (2026-12-22 요청)
      if (opts.mirror) drawArtMirrored(ctx, art, slot.art, W, H);
      else ctx.drawImage(art, ax, ay, as, as);
      // afterArt: 그림 바로 위에 더 그릴 것 (KV 로고 — builder-app.js drawKvSlot). 페이드·카피보다 아래
      opts.afterArt?.(ctx, slot.art);
    }
    for (const f of ground ? [] : slot.fades || []) {
      if (f.text && tone === 'dark') continue;
      const alpha = (hex, a) => `${hex}${Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, '0')}`;
      if (f.stops.length === 1) ctx.fillStyle = alpha(toneColor(f.stops[0][1], tone), f.stops[0][2]);
      else {
        const g = ctx.createLinearGradient(f.p0[0], f.p0[1], f.p1[0], f.p1[1]);
        f.stops.forEach(([pos, hex, a]) => g.addColorStop(pos, alpha(toneColor(hex, tone), a)));
        ctx.fillStyle = g;
      }
      ctx.fillRect(...f.box);
    }
  }

  // 로고 — 고른 게 없으면 템플릿 기본(White), Pattern 은 밝은 바탕이라 LG OG
  if (lay.logo) {
    const [lx, ly, lw, lh] = lay.logo;
    const img = logoImage(cs.logoId || (pattern || (ground && isLightHex(ground)) ? 'og' : 'white'));
    if (img.complete && img.naturalWidth) ctx.drawImage(img, lx, ly, lw, lh);
  }

  // 카피
  ctx.fillStyle = ink;
  ctx.textBaseline = 'top';
  for (const r of lay.rows) {
    ctx.font = r.font;
    ctx.textAlign = r.align;
    r.lines.forEach(l => ctx.fillText(l.text, r.tx, l.y));
  }

  // CTA
  const cta = lay.cta;
  if (cta?.round) {
    // LG.com 일부 사이즈 — 글자 없는 동그란 화살표 버튼 (흰 테두리)
    const fh = cta.h, r = fh / 2, cx = cta.x + r, cy = cta.y + r;
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1, fh * 0.03);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, r - ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.stroke();
    const a = fh * 0.16;
    ctx.beginPath();
    ctx.moveTo(cx - a, cy); ctx.lineTo(cx + a, cy);
    ctx.moveTo(cx + a * 0.35, cy - a * 0.65); ctx.lineTo(cx + a, cy); ctx.lineTo(cx + a * 0.35, cy + a * 0.65);
    ctx.stroke();
  } else if (cta) {
    ctx.font = cta.font;
    ctx.fillStyle = '#FD312E';
    ctx.beginPath();
    ctx.roundRect(cta.x, cta.y, cta.w, cta.h, cta.rad);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(cta.text, cta.x + cta.w / 2, cta.y + cta.h / 2 + cta.sz * 0.04);
  }

  // 아이콘 줄 — LG.com 히어로 두 사이즈만, Copy 패널에서 Icons 를 켰을 때
  if (ICON_ROWS[slot.key] && cs.icon && cs.icon.kind !== 'none') drawIconRow(ctx, ICON_ROWS[slot.key], cs.icon);

  // Disclaimer — 바닥 기준, 흰 빛과 검은 그림자 두 겹
  if (lay.disc) {
    const d = lay.disc;
    ctx.font = d.font;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    const draw = () => d.lines.forEach(l => ctx.fillText(l.text, d.x, l.y));
    // 그림자 흐림은 변환을 안 따라가서 줄여 그리는 배율만큼 곱한다
    const k = Math.hypot(ctx.getTransform().a, ctx.getTransform().b);
    // 흰 글자는 흰 빛 + 검은 그림자, 검은 글자는 반대로. Pattern 은 밝은 바탕이라 흰 빛만 옅게
    ctx.fillStyle = ink;
    ctx.shadowColor = dark ? 'rgba(0,0,0,1)' : 'rgba(255,255,255,1)';
    ctx.shadowBlur = d.sz * 1.5 * k;
    if (!pattern) draw();
    ctx.shadowColor = dark ? 'rgba(255,255,255,1)' : 'rgba(0,0,0,1)';
    ctx.shadowBlur = d.sz * 0.5 * k;
    draw();
  }
  ctx.restore();
}

/**
 * 카피 자리 계산 — 그리지 않고 줄·CTA·로고·고지문 위치와 차지한 영역(blocked)만 낸다.
 * drawSlot 이 그대로 그리고, Pattern 은 blocked 를 피해 블록을 깐다
 */
function layoutCopy(ctx, slot, cs, opts) {
  const { h: H } = slot;
  const show = cs.show;
  // 입력란은 문구가 채워진 채 시작한다 — 칸을 비우면 그 줄은 빠진다 (체크를 끈 것과 같다, Trade In-Up 규칙)
  const val = k => (cs.copy[k] ?? '').trim();
  const blocked = [];
  const out = { rows: [], cta: null, logo: null, disc: null, blocked };
  ctx.save();

  if (slot.logo && show.logo) {
    out.logo = slot.logo;
    const [x, y, w, h] = slot.logo;
    blocked.push({ x, y, w, h, kind: 'logo' });
  }

  // 카피 — Figma 자리에서 시작해 위에서부터 쌓는다. 줄 수가 달라지면 아래 줄을 그만큼 민다
  const rows = opts.imageOnly ? [] : slot.rows || [];
  const FACE = { eyebrow: [TEXT, 400], headline: [HEAD, 600], subcopy: [TEXT, 400] };
  const on = { eyebrow: show.eyebrow && !!val('eyebrow'), headline: !!val('headline'), subcopy: show.subcopy && !!val('subcopy') };
  let shift = 0, lastEnd = null, lastFigmaEnd = null;
  rows.forEach(r => {
    if (!on[r.k]) return;
    const [face, weight] = FACE[r.k];
    const font = `${weight} ${r.sz}px ${face}`;
    ctx.font = font;
    const align = r.al === 'C' ? 'center' : r.al === 'R' ? 'right' : 'left';
    const tx = r.al === 'C' ? r.x + r.w / 2 : r.al === 'R' ? r.x + r.w : r.x;
    const lh = r.sz * 1.06;
    // 낮은 띠 배너(120 이하)와 줄 수를 고정한 칸(clamp)은 Figma 줄 수를 넘으면 말줄임 — CTA 가 밀리지 않게
    const lines = wrap(ctx, val(r.k), r.w, H <= 120 || r.clamp ? r.lines : Infinity);
    // 앞 줄이 숨겨졌으면 그 자리만큼 당긴다 — 첫 줄은 Figma 의 첫 줄 자리에서
    const y = lastEnd == null ? rows[0].y : lastEnd + (r.y - lastFigmaEnd);
    const placed = lines.map((text, n) => ({ text, y: y + n * lh + (lh - r.sz) / 2 }));
    out.rows.push({ font, align, tx, lines: placed });
    placed.forEach(l => {
      const w = ctx.measureText(l.text).width;
      const x = align === 'center' ? tx - w / 2 : align === 'right' ? tx - w : tx;
      blocked.push({ x, y: l.y, w, h: r.sz, kind: 'copy' });
    });
    lastEnd = y + lines.length * lh;
    lastFigmaEnd = r.y + r.h;
    shift = lastEnd - lastFigmaEnd;
  });
  // 세로로 쌓는 CTA 는 마지막 보이는 줄 아래에 Figma 의 (마지막 줄 → CTA) 간격으로 — 줄을 꺼도 오토레이아웃처럼 당겨 붙는다
  const lastRow = rows[rows.length - 1];
  const ctaY = fy => (lastEnd != null && lastRow ? lastEnd + (fy - (lastRow.y + lastRow.h)) : fy + shift);

  if (!opts.imageOnly && slot.cta && show.cta && val('cta')) {
    const b = slot.cta;
    const [fx, fy, fw, fh] = b.b;
    const by = b.stack ? ctaY(fy) : fy;
    if (b.round) out.cta = { round: true, x: fx, y: by, w: fh, h: fh };
    else {
      const font = `400 ${b.sz}px ${TEXT}`;
      ctx.font = font;
      const bw = ctx.measureText(val('cta')).width + b.pad * 2;
      const headRow = rows.find(r => r.k === 'headline') || rows[0];
      const centered = b.stack && headRow?.al === 'C';
      const bx = centered ? fx + fw / 2 - bw / 2 : fx;
      out.cta = { x: bx, y: by, w: bw, h: fh, rad: b.rad, sz: b.sz, font, text: val('cta') };
    }
    blocked.push({ x: out.cta.x, y: out.cta.y, w: out.cta.w, h: out.cta.h, kind: 'copy' });
  }

  const discKey = slot.label === 'LG.com' ? 'disclaimer' : 'disclaimerMedia';
  if (slot.disc && show.disclaimer && val(discKey)) {
    const d = slot.disc;
    const font = `400 ${d.sz}px ${TEXT}`;
    ctx.font = font;
    // LG.com 사이즈는 Copy 패널의 LG.com 칸, 나머지 매체는 Media 칸
    const lines = wrap(ctx, val(discKey), d.w);
    const lh = d.sz * 1.2;
    const placed = lines.map((text, n) => ({ text, y: H - d.bottom - (lines.length - 1 - n) * lh }));
    out.disc = { x: d.x, sz: d.sz, font, lines: placed };
    placed.forEach(l => blocked.push({ x: d.x, y: l.y - d.sz, w: ctx.measureText(l.text).width, h: d.sz, kind: 'disc' }));
  }
  ctx.restore();
  return out;
}
