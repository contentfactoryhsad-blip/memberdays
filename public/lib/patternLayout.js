/**
 * Pattern 비주얼 — 매체 사이즈마다 카피를 피해 기하학 블록을 자동 배치한다 (시안: output/kv-banner-layout.html).
 *
 * 규칙 (2026-11-13 합의)
 *   1. 그리드  : 배너를 정사각 칸으로 나눈다. 블록 하나 = 한 칸
 *   2. 카피 비우기 : 카피(eyebrow~CTA)·로고·고지문이 실제로 차지한 영역 + 여백에 겹치는 칸은 쓰지 않는다
 *   3. 2027 먼저 : 가로형은 한 줄(4×2칸), 세로형·정사각은 2×2 배치(2×4칸) — 카피 반대편에 고정.
 *                 안 들어가면 칸을 줄여 다시 시도하고, 그래도 안 되면 숫자 높이를 한 칸으로 줄인다
 *   4. 나머지 채우기 : 카피에서 멀어지는 쪽으로 계단 모양 경계를 만들어 그 바깥만 채운다. 빨강은 개수 제한
 *   5. seed : 같은 seed = 같은 배치. 사이즈마다 seed 에 크기를 섞어 서로 다른 배치가 나온다
 *
 * drawPattern(ctx, W, H, blocked, seed) — blocked: [{x, y, w, h, kind: 'copy'|'logo'|'disc'}] (배너 픽셀)
 */

export const PATTERN_BG = '#F2E1D3';
const C = { red: '#AA131B', beige: '#E8CDB2', taupe: '#C1AE9F', sand: '#DCC5B2', cream: '#F3E3D6', line: '#D4AC7C' };
const FILLS = [C.beige, C.beige, C.taupe, C.sand, C.cream];
export const DIGIT_FONT = 'Didot, "Bodoni Moda", "Bodoni 72", serif';

// 2027 배치 모양 — 칸 단위 (cw × ch), 숫자 하나 높이 dh, 숫자 자리
const LAYOUTS = {
  row2: { cw: 4, ch: 2, dh: 2, at: i => [i, 0] },
  row1: { cw: 4, ch: 1, dh: 1, at: i => [i, 0] },
  grid2: { cw: 2, ch: 4, dh: 2, at: i => [i % 2, Math.floor(i / 2) * 2] },
  grid1: { cw: 2, ch: 2, dh: 1, at: i => [i % 2, Math.floor(i / 2)] },
};

function rng(seed) {
  let s = seed >>> 0 || 1;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  return { rnd, pick: a => a[Math.floor(rnd() * a.length)], int: (a, b) => a + Math.floor(rnd() * (b - a + 1)) };
}

/** 배너 모양 — 가로형 / 세로형 / 정사각 */
export const orientOf = (W, H) => (W / H >= 1.25 ? 'horizontal' : H / W >= 1.25 ? 'vertical' : 'square');

