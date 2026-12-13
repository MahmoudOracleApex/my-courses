'use strict';
/* كورساتي: مشغل الكورسات الصوتية */
const $ = (s, el = document) => el.querySelector(s);
const view = $('#view');
const audio = $('#audio');
const AUDIO_CACHE = 'audio-v1';
const STORE_KEY = 'courses-progress-v1';

const ICON_PLAY = '<svg viewBox="0 0 24 24" width="30" height="30"><path d="M8 5.5v13a1 1 0 001.5.86l10.5-6.5a1 1 0 000-1.72L9.5 4.64A1 1 0 008 5.5z" fill="currentColor"/></svg>';
const ICON_PAUSE = '<svg viewBox="0 0 24 24" width="30" height="30"><rect x="6" y="5" width="4" height="14" rx="1.2" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1.2" fill="currentColor"/></svg>';
const ICON_CHEV = '<svg class="chev" viewBox="0 0 24 24" width="20" height="20"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];

let catalog = null;
const index = { eps: {}, mods: {}, courses: {} }; // id -> {ep, mod, course, order}
let order = []; // playable episode ids in course order
let current = null; // episode id loaded in player
let sleepTimer = null, sleepMode = 0;

/* ---------- storage ---------- */
let store = { eps: {}, last: null, speed: 1 };
try { Object.assign(store, JSON.parse(localStorage.getItem(STORE_KEY) || '{}')); } catch (e) {}
const save = () => { try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch (e) {} };
const epState = id => store.eps[id] || (store.eps[id] = { pos: 0, done: false });

/* ---------- helpers ---------- */
const AR = '٠١٢٣٤٥٦٧٨٩';
const ar = n => String(n).replace(/\d/g, d => AR[d]);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function fmt(sec) {
  sec = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
}
const mins = sec => ar(Math.max(1, Math.round(sec / 60))) + ' دقيقة';
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2600);
}

