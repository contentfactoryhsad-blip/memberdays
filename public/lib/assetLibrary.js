// 에셋 라이브러리 창 — 왼쪽 Visual Type 묶음(1~4)을 누르면 가운데에 뜨는 큰 창 (New Year 빌더 Product image library 모양).
// 묶음마다 에셋이 4~100개라 한 판에 보여 주고 여러 개를 체크해 고른다 (고른 순서대로).
//
//   const picks = await openAssetLibrary({ title: '1.name', items: [{ id, name, meta?, thumb?, card? }, …], selected: ['id', …] });
//   card: 카드에만 쓰는 확대 썸네일 (없으면 thumb). card 가 있으면 카드 칸을 꽉 채우고 투명 바둑판 배경을 쓰지 않는다
//   → 고른 item 배열 (고른 순서), 닫으면 null
//
// max: 고를 수 있는 개수 위쪽 (기본 제한 없음) — 가득 차면 안 고른 칸은 눌러도 안 된다
// multi: false — 하나만 고른다 (영상 칸 바꾸기). 두 번 누르면 바로 쓴다. 돌려주는 값은 그래도 배열 [item]
// 에셋이 아직 없으면 items 를 비워 두면 빈 칸 PLACEHOLDER 개를 보여 준다 (고를 수는 있다 — 흐름 확인용).

const PLACEHOLDER = 10;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** 한도를 넘게 누르면 뜨는 안내 팝업 — 확인(OK)·Esc·바깥을 누르면 닫히고, 에셋 창은 그대로 남는다 */
function notice(text) {
  return new Promise(resolve => {
    const root = document.createElement('div');
    root.className = 'al-backdrop al-notice';
    root.innerHTML = `
      <div class="tb-warn" role="alertdialog" aria-modal="true" aria-labelledby="alNoticeTitle">
        <p class="tb-warn-icon" aria-hidden="true">!</p>
        <p class="tb-warn-title" id="alNoticeTitle">${esc(text)}</p>
        <div class="tb-warn-actions"><button type="button" class="tb-warn-yes">OK</button></div>
      </div>`;
    const done = () => { window.removeEventListener('keydown', onKey, true); root.remove(); resolve(); };
    // window 캡처로 먼저 받아서 에셋 창이 Esc 로 같이 닫히지 않게 한다
    const onKey = e => { if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); done(); } };
    root.addEventListener('click', e => { e.stopPropagation(); if (e.target === root || e.target.closest('.tb-warn-yes')) done(); });
    window.addEventListener('keydown', onKey, true);
    document.body.appendChild(root);
    root.querySelector('.tb-warn-yes').focus();
  });
}

/**
 * @param {{ title: string, sub?: string, items?: { id: string, name: string, meta?: string, thumb?: string }[], selected?: string[], multi?: boolean, max?: number, use?: string, limitText?: string }} opts
 * @returns {Promise<object[]|null>}
 */
