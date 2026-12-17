/**
 * 영상 내보내기 — 문구 없는 바탕 영상 위에, 브라우저가 만든 문구 PNG 를 원래 시간·페이드로 얹어 mp4 로 굽는다.
 * (public/lib/videoMode.js 의 downloadVideo 가 부른다)
 *
 * 바탕: public/assets/memberdays/video/<type>/data.json 의 plate (사이즈별)
 * 문구: { png: dataURL, x, y, tIn, tOut, fi?, fo? } — 정지 PNG. x·y 는 영상 픽셀 (PNG 왼쪽 위), fi·fo 페이드 초 (없으면 fade)
 *       { seq: [dataURL…], x, y, tIn, tOut } — 효과 구간: 영상 fps 로 tIn 부터 한 장씩 (videoMode.js animWindows)
 * 필요: 서버에 ffmpeg (Railway 는 nixpacks.toml 의 nixPkgs 로 넣는다)
 */
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const MAX_OVERLAYS = 80;
const MAX_PNG_BYTES = 1_500_000;
const MAX_SEQ_FRAMES = 1200; // 모든 효과 구간 프레임 합

// cell: 그리드 칸 바꾸기 (Promotion) — 먼저 그 칸(x,y,w,h)을 제품 뺀 영상(data.json 의 empty)으로 덮고 png 를 얹는다
// front: 자리(Countdown) — 바꾼 제품 위로 시계바늘을 다시 얹는다. 제품 뺀 영상의 그 칸에서 어두운 픽셀(바늘)만 남겨 덮는다 (png 없음)
// clip: 영상 칸 바꾸기 (Promotion) — <type>/clips/… 영상을 start 초부터 (짧으면 loop 되풀이) dw×dh 로 키워 칸(x,y,w,h)에 맞게 cx,cy 에서 잘라 깐다.
//       칸 사이 흰 줄은 data.json grid 값으로 다시 긋는다 (videoMode.js paintGrid 와 같다)
type Overlay = { png?: string; seq?: string[]; x: number; y: number; tIn: number; tOut: number; fi?: number; fo?: number; cell?: boolean; front?: boolean; w?: number; h?: number;
  clip?: string; start?: number; loop?: boolean; dw?: number; dh?: number; cx?: number; cy?: number };
export type RenderRequest = { type: string; size: string; fade?: number; overlays: Overlay[]; cuts?: { in: number; out: number }[] };

class HttpError extends Error { constructor(public status: number, msg: string) { super(msg); } }

function run(cmd: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', d => { err = (err + d).slice(-4000); });
    p.on('error', e => reject((e as NodeJS.ErrnoException).code === 'ENOENT' ? new HttpError(501, 'ffmpeg is not installed on the server') : e));
    p.on('close', code => (code === 0 ? resolve() : reject(new Error(`ffmpeg failed (${code}): ${err.split('\n').slice(-4).join(' ')}`))));
  });
}

const num = (v: unknown, lo: number, hi: number) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < lo || n > hi) throw new HttpError(400, 'Bad number');
  return n;
};