/* ---------- tiny markdown ---------- */
function inline(s) {
  return esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*(?!\s)(.+?)\*(?!\*)/g, '$1<em>$2</em>')
    .replace(/`(.+?)`/g, '<code>$1</code>')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
}
function md(src) {
  const lines = src.replace(/\r/g, '').split('\n'); let out = '', i = 0;
  const cells = l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    let m;
    if ((m = l.match(/^(#{1,4})\s+(.*)/))) { const n = Math.min(m[1].length, 3); out += `<h${n}>${inline(m[2])}</h${n}>`; i++; continue; }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(l)) { out += '<hr>'; i++; continue; }
    if (l.trim().startsWith('|') && lines[i + 1] && /^\s*\|?[\s:-]+\|/.test(lines[i + 1])) {
      const head = cells(l); i += 2; let rows = '';
      while (i < lines.length && lines[i].trim().startsWith('|')) { rows += '<tr>' + cells(lines[i]).map(c => `<td>${inline(c)}</td>`).join('') + '</tr>'; i++; }
      out += `<div class="tbl"><table><thead><tr>${head.map(c => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`; continue;
    }
    if (/^\s*([-*•]|\d+[.)])\s+/.test(l)) {
      let html = '', tag = null;
      while (i < lines.length && /^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) {
        const t = /^\s*\d/.test(lines[i]) ? 'ol' : 'ul';
        if (t !== tag) { if (tag) html += `</${tag}>`; html += `<${t}>`; tag = t; }
        html += `<li>${inline(lines[i].replace(/^\s*([-*•]|\d+[.)])\s+/, ''))}</li>`; i++;
      }
      out += html + `</${tag}>`; continue;
    }
    if (l.startsWith('>')) { let q = []; while (i < lines.length && lines[i].startsWith('>')) { q.push(lines[i].replace(/^>\s?/, '')); i++; } out += `<blockquote>${inline(q.join(' '))}</blockquote>`; continue; }
    let p = []; while (i < lines.length && lines[i].trim() && !/^(#|\||>|\s*([-*•]|\d+[.)])\s|\s*-{3,}\s*$)/.test(lines[i])) { p.push(lines[i]); i++; }
    if (!p.length) { p.push(lines[i]); i++; }
    out += `<p>${p.map(inline).join('<br>')}</p>`;
  }
  return out;
}
const mdCache = {};
async function loadMd(path) {
  if (mdCache[path]) return mdCache[path];
  const r = await fetch(path); if (!r.ok) throw new Error(r.status);
  return (mdCache[path] = md(await r.text()));
}

/* ---------- catalog ---------- */
async function loadCatalog() {
  const r = await fetch('catalog.json', { cache: 'no-cache' });
  catalog = await r.json();
  order = [];
  for (const c of catalog.courses) {
    index.courses[c.id] = c;
    for (const t of c.tracks) for (const m of t.modules) {
      index.mods[m.id] = { mod: m, course: c, track: t };
      m.episodes.forEach((e, k) => { index.eps[e.id] = { ep: e, mod: m, course: c, n: k + 1 }; order.push(e.id); });
    }
  }
}
function courseStats(c) {
  let total = 0, done = 0, avail = 0, mods = 0, sec = 0;
  for (const t of c.tracks) for (const m of t.modules) {
    mods++; if (m.episodes.length) avail++;
    for (const e of m.episodes) { total++; sec += e.duration || 0; if (epState(e.id).done) done++; }
  }
  return { total, done, avail, mods, sec, pct: total ? Math.round(done / total * 100) : 0 };
}
function modStats(m) {
  const done = m.episodes.filter(e => epState(e.id).done).length;
  return { done, total: m.episodes.length, all: m.episodes.length && done === m.episodes.length };
}

/* ---------- views ---------- */
function setTitle(t, back) {
  $('#pageTitle').textContent = t; document.title = t === 'كورساتي' ? t : t + ' · كورساتي';
  $('#backBtn').hidden = !back;
}
function renderHome() {
  setTitle('كورساتي', false);
  let h = '';
  const resumeId = store.last && index.eps[store.last] ? store.last : null;
  if (resumeId) {
    const x = index.eps[resumeId], st = epState(resumeId);
    const nextId = st.done ? order[order.indexOf(resumeId) + 1] : resumeId;
    if (nextId) {
      const y = index.eps[nextId];
      h += `<button class="resume" data-play="${nextId}"><span class="r-icon">${ICON_PLAY}</span><span><span class="r-label">${st.done ? 'الحلقة اللي عليها الدور' : 'كمّل من مكان ما وقفت'}</span><br><span class="r-title">${esc(y.ep.title)}</span><br><span class="r-label">${esc(y.course.title)}${y.mod.code ? ' · موديول ' + esc(y.mod.code) : ''}</span></span></button>`;
    }
  }
  h += `<div class="section-title">الكورسات</div>`;
  for (const c of catalog.courses) {
    const s = courseStats(c);
    h += `<button class="card course-card" style="--c:${c.color}" data-go="#/course/${c.id}">
      <h2>${esc(c.title)}</h2><p>${esc(c.subtitle)}</p>
      <div class="bar"><span style="width:${s.pct}%"></span></div>
      <div class="meta"><span>خلصت ${ar(s.done)} من ${ar(s.total)} حلقة</span><span>${s.mods > 1 ? `${ar(s.avail)} من ${ar(s.mods)} موديول جاهز` : mins(s.sec)}</span></div>
    </button>`;
  }
  let listened = 0; for (const id in store.eps) { const e = index.eps[id]; if (!e) continue; listened += store.eps[id].done ? (e.ep.duration || 0) : (store.eps[id].pos || 0); }
  const doneCount = Object.keys(store.eps).filter(id => index.eps[id] && store.eps[id].done).length;
  h += `<div class="stats"><div class="card stat"><b>${ar(doneCount)}</b><span>حلقة خلصتها</span></div><div class="card stat"><b>${ar(Math.round(listened / 60))}</b><span>دقيقة سمعتها</span></div><div class="card stat"><b>${ar(order.length)}</b><span>حلقة متاحة</span></div></div>`;
  h += `<p class="hint">نصيحة: من قايمة المتصفح اختار «إضافة إلى الشاشة الرئيسية» عشان يبقى تطبيق على موبايلك.</p>`;
  view.innerHTML = h;
}
function renderCourse(id) {
  const c = index.courses[id]; if (!c) return renderHome();
  setTitle(c.title, true);
  const s = courseStats(c);
  let h = `<div class="card doc" style="--c:${c.color}"><p style="margin:0 0 10px;color:var(--muted)">${esc(c.subtitle)}</p><div class="bar"><span style="width:${s.pct}%"></span></div><div class="meta"><span>خلصت ${ar(s.done)} من ${ar(s.total)} حلقة</span><span>${ar(s.pct)}٪</span></div></div>`;
  if (c.tracks.length === 1 && c.tracks[0].modules.length === 1) return renderModule(c.tracks[0].modules[0].id, true);
  h += `<div class="section-title">المسارات والموديولات</div>`;
  c.tracks.forEach((t, ti) => {
    const ready = t.modules.filter(m => m.episodes.length).length;
    h += `<details class="card track" ${ready ? 'open' : ''}><summary class="track-head"><span>${esc(t.title)}<br><small>${ar(ready)} من ${ar(t.modules.length)} موديول جاهز</small></span>${ICON_CHEV}</summary><div class="mod-list">`;
    for (const m of t.modules) {
      const ms = modStats(m), soon = !m.episodes.length;
      h += `<button class="mod ${soon ? 'soon' : ''}" ${soon ? 'data-soon="1"' : `data-go="#/module/${m.id}"`}>
        <span class="code">${esc(m.code)}</span>
        <span class="t">${esc(m.title)}<span class="s">${soon ? 'قريبًا' : `${ar(ms.total)} حلقات · خلصت ${ar(ms.done)}`}</span></span>
        ${ms.all ? '<span class="badge-ok">✓ خلص</span>' : ''}</button>`;
    }
    h += `</div></details>`;
  });
  view.innerHTML = h;
}
function renderModule(id, asCourse) {
  const x = index.mods[id]; if (!x) return renderHome();
  const { mod: m, course: c } = x;
  setTitle(asCourse ? c.title : (m.code ? `موديول ${m.code}` : m.title), true);
  let h = '';
  if (!asCourse) h += `<h2 style="margin:4px 4px 2px;font-size:21px">${esc(m.title)}</h2><p class="hint" style="margin-top:0">${esc(c.title)} · ${esc(x.track.title)}</p>`;
  else h += `<p class="hint" style="margin-top:0">${esc(c.subtitle)}</p>`;
  const firstOpen = m.episodes.find(e => !epState(e.id).done) || m.episodes[0];
  h += `<div class="actions">`;
  if (firstOpen) h += `<button class="btn primary" data-play="${firstOpen.id}">${ICON_PLAY.replace(/30/g, '20')} ${epState(firstOpen.id).pos > 5 ? 'كمّل' : 'شغّل'} الحلقة ${ar(m.episodes.indexOf(firstOpen) + 1)}</button>`;
  if (m.summary) h += `<button class="btn" data-go="#/notes/${m.id}">📝 الملخص والتمارين</button>`;
  h += `<button class="btn" data-dl="${m.id}" id="dlBtn">⬇️ نزّل للاستماع من غير نت</button></div>`;
  h += `<div class="card">`;
  m.episodes.forEach((e, k) => {
    const st = epState(e.id), pct = e.duration ? Math.min(100, st.pos / e.duration * 100) : 0;
    h += `<button class="ep ${st.done ? 'done' : ''} ${current === e.id ? 'playing' : ''}" data-play="${e.id}">
      <span class="num">${st.done ? '✓' : ar(k + 1)}</span>
      <span class="t"><b>${esc(e.title)}</b><small>${e.desc ? esc(e.desc) + '<br>' : ''}${mins(e.duration)}${st.done ? ' · خلصتها' : ''}</small>
      ${!st.done && st.pos > 5 ? `<span class="mini-bar"><span style="width:${pct}%"></span></span>` : ''}</span></button>`;
  });
  h += `</div>`;
  view.innerHTML = h;
  checkDownloaded(m);
}
async function renderNotes(id) {
  const x = index.mods[id]; if (!x || !x.mod.summary) return renderHome();
  setTitle('الملخص والتمارين', true);
  view.innerHTML = `<div class="card doc md">جاري التحميل...</div>`;
  try { view.innerHTML = `<article class="card doc md">${await loadMd(x.mod.summary)}</article>`; }
  catch (e) { view.innerHTML = `<div class="card empty">مقدرتش أفتح الملخص. اتأكد إنك متصل بالنت.</div>`; }
}

/* ---------- router ---------- */
function route() {
  const [, kind, id] = (location.hash || '#/').split('/');
  if (kind === 'course') renderCourse(id);
  else if (kind === 'module') renderModule(id);
  else if (kind === 'notes') renderNotes(id);
  else renderHome();
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
$('#backBtn').onclick = () => {
  const [, kind, id] = (location.hash || '#/').split('/');
  if (kind === 'module' || kind === 'notes') { const x = index.mods[id]; location.hash = kind === 'notes' ? '#/module/' + id : (x ? '#/course/' + x.course.id : '#/'); }
  else location.hash = '#/';
};
view.addEventListener('click', e => {
  const b = e.target.closest('[data-go],[data-play],[data-soon],[data-dl]'); if (!b) return;
  if (b.dataset.go) location.hash = b.dataset.go;
  else if (b.dataset.play) { load(b.dataset.play, true); openPlayer(); }
  else if (b.dataset.soon) toast('الموديول ده لسه بيتجهز، هيظهر هنا أول ما يخلص');
  else if (b.dataset.dl) download(b.dataset.dl, b);
});

/* ---------- player ---------- */
function load(id, autoplay) {
  const x = index.eps[id]; if (!x) return;
  if (current !== id) {
    if (current) savePos();
    current = id; store.last = id; save();
    audio.src = x.ep.audio;
    const st = epState(id);
    const startAt = st.done ? 0 : st.pos;
    audio.addEventListener('loadedmetadata', function once() { audio.removeEventListener('loadedmetadata', once); if (startAt > 3 && startAt < (audio.duration || 1e9) - 3) audio.currentTime = startAt; }, { once: true });
    audio.playbackRate = store.speed || 1;
    fillPlayer(x);
  }
  if (autoplay) audio.play().catch(() => {});
  updateUI();
}
function fillPlayer(x) {
  $('#mini').hidden = false;
  $('#miniTitle').textContent = x.ep.title;
  $('#miniSub').textContent = x.course.title + (x.mod.code ? ' · موديول ' + x.mod.code : '');
  $('#pCourse').textContent = x.course.title;
  $('#pTitle').textContent = x.ep.title;
  $('#pModule').textContent = (x.mod.code ? `موديول ${x.mod.code}: ${x.mod.title} · ` : '') + `الحلقة ${ar(x.n)} من ${ar(x.mod.episodes.length)}`;
  $('#pCover').style.setProperty('--c', x.course.color);
  $('#tDur').textContent = fmt(x.ep.duration);
  const notes = $('#pNotes'); notes.innerHTML = x.ep.desc ? `<h2>الفكرة</h2><p>${esc(x.ep.desc)}</p>` : '';
  if (x.ep.notes) loadMd(x.ep.notes).then(h => { if (current === x.ep.id) notes.innerHTML = h; }).catch(() => {});
  const i = order.indexOf(x.ep.id);
  $('#prevBtn').disabled = i <= 0; $('#nextBtn').disabled = i >= order.length - 1;
  $('#prevBtn').style.opacity = i <= 0 ? .35 : 1; $('#nextBtn').style.opacity = i >= order.length - 1 ? .35 : 1;
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: x.ep.title, artist: x.course.title, album: x.mod.title,
      artwork: [{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }] });
  }
}
function updateUI() {
  const playing = !audio.paused;
  $('#playBtn').innerHTML = playing ? ICON_PAUSE.replace(/30/g, '36') : ICON_PLAY.replace(/30/g, '36');
  $('#playBtn').setAttribute('aria-label', playing ? 'إيقاف مؤقت' : 'تشغيل');
  $('#miniPlay').innerHTML = playing ? ICON_PAUSE.replace(/30/g, '24') : ICON_PLAY.replace(/30/g, '24');
  $('#miniPlay').setAttribute('aria-label', playing ? 'إيقاف مؤقت' : 'تشغيل');
  $('#speedBtn').textContent = 'السرعة ' + ar(store.speed || 1).replace('.', '٫') + '×';
  const st = current ? epState(current) : null;
  $('#doneBtn').textContent = st && st.done ? '✓ خلصت' : 'علّم إنها خلصت';
  $('#doneBtn').classList.toggle('on', !!(st && st.done));
}
function savePos() {
  if (!current) return;
  const st = epState(current);
  if (!isNaN(audio.currentTime)) st.pos = audio.currentTime;
  const d = audio.duration || index.eps[current].ep.duration;
  if (d && audio.currentTime / d > 0.95) st.done = true;
  save();
}
let lastSave = 0, seeking = false;
audio.addEventListener('timeupdate', () => {
  const d = audio.duration || (current && index.eps[current].ep.duration) || 0, t = audio.currentTime;
  if (!seeking) $('#seek').value = d ? Math.round(t / d * 1000) : 0;
  $('#tCur').textContent = fmt(t); if (audio.duration) $('#tDur').textContent = fmt(audio.duration);
  $('#miniBar').style.width = d ? (t / d * 100) + '%' : 0;
  if (Date.now() - lastSave > 4000) { lastSave = Date.now(); savePos(); }
});
audio.addEventListener('play', updateUI);
audio.addEventListener('pause', () => { savePos(); updateUI(); });
audio.addEventListener('ratechange', updateUI);
audio.addEventListener('ended', () => {
  const st = epState(current); st.done = true; st.pos = 0; save();
  if (sleepMode === -1) { sleepMode = 0; updateSleep(); route(); updateUI(); return; }
  const next = order[order.indexOf(current) + 1];
  if (next && index.eps[next].mod === index.eps[current].mod) { load(next, true); toast('بدأت الحلقة اللي بعدها'); }
  else toast('خلصت الموديول ده، برافو! 👏');
  if ($('#player').hidden) route();
});
audio.addEventListener('error', () => toast('مقدرتش أشغل الحلقة. لو مش متصل بالنت، نزّلها الأول وإنت متصل.'));
$('#seek').addEventListener('input', () => { seeking = true; const d = audio.duration || 0; $('#tCur').textContent = fmt($('#seek').value / 1000 * d); });
$('#seek').addEventListener('change', () => { const d = audio.duration || 0; if (d) audio.currentTime = $('#seek').value / 1000 * d; seeking = false; savePos(); });
const toggle = () => { if (!current) return; audio.paused ? audio.play().catch(() => {}) : audio.pause(); };
$('#playBtn').onclick = toggle; $('#miniPlay').onclick = toggle;
const skip = s => { audio.currentTime = Math.max(0, Math.min((audio.duration || 0) - 1, audio.currentTime + s)); };
$('#back15').onclick = () => skip(-15); $('#fwd30').onclick = () => skip(30);
const step = dir => { const n = order[order.indexOf(current) + dir]; if (n) load(n, true); };
$('#prevBtn').onclick = () => step(-1); $('#nextBtn').onclick = () => step(1);
$('#speedBtn').onclick = () => {
  const i = SPEEDS.indexOf(store.speed || 1); store.speed = SPEEDS[(i + 1) % SPEEDS.length];
  audio.playbackRate = store.speed; save(); updateUI();
};
$('#doneBtn').onclick = () => { const st = epState(current); st.done = !st.done; if (st.done) st.pos = 0; save(); updateUI(); toast(st.done ? 'اتعلمت إنها خلصت ✓' : 'اتشال علامة الخلاص'); };
function updateSleep() {
  const b = $('#sleepBtn');
  b.classList.toggle('on', !!sleepMode);
  b.textContent = sleepMode === -1 ? 'هيقف آخر الحلقة' : sleepMode ? `هيقف بعد ${ar(sleepMode)} دقيقة` : 'مؤقت النوم';
}
$('#sleepBtn').onclick = () => {
  const modes = [0, 15, 30, -1]; sleepMode = modes[(modes.indexOf(sleepMode) + 1) % modes.length];
  clearTimeout(sleepTimer);
  if (sleepMode > 0) sleepTimer = setTimeout(() => { audio.pause(); sleepMode = 0; updateSleep(); }, sleepMode * 60000);
  updateSleep();
};
function openPlayer() { $('#player').hidden = false; document.body.style.overflow = 'hidden'; history.pushState({ player: 1 }, ''); }
function closePlayer(fromPop) { if ($('#player').hidden) return; $('#player').hidden = true; document.body.style.overflow = ''; route(); if (!fromPop && history.state && history.state.player) history.back(); }
$('#miniOpen').onclick = openPlayer;
$('#playerClose').onclick = () => closePlayer(false);
window.addEventListener('popstate', () => closePlayer(true));
document.addEventListener('visibilitychange', () => { if (document.hidden) savePos(); });
window.addEventListener('pagehide', savePos);
if ('mediaSession' in navigator) {
  const ms = navigator.mediaSession;
  ms.setActionHandler('play', () => audio.play()); ms.setActionHandler('pause', () => audio.pause());
  ms.setActionHandler('seekbackward', () => skip(-15)); ms.setActionHandler('seekforward', () => skip(30));
  ms.setActionHandler('previoustrack', () => step(-1)); ms.setActionHandler('nexttrack', () => step(1));
  try { ms.setActionHandler('seekto', d => { audio.currentTime = d.seekTime; }); } catch (e) {}
}

/* ---------- offline download ---------- */
async function checkDownloaded(m) {
  const b = $('#dlBtn'); if (!b || !('caches' in window)) { if (b) b.hidden = true; return; }
  const cache = await caches.open(AUDIO_CACHE);
  let have = 0; for (const e of m.episodes) if (await cache.match(new URL(e.audio, location.href).href)) have++;
  if (have === m.episodes.length && have) { b.innerHTML = '✓ متنزّل، يشتغل من غير نت'; b.dataset.done = '1'; }
  else if (have) b.innerHTML = `⬇️ كمّل التنزيل (${ar(have)} من ${ar(m.episodes.length)})`;
}
async function download(id, b) {
  if (b.dataset.done) return toast('الموديول ده متنزّل خلاص');
  if (!navigator.onLine) return toast('محتاج نت عشان تنزّل');
  const m = index.mods[id].mod, cache = await caches.open(AUDIO_CACHE);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  b.disabled = true;
  try {
    let k = 0;
    for (const e of m.episodes) {
      k++; b.innerHTML = `جاري التنزيل ${ar(k)} من ${ar(m.episodes.length)}...`;
      const url = new URL(e.audio, location.href).href;
      if (await cache.match(url)) continue;
      const r = await fetch(url); if (!r.ok) throw new Error(r.status);
      await cache.put(url, r);
    }
    toast('تمام! الموديول متنزّل وتقدر تسمعه من غير نت');
  } catch (err) { toast('التنزيل وقف، جرب تاني وإنت متصل'); }
  b.disabled = false; checkDownloaded(m);
}

/* ---------- start ---------- */
(async () => {
  try { await loadCatalog(); }
  catch (e) { view.innerHTML = '<div class="card empty">مقدرتش أحمّل الكورسات. اتأكد إنك متصل بالنت وافتح تاني.</div>'; return; }
  route();
  if (store.last && index.eps[store.last]) load(store.last, false);
  updateUI();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