export function openAssetLibrary({ title, sub = 'Check the assets you want, then use them together.', items = [], selected = [], multi = true, max = Infinity, use = 'Use selected', limitText = '' }) {
  const list = items.length ? items
    : Array.from({ length: PLACEHOLDER }, (_, i) => ({ id: `empty-${i + 1}`, name: `Asset ${String(i + 1).padStart(2, '0')}`, meta: 'Coming soon', empty: true }));
  return new Promise(resolve => {
    let picked = selected.map(id => list.find(it => it.id === id)).filter(Boolean).slice(0, max), query = ''; // 고른 순서대로
    const isOn = it => picked.some(p => p.id === it.id);
    const root = document.createElement('div');
    root.className = 'al-backdrop';
    root.innerHTML = `
      <div class="al-modal" role="dialog" aria-modal="true" aria-label="${esc(title)} library">
        <header class="al-head">
          <div>
            <p class="al-title">${esc(title)} library</p>
            <p class="al-sub">${esc(sub)}</p>
          </div>
          <input class="al-search" type="search" placeholder="Search name" aria-label="Search" />
          <button type="button" class="al-close" aria-label="Close">×</button>
        </header>
        <div class="al-body">
          <div class="al-bar"><p class="al-count"></p><button type="button" class="al-all"></button></div>
          <div class="al-grid"></div>
        </div>
        <footer class="al-foot">
          <p class="al-status"></p>
          <button type="button" class="al-use" disabled>Use selected</button>
        </footer>
      </div>`;
    const $ = s => root.querySelector(s);
    const shown = () => list.filter(it => !query || `${it.name} ${it.meta || ''}`.toLowerCase().includes(query));
    const paint = () => {
      const vs = shown();
      $('.al-count').textContent = `${title} · ${vs.length}`;
      $('.al-grid').innerHTML = vs.map(it => `
        <button type="button" class="al-card${isOn(it) ? ' selected' : ''}" data-al="${esc(it.id)}" aria-pressed="${isOn(it)}"${!isOn(it) && picked.length >= max ? ' data-full title="Maximum reached"' : ''}>
          <span class="al-check" aria-hidden="true">${isOn(it) ? (multi ? picked.findIndex(p => p.id === it.id) + 1 : '✓') : ''}</span>
          <span class="al-thumb${it.card ? ' al-thumb-fill' : ''}">${it.card || it.thumb ? `<img src="${esc(it.card || it.thumb)}" alt="" loading="lazy" draggable="false" />` : ''}</span>
          <span class="al-name">${esc(it.name)}</span>
          ${it.meta ? `<span class="al-meta">${esc(it.meta)}</span>` : ''}
        </button>`).join('') || '<p class="al-none">No assets match.</p>';
      const cap = max < Infinity;
      $('.al-status').textContent = `${picked.length}${cap ? ` / ${max}` : ''} selected${cap && picked.length >= max ? ' (maximum)' : ''} · ${list.length} available`;
      $('.al-use').disabled = !picked.length;
      $('.al-use').textContent = picked.length > 1 ? `Use ${picked.length} assets` : use;
      const allOn = vs.length && vs.every(isOn);
      const room = max - picked.length, todo = vs.filter(v => !isOn(v)).length;
      $('.al-all').textContent = allOn ? 'Clear all' : todo > room ? `Select ${Math.max(room, 0)} more` : 'Select all';
      $('.al-all').hidden = !vs.length || !multi;
    };
    const close = v => {
      document.removeEventListener('keydown', onKey, true);
      document.body.classList.remove('al-open');
      root.remove();
      resolve(v);
    };
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(null); } };
    root.addEventListener('click', e => {
      if (e.target === root || e.target.closest('.al-close')) return close(null);
      const card = e.target.closest('[data-al]');
      if (card) {
        const it = list.find(x => x.id === card.dataset.al);
        if (!isOn(it) && multi && picked.length >= max) { void notice(limitText || `You can select up to ${max} assets.`); return; } // 가득 — 팝업으로 알리고, 하나를 빼야 더 고른다
        picked = isOn(it) ? picked.filter(p => p.id !== it.id) : multi ? [...picked, it] : [it]; // 체크 · 다시 누르면 해제
        paint();
        return;
      }
      if (e.target.closest('.al-all')) { // 보이는 것(검색 결과) 모두 체크 / 해제
        const vs = shown();
        const over = !vs.every(isOn) && picked.length + vs.filter(v => !isOn(v)).length > max;
        picked = vs.every(isOn) ? picked.filter(p => !vs.some(v => v.id === p.id)) : [...picked, ...vs.filter(v => !isOn(v))].slice(0, max);
        paint();
        if (over) void notice(limitText || `You can select up to ${max} assets.`);
        return;
      }
      if (e.target.closest('.al-use') && picked.length) close(picked);
    });
    if (!multi) root.addEventListener('dblclick', e => { // 하나 고르기 — 두 번 누르면 바로
      const card = e.target.closest('[data-al]');
      if (card) close([list.find(x => x.id === card.dataset.al)]);
    });
    $('.al-search').addEventListener('input', e => { query = e.target.value.trim().toLowerCase(); paint(); });
    document.addEventListener('keydown', onKey, true);
    document.body.classList.add('al-open');
    document.body.appendChild(root);
    paint();
    $('.al-search').focus();
  });
}
