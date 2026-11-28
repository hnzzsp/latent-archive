(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const TS_LABEL = { log: '实测', gap: '推算', est: '估算' };
  const TS_DESC = {
    log: 'ComfyUI 日志实测',
    gap: '按同模型相邻生成间隔推算',
    est: '同模型、同步数帧的中位数估算'
  };
  const MODEL_SHORT = { qwen: 'Qwen 2.1', zimage: 'Z-Image', sdxl: 'Animagine', illustrious: 'Illustrious', anima: 'Anima', moss: 'MOSS' };
  const MODEL_QUANT = { sdxl: 'SDXL', illustrious: 'SDXL', anima: 'FP16', moss: 'INT8' };
  const MODEL_KEY_BY_LABEL = {
    'Qwen-Image 2.1': 'qwen', 'Z-Image Turbo': 'zimage', 'Animagine XL 4.0': 'sdxl',
    'WAI Illustrious v17': 'illustrious', 'Illustrious v17': 'illustrious',
    'Anima Turbo 1.1': 'anima', 'Anima Base 1.0': 'anima', 'MOSS-Image': 'moss'
  };
  const EDGE = ['var(--yellow)', 'var(--pink)', 'var(--cyan)', '#9db1ff', '#ff9d8f'];
  const STORE_KEY = 'mengyou.hidden.v1';

  const el = {
    headCount: $('#headCount'), headDev: $('#headDev'),
    heroStack: $('#heroStack'), heroRandom: $('#heroRandom'),
    modelGrid: $('#modelGrid'), seriesList: $('#seriesList'),
    grid: $('#grid'), empty: $('#empty'), emptyReset: $('#emptyReset'), resultCount: $('#resultCount'),
    clearFilters: $('#clearFilters'), search: $('#search'), sort: $('#sort'), seriesChips: $('#seriesChips'),
    lightbox: $('#lightbox'), lbClose: $('#lbClose'), lbBackdrop: $('.lb-backdrop'),
    lbImage: $('#lbImage'), lbPrev: $('#lbPrev'), lbNext: $('#lbNext'),
    lbSeries: $('#lbSeries'), lbTitle: $('#lbTitle'), lbCaption: $('#lbCaption'), lbDownload: $('#lbDownload'),
    lbCopy: $('#lbCopy'), lbShare: $('#lbShare'), lbSpec: $('#lbSpec'), lbPrompt: $('#lbPrompt'),
    lbPromptNote: $('#lbPromptNote'), lbNegative: $('#lbNegative'), lbNegWrap: $('#lbNegWrap'),
    promptToggle: $('#promptToggle'), lbVariants: $('#lbVariants'), lbVariantsWrap: $('#lbVariantsWrap'),
    lbVariantCount: $('#lbVariantCount'), lbDevActions: $('#lbDevActions'), lbHide: $('#lbHide'),
    devBar: $('#devBar'), devToggle: $('#devToggle'), devCount: $('#devCount'),
    devDrawer: $('#devDrawer'), devClose: $('#devClose'), devBackdrop: $('#devBackdrop'),
    devList: $('#devList'), devSummary: $('#devSummary'), devExport: $('#devExport'),
    devRestoreAll: $('#devRestoreAll'), devExit: $('#devExit'), devEntry: $('#devEntry'),
    devHint: $('#devHint'), devHintOpen: $('#devHintOpen'), devHintExit: $('#devHintExit'),
    devEntryHead: $('#devEntryHead'), devEntryHeadLabel: $('#devEntryHeadLabel'),
    toast: $('#toast')
  };

  const state = {
    data: null, works: [], byId: new Map(), filtered: [], view: null,
    hidden: new Set(), baked: new Set(), dev: false,
    shape: 'all', model: 'all', series: 'all', q: '', sort: 'edit',
    current: null, variant: 0, lastFocus: null, toastTimer: null
  };

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = (n, len = 2) => String(n).padStart(len, '0');
  const fmt = (t) => (Math.round(Number(t) * 10) / 10).toFixed(1);
  const approx = (ts) => (ts === 'log' ? '' : '<span class="approx">≈</span>');

  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => el.toast.classList.remove('show'), 2400);
  }

  async function copyText(text) {
    if (!text) return false;
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (err) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      return ok;
    }
  }

  /* ---------- curation storage ---------- */
  function readHidden() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.filter((id) => typeof id === 'string') : [];
    } catch (err) {
      return [];
    }
  }

  function localHiddenIds() {
    return [...state.hidden].filter((id) => !state.baked.has(id));
  }

  function saveHidden() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(localHiddenIds())); } catch (err) { /* private mode */ }
  }

  /* ---------- boot ---------- */
  init();

  async function init() {
    state.dev = new URLSearchParams(location.search).get('dev') === '1';
    bindEvents();
    try {
      const res = await fetch('data.json', { cache: 'no-cache' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      state.data = await res.json();
    } catch (err) {
      el.grid.innerHTML = '<p class="load-error">档案数据未能载入。请通过本地预览服务器打开页面后重试。</p>';
      console.error(err);
      return;
    }
    state.works = state.data.works;
    state.byId = new Map(state.works.map((w) => [w.id, w]));
    const baked = Array.isArray(state.data.meta.hidden) ? state.data.meta.hidden : [];
    state.baked = new Set(baked.filter((id) => state.byId.has(id)));
    const local = readHidden().filter((id) => state.byId.has(id) && !state.baked.has(id));
    state.hidden = new Set([...state.baked, ...local]);
    applyCuration();
    if (state.dev) {
      let seen = false;
      try { seen = sessionStorage.getItem('mengyou.dev.seen') === '1'; } catch (err) { seen = false; }
      if (!seen) {
        try { sessionStorage.setItem('mengyou.dev.seen', '1'); } catch (err) { /* private mode */ }
        setTimeout(() => {
          if (state.dev && el.devDrawer.hidden && el.lightbox.hidden) openDrawer();
        }, 420);
      }
    }
    handleInitialHash();
  }

  /* ---------- computed view ---------- */
  function computeView() {
    const works = state.works.filter((w) => !state.hidden.has(w.id));
    const frames = works.flatMap((w) => w.vs);
    let timeSum = 0;
    let timed = 0;
    const ts = { log: 0, gap: 0, est: 0 };
    frames.forEach((f) => {
      const t = Number(f.tm);
      if (Number.isFinite(t)) { timeSum += t; timed += 1; }
      if (ts[f.ts] != null) ts[f.ts] += 1;
    });

    const models = state.data.meta.models.map((model) => {
      const mw = works.filter((w) => w.mk === model.key);
      const mf = [];
      works.forEach((w) => w.vs.forEach((f) => {
        if ((MODEL_KEY_BY_LABEL[f.md] || w.mk) === model.key) mf.push(f);
      }));
      let sum = 0;
      let n = 0;
      const lmap = new Map();
      mf.forEach((f) => {
        const t = Number(f.tm);
        if (Number.isFinite(t)) { sum += t; n += 1; }
        (f.lo || []).forEach((l) => lmap.set(l.name, (lmap.get(l.name) || 0) + 1));
      });
      return {
        ...model,
        works: mw.length,
        frames: mf.length,
        avg: n ? sum / n : 0,
        loras: [...lmap.entries()]
          .map(([name, uses]) => ({ name, uses }))
          .sort((a, b) => b.uses - a.uses)
      };
    });

    const descMap = new Map(state.data.meta.series.map((s) => [s.name, s.desc]));
    const smap = new Map();
    works.forEach((w) => {
      if (!smap.has(w.s)) smap.set(w.s, { name: w.s, desc: descMap.get(w.s) || w.sd || '', works: 0 });
      smap.get(w.s).works += 1;
    });
    const series = [...smap.values()].sort((a, b) => b.works - a.works);

    const prompts = new Set(works.map((w) => w.pr).filter(Boolean));
    let promptChars = 0;
    prompts.forEach((p) => { promptChars += p.length; });
    const loraSet = new Set();
    frames.forEach((f) => (f.lo || []).forEach((l) => loraSet.add(l.name)));

    return {
      works, models, series,
      worksCount: works.length,
      framesCount: frames.length,
      avgTime: timed ? timeSum / timed : 0,
      totalTime: timeSum / 3600,
      promptChars, loras: loraSet.size, ts
    };
  }

  function paintMeta(view) {
    const m = state.data.meta;
    const values = {
      works: view.worksCount,
      frames: view.framesCount,
      archiveTotal: m.archiveTotal,
      timeLog: view.ts.log, timeGap: view.ts.gap, timeEst: view.ts.est,
      avgTime: fmt(view.avgTime), totalTime: fmt(view.totalTime),
      promptChars: view.promptChars >= 10000 ? (view.promptChars / 1000).toFixed(1) + 'k' : String(view.promptChars),
      loras: view.loras,
      dateRange: m.dateMin.slice(0, 4) + '.' + m.dateMin.slice(5).replace('-', '.') + ' — ' + m.dateMax.slice(5).replace('-', '.')
    };
    $$('[data-meta]').forEach((node) => {
      const key = node.dataset.meta;
      if (key in values) node.textContent = values[key];
    });
    el.headCount.textContent = view.worksCount + ' 组作品 · ' + view.framesCount + ' 帧';
    const single = view.works.filter((w) => w.frames === 1).length;
    const counts = { all: view.works.length, single, multi: view.works.length - single };
    $$('[data-count]').forEach((node) => { node.textContent = counts[node.dataset.count] ?? '—'; });
  }

  function applyCuration() {
    const view = computeView();
    state.view = view;
    paintMeta(view);
    buildHero(view);
    buildModels(view);
    buildSeries(view);
    buildSeriesChips(view);
    if (state.series !== 'all' && !view.series.some((s) => s.name === state.series)) state.series = 'all';
    if (state.current && state.hidden.has(state.current)) closeLightbox(true);
    renderGrid();
    updateDevUI();
  }

  /* ---------- hero ---------- */
  function buildHero(view) {
    const slots = [$('.a1', el.heroStack), $('.a2', el.heroStack), $('.a3', el.heroStack)];
    slots.forEach((slot) => { if (slot) slot.innerHTML = ''; });
    const picks = [];
    (state.data.meta.hero || []).forEach((id) => {
      const w = state.byId.get(id);
      if (w && !state.hidden.has(w.id) && !picks.includes(w)) picks.push(w);
    });
    if (picks.length < 3) {
      const extra = view.works
        .filter((w) => !picks.includes(w))
        .sort((a, b) => (b.f ? 1 : 0) - (a.f ? 1 : 0) || (a.fr || 99) - (b.fr || 99) || a.n - b.n);
      picks.push(...extra.slice(0, 3 - picks.length));
    }
    picks.slice(0, 3).forEach((w, i) => {
      if (!slots[i]) return;
      slots[i].innerHTML = `
        <a class="art-card stack-card" href="#${esc(w.id)}" data-work="${esc(w.id)}" aria-label="查看作品：${esc(w.ti)}">
          <img src="i/${esc(w.l)}" alt="${esc(w.ti)}" ${i === 0 ? 'fetchpriority="high"' : ''} decoding="async">
          <span class="art-card-tag"><b>${pad(i + 1)}</b><span>${esc(w.ti)}</span></span>
        </a>`;
    });
    const inline = $('#heroInline');
    if (inline) {
      inline.innerHTML = picks[0] ? `<img src="i/${esc(picks[0].t)}" alt="" aria-hidden="true">` : '';
    }
  }

  /* ---------- models / series ---------- */
  function buildModels(view) {
    el.modelGrid.innerHTML = view.models.map((model, i) => {
      const rep = view.works.find((w) => w.mk === model.key);
      const shown = model.loras.filter((l) => !/nsfw/i.test(l.name));
      const loras = shown.length
        ? shown.slice(0, 4).map((l) => esc(l.name.replace(/\.safetensors$/i, '').replace(/[\\/]/g, ' / ').replace(/_/g, ' '))).join(' · ')
        : '无 LoRA';
      const quant = MODEL_QUANT[model.key] || 'Q4_K_M';
      return `
        <article class="model-card model-${esc(model.key)}">
          <div class="model-head">
            <span class="model-index">0${i + 1} / ${String(view.models.length).padStart(2, '0')}</span>
            <span class="model-badge">${quant}</span>
          </div>
          <h3>${esc(model.name)}</h3>
          <p class="model-file">${esc(model.full)}</p>
          <div class="model-visual">
            ${rep ? `<img src="i/${esc(rep.t)}" alt="${esc(model.name)} 示例作品" loading="lazy" decoding="async">` : ''}
            <span class="model-chip">SAMPLE 0${i + 1}</span>
          </div>
          <p class="model-desc">${esc(model.desc)}</p>
          <dl class="model-stats">
            <div><dt>作品</dt><dd>${model.works}</dd></div>
            <div><dt>帧</dt><dd>${model.frames}</dd></div>
            <div><dt>平均</dt><dd>${fmt(model.avg)}<small>s</small></dd></div>
          </dl>
          <p class="model-runtime">
            <span>${model.steps ? model.steps + ' step' : '—'}</span>
            <span>CFG ${model.cfg ?? '—'}</span>
            <span>${esc(model.sampler || '—')}</span>
          </p>
          <p class="model-lora">LoRA · ${loras}</p>
        </article>`;
    }).join('');
  }

  function buildSeries(view) {
    const series = view.series;
    if (!series.length) {
      el.seriesList.innerHTML = '<p class="series-empty">所有系列都已隐藏。</p>';
      return;
    }
    const max = Math.max(1, ...series.map((s) => s.works));
    el.seriesList.innerHTML = series.map((s) => `
      <div class="series-row" title="${esc(s.desc)}">
        <span class="series-name">${esc(s.name)}</span>
        <span class="series-bar"><i style="width:${Math.max(6, Math.round((s.works / max) * 100))}%"></i></span>
        <b>${s.works}</b>
      </div>`).join('');
  }

  function buildSeriesChips(view) {
    el.seriesChips.innerHTML = '<button class="series-chip is-on" type="button" data-series="all">全部系列</button>' +
      view.series.map((s) => `<button class="series-chip" type="button" data-series="${esc(s.name)}">${esc(s.name)}</button>`).join('');
  }

  /* ---------- gallery ---------- */
  function filteredWorks() {
    const q = state.q.trim().toLowerCase();
    let list = state.works.filter((w) => {
      if (state.hidden.has(w.id)) return false;
      if (state.shape === 'single' && w.frames !== 1) return false;
      if (state.shape === 'multi' && w.frames <= 1) return false;
      if (state.model !== 'all' && w.mk !== state.model) return false;
      if (state.series !== 'all' && w.s !== state.series) return false;
      if (!q) return true;
      const hay = [w.ti, w.s, w.m, w.ca, w.pr, ...w.vs.map((v) => v.ti)].join('\n').toLowerCase();
      return hay.includes(q);
    });
    if (state.sort === 'new') {
      list.sort((a, b) => (b.vs[0].d || '').localeCompare(a.vs[0].d || '') || a.n - b.n);
    } else if (state.sort === 'slow') {
      list.sort((a, b) => b.vs[0].tm - a.vs[0].tm || a.n - b.n);
    } else if (state.sort === 'fast') {
      list.sort((a, b) => a.vs[0].tm - b.vs[0].tm || a.n - b.n);
    } else {
      list.sort((a, b) => a.n - b.n);
    }
    return list;
  }

  function galleryCols() {
    const w = el.grid.clientWidth || el.grid.parentElement?.clientWidth || 1200;
    const gap = innerWidth <= 680 ? 12 : innerWidth <= 1180 ? 16 : 24;
    return Math.max(2, Math.min(4, Math.floor((w + gap) / (292 + gap))));
  }

  function layoutGrid(list, cards) {
    const cols = galleryCols();
    const gap = innerWidth <= 680 ? 12 : innerWidth <= 1180 ? 16 : 24;
    const width = el.grid.clientWidth || 1200;
    const cw = (width - gap * (cols - 1)) / cols;
    const info = innerWidth <= 680 ? 92 : 108;
    const heights = new Array(cols).fill(0);
    const buckets = Array.from({ length: cols }, () => []);
    list.forEach((w, i) => {
      let ci = 0;
      if (i < cols) {
        ci = i;
      } else {
        for (let j = 1; j < cols; j += 1) if (heights[j] < heights[ci] - 0.5) ci = j;
      }
      buckets[ci].push(cards[i]);
      heights[ci] += cw * (w.h / w.w) + info;
    });
    el.grid.innerHTML = buckets.map((b) => `<div class="gallery-col">${b.join('')}</div>`).join('');
    state.cols = cols;
  }

  function renderGrid() {
    if (!state.data) return;
    const list = filteredWorks();
    state.filtered = list.map((w) => w.id);
    if (!el.lightbox.hidden) closeLightbox(false);
    el.empty.hidden = list.length > 0;
    el.grid.hidden = list.length === 0;
    const cards = list.map((w, i) => {
      const frame = w.vs[0];
      const badges = `${w.frames > 1 ? `<span class="badge var">+${w.frames - 1}</span>` : ''}`;
      const hideBtn = state.dev
        ? `<button class="card-hide" type="button" data-hide="${esc(w.id)}" aria-label="隐藏作品：${esc(w.ti)}" title="隐藏这件作品（仅本机）">
            <span aria-hidden="true">×</span>
          </button>`
        : '';
      const edge = EDGE[i % EDGE.length];
      return `
        <article class="card" data-work="${esc(w.id)}" style="--edge:${edge}">
          ${hideBtn}
          <a class="card-link" href="#${esc(w.id)}" data-work="${esc(w.id)}" aria-label="查看作品：${esc(w.ti)}，共 ${w.frames} 帧">
            <figure class="card-media" style="--ar:${w.w} / ${w.h}; --col:${esc(w.col)}">
              <img src="i/${esc(w.t)}" alt="${esc(w.ti)}" width="${w.w}" height="${w.h}"
                loading="${i < 8 ? 'eager' : 'lazy'}" ${i < 2 ? 'fetchpriority="high"' : ''} decoding="async">
              <span class="card-no">${pad(w.n)}</span>
              <span class="card-badges">${badges}</span>
              <span class="card-open" aria-hidden="true">打开作品 ↗</span>
            </figure>
            <div class="card-info">
              <div>
                <h3>${esc(w.ti)}</h3>
                <p class="card-sub"><span class="model-dot ${esc(w.mk)}"></span>${esc(MODEL_SHORT[w.mk])}<span>·</span>${esc(w.s)}</p>
              </div>
              <span class="card-time">${fmt(frame.tm)}s${approx(frame.ts)}</span>
            </div>
          </a>
        </article>`;
    });
    layoutGrid(list, cards);

    const frames = list.reduce((sum, w) => sum + w.frames, 0);
    el.resultCount.textContent = `${list.length} 件作品 · ${frames} 帧`;
    el.clearFilters.hidden = !(state.shape !== 'all' || state.model !== 'all' || state.series !== 'all' || state.q);

    $$('.chip[data-shape]').forEach((b) => {
      const on = b.dataset.shape === state.shape;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    $$('.chip[data-model]').forEach((b) => {
      const on = b.dataset.model === state.model;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    $$('.series-chip').forEach((b) => b.classList.toggle('is-on', b.dataset.series === state.series));

    el.grid.classList.add('ready');
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-in');
            io.unobserve(entry.target);
          }
        });
      }, { rootMargin: '120px 0px' });
      $$('.card', el.grid).forEach((card) => io.observe(card));
    } else {
      $$('.card', el.grid).forEach((card) => card.classList.add('is-in'));
    }
  }

  /* ---------- curation ---------- */
  function hideWork(id) {
    const w = state.byId.get(id);
    if (!w) return;
    if (state.baked.has(id)) { toast('这件作品已永久隐藏'); return; }
    if (state.hidden.has(id)) return;
    state.hidden.add(id);
    saveHidden();
    applyCuration();
    toast(`已隐藏《${w.ti}》 · 可在策展面板恢复`);
  }

  function restoreWork(id) {
    if (!state.hidden.has(id)) return;
    const w = state.byId.get(id);
    state.hidden.delete(id);
    saveHidden();
    applyCuration();
    if (w) toast(`已恢复《${w.ti}》`);
  }

  function restoreAll() {
    const ids = localHiddenIds();
    if (!ids.length) return;
    ids.forEach((id) => state.hidden.delete(id));
    saveHidden();
    applyCuration();
    toast(`已恢复 ${ids.length} 件作品`);
  }

  async function exportHidden() {
    const ids = localHiddenIds();
    if (!ids.length) { toast('还没有隐藏作品'); return; }
    const ok = await copyText(JSON.stringify(ids, null, 2));
    toast(ok ? `已复制 ${ids.length} 个隐藏 ID` : '复制失败，请从控制台复制');
    if (!ok) console.log(JSON.stringify(ids));
  }

  function updateDevUI() {
    document.body.classList.toggle('dev-mode', state.dev);
    el.devBar.hidden = !state.dev;
    el.headDev.hidden = !state.dev;
    el.lbDevActions.hidden = !state.dev;
    el.devHint.hidden = !state.dev;
    if (el.devEntryHead) {
      el.devEntryHead.href = state.dev ? '?#gallery' : '?dev=1#gallery';
      el.devEntryHead.title = state.dev ? '退出策展模式' : '策展模式：隐藏 / 恢复作品';
      el.devEntryHead.setAttribute('aria-label', state.dev ? '退出策展模式' : '进入策展模式，隐藏或恢复作品');
      if (el.devEntryHeadLabel) el.devEntryHeadLabel.textContent = state.dev ? '退出' : '策展';
    }
    if (el.devEntry) {
      if (state.dev) {
        el.devEntry.textContent = '退出策展';
        el.devEntry.href = '?#gallery';
      } else {
        el.devEntry.textContent = '策展 / 隐藏作品';
        el.devEntry.href = '?dev=1#gallery';
      }
    }
    if (!state.dev || !state.view) return;

    const hiddenWorks = [...state.hidden].map((id) => state.byId.get(id)).filter(Boolean);
    const local = localHiddenIds();
    el.devCount.textContent = String(local.length);
    el.devSummary.textContent = `本机隐藏 ${local.length} 件 · 画册现有 ${state.view.worksCount} 件 / ${state.view.framesCount} 帧`;
    el.devList.innerHTML = hiddenWorks.length
      ? hiddenWorks.map((w) => `
        <div class="dev-item">
          <img src="i/${esc(w.t)}" alt="" loading="lazy" decoding="async">
          <div class="dev-item-copy"><b>${esc(w.ti)}</b><span>${esc(w.s)} · ${w.frames} 帧</span></div>
          ${state.baked.has(w.id)
            ? '<span class="dev-lock">永久</span>'
            : `<button class="dev-restore" type="button" data-restore="${esc(w.id)}">恢复</button>`}
        </div>`).join('')
      : '<p class="dev-empty">还没有隐藏任何作品。在作品卡片右上角点红色 <b>×</b>，或在灯箱里点“隐藏这件作品”。</p>';
    el.devRestoreAll.disabled = local.length === 0;
    el.devExport.disabled = local.length === 0;
    el.devExit.href = '?#gallery';
    el.devDrawer.classList.toggle('has-items', hiddenWorks.length > 0);
  }

  function openDrawer() {
    if (!state.dev) return;
    el.devDrawer.hidden = false;
    el.devBackdrop.hidden = false;
    document.body.classList.add('dev-open');
    el.devToggle.setAttribute('aria-expanded', 'true');
    el.devClose.focus({ preventScroll: true });
  }

  function closeDrawer() {
    if (el.devDrawer.hidden) return;
    el.devDrawer.hidden = true;
    el.devBackdrop.hidden = true;
    document.body.classList.remove('dev-open');
    el.devToggle.setAttribute('aria-expanded', 'false');
    el.devToggle.focus({ preventScroll: true });
  }

  /* ---------- lightbox ---------- */
  function currentWork() { return state.current ? state.byId.get(state.current) : null; }

  function openWork(id, push = true) {
    const w = state.byId.get(id);
    if (!w || state.hidden.has(id)) return;
    state.lastFocus = document.activeElement;
    state.current = id;
    state.variant = 0;
    el.lightbox.hidden = false;
    document.body.classList.add('modal-open');
    el.promptToggle.classList.remove('is-open');
    renderLightbox();
    el.lbClose.focus({ preventScroll: true });
    if (push) {
      history.pushState({ work: id }, '', '#' + encodeURIComponent(id));
    }
  }

  function closeLightbox(clearHash = true) {
    if (el.lightbox.hidden) return;
    el.lightbox.hidden = true;
    document.body.classList.remove('modal-open');
    state.current = null;
    state.variant = 0;
    if (clearHash && location.hash) history.replaceState(null, '', location.pathname + location.search);
    if (state.lastFocus && typeof state.lastFocus.focus === 'function') state.lastFocus.focus({ preventScroll: true });
  }

  function renderLightbox() {
    const w = currentWork();
    if (!w) return;
    const i = Math.min(state.variant, w.vs.length - 1);
    const f = w.vs[i];
    el.lbVariantsWrap.hidden = w.frames <= 1;

    el.lbImage.src = 'i/' + f.l;
    el.lbImage.alt = w.ti + ' · 第 ' + (i + 1) + ' 帧';
    el.lbImage.width = f.w;
    el.lbImage.height = f.h;

    el.lbSeries.textContent = w.s + ' · ' + (w.frames > 1 ? w.frames + ' 帧' : '单帧');
    el.lbTitle.textContent = w.ti;
    const model = f.md || w.m;
    const ca = (w.ca || '').trim();
    const caption = ca.startsWith(model) ? ca : (ca && ca !== w.s ? model + ' · ' + ca : model);
    el.lbCaption.textContent = caption;

    const p = f.pa || {};
    const source = TS_LABEL[f.ts] || '—';
    const shownLoras = (f.lo || []).filter((l) => !/nsfw/i.test(l.name));
    const lora = shownLoras.length
      ? shownLoras.map((l) => `${l.name.replace(/\.safetensors$/i, '')} @ ${l.strength}`).join('\n')
      : '无';
    const rows = [
      ['当前帧', `${i + 1} / ${w.frames}`, false],
      ['模型', model, true],
      ['系列', w.s, true],
      ['日期', f.d, false],
      ['用时', `${fmt(f.tm)} 秒 <span class="ts ${esc(f.ts)}" title="${esc(TS_DESC[f.ts] || '')}">${source}</span>`, false],
      ['尺寸', `${f.w} × ${f.h}`, false],
      ['Seed', p.seed ?? '—', false],
      ['步数 / CFG', `${p.steps ?? '—'} / ${p.cfg ?? '—'}`, false],
      ['采样器', [p.sampler, p.scheduler].filter(Boolean).join(' · ') || '—', true],
      ['降噪', p.denoise ?? '—', false],
      ['LoRA', lora, true]
    ];
    el.lbSpec.innerHTML = rows.map(([k, v, wrap]) => `<div><dt>${esc(k)}</dt><dd class="${wrap ? 'wrap' : ''}">${v}</dd></div>`).join('');

    el.lbDownload.href = 'i/' + f.l;
    el.lbDownload.setAttribute('download', `sleepwalker-${w.id}${w.frames > 1 ? '-' + pad(i + 1) : ''}.webp`);
    el.lbCopy.disabled = !w.pr;
    el.lbCopy.title = w.pr ? '复制这一组的提示词' : '这一帧没有保存提示词';
    el.lbCopy.textContent = '复制提示词';

    el.lbPrompt.textContent = w.pr || '（原图没有保存提示词）';
    el.lbPromptNote.textContent = w.pn || '';
    el.lbPromptNote.hidden = !w.pn;
    el.promptToggle.hidden = !(w.pr.length > 220);
    el.promptToggle.textContent = '展开';
    el.lbPrompt.classList.remove('is-open');

    el.lbNegWrap.hidden = !w.ng;
    el.lbNegative.textContent = w.ng || '';

    if (state.dev) {
      el.lbHide.disabled = state.baked.has(w.id);
      el.lbHide.textContent = state.baked.has(w.id) ? '已永久隐藏' : '隐藏这件作品';
    }

    renderVariants(w, i);
  }

  function renderVariants(w, active) {
    el.lbVariantCount.textContent = `${w.frames} 帧 · 当前 ${active + 1}`;
    el.lbVariants.innerHTML = w.vs.map((v, i) => `
      <button class="variant${i === active ? ' is-on' : ''}" type="button" role="option" aria-selected="${i === active}"
        data-i="${i}" title="${esc(v.ti)} · ${fmt(v.tm)} 秒">
        <img src="i/${esc(v.t)}" alt="${esc(w.ti)} 变体 ${i + 1}" loading="lazy" decoding="async">
        <span>${i === 0 ? '封面' : pad(i + 1)}</span>
      </button>`).join('');
  }

  function navigateWork(dir) {
    const w = currentWork();
    if (!w) return;
    const list = state.filtered.length ? state.filtered : state.works.filter((x) => !state.hidden.has(x.id)).map((x) => x.id);
    let idx = list.indexOf(w.id);
    if (idx === -1) idx = 0;
    const next = list[(idx + dir + list.length) % list.length];
    if (!state.byId.has(next) || state.hidden.has(next)) return;
    state.current = next;
    state.variant = 0;
    renderLightbox();
    history.replaceState({ work: next }, '', '#' + encodeURIComponent(next));
    el.lbImage.scrollIntoView({ block: 'nearest' });
  }

  /* ---------- events ---------- */
  function bindEvents() {
    el.heroRandom.addEventListener('click', () => {
      const pool = state.works.filter((w) => !state.hidden.has(w.id) && w.id !== state.current);
      if (!pool.length) return;
      const pick = pool[Math.floor(Math.random() * pool.length)];
      if (pick) openWork(pick.id, true);
    });

    el.grid.addEventListener('click', (e) => {
      const hide = e.target.closest('[data-hide]');
      if (hide) {
        e.preventDefault();
        hideWork(hide.dataset.hide);
        return;
      }
      const link = e.target.closest('.card-link');
      if (!link) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button === 1) return;
      e.preventDefault();
      openWork(link.dataset.work, true);
    });

    el.heroStack.addEventListener('click', (e) => {
      const link = e.target.closest('.stack-card');
      if (!link) return;
      e.preventDefault();
      openWork(link.dataset.work, true);
    });

    $$('.chip[data-shape]').forEach((btn) => btn.addEventListener('click', () => {
      state.shape = btn.dataset.shape;
      renderGrid();
    }));
    $$('.chip[data-model]').forEach((btn) => btn.addEventListener('click', () => {
      state.model = btn.dataset.model;
      renderGrid();
    }));

    el.seriesChips.addEventListener('click', (e) => {
      const btn = e.target.closest('.series-chip');
      if (!btn) return;
      state.series = btn.dataset.series;
      renderGrid();
    });

    let searchTimer = null;
    el.search.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        state.q = el.search.value;
        renderGrid();
      }, 120);
    });

    el.sort.addEventListener('change', () => { state.sort = el.sort.value; renderGrid(); });

    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (state.data && galleryCols() !== state.cols) renderGrid();
      }, 160);
    });

    el.clearFilters.addEventListener('click', resetFilters);
    el.emptyReset.addEventListener('click', resetFilters);

    el.lbClose.addEventListener('click', () => closeLightbox(true));
    el.lbBackdrop.addEventListener('click', () => closeLightbox(true));
    el.lbPrev.addEventListener('click', () => navigateWork(-1));
    el.lbNext.addEventListener('click', () => navigateWork(1));
    el.lbVariants.addEventListener('click', (e) => {
      const btn = e.target.closest('.variant');
      if (!btn) return;
      state.variant = Number(btn.dataset.i);
      renderLightbox();
    });
    el.promptToggle.addEventListener('click', () => {
      const open = el.lbPrompt.classList.toggle('is-open');
      el.promptToggle.textContent = open ? '收起' : '展开';
    });
    el.lbCopy.addEventListener('click', async () => {
      const w = currentWork();
      if (!w || !w.pr) return;
      const ok = await copyText(w.pr);
      toast(ok ? '提示词已复制' : '复制失败，请手动选择文本');
    });
    el.lbShare.addEventListener('click', async () => {
      const w = currentWork();
      if (!w) return;
      const url = location.origin + location.pathname + '#' + w.id;
      const ok = await copyText(url);
      toast(ok ? '作品链接已复制' : url);
    });

    el.lbHide.addEventListener('click', () => {
      const w = currentWork();
      if (w) hideWork(w.id);
    });

    el.devToggle.addEventListener('click', () => {
      if (el.devDrawer.hidden) openDrawer();
      else closeDrawer();
    });
    el.devClose.addEventListener('click', closeDrawer);
    el.devBackdrop.addEventListener('click', closeDrawer);
    el.devList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-restore]');
      if (!btn) return;
      restoreWork(btn.dataset.restore);
    });
    el.devExport.addEventListener('click', exportHidden);
    el.devRestoreAll.addEventListener('click', restoreAll);
    el.devHintOpen.addEventListener('click', openDrawer);
    el.devHintExit.addEventListener('click', (e) => {
      e.preventDefault();
      location.href = location.pathname + '#gallery';
    });

    document.addEventListener('keydown', onKeydown);
    window.addEventListener('popstate', () => {
      const id = decodeURIComponent(location.hash.slice(1));
      if (!id || !state.byId.has(id) || state.hidden.has(id)) { closeLightbox(false); return; }
      openWork(id, false);
    });
    window.addEventListener('hashchange', () => {
      const id = decodeURIComponent(location.hash.slice(1));
      if (!id) closeLightbox(false);
      else if (state.byId.has(id) && !state.hidden.has(id) && id !== state.current) openWork(id, false);
    });
  }

  function resetFilters() {
    state.shape = 'all';
    state.model = 'all';
    state.series = 'all';
    state.q = '';
    state.sort = 'edit';
    el.search.value = '';
    el.sort.value = 'edit';
    renderGrid();
  }

  function onKeydown(e) {
    const isForm = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
    if (e.key === '/' && !isForm) {
      e.preventDefault();
      el.search.focus();
      el.search.select();
      return;
    }
    if (!el.devDrawer.hidden) {
      if (e.key === 'Escape') { e.preventDefault(); closeDrawer(); }
      else if (e.key === 'Tab') trapFocus(e, el.devDrawer);
      return;
    }
    if (!el.lightbox.hidden) {
      if (e.key === 'Escape') { e.preventDefault(); closeLightbox(true); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); navigateWork(-1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); navigateWork(1); }
      else if (e.key === 'Tab') trapFocus(e, el.lightbox);
      return;
    }
    if (e.key === 'Escape' && isForm) {
      el.search.blur();
    }
  }

  function trapFocus(e, container) {
    const items = $$('a[href], button:not([disabled]), input, select, textarea, summary, [tabindex]:not([tabindex="-1"])', container)
      .filter((node) => node.offsetParent !== null);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault(); last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault(); first.focus();
    }
  }

  function handleInitialHash() {
    const id = decodeURIComponent(location.hash.slice(1));
    if (!id) return;
    if (!state.byId.has(id)) return;
    const w = state.byId.get(id);
    if (state.hidden.has(id)) {
      if (state.dev) toast('这件作品已在策展模式中隐藏');
      return;
    }
    openWork(id, false);
  }
})();