/** 칸 그리드 + 2027 자리를 정한다. 실패하면 null */
function planGrid(W, H, blocked, rnd) {
  const orient = orientOf(W, H);
  const copy = blocked.filter(b => b.kind === 'copy');
  const src = copy.length ? copy : blocked;
  const cx0 = src.length ? Math.min(...src.map(b => b.x)) : 0, cy0 = src.length ? Math.min(...src.map(b => b.y)) : 0;
  const cx1 = src.length ? Math.max(...src.map(b => b.x + b.w)) : 0, cy1 = src.length ? Math.max(...src.map(b => b.y + b.h)) : 0;
  const copyC = { x: (cx0 + cx1) / 2, y: (cy0 + cy1) / 2 };

  const prefs = orient === 'horizontal' ? ['row2', 'row1'] : orient === 'vertical' ? ['grid2', 'row1', 'grid1'] : ['grid2', 'row2', 'row1', 'grid1'];
  const side = orient === 'horizontal' ? H : orient === 'vertical' ? W : Math.min(W, H);
  const n0 = orient === 'horizontal' ? 4 : orient === 'vertical' ? Math.max(2, Math.min(6, Math.round(W / 130))) : 4;

  // 2027 을 카피 옆(가로)에 둘지 아래·위(세로)에 둘지 — 카피가 가로 가운데 정렬이면 아래, 아니면 배너 모양대로
  const centeredCopy = Math.abs(copyC.x - W / 2) < W * 0.12;
  const horizontalAway = !centeredCopy && orient === 'horizontal';
  // 칸이 큰 것부터. 같은 칸 크기에서는 배치 모양 순서대로, 옆 축 가운데(반 칸 안)에 놓이면 바로 쓴다.
  // 끝까지 그런 자리가 없으면 처음 찾은 자리
  let fallback = null;
  for (let n = n0; n <= n0 + 6; n++) {
    const T = side / n;
    const cols = Math.ceil(W / T) + 2, rows = Math.ceil(H / T) + 2;
    // 카피 반대쪽 끝에 칸을 맞춘다. 가운데 정렬이면 배너 가운데에 칸 경계가 오게 (2·4 칸 블록이 정확히 가운데)
    const ax = centeredCopy ? 'mid' : copyC.x < W * 0.4 ? 'end' : copyC.x > W * 0.6 ? 'start' : 'mid';
    const ay = copyC.y < H * 0.4 ? 'end' : copyC.y > H * 0.6 ? 'start' : 'mid';
    const OX = ax === 'end' ? W - cols * T : ax === 'start' ? 0 : W / 2 - Math.ceil(W / 2 / T + 1) * T;
    const OY = ay === 'end' ? H - rows * T : ay === 'start' ? 0 : H / 2 - Math.ceil(H / 2 / T + 1) * T;
    const m = Math.max(3, T * 0.25);
    const hit = (x, y) => blocked.some(b => x < b.x + b.w + m && x + T > b.x - m && y < b.y + b.h + m && y + T > b.y - m);
    const grid = [];
    for (let r = 0; r < rows; r++) {
      grid.push([]);
      for (let c = 0; c < cols; c++) {
        const x = OX + c * T, y = OY + r * T;
        const out = x + T <= 0.5 || y + T <= 0.5 || x >= W - 0.5 || y >= H - 0.5;
        grid[r].push(out ? 'out' : hit(x, y) ? 'copy' : 'free');
      }
    }
    const inside = (c, r) => OX + c * T >= -0.5 && OY + r * T >= -0.5 && OX + (c + 1) * T <= W + 0.5 && OY + (r + 1) * T <= H + 0.5;
    // 배치 모양 순서대로 — 가운데 자리가 있는 첫 모양을 쓴다
    for (const lay of prefs) {
      const L = LAYOUTS[lay];
      let best = null;
      for (let r = 0; r + L.ch <= rows; r++) for (let c = 0; c + L.cw <= cols; c++) {
        let ok = true;
        for (let dr = 0; dr < L.ch && ok; dr++) for (let dc = 0; dc < L.cw && ok; dc++) ok = grid[r + dr][c + dc] === 'free' && inside(c + dc, r + dr);
        if (!ok) continue;
        const bx = OX + (c + L.cw / 2) * T, by = OY + (r + L.ch / 2) * T;
        const vx = bx - copyC.x, vy = by - copyC.y;
        // 카피에서 멀수록, 옆 축으로는 가운데일수록, 바깥 끝에는 한 칸 여유가 있을수록, 앞 순위 배치 모양일수록
        const perp = horizontalAway ? Math.abs(by - H / 2) : Math.abs(bx - W / 2);
        const x0 = OX + c * T, y0 = OY + r * T, x1 = x0 + L.cw * T, y1 = y0 + L.ch * T;
        const touchFar = horizontalAway ? (vx > 0 ? x1 > W - T * 0.5 : x0 < T * 0.5) : (vy > 0 ? y1 > H - T * 0.5 : y0 < T * 0.5);
        // 옆 축 양 끝에 꽉 붙으면 (블록이 배너 폭을 다 먹으면) 주변 블록이 안 남는다
        const sideEdge = horizontalAway ? y0 < T * 0.5 && y1 > H - T * 0.5 : x0 < T * 0.5 && x1 > W - T * 0.5;
        const score = Math.abs(horizontalAway ? vx : vy) / T - perp / T * 1.2 - (touchFar ? 0.8 : 0) - (sideEdge ? 1 : 0) + rnd() * 0.05;
        if (!best || score > best.score) best = { T, cols, rows, OX, OY, grid, lay: L, copyC, perp, sideEdge, score, at: { r, c, horizontalAway, vx, vy } };
      }
      if (!best) continue;
      if (best.perp <= T * 0.6 && !best.sideEdge) return best;
      fallback ??= best;
    }
  }
  return fallback;
}