/** mp4 버퍼를 돌려준다 */
export async function renderVideo(publicDir: string, body: RenderRequest): Promise<Buffer> {
  if (!/^[a-z0-9-]+$/.test(body?.type ?? '') || !/^\d{3,4}x\d{3,4}$/.test(body?.size ?? '')) throw new HttpError(400, 'Bad type or size');
  const dir = path.join(publicDir, 'assets', 'memberdays', 'video', body.type);
  let data: any;
  try { data = JSON.parse(await readFile(path.join(dir, 'data.json'), 'utf8')); }
  catch { throw new HttpError(404, 'Unknown video type'); }
  const s = data.sizes?.[body.size];
  if (!s) throw new HttpError(404, 'Unknown size');
  const overlays = Array.isArray(body.overlays) ? body.overlays : [];
  if (overlays.length > MAX_OVERLAYS) throw new HttpError(400, 'Too many overlays');
  const fade = Math.min(1, Math.max(0, Number(body.fade ?? data.fade) || 0));
  // 잘라낼 구간 — 문구는 원본 시간 그대로 얹고, 다 얹은 뒤에 이 구간을 빼고 앞뒤를 이어 붙인다
  const rawCuts = Array.isArray(body.cuts) ? body.cuts : [];
  if (rawCuts.length > 50) throw new HttpError(400, 'Too many cuts');
  const cuts = rawCuts.map(c => ({ in: num(c.in, 0, s.dur), out: num(c.out, 0, s.dur) }))
    .filter(c => c.out - c.in >= 0.03).sort((a, b) => a.in - b.in);
  // 남길 조각들 [시작, 끝] — 잘라낼 구간들의 나머지 (겹쳐도 안전하게)
  const keep: number[][] = [];
  let at = 0;
  for (const c of cuts) { if (c.in > at) keep.push([at, c.in]); at = Math.max(at, c.out); }
  if (s.dur > at) keep.push([at, s.dur]);
  keep.splice(0, keep.length, ...keep.filter(([a, b]) => b - a > 0.03));
  if (!keep.length) throw new HttpError(400, 'Nothing left after the cut');
  const outLen = keep.reduce((n, [a, b]) => n + b - a, 0);

  const tmp = await mkdtemp(path.join(tmpdir(), 'md-video-'));
  try {
    const args = ['-v', 'error', '-y', '-i', path.join(dir, s.plate)];
    const chains: string[] = [];
    let last = '0:v';
    const png = (d: unknown) => {
      const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(d));
      if (!m) throw new HttpError(400, 'Overlay must be a PNG data URL');
      const buf = Buffer.from(m[1], 'base64');
      if (buf.length > MAX_PNG_BYTES) throw new HttpError(400, 'Overlay too large');
      return buf;
    };
    if (overlays.reduce((n, o) => n + (Array.isArray(o.seq) ? o.seq.length : 0), 0) > MAX_SEQ_FRAMES) throw new HttpError(400, 'Too many animation frames');
    let nIn = 1; // 다음 입력 번호 (0 = 바탕 영상)
    // 그리드 칸 바꾸기 — 제품 뺀 영상을 칸 수만큼 나눠 두고, 칸마다 잘라 덮는다
    const cells = overlays.filter(o => o.cell || o.front);
    const cellSrc: string[] = [];
    if (cells.length) {
      if (!s.empty) throw new HttpError(400, 'This video has no replaceable cells');
      args.push('-i', path.join(dir, s.empty));
      const e = nIn++;
      cells.forEach((_, k) => cellSrc.push(`e${k}`));
      chains.push(`[${e}:v]split=${cells.length}${cellSrc.map(c => `[${c}]`).join('')}`);
    }
    let cellK = 0;
    for (let i = 0; i < overlays.length; i++) {
      const o = overlays[i];
      const x = Math.round(num(o.x, -s.w, s.w * 2)), y = Math.round(num(o.y, -s.h, s.h * 2));
      const oIn = num(o.tIn, 0, s.dur + 1), oOut = num(o.tOut, oIn, s.dur + 1);
      if (o.clip) {
        if (!/^clips\/[a-z0-9-]+\/[a-z0-9-]+\.mp4$/.test(o.clip)) throw new HttpError(400, 'Bad clip');
        const w = Math.round(num(o.w, 2, s.w)), h = Math.round(num(o.h, 2, s.h));
        if (x < 0 || y < 0 || x + w > s.w || y + h > s.h) throw new HttpError(400, 'Cell outside the video');
        const big = Math.max(w, h) * 8, dw = Math.round(num(o.dw, w, big)), dh = Math.round(num(o.dh, h, big));
        const cx = Math.round(num(o.cx, 0, dw - w)), cy = Math.round(num(o.cy, 0, dh - h));
        const start = num(o.start ?? 0, 0, 600), len = oOut - oIn;
        const inp = nIn++;
        args.push(...(o.loop ? ['-stream_loop', '-1'] : []), '-ss', String(start), '-t', String(len + 0.5), '-i', path.join(dir, o.clip));
        // 짝수 크기로 키운 뒤 칸만큼 자른다
        const ew = dw + (dw % 2), eh = dh + (dh % 2);
        chains.push(`[${inp}:v]fps=${s.fps},scale=${ew}:${eh}:in_color_matrix=bt709:out_color_matrix=bt709,crop=${w}:${h}:${Math.min(cx, ew - w)}:${Math.min(cy, eh - h)},setpts=PTS-STARTPTS+${oIn}/TB[k${i}]`);
        const lines = [
          ...(s.grid?.x || []).filter(([px]: number[]) => px >= x && px < x + w).map(([px, a]: number[]) => `drawbox=x=${px}:y=${y}:w=1:h=${h}:color=white@${a}:t=fill`),
          ...(s.grid?.y || []).filter(([py]: number[]) => py >= y && py < y + h).map(([py, a]: number[]) => `drawbox=x=${x}:y=${py}:w=${w}:h=1:color=white@${a}:t=fill`),
        ].map(d => `${d}:enable='between(t,${oIn},${oOut - 0.001})'`);
        chains.push(`[${last}][k${i}]overlay=x=${x}:y=${y}:enable='between(t,${oIn},${oOut - 0.001})':eof_action=pass${lines.length ? ',' + lines.join(',') : ''}[vk${i}c]`);
        last = `vk${i}c`;
        continue;
      }
      if (o.front) {
        const w = Math.round(num(o.w, 2, s.w)), h = Math.round(num(o.h, 2, s.h));
        if (x < 0 || y < 0 || x + w > s.w || y + h > s.h) throw new HttpError(400, 'Cell outside the video');
        const k = cellK++;
        // 밝기(Y, 16~235) 35 이하 = 바늘(불투명), 52 이상 = 바탕(투명) — videoMode.js frontPatch 와 같은 문턱
        chains.push(`[${cellSrc[k]}]crop=${w}:${h}:${x}:${y},split[fa${k}][fb${k}]`);
        chains.push(`[fb${k}]format=gray,lut=y='clip((52-val)*15,0,255)'[fm${k}]`);
        chains.push(`[fa${k}]format=rgba[fc${k}]`);
        chains.push(`[fc${k}][fm${k}]alphamerge[ff${k}]`);
        chains.push(`[${last}][ff${k}]overlay=x=${x}:y=${y}:enable='between(t,${oIn},${oOut - 0.001})'[vf${k}]`);
        last = `vf${k}`;
        continue;
      }
      if (o.cell) {
        const w = Math.round(num(o.w, 2, s.w)), h = Math.round(num(o.h, 2, s.h));
        if (x < 0 || y < 0 || x + w > s.w || y + h > s.h) throw new HttpError(400, 'Cell outside the video');
        const k = cellK++;
        chains.push(`[${cellSrc[k]}]crop=${w}:${h}:${x}:${y}[ec${k}]`);
        chains.push(`[${last}][ec${k}]overlay=x=${x}:y=${y}:enable='between(t,${oIn},${oOut - 0.001})'[vc${k}]`);
        last = `vc${k}`;
      }
      const inp = nIn++;
      if (Array.isArray(o.seq)) {
        // 효과 구간: 프레임 PNG 들을 영상 fps 로, oIn 부터
        if (!o.seq.length) { nIn--; continue; }
        for (let k = 0; k < o.seq.length; k++) await writeFile(path.join(tmp, `s${i}_${String(k).padStart(4, '0')}.png`), png(o.seq[k]));
        args.push('-framerate', String(s.fps), '-start_number', '0', '-i', path.join(tmp, `s${i}_%04d.png`));
        chains.push(`[${inp}:v]format=rgba,setpts=PTS-STARTPTS+${oIn}/TB[t${i}]`);
        chains.push(`[${last}][t${i}]overlay=x=${x}:y=${y}:enable='between(t,${oIn},${oOut - 0.001})':eof_action=pass:repeatlast=0[v${i}]`);
      } else {
        const file = path.join(tmp, `o${i}.png`);
        await writeFile(file, png(o.png));
        args.push('-loop', '1', '-framerate', String(s.fps), '-t', String(s.dur), '-i', file);
        const half = (oOut - oIn) / 2;
        const fi = Math.min(half, o.fi != null ? Math.max(0, Number(o.fi) || 0) : fade);
        const toEnd = oOut >= s.dur - 0.05; // 영상 끝까지 나오는 문구는 끝에서 흐려지지 않는다 (videoMode.js 와 같다)
        const fo = toEnd ? 0 : Math.min(half, o.fo != null ? Math.max(0, Number(o.fo) || 0) : fade);
        const fx = [fi > 0 ? `fade=t=in:st=${oIn}:d=${fi}:alpha=1` : '', fo > 0 ? `fade=t=out:st=${oOut - fo}:d=${fo}:alpha=1` : ''].filter(Boolean);
        chains.push(`[${inp}:v]format=rgba${fx.length ? ',' + fx.join(',') : ''}[t${i}]`);
        chains.push(`[${last}][t${i}]overlay=x=${x}:y=${y}:enable='between(t,${oIn},${oOut})':eof_action=pass[v${i}]`);
      }
      last = `v${i}`;
    }
    const out = path.join(tmp, 'out.mp4');
    // 남길 조각마다 영상만 trim → 이어 붙이기(concat). 소리는 자르지 않는다 —
    // 음악 한 줄을 처음부터 결과 길이만큼 쓰고 끝 AUDIO_FADE 초만 페이드 아웃 (videoMode.js 미리보기와 같다)
    const AUDIO_FADE = 1.0, n = keep.length;
    if (n > 1) chains.push(`[${last}]split=${n}${keep.map((_, i) => `[vs${i}]`).join('')}`);
    keep.forEach(([a, b], i) => {
      chains.push(`${n > 1 ? `[vs${i}]` : `[${last}]`}trim=start=${a}:end=${b},setpts=PTS-STARTPTS[vk${i}]`);
    });
    chains.push(n > 1 ? `${keep.map((_, i) => `[vk${i}]`).join('')}concat=n=${n}:v=1:a=0[vout]` : `[vk0]null[vout]`);
    chains.push(`[0:a]atrim=start=0:end=${outLen},asetpts=PTS-STARTPTS,afade=t=out:st=${Math.max(0, outLen - AUDIO_FADE)}:d=${Math.min(AUDIO_FADE, outLen)}[aout]`);
    args.push('-filter_complex', chains.join(';'), '-map', '[vout]', '-map', '[aout]',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out);
    await run('ffmpeg', args);
    return await readFile(out);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}