export function drawPattern(ctx, W, H, blocked, seed = 2027) {
  const { rnd, pick, int } = rng((seed * 2654435761) ^ (W * 73856093) ^ (H * 19349663));
  ctx.save();
  ctx.fillStyle = PATTERN_BG;
  ctx.fillRect(0, 0, W, H);
  const plan = planGrid(W, H, blocked, rnd);
  if (!plan) { ctx.restore(); return; }
  const { T, cols, rows, OX, OY, grid, lay, at } = plan;
  const cx = c => OX + c * T, cy = r => OY + r * T;

  const digits = '2027'.split('').map((d, i) => {
    const [dc, dr] = lay.at(i);
    return { d, c: at.c + dc, r: at.r + dr };
  });
  digits.forEach(({ c, r }) => { for (let k = 0; k < lay.dh; k++) grid[r + k][c] = 'digit'; });

  // ── 계단 경계 — 줄마다 "카피 쪽에서 여기부터 채움" ──
  // 2027 이 카피의 오른쪽/왼쪽이면 가로줄, 위/아래면 세로줄. j 는 카피 쪽이 0 이 되게 뒤집는다
  const byRow = at.horizontalAway, flip = byRow ? at.vx < 0 : at.vy < 0;
  const lines = byRow ? rows : cols, len = byRow ? cols : rows;
  const cell = (i, j) => { const jj = flip ? len - 1 - j : j; return byRow ? [i, jj] : [jj, i]; };
  const get = (i, j) => { const [r, c] = cell(i, j); return grid[r][c]; };
  const set = (i, j, v) => { const [r, c] = cell(i, j); grid[r][c] = v; };
  let blockJ = Infinity;
  for (let i = 0; i < lines; i++) for (let j = 0; j < len; j++) if (get(i, j) === 'digit') blockJ = Math.min(blockJ, j);
  const start = [];
  for (let i = 0; i < lines; i++) {
    let last = -1;
    for (let j = 0; j < Math.min(len, blockJ); j++) if (get(i, j) === 'copy') last = j;
    start.push(last < 0 ? null : Math.min(blockJ, last + 1 + (rnd() < 0.55 ? 1 : 0)));
  }
  for (let pass = 0; pass < lines; pass++) for (let i = 0; i < lines; i++) {
    if (start[i] != null) continue;
    const nb = [start[i - 1], start[i + 1]].filter(v => v != null);
    if (nb.length) start[i] = Math.max(0, Math.min(...nb) - int(1, 2));
  }
  for (let i = 0; i < lines; i++) {
    let s = start[i] ?? 0;
    for (let j = 0; j < len; j++) if (get(i, j) === 'digit') { s = Math.min(s, j); break; }
    for (let j = 0; j < s; j++) if (get(i, j) === 'free') set(i, j, 'empty');
  }
  // 카피 쪽 먼 구석에 작은 무리 (레퍼런스 왼쪽 아래처럼)
  if (rnd() < 0.7) {
    const copyLine = byRow ? (plan.copyC.y - OY) / T : (plan.copyC.x - OX) / T;
    const far = copyLine < lines / 2 ? lines - 1 : 0, step = far === 0 ? 1 : -1, size = int(1, 2);
    for (let a = 0; a < 2; a++) for (let b = 0; b < size; b++) {
      const i = far + a * step;
      if (i >= 0 && i < lines && get(i, b) === 'empty') set(i, b, 'free');
    }
  }

  // ── 블록 그리기 ──
  const lw = Math.max(1, T / 100);
  ctx.lineWidth = lw;
  ctx.strokeStyle = C.line;
  const shape = (fill, path) => { ctx.beginPath(); path(); ctx.fillStyle = fill; ctx.fill(); ctx.stroke(); };
  const box = (x, y, w, h, fill) => shape(fill, () => ctx.rect(x, y, w, h));
  const freeCount = grid.flat().filter(v => v === 'free').length;
  let redLeft = Math.max(1, Math.round(freeCount * 0.22));
  const red = Array.from({ length: rows }, () => Array(cols).fill(false));
  const wantRed = (r, c, p) => {
    if (redLeft > 0 && !(red[r - 1] || [])[c] && !red[r][c - 1] && rnd() < p) { redLeft--; red[r][c] = true; return true; }
    return false;
  };
  const two = isRed => { const a = pick(FILLS); let b = isRed ? C.red : pick(FILLS); while (b === a) b = pick(FILLS); return [a, b]; };
  const motifs = {
    solid(x, y, isRed) { box(x, y, T, T, isRed ? C.red : pick(FILLS)); },
    quarter(x, y, isRed) {
      const [a, b] = two(isRed); box(x, y, T, T, a);
      const k = int(0, 3), px = x + (k % 2 ? T : 0), py = y + (k > 1 ? T : 0);
      const a0 = [0, Math.PI / 2, -Math.PI / 2, Math.PI][k];
      shape(b, () => { ctx.moveTo(px, py); ctx.arc(px, py, T, a0, a0 + Math.PI / 2); ctx.closePath(); });
    },
    semi(x, y, isRed) {
      const [a, b] = two(isRed); box(x, y, T, T, a);
      const r = T / 2, k = int(0, 3);
      const [ox, oy, a0] = [[x + r, y + T, Math.PI], [x + r, y, 0], [x, y + r, -Math.PI / 2], [x + T, y + r, Math.PI / 2]][k];
      shape(b, () => { ctx.arc(ox, oy, r, a0, a0 + Math.PI); ctx.closePath(); });
    },
    dots(x, y) {
      box(x, y, T, T, pick([C.taupe, C.beige]));
      for (const [a, b] of [[1, 1], [3, 1], [1, 3], [3, 3]]) shape(C.cream, () => ctx.arc(x + a * T / 4, y + b * T / 4, T / 4, 0, Math.PI * 2));
    },
    diamond(x, y, isRed) { // 다이아 4분할 — 네 모서리 쿼터원
      box(x, y, T, T, isRed ? C.cream : C.beige);
      const f = isRed ? C.red : C.taupe, r = T / 2;
      [[x, y, 0], [x + T, y, Math.PI / 2], [x + T, y + T, Math.PI], [x, y + T, -Math.PI / 2]].forEach(([px, py, a0]) =>
        shape(f, () => { ctx.moveTo(px, py); ctx.arc(px, py, r, a0, a0 + Math.PI / 2); ctx.closePath(); }));
    },
    star(x, y) { // 8각 별
      box(x, y, T, T, C.taupe);
      const mx = x + T / 2, my = y + T / 2;
      shape(C.cream, () => {
        for (let i = 0; i < 16; i++) {
          const ang = (Math.PI / 8) * i - Math.PI / 2, rr = (i % 4 === 0 ? 0.46 : i % 2 === 0 ? 0.24 : 0.07) * T;
          ctx[i ? 'lineTo' : 'moveTo'](mx + rr * Math.cos(ang), my + rr * Math.sin(ang));
        }
        ctx.closePath();
      });
    },
  };
  const bag = [['quarter', 4, 0.5], ['semi', 3, 0.3], ['solid', 3, 0.3], ['diamond', 2, 0.6], ['dots', 2, 0], ['star', 1, 0]]
    .flatMap(([name, n, p]) => Array(n).fill([name, p]));
  const used = Array.from({ length: rows }, () => Array(cols).fill(null));
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    if (grid[r][c] !== 'free') continue;
    let name, p, tries = 0;
    do { [name, p] = pick(bag); } while (tries++ < 8 && (name === used[r][c - 1] || name === (used[r - 1] || [])[c]));
    used[r][c] = name;
    motifs[name](cx(c), cy(r), wantRed(r, c, p));
  }
  // 2027
  digits.forEach(({ d, c, r }) => {
    box(cx(c), cy(r), T, T * lay.dh, C.beige);
    const size = lay.dh === 2 ? T * 1.68 : T * 0.95;
    ctx.font = `400 ${size}px ${DIGIT_FONT}`;
    ctx.fillStyle = C.red;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(d, cx(c) + T / 2, cy(r) + (lay.dh === 2 ? T * 1.58 : T * 0.83));
  });
  ctx.restore();
}
