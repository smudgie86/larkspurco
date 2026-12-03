// Zest front end. One file, no framework. Screens are functions that return HTML;
// clicks, edits and form submits are handled by delegated listeners near the bottom.
// Storage goes through window.Store (store.js): the home server, or this browser in the demo.
const L = window.Logic;
const $app = document.getElementById('app');
const $modal = document.getElementById('modal');
const $toast = document.getElementById('toast');
const EMPTY_STATE = { freezer: [], staples: [], sections: {}, plan: { meals: [], have: {} }, list: { items: [], updated: 0 } };
let D = { recipes: [], drafts: [], waiting: [], imports: [], state: EMPTY_STATE };
const prefs = { sort: 'az', view: 'cards', ...readLocal('zest-prefs', {}) };   // remembered between visits
if (prefs.sort === 'shuffle') prefs.sort = 'az';   // older versions saved the shuffle
let ui = { search: '', tags: [], order: null, scale: null, wheelMode: 'surprise', wheelTags: [], wheel: null, rot: 0,
  cook: null, timers: [], scroll: {}, lastHash: '', shuffled: false, newRecipe: null };
let offline = false;

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const today = () => new Date().toISOString().slice(0, 10);
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const buzz = pattern => { try { navigator.vibrate && navigator.vibrate(pattern); } catch { /* not on this phone */ } };
function readLocal(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }
function writeLocal(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } }
const savePrefs = () => writeLocal('zest-prefs', prefs);

// ---------- loading and saving ----------
function setOffline(v) {
  const changed = v !== offline;
  offline = v; document.getElementById('status').textContent = v ? 'Offline: saved on this phone' : '';
  if (changed && location.hash.startsWith('#/list')) rerender();   // show or hide the saved-copy banner
}
window.addEventListener('online', () => { if (offline) saveState(); });   // send the ticks kept on the phone
async function load() {
  try {
    const got = await Store.load();
    D = { recipes: [], drafts: [], waiting: [], imports: [], ...got, state: { ...EMPTY_STATE, ...got.state } };
    for (const kind of ['recipes', 'drafts', 'imports']) D[kind] = D[kind].filter(x => !pendingGone.has(kind + ':' + x.id));
    setOffline(false);
    const local = readLocal('zest-list', null);   // a list ticked off in the shop may be newer than the saved one
    if (!Store.demo && local && local.updated > (D.state.list.updated || 0)) { D.state.list = local; saveState(); }
    if (!Store.demo) writeLocal('zest-cache', D);
  } catch {
    const c = readLocal('zest-cache', null);
    if (c) D = c;
    const local = readLocal('zest-list', null);
    if (local) D.state.list = local;
    setOffline(true);
  }
}
async function saveState() {
  if (!Store.demo) writeLocal('zest-cache', D);
  try { await Store.saveState(D.state); setOffline(false); } catch (e) { if (Store.demo) throw e; setOffline(true); }
}
function saveList() {
  D.state.list.updated = Date.now();
  writeLocal('zest-list', D.state.list);
  return saveState();
}
async function saveRecipe(r, kind = 'recipes') {
  const arr = D[kind], i = arr.findIndex(x => x.id === r.id);
  if (i >= 0) arr[i] = r; else arr.push(r);
  if (!Store.demo) writeLocal('zest-cache', D);
  await Store.putRecipe(kind, r);
}

// ---------- small helpers ----------
const recipeById = id => D.recipes.find(r => r.id === id);
const allTags = () => [...new Set(D.recipes.flatMap(r => r.tags || []))].sort((a, b) => a.localeCompare(b));
const hashOf = s => [...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
const tagClass = t => 't' + (hashOf(t) % 5);
const chipsHtml = (tags, max) => (tags || []).slice(0, max || 99).map(t => `<span class="chip tag ${tagClass(t)}">${esc(t)}</span>`).join('');
const totalMins = r => (Number(r.prepMins) || 0) + (Number(r.cookMins) || 0);
const mins = r => [r.prepMins && `${r.prepMins} min prep`, r.cookMins && `${r.cookMins} min cook`].filter(Boolean).join(' · ');
const shortTime = r => { const t = totalMins(r); return !t ? '' : t < 60 ? `${t} min` : `${Math.floor(t / 60)} h${t % 60 ? ' ' + (t % 60) + ' min' : ''}`; };
const photoUrl = name => Store.photoUrl(name);
const niceDate = d => { try { return new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); } catch { return d; } };

// A tasteful stand-in when a recipe has no photo: soft colour and the first letter, chosen from the title.
const PLACEHOLDERS = [['#E3F5D6', '#2F7A1F'], ['#FFE6E1', '#A8322A'], ['#E0F0FF', '#2B5F8A'], ['#F1E6FF', '#5E4290'], ['#FFF0C2', '#8A5200']];
function placeholder(title) {
  const [bg, fg] = PLACEHOLDERS[hashOf(title) % PLACEHOLDERS.length];
  const letter = (String(title).trim().match(/[A-Za-z0-9]/) || ['Z'])[0].toUpperCase();
  return `<div class="cover-ph" style="background:${bg};color:${fg}" aria-hidden="true"><b>${esc(letter)}</b></div>`;
}
// The card cover: a photo you chose, the picture that came with a web import, or the placeholder.
function coverName(r) {
  if (r.cover && (r.myPhotos || []).some(p => p.file === r.cover)) return r.cover;
  return r.sourceUrl && r.photo ? r.photo : '';
}
function coverHtml(r) {
  const c = coverName(r), src = c && photoUrl(c);
  return src ? `<img src="${esc(src)}" alt="" loading="lazy" decoding="async">` : placeholder(r.title);
}
function emptyState(iconName, title, text, buttons) {
  return `<div class="empty">${icon(iconName)}<h2>${esc(title)}</h2><p>${text}</p>${buttons ? `<div class="row wrap">${buttons}</div>` : ''}</div>`;
}

// ---------- modal, sheet and toast ----------
// Opening one adds a history entry, so the phone's back gesture closes it instead of leaving the screen.
let modalPushed = false;
function showModal(html, kind) {
  $modal.className = kind || '';
  $modal.innerHTML = `<div class="box" role="dialog" aria-modal="true">${html}</div>`;
  $modal.hidden = false;
  if (!modalPushed) { history.pushState({ modal: 1 }, ''); modalPushed = true; }
  const first = $modal.querySelector('input, button, a'); if (first && kind === 'sheet') first.focus({ preventScroll: true });
}
function hideModal() { $modal.hidden = true; $modal.innerHTML = ''; }
function closeModal() { hideModal(); if (modalPushed) { modalPushed = false; history.back(); } }
// Go to a screen from inside a modal without leaving its history entry behind.
function go(hash) {
  if (modalPushed) { hideModal(); modalPushed = false; location.replace(hash); } else location.hash = hash;
}
window.addEventListener('popstate', () => { if (modalPushed) { modalPushed = false; hideModal(); } });
function photoModal(name) {
  showModal(`<img class="big" src="${esc(photoUrl(name))}" alt="Original photo"><p class="row" style="justify-content:center;margin:.8rem 0 0"><button data-act="close">Close</button></p>`);
}

let toastTimer = null, toastPending = null, toastHash = '';
function finishToast() {   // the five seconds are up (or another toast came along): make it final
  clearTimeout(toastTimer); $toast.hidden = true;
  const p = toastPending; toastPending = null;
  if (p && p.commit) p.commit().catch(e => toast('Could not save that: ' + e.message, { bad: true }));
}
function toast(msg, opts = {}) {
  finishToast();
  $toast.className = opts.bad ? 'bad' : '';
  $toast.innerHTML = `<span>${esc(msg)}</span>${opts.undo ? '<button data-act="undo">Undo</button>' : ''}`;
  $toast.hidden = false;
  toastPending = opts.undo || opts.commit ? opts : null;
  toastHash = location.hash;   // cleared when you move to another screen (see the hashchange listener)
  toastTimer = setTimeout(finishToast, opts.undo ? 5000 : 3000);
}
// Delete straight away on screen and offer Undo for five seconds. Files on the server (recipes, drafts, imports)
// are only removed when the time is up (commit); until then load() hides them using pendingGone.
const pendingGone = new Set();
function undoable(msg, apply, undo, commit) {
  apply(); rerender();
  toast(msg, { undo: async () => { await undo(); rerender(); }, commit: commit || (async () => {}) });
}
function deleteLater(kind, id, msg, extraUndo) {
  const key = kind + ':' + id, item = D[kind].find(x => x.id === id);
  pendingGone.add(key);
  undoable(msg, () => { D[kind] = D[kind].filter(x => x.id !== id); },
    async () => { pendingGone.delete(key); D[kind].push(item); if (extraUndo) await extraUndo(); },
    async () => { await (kind === 'imports' ? Store.deleteImport(id) : Store.deleteRecipe(kind, id)); pendingGone.delete(key); });
}

// ---------- recipes: cards and library ----------
function viewRecipes() {
  const drafts = D.drafts.map(d => `<a class="card draft row" href="#/draft/${esc(d.id)}">${icon('pen-line')}<div class="grow"><h3>${esc(d.title || 'Untitled')}</h3>
    <span class="muted">${d.sourceUrl ? 'From a link. ' : ''}Check it over, then keep it.</span></div></a>`).join('');
  const jobs = D.imports.map(j => `<div class="card job row">${icon(j.kind === 'text' ? 'file-text' : j.kind === 'web' ? 'link' : 'play')}<div class="grow">
    <h3>${esc(j.title || j.url || 'Pasted recipe')}</h3><span class="muted">${j.status === 'failed' ? 'Did not work: ' + esc(j.error || 'unknown') : 'Waiting for Claude'}</span></div>
    <button class="round ghost" data-act="deljob" data-id="${esc(j.id)}" aria-label="Remove">${icon('x')}</button></div>`).join('');
  const waitingCount = D.imports.filter(j => j.status === 'waiting').length + D.waiting.length;
  const tags = allTags().map(t => `<button class="chip ${ui.tags.includes(t) ? 'on' : ''}" data-act="filtertag" data-tag="${esc(t)}">${esc(t)}</button>`).join('');
  const lib = prefs.view === 'library';
  return `<div class="row space"><h1>Recipes</h1><div class="seg" role="group" aria-label="View">
      <button class="${lib ? '' : 'on'}" data-act="view" data-v="cards" aria-pressed="${!lib}">Cards</button>
      <button class="${lib ? 'on' : ''}" data-act="view" data-v="library" aria-pressed="${lib}">Library</button></div></div>
    <p class="keeplink"><button class="linkbtn" data-act="tokeep">${icon('copy')} Back up, restore, text size</button></p>
    ${drafts ? `<h2>To check (${D.drafts.length})</h2>${drafts}` : ''}
    ${jobs || D.waiting.length ? `<details class="waiting"><summary>${icon('clock')} ${waitingCount || D.imports.length} waiting for Claude to read <span class="muted">Show</span></summary>
      <p class="muted">Claude reads these next time you ask it on your PC. Copy this, paste it into a Claude session, and they come back here under To check.</p>
      <p class="row wrap"><button class="small" data-act="copyask">${icon('copy')} Copy the instruction for Claude</button></p>
      ${jobs}
      ${D.waiting.length ? `<div class="card job row">${icon('camera')}<div class="grow"><h3>${D.waiting.length} photo${D.waiting.length > 1 ? 's' : ''} of book pages</h3>
        <div class="chips">${D.waiting.map(w => `<button class="chip" data-act="photo" data-p="${esc(w)}">${esc(w.replace(/^[a-z0-9]+-/, ''))}</button>`).join('')}</div></div></div>` : ''}</details>` : ''}
    ${lib ? libraryHtml() : `${tags ? `<div class="chips">${tags}</div>` : ''}
    <div id="rlist">${gridHtml()}</div>
    <div class="toolbar"><label for="q" class="grow" style="margin:0"><span hidden>Search</span>
      <input id="q" type="search" placeholder="Search" value="${esc(ui.search)}" data-in="search" autocomplete="off"></label>
      <select data-in="sort" aria-label="Sort">${[['az', 'A to Z'], ['newest', 'Newest'], ['cooked', 'Last cooked'], ['quick', 'Quickest'], ['fav', 'Favourites first']]
        .concat(ui.shuffled ? [['shuffle', 'Shuffled for now']] : []).map(([v, t]) => `<option value="${v}" ${(ui.shuffled ? 'shuffle' : prefs.sort) === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <button class="ghost withtext" data-act="shuffle" title="Show the cards in a random order, just for now">${icon('shuffle')} <span>Shuffle</span></button></div>`}
    <div class="card keep" id="keep"><h3>Keep a copy</h3>
      <p class="muted">One file with everything. Keep it somewhere safe.${Store.demo ? '' : ' Photos are not in it; they stay in the data/photos folder on your PC.'}</p>
      <div class="row wrap"><button class="alt small" data-act="backup">${icon('copy')} Back up my recipes</button>
        <label class="btn ghost small filebtn">Restore from a backup<input type="file" accept=".json,application/json" data-in="restore"></label>
        <button class="ghost small" data-act="bigtext" aria-pressed="${!!prefs.big}">${prefs.big ? 'Normal text' : 'Bigger text'}</button></div></div>`;
}
function visibleRecipes() {
  const q = ui.search.trim().toLowerCase();
  const list = D.recipes.filter(r => (!ui.tags.length || ui.tags.every(t => (r.tags || []).includes(t))) &&
    (!q || (r.title + ' ' + (r.ingredients || []).map(i => i.name).join(' ') + ' ' + (r.tags || []).join(' ')).toLowerCase().includes(q)));
  return L.sortRecipes(list, ui.shuffled ? 'shuffle' : prefs.sort, ui.order);
}
function gridHtml() {
  const list = visibleRecipes();
  if (!list.length) return D.recipes.length
    ? emptyState('search', 'Nothing matches', 'Try fewer letters, or clear the tags.', '<button class="ghost" data-act="clearfilter">Show everything</button>')
    : emptyState('chef-hat', 'No recipes yet', 'Paste a link and Zest will fill it in, or photograph a page from a book.',
      `<button data-act="addsheet">${icon('plus')} Add your first recipe</button>`);
  return `<div class="grid" id="grid">${list.map(cardHtml).join('')}</div>`;
}
function cardHtml(r) {
  const ings = (r.ingredients || []).map(i => i.name).filter(Boolean);
  const t = shortTime(r);
  return `<article class="rcard" data-id="${esc(r.id)}">
    <div class="rcard-inner">
      <a class="face front" href="#/recipe/${esc(r.id)}">
        <div class="cover">${coverHtml(r)}</div>
        <div class="meta"><h3>${esc(r.title)}</h3>${t ? `<span class="sub">${icon('clock')}${esc(t)}</span>` : ''}
          ${(r.tags || []).length ? `<div class="chips" style="margin:.3rem 0 0">${chipsHtml(r.tags, 2)}</div>` : ''}</div></a>
      <div class="face back" inert>
        <h3>${esc(r.title)}</h3>
        <ul>${ings.slice(0, 9).map(n => `<li>${esc(n)}</li>`).join('') || '<li class="muted">No ingredients yet</li>'}${ings.length > 9 ? `<li class="muted">and ${ings.length - 9} more</li>` : ''}</ul>
        <a class="btn small" href="#/recipe/${esc(r.id)}">Open</a>
      </div>
    </div>
    <button class="cardbtn fav" data-act="fav" data-id="${esc(r.id)}" aria-pressed="${!!r.favourite}" aria-label="Favourite">${icon('heart')}</button>
    <button class="cardbtn flip" data-act="flip" aria-pressed="false" aria-label="Ingredients" title="Ingredients">${icon('rotate-3d')}<span>Ingredients</span></button>
  </article>`;
}
// Re-draw the grid, sliding each card from where it was to where it now is (FLIP).
function regrid() {
  const grid = document.getElementById('grid');
  const before = new Map(grid ? [...grid.children].map(el => [el.dataset.id, el.getBoundingClientRect()]) : []);
  document.getElementById('rlist').innerHTML = gridHtml();
  if (reducedMotion() || !before.size) return;
  [...document.querySelectorAll('#grid > .rcard')].slice(0, 12).forEach((el, i) => {
    const b = before.get(el.dataset.id); if (!b) return;
    const a = el.getBoundingClientRect(), dx = b.left - a.left, dy = b.top - a.top;
    if (dx || dy) el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }],
      { duration: 350, delay: i * 20, easing: 'cubic-bezier(.3, .7, .2, 1)', fill: 'backwards' });
  });
}
function libraryHtml() {
  const shots = D.recipes.flatMap(r => (r.myPhotos || []).map(p => ({ ...p, r }))).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  if (!shots.length) return emptyState('images', 'No photos yet', 'Next time you cook something, open the recipe and tap <b>Add a photo of yours</b>. They show up here.');
  return `<p class="muted">${shots.length} photo${shots.length > 1 ? 's' : ''} of things you have cooked.</p>
    <div class="lib">${shots.map(s => `<a href="#/recipe/${esc(s.r.id)}" aria-label="${esc(s.r.title)}, ${esc(niceDate(s.date))}"><img src="${esc(photoUrl(s.file))}" alt="" loading="lazy" decoding="async"></a>`).join('')}</div>`;
}

// ---------- one recipe ----------
function scaleFor(r) { return ui.scale && ui.scale.id === r.id ? ui.scale.n : (r.servings || 1); }
function scaledIngredients(r) {
  const f = r.servings > 0 ? scaleFor(r) / r.servings : 1;
  return (r.ingredients || []).map(i => ({ ...i, shown: i.qty != null && i.qty !== '' ? L.formatQty(Number(i.qty) * f, i.unit) : (i.unit || '') }));
}
function ingListHtml(r) {
  return scaledIngredients(r).map(i => `<li><b class="qty">${esc(i.shown)}</b> ${esc(i.name)}${i.note ? ` <span class="muted">(${esc(i.note)})</span>` : ''}</li>`).join('');
}
function viewRecipe(id) {
  const r = recipeById(id);
  if (!r) return emptyState('search', 'That recipe has gone', 'It may have been deleted.', '<a class="btn" href="#/recipes">Back to recipes</a>');
  const inPlan = D.state.plan.meals.some(m => m.id === id);
  const ings = ingListHtml(r);
  const mine = r.myPhotos || [];
  return `<div class="hero">${coverHtml(r)}</div>
    <a class="back" href="#/recipes">${icon('arrow-left')} Recipes</a>
    <div class="titlerow"><h1>${esc(r.title)}</h1>
      <button class="round favbtn" data-act="fav" data-id="${esc(r.id)}" aria-pressed="${!!r.favourite}" aria-label="Favourite">${icon('heart')}</button></div>
    <div class="chips">${chipsHtml(r.tags)}</div>
    <div class="facts">${mins(r) ? `<span>${icon('clock')}${esc(mins(r))}</span>` : ''}
      ${r.lastCooked ? `<span>${icon('check')}Last cooked ${esc(niceDate(r.lastCooked))}</span>` : ''}
      ${r.source ? `<span>${icon('book-open')}${r.sourceUrl ? `<a href="${esc(r.sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(r.source)}</a>` : esc(r.source)}</span>` : ''}</div>
    ${(r.method || []).length ? `<a class="btn wide" href="#/cook/${esc(r.id)}">${icon('chef-hat')} Cook this, step by step</a>` : ''}
    <div class="card row space" style="margin-top:1rem"><b class="row">${icon('users')} Servings</b>
      <div class="stepper"><button class="round alt" data-act="scale" data-id="${esc(r.id)}" data-d="-1" aria-label="Fewer">${icon('minus')}</button>
      <b>${esc(scaleFor(r))}</b><button class="round alt" data-act="scale" data-id="${esc(r.id)}" data-d="1" aria-label="More">${icon('plus')}</button></div></div>
    <h2>Ingredients</h2><div class="card"><ul class="plain">${ings || '<li class="muted">None yet. Tap Edit to add them.</li>'}</ul></div>
    <h2>Method</h2><div class="card"><ol class="method">${(r.method || []).map(s => `<li>${esc(s)}</li>`).join('') || '<li class="muted">None yet.</li>'}</ol></div>
    ${r.notes ? `<h2>Notes</h2><div class="card">${esc(r.notes).replace(/\n/g, '<br>')}</div>` : ''}
    <h2>Your photos</h2>
    ${mine.length ? `<div class="myphotos">${mine.map(p => `<figure><img class="${p.file === r.cover ? 'iscover' : ''}" src="${esc(photoUrl(p.file))}" alt="Cooked ${esc(niceDate(p.date))}" data-act="photo" data-p="${esc(p.file)}">
      <figcaption><span class="when">${esc(niceDate(p.date))}</span>${p.file === r.cover ? '<b>Cover</b>' : `<button class="linkbtn" data-act="cover" data-id="${esc(r.id)}" data-p="${esc(p.file)}">Use as cover</button>`}
      <button class="linkbtn" data-act="delmyphoto" data-id="${esc(r.id)}" data-p="${esc(p.file)}" aria-label="Remove photo">${icon('x')}</button></figcaption></figure>`).join('')}</div>`
      : '<p class="muted">Photos of how yours turned out. The first one becomes the card cover.</p>'}
    <label class="btn alt filebtn" style="margin-top:.6rem">${icon('image-plus')} Add a photo of yours<input type="file" accept="image/*" multiple data-in="myphotos" data-id="${esc(r.id)}"></label>
    <div class="actions">
      <button data-act="cooked" data-id="${esc(r.id)}">${icon('check')} Cooked it</button>
      <button class="alt" data-act="addplan" data-id="${esc(r.id)}" ${inPlan ? 'disabled' : ''}>${icon('calendar-days')} ${inPlan ? 'In your plan' : 'Add to plan'}</button>
      ${r.photo ? `<button class="ghost" data-act="photo" data-p="${esc(r.photo)}">${icon('book-open')} View original</button>` : ''}
      <button class="ghost" data-act="froze" data-id="${esc(r.id)}">${icon('snowflake')} Froze some</button>
      <a class="btn ghost" href="#/edit/${esc(r.id)}">${icon('pencil')} Edit</a>
      <button class="danger" data-act="delrecipe" data-id="${esc(r.id)}">${icon('trash-2')} Delete</button>
    </div>`;
}

// ---------- cook mode: one step at a time ----------
function viewCook(id) {
  const r = recipeById(id);
  if (!r) return emptyState('search', 'That recipe has gone', '', '<a class="btn" href="#/recipes">Back to recipes</a>');
  if (!ui.cook || ui.cook.id !== id) ui.cook = { id, step: 0 };
  const steps = r.method || [], n = steps.length, i = Math.min(ui.cook.step, Math.max(0, n - 1));
  const text = steps[i] || 'No method yet.';
  const chips = L.findTimers(text).map(t => `<button class="timer" data-act="timer" data-rid="${esc(id)}" data-secs="${t.secs}" data-label="Step ${i + 1}, ${esc(t.text)}">${icon('timer')} ${esc(t.text)}</button>`).join('');
  const last = i >= n - 1;
  return `<div class="cook">
    <div class="cook-top"><a class="btn round ghost" href="#/recipe/${esc(id)}" aria-label="Leave cook mode">${icon('x')}</a><h2>${esc(r.title)}</h2>
      <span class="muted num">${i + 1} of ${n || 1}</span></div>
    <div class="progress" aria-hidden="true"><i style="width:${n ? ((i + 1) / n) * 100 : 100}%"></i></div>
    <div class="cook-step" aria-live="polite"><span class="stepno">Step ${i + 1}</span>${esc(text)}</div>
    ${chips ? `<div class="timers">${chips}</div>` : ''}
    <div class="timers" id="running">${runningTimersHtml()}</div>
    <details class="cook-ings" ${ui.cookIngs === false ? '' : 'open'}><summary>${icon('shopping-basket')} Ingredients</summary>
      <div class="row space"><span class="muted">For</span><div class="stepper"><button class="round alt" data-act="scale" data-id="${esc(id)}" data-d="-1" aria-label="Fewer servings">${icon('minus')}</button>
        <b>${esc(scaleFor(r))}</b><button class="round alt" data-act="scale" data-id="${esc(id)}" data-d="1" aria-label="More servings">${icon('plus')}</button></div></div>
      <ul class="plain">${ingListHtml(r)}</ul></details>
    <div class="grow"></div>
    <p class="muted" id="wakenote" ${wake.ok ? 'hidden' : ''}>The screen may dim while you cook. Tap it now and then.</p>
    <div class="cook-nav"><button class="ghost" data-act="step" data-d="-1" ${i === 0 ? 'disabled' : ''}>${icon('chevron-left')} Back</button>
      ${last ? `<button data-act="cookdone" data-id="${esc(id)}">${icon('check')} Done. Cooked it</button>` : `<button data-act="step" data-d="1">Next ${icon('chevron-right')}</button>`}</div>
  </div>`;
}
const fmtSecs = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
// A timer from another recipe's cook mode carries that recipe's name.
function timerName(t) { const r = recipeById(t.rid); return t.label + (r && (!ui.cook || ui.cook.id !== t.rid) ? ' (' + r.title + ')' : ''); }
function runningTimersHtml() {
  return ui.timers.map(t => { const left = (t.end - Date.now()) / 1000;
    return `<button class="timer ${left <= 0 ? 'done' : 'running'}" data-act="stoptimer" data-id="${t.id}" aria-label="Stop timer">${icon('timer')} ${esc(timerName(t))}: ${left <= 0 ? 'done' : fmtSecs(left)} ${icon('x')}</button>`; }).join('');
}
function beep() {
  try { const a = new (window.AudioContext || window.webkitAudioContext)(); const o = a.createOscillator(), g = a.createGain();
    o.frequency.value = 880; o.connect(g); g.connect(a.destination); g.gain.setValueAtTime(.2, a.currentTime); o.start(); o.stop(a.currentTime + .6); } catch { /* no sound */ }
}
setInterval(() => {
  if (!ui.timers.length) return;
  for (const t of ui.timers) if (!t.rang && t.end <= Date.now()) { t.rang = true; buzz([10, 40, 10]); beep(); toast(timerName(t) + ' is up.'); }
  const el = document.getElementById('running'); if (el) el.innerHTML = runningTimersHtml();
}, 1000);

// Keep the screen awake in cook mode. Only works on localhost or https; elsewhere it fails quietly and a note shows.
const wake = { lock: null, ok: true };
async function wakeOn() {
  if (wake.lock && !wake.lock.released) return;
  try { wake.lock = await navigator.wakeLock.request('screen'); wake.ok = true; }
  catch { wake.ok = false; }
  const n = document.getElementById('wakenote'); if (n) n.hidden = wake.ok;
}
function wakeOff() { if (wake.lock) { wake.lock.release().catch(() => {}); wake.lock = null; } }
document.addEventListener('toggle', e => { if (e.target.classList && e.target.classList.contains('cook-ings')) ui.cookIngs = e.target.open; }, true);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && document.body.classList.contains('cooking')) wakeOn(); });

// ---------- editing ----------
function ingRow(i = {}) {
  return `<div class="ing"><input data-f="name" placeholder="Ingredient" aria-label="Ingredient" value="${esc(i.name || '')}">
    <input data-f="qty" inputmode="decimal" placeholder="Qty" aria-label="Quantity" value="${esc(i.qty ?? '')}">
    <input data-f="unit" list="units" placeholder="Unit" aria-label="Unit" value="${esc(i.unit || '')}">
    <input type="hidden" data-f="note" value="${esc(i.note || '')}">
    <button type="button" class="round ghost" data-act="delrow" aria-label="Remove">${icon('x')}</button></div>`;
}
function viewEdit(id, kind) {
  const isNew = kind !== 'drafts' && !recipeById(id) && ui.newRecipe && ui.newRecipe.id === id;
  const r = kind === 'drafts' ? D.drafts.find(x => x.id === id) : isNew ? ui.newRecipe : recipeById(id);
  if (!r) return emptyState('search', 'Not found', '', '<a class="btn" href="#/recipes">Back to recipes</a>');
  const known = allTags().filter(t => !(r.tags || []).includes(t)).map(t => `<button type="button" class="chip" data-act="addtag" data-tag="${esc(t)}">+ ${esc(t)}</button>`).join('');
  const draft = kind === 'drafts';
  return `<a class="back" href="#/${draft || isNew ? 'recipes' : 'recipe/' + esc(id)}">${icon('arrow-left')} Back</a>
    <h1>${draft ? 'Check this recipe' : isNew ? 'Write a recipe' : 'Edit recipe'}</h1>
    ${r.photo ? `<img class="photo-thumb" src="${esc(photoUrl(r.photo))}" data-act="photo" data-p="${esc(r.photo)}" alt="Original"><p class="muted">Tap the photo to see it bigger, then compare.</p>` : ''}
    ${r.sourceUrl ? `<p class="muted">From <a href="${esc(r.sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(r.sourceUrl)}</a></p>` : ''}
    <form id="editform" data-id="${esc(id)}" data-kind="${kind}">
    <label for="f-title">Title</label><input id="f-title" name="title" value="${esc(r.title)}" placeholder="What is it called?">
    <div class="row"><div class="grow"><label for="f-serv">Serves</label><input id="f-serv" name="servings" inputmode="numeric" value="${esc(r.servings ?? '')}"></div>
      <div class="grow"><label for="f-prep">Prep (min)</label><input id="f-prep" name="prepMins" inputmode="numeric" value="${esc(r.prepMins ?? '')}"></div>
      <div class="grow"><label for="f-cook">Cook (min)</label><input id="f-cook" name="cookMins" inputmode="numeric" value="${esc(r.cookMins ?? '')}"></div></div>
    <label>Ingredients</label><div id="ings">${(r.ingredients || []).map(ingRow).join('')}</div>
    <button type="button" class="ghost small" data-act="addrow">${icon('plus')} Ingredient</button>
    <label for="f-method">Method (one step per line)</label><textarea id="f-method" name="method" style="min-height:10rem">${esc((r.method || []).join('\n'))}</textarea>
    <label for="f-notes">Notes</label><textarea id="f-notes" name="notes">${esc(r.notes || '')}</textarea>
    <label for="f-tags">Your tags (separate with commas)</label><input id="f-tags" name="tags" value="${esc((r.tags || []).join(', '))}" placeholder="quick, mum's fave, slow cooker">
    <div class="chips">${known}</div>
    <label for="f-source">Where it's from</label><input id="f-source" name="source" value="${esc(r.source || '')}" placeholder="Book name and page">
    <div class="actions"><button type="submit">${icon('check')} ${draft ? 'Approve and keep' : 'Save'}</button>
      ${draft ? `<button type="button" class="danger" data-act="deldraft" data-id="${esc(id)}">${icon('trash-2')} Throw away</button>` : ''}</div></form>
    <datalist id="units">${['g', 'kg', 'ml', 'l', 'tsp', 'tbsp', 'pinch', 'tin', 'clove', 'slice', 'bunch', 'handful', 'pack', 'jar'].map(u => `<option value="${u}">`).join('')}</datalist>`;
}
function readForm(form) {
  const fd = new FormData(form);
  const num = v => { const n = parseFloat(String(v).replace(',', '.')); return isNaN(n) ? null : n; };
  const ingredients = [...form.querySelectorAll('.ing')].map(row => {
    const g = f => row.querySelector(`[data-f=${f}]`).value.trim();
    const i = { qty: L.parseQty(g('qty')), unit: g('unit'), name: g('name') };
    if (g('note')) i.note = g('note');
    return i;
  }).filter(i => i.name);
  return {
    title: String(fd.get('title')).trim() || 'Untitled', servings: num(fd.get('servings')), prepMins: num(fd.get('prepMins')), cookMins: num(fd.get('cookMins')),
    ingredients, method: String(fd.get('method')).split('\n').map(s => s.trim()).filter(Boolean), notes: String(fd.get('notes')).trim(),
    tags: [...new Set(String(fd.get('tags')).split(',').map(s => s.trim()).filter(Boolean))], source: String(fd.get('source')).trim(),
  };
}

// ---------- the + sheet: add a recipe ----------
function addSheet(msg) {
  if (Store.demo) {   // the demo has no server to fetch links or keep photos for Claude
    return showModal(`<h2 style="margin:.2rem 0 .8rem">Add a recipe</h2>
    <div class="msg">Links, book photos and pasted text are only available in the home version. Here you can write one in.</div>
    <button class="sheet-opt" data-act="newrecipe">${icon('pen-line')}<span>Write a recipe<small>Start with a blank card.</small></span></button>`, 'sheet');
  }
  showModal(`<h2 style="margin:.2rem 0 .8rem">Add a recipe</h2>
    <form id="linkform" class="stack">
      <label for="link" style="margin:0">${icon('link')} Paste a link</label>
      <div class="row"><input id="link" name="url" type="url" inputmode="url" placeholder="https://" autocomplete="off" required>
        <button type="submit">Fetch</button></div>
      <p class="muted" style="margin:.2rem 0 0">A recipe website, YouTube or TikTok.</p>
    </form>
    <div id="sheetmsg">${msg || ''}</div>
    <label class="sheet-opt">${icon('camera')}<span>Take or upload a photo<small>Pages from a book. A Claude session on your PC reads them.</small></span>
      <input type="file" accept="image/*" multiple data-in="pagephotos"></label>
    <button class="sheet-opt" data-act="newrecipe">${icon('pen-line')}<span>Write a recipe<small>Start with a blank card.</small></span></button>
    <button class="sheet-opt" data-act="pastetext">${icon('file-text')}<span>Paste the recipe text yourself<small>From a video description, a message, anywhere.</small></span></button>`, 'sheet');
}
function pasteSheet(url) {
  showModal(`<h2 style="margin:.2rem 0 .4rem">Paste the recipe</h2>
    <p class="muted">Paste whatever you have: ingredients, method, a video description. Claude tidies it into a recipe for you to check.</p>
    <form id="textform"><textarea name="text" required style="min-height:12rem" aria-label="Recipe text"></textarea>
      <label for="t-url">Link, if there is one</label><input id="t-url" name="url" type="url" value="${esc(url || '')}" placeholder="https://">
      <div class="actions"><button type="submit">Save it for Claude</button><button type="button" class="ghost" data-act="close">Cancel</button></div></form>`, 'sheet');
}
function sheetMsg(html, bad) { const el = document.getElementById('sheetmsg'); if (el) el.innerHTML = `<div class="msg ${bad ? 'bad' : ''}">${html}</div>`; }

// ---------- freezer ----------
function viewFreezer() {
  const fz = D.state.freezer;
  return `<h1>Freezer</h1>
    <p class="muted">Keep it rough. It helps the wheel and the “what do you have?” step.</p>
    <form id="fzform" class="card"><label for="fz-name" style="margin-top:0">What is it?</label>
      <div class="row"><input id="fz-name" name="name" placeholder="chicken mince" required>
      <input name="portions" inputmode="numeric" aria-label="Portions" placeholder="Portions" style="width:5.5rem" value="1"></div>
      <div class="row" style="margin-top:.5rem"><input type="date" name="frozen" aria-label="Date frozen" value="${today()}"><button type="submit">${icon('plus')} Add</button></div></form>
    ${fz.length ? fz.map(f => `<div class="card row space"><div class="grow"><b>${esc(f.name)}</b><div class="muted">Frozen ${esc(f.frozen ? niceDate(f.frozen) : '?')}</div></div>
      <div class="stepper"><button class="round alt" data-act="fz" data-id="${esc(f.id)}" data-d="-1" aria-label="One fewer">${icon('minus')}</button><b>${esc(f.portions)}</b>
      <button class="round alt" data-act="fz" data-id="${esc(f.id)}" data-d="1" aria-label="One more">${icon('plus')}</button>
      <button class="round ghost" data-act="fzdel" data-id="${esc(f.id)}" aria-label="Remove">${icon('trash-2')}</button></div></div>`).join('')
      : emptyState('snowflake', 'Nothing frozen', 'Lucky you, or time to batch cook? Add what goes in and the wheel can suggest meals that use it.')}
    <h2>Always in the cupboard</h2><p class="muted">These never go on the shopping list unless you untick them.</p>
    <div class="chips">${D.state.staples.map((s, i) => `<span class="chip tag t4">${esc(s)} <button data-act="stapledel" data-i="${i}" aria-label="Remove ${esc(s)}">${icon('x')}</button></span>`).join('')}</div>
    <form id="stapleform" class="row"><input name="s" placeholder="Add a staple" aria-label="Add a staple"><button type="submit" class="alt">Add</button></form>`;
}

// ---------- plan and the wheel ----------
function viewPlan() {
  const meals = D.state.plan.meals;
  return `<h1>Plan</h1>
    <div class="choose"><a class="btn alt" href="#/wheel">${icon('dices')} Spin the wheel</a><a class="btn alt" href="#/recipes">${icon('book-open')} Pick from recipes</a></div>
    <h2>Your meals</h2>
    ${meals.length ? meals.map(m => { const r = recipeById(m.id); if (!r) return '';
      return `<div class="card"><div class="row space"><a href="#/recipe/${esc(r.id)}"><b>${esc(r.title)}</b></a>
        <button class="round ghost" data-act="unplan" data-id="${esc(r.id)}" aria-label="Remove from plan">${icon('x')}</button></div>
      <div class="row space"><span class="muted row">${icon('users')} Servings</span><div class="stepper"><button class="round alt" data-act="mealserv" data-id="${esc(r.id)}" data-d="-1" aria-label="Fewer">${icon('minus')}</button>
        <b>${esc(m.servings)}</b><button class="round alt" data-act="mealserv" data-id="${esc(r.id)}" data-d="1" aria-label="More">${icon('plus')}</button></div></div></div>`; }).join('')
      : emptyState('calendar-days', 'No meals yet', 'Spin the wheel, or pick a few from your recipes.')}
    ${meals.length ? `<a class="btn wide" style="margin-top:.6rem" href="#/have">Next: what do you have? ${icon('chevron-right')}</a>` : ''}`;
}
const WHEEL_COLOURS = ['#FFE45C', '#BFE3A5', '#FFC4BA', '#FFF3A0', '#B5D8F7', '#E3F5D6'];
// `ends` is where the wheel will stop, so labels can be laid out the right way up for that position.
function wheelSvg(items, ends = ui.rot) {
  const n = items.length, seg = 360 / n, R = 140, C = 150;
  const pt = a => [C + R * Math.sin(a * Math.PI / 180), C - R * Math.cos(a * Math.PI / 180)];
  const max = n > 6 ? 20 : 17;   // about what fits between the rim and the hub; the winner is also shown in full below the wheel
  const shapes = [], labels = [];
  items.forEach((r, i) => {
    const a1 = i * seg, a2 = (i + 1) * seg, mid = (a1 + a2) / 2, col = WHEEL_COLOURS[i % WHEEL_COLOURS.length];
    const label = r.title.length > max ? r.title.slice(0, max - 1).trim() + '…' : r.title;
    shapes.push(n === 1 ? `<circle cx="${C}" cy="${C}" r="${R}" fill="${col}"/>` :
      `<path d="M${C},${C} L${pt(a1).join(',')} A${R},${R} 0 ${seg > 180 ? 1 : 0} 1 ${pt(a2).join(',')} Z" fill="${col}" stroke="#fff" stroke-width="2"/>`);
    const left = ((mid + ends) % 360 + 360) % 360 > 180;   // labels that end up on the left read from the rim inwards, so none are upside down
    labels.push(`<text transform="rotate(${left ? mid + 90 : mid - 90} ${C} ${C})" x="${left ? C - R + 8 : C + R - 8}" y="${C + 4}" text-anchor="${left ? 'start' : 'end'}" font-size="${n > 6 ? 10.5 : 12}" font-weight="700" fill="#26331F" font-family="Nunito, sans-serif">${esc(label)}</text>`);
  });
  return `<svg viewBox="0 0 300 300" role="img" aria-label="Meal wheel"><circle cx="150" cy="150" r="146" fill="#fff" stroke="#FFD93B" stroke-width="5"/>
    <g id="wheelrot" style="transform:rotate(${ui.rot}deg)">${shapes.join('')}<circle cx="150" cy="150" r="14" fill="#fff" stroke="#FFD93B" stroke-width="4"/>${labels.join('')}</g></svg>`;
}
function wheelOpts() { return { mode: ui.wheelMode, tags: ui.wheelTags, freezer: D.state.freezer, exclude: D.state.plan.meals.map(m => m.id) }; }
function wheelSetup(withWinner) {
  const o = wheelOpts();
  const { pool, weights } = L.wheelPool(D.recipes, o);
  if (!pool.length) { ui.wheel = { items: [], winner: null, note: o.mode === 'freezer' ? 'Nothing in the freezer matches a recipe yet. Add freezer items, or try Surprise me.' : 'No recipes fit those tags. Untick one or two.' }; return; }
  const win = withWinner ? L.weightedPick(weights) : null;
  const idx = pool.map((_, i) => i).filter(i => i !== win).sort(() => Math.random() - 0.5).slice(0, win == null ? 10 : 9);
  const items = idx.map(i => pool[i]);
  let at = null;
  if (win != null) { at = Math.floor(Math.random() * (items.length + 1)); items.splice(at, 0, pool[win]); }
  ui.wheel = { items, winner: at, note: '' };
}
function viewWheel() {
  if (!ui.wheel) wheelSetup(false);
  const w = ui.wheel, tags = allTags();
  return `<a class="back" href="#/plan">${icon('arrow-left')} Plan</a><h1>Spin the wheel</h1>
    <div class="seg" role="group" aria-label="Wheel mode" style="display:flex">
      <button class="grow ${ui.wheelMode === 'freezer' ? 'on' : ''}" data-act="mode" data-m="freezer" aria-pressed="${ui.wheelMode === 'freezer'}">${icon('snowflake')} Use the freezer</button>
      <button class="grow ${ui.wheelMode === 'surprise' ? 'on' : ''}" data-act="mode" data-m="surprise" aria-pressed="${ui.wheelMode === 'surprise'}">${icon('dices')} Surprise me</button></div>
    ${tags.length ? `<p class="muted" style="margin-bottom:0">Only recipes tagged (any of):</p><div class="chips">${tags.map(t => `<button class="chip ${ui.wheelTags.includes(t) ? 'on' : ''}" data-act="wheeltag" data-tag="${esc(t)}">${esc(t)}</button>`).join('')}</div>` : ''}
    ${w.items.length ? `<div class="wheelwrap"><div class="pointer"></div><div id="wheelsvg">${wheelSvg(w.items)}</div></div>
      <p class="row" style="justify-content:center"><button id="spinbtn" data-act="spin">${icon('refresh-cw')} Spin</button></p><div id="wheelresult"></div>`
      : `<div class="empty">${esc(w.note)}</div>`}
    <p class="muted" style="text-align:center">${D.state.plan.meals.length} in your plan so far · <a href="#/plan">Open plan</a></p>`;
}
function spin() {
  wheelSetup(true);
  const w = ui.wheel; if (w.winner == null) return;
  const seg = 360 / w.items.length, centre = (w.winner + .5) * seg;
  const base = Math.ceil(ui.rot / 360) * 360 + 5 * 360;
  const target = base + (360 - centre) + (Math.random() - .5) * seg * .6;
  document.getElementById('wheelsvg').innerHTML = wheelSvg(w.items, target);
  document.getElementById('wheelresult').innerHTML = '';
  document.getElementById('spinbtn').disabled = true;
  const g = document.getElementById('wheelrot');
  void g.getBoundingClientRect();
  g.style.transform = `rotate(${target}deg)`;
  ui.rot = target;
  setTimeout(() => {
    const r = w.items[w.winner], el = document.getElementById('wheelresult'); if (!el) return;
    document.getElementById('spinbtn').disabled = false;
    el.innerHTML = `<div class="card" style="text-align:center"><h3 class="display" style="font-size:1.3rem">${esc(r.title)}</h3>
      <div class="row wrap" style="justify-content:center"><button data-act="addplan" data-id="${esc(r.id)}">${icon('plus')} Add to plan</button>
      <a class="btn ghost" href="#/recipe/${esc(r.id)}">Look at it</a></div><p class="muted">Not keen? Spin again.</p></div>`;
  }, reducedMotion() ? 200 : 4700);
}

// ---------- what do you have, and the list ----------
function planItems() {
  const meals = D.state.plan.meals.map(m => ({ recipe: recipeById(m.id), servings: m.servings })).filter(m => m.recipe);
  return L.aggregate(meals);
}
function viewHave() {
  const items = planItems(), have = L.haveNames(D.state.freezer, D.state.staples), ov = D.state.plan.have || {};
  if (!items.length) return emptyState('calendar-days', 'Choose some meals first', 'Then Zest lists what they need.', '<a class="btn" href="#/plan">Go to the plan</a>');
  return `<a class="back" href="#/plan">${icon('arrow-left')} Plan</a><h1>What do you have?</h1>
    <p class="muted">Tick what's already in the house. Ticked things stay off the list. Freezer and cupboard items start ticked; change anything that's wrong.</p>
    <div class="card">${items.map(it => { const auto = L.isHave(it, have), on = ov[it.key] != null ? ov[it.key] : auto;
      return `<label class="item"><input type="checkbox" data-in="have" data-key="${esc(it.key)}" ${on ? 'checked' : ''}>
      <span class="txt"><b class="qty">${esc(L.formatQty(it.qty, it.unit))}</b> ${esc(it.name)}<small>${esc(it.sources.join(', '))}${auto ? ' · in freezer or cupboard list' : ''}</small></span>
      <span class="state ${on ? 'got' : 'need'}">${on ? 'In the house' : 'To buy'}</span></label>`; }).join('')}</div>
    <button class="wide" style="margin-top:.6rem" data-act="makelist">${icon('shopping-basket')} Make my shopping list</button>`;
}
function viewList() {
  const items = D.state.list.items;
  const addForm = `<form id="additem" class="row" style="margin-top:1rem;align-items:flex-start"><textarea name="t" rows="1" placeholder="Add items (one per line is fine)" aria-label="Add items"></textarea><button class="alt" type="submit">Add</button></form>`;
  const banner = offline ? `<div class="msg offline">Saved copy. Your ticks will be sent when you're back online.</div>` : '';
  if (!items.length) return `<h1>Shopping list</h1>${banner}${emptyState('shopping-basket', 'Nothing on the list', 'Choose meals in the plan and Zest builds the list for you, grouped by aisle. Or add things by hand.',
    '<a class="btn" href="#/plan">Go to the plan</a>')}${addForm}`;
  const left = items.filter(i => !i.ticked).length;
  return `<div class="row space"><h1>Shopping list</h1><span class="muted num">${left ? left + ' left' : 'All done'}</span></div>${banner}
    ${L.SECTIONS.map(sec => { const its = items.filter(i => i.section === sec); if (!its.length) return '';
      const row = i => `<div class="item ${i.ticked ? 'done' : ''}">
        <input type="checkbox" data-in="tick" data-key="${esc(i.key)}" ${i.ticked ? 'checked' : ''} aria-label="${esc(i.name)}" id="tk-${esc(i.key)}">
        <label class="txt" for="tk-${esc(i.key)}" style="margin:0;color:inherit;font-size:inherit;font-weight:400"><b class="qty">${esc(L.formatQty(i.qty, i.unit))}</b> ${esc(i.name)}</label>
        <button class="movebtn" data-act="move" data-key="${esc(i.key)}" aria-label="Move ${esc(i.name)} to another aisle" title="Move to another aisle">${icon('arrow-right-left')}</button></div>`;
      const todo = its.filter(i => !i.ticked), got = its.filter(i => i.ticked);   // ticked items sink into a "Got it" group
      return `<div class="section-h">${esc(sec)}<span class="num">${todo.length || ''}</span></div>` + todo.map(row).join('')
        + (got.length ? `<div class="gotit">Got it</div>` + got.map(row).join('') : ''); }).join('')}
    ${addForm}
    <div class="actions"><button data-act="copylist">${icon('copy')} Copy as text</button><button class="ghost" data-act="clearticked">Clear ticked</button><button class="ghost" data-act="clearlist">Start again</button></div>`;
}

// ---------- routing ----------
function route() {
  const h = location.hash.replace(/^#\/?/, '') || 'recipes';
  const [a, b] = h.split('/').map(decodeURIComponent);
  const tab = ['have', 'wheel'].includes(a) ? 'plan' : ['recipe', 'edit', 'draft', 'cook'].includes(a) ? 'recipes' : a;
  document.querySelectorAll('#tabs a').forEach(t => { const on = t.dataset.tab === tab; t.classList.toggle('on', on); if (on) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current'); });
  const cooking = a === 'cook';
  document.body.classList.toggle('cooking', cooking);
  if (cooking) wakeOn(); else { wakeOff(); ui.cook = null; }
  const views = { recipes: viewRecipes, recipe: () => viewRecipe(b), cook: () => viewCook(b), edit: () => viewEdit(b, 'recipes'), draft: () => viewEdit(b, 'drafts'),
    freezer: viewFreezer, wheel: viewWheel, plan: viewPlan, have: viewHave, list: viewList };
  $app.innerHTML = (views[a] || viewRecipes)();
  window.scrollTo(0, ui.scroll[h] || 0);   // come back to where you were on that screen
}
const rerender = () => { const y = window.scrollY; route(); window.scrollTo(0, y); };
function hydrateIcons(root) { root.querySelectorAll('[data-icon]').forEach(el => { el.outerHTML = icon(el.dataset.icon); }); }
window.addEventListener('scroll', () => { ui.scroll[location.hash.replace(/^#\/?/, '') || 'recipes'] = window.scrollY; }, { passive: true });
window.addEventListener('hashchange', async () => {
  const h = location.hash, id = h.split('/')[2];
  if (ui.scale && ui.scale.id !== id) ui.scale = null;   // keep the scale when going from a recipe into cook mode
  if (modalPushed) { modalPushed = false; hideModal(); }
  if (!$toast.hidden && toastHash !== h) finishToast();   // a message from the last screen does not follow you
  if (!h.startsWith('#/cook')) await load();   // fresh data on each screen, except while cooking
  route();
});

// ---------- actions ----------
function sectionOf(item) { return L.sectionFor(item, D.state.sections); }
function copyText(text) {
  const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = 0;
  document.body.appendChild(ta); ta.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch { /* fall through */ }
  ta.remove();
  if (!ok && navigator.clipboard) return navigator.clipboard.writeText(text).then(() => true, () => false);
  return Promise.resolve(ok);
}
function addToPlan(id) {
  const r = recipeById(id); if (!r || D.state.plan.meals.some(m => m.id === id)) return;
  D.state.plan.meals.push({ id, servings: r.servings || 2 });
  D.state.plan.have = {};
  return saveState();
}
// Make a photo smaller in the browser before it is sent or stored (long edge, JPEG quality).
function downscale(file, edge, quality) {
  return new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(1, edge / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(b => b ? resolve(b) : reject(new Error('Could not read that photo')), 'image/jpeg', quality);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That photo would not open. iPhone HEIC photos need to be JPEG.')); };
    img.src = url;
  });
}
function flipCard(card) {
  const on = !card.classList.contains('flipped');
  card.classList.toggle('flipped', on);
  card.querySelector('.face.front').inert = on;
  card.querySelector('.face.back').inert = !on;
  card.querySelector('.flip').setAttribute('aria-pressed', on);
  card.querySelector('.flip span').textContent = on ? 'Front' : 'Ingredients';
  buzz(10);
}

document.addEventListener('click', async e => {
  const t = e.target.closest('[data-act]'); if (!t) return;
  const act = t.dataset.act, id = t.dataset.id;
  const st = D.state;
  try {
    switch (act) {
      case 'close': closeModal(); break;
      case 'undo': { const p = toastPending; toastPending = null; clearTimeout(toastTimer); $toast.hidden = true; if (p && p.undo) await p.undo(); break; }
      case 'photo': e.preventDefault(); photoModal(t.dataset.p); break;
      case 'addsheet': addSheet(); break;
      case 'pastetext': pasteSheet(document.getElementById('link') && document.getElementById('link').value); break;
      case 'view': prefs.view = t.dataset.v; savePrefs(); rerender(); break;
      case 'filtertag': { const tg = t.dataset.tag; ui.tags = ui.tags.includes(tg) ? ui.tags.filter(x => x !== tg) : [...ui.tags, tg]; rerender(); break; }
      case 'clearfilter': ui.tags = []; ui.search = ''; rerender(); break;
      case 'shuffle': ui.order = D.recipes.map(r => r.id).sort(() => Math.random() - 0.5); ui.shuffled = true;
        regrid(); document.querySelector('[data-in=sort]').outerHTML = viewRecipes().match(/<select[\s\S]*?<\/select>/)[0]; buzz(10); break;
      case 'flip': flipCard(t.closest('.rcard')); break;
      case 'fav': { const r = recipeById(id); r.favourite = !r.favourite; t.setAttribute('aria-pressed', r.favourite); buzz(10); await saveRecipe(r); break; }
      case 'scale': { const r = recipeById(id); ui.scale = { id, n: Math.max(1, scaleFor(r) + Number(t.dataset.d)) }; rerender(); break; }
      case 'cooked': { const r = recipeById(id); r.lastCooked = today(); await saveRecipe(r); toast('Noted. Cooked today.'); rerender(); break; }
      case 'cookdone': { const r = recipeById(id); r.lastCooked = today(); await saveRecipe(r); location.hash = '#/recipe/' + id; toast('Enjoy it.'); break; }
      case 'step': ui.cook.step = Math.max(0, ui.cook.step + Number(t.dataset.d)); rerender(); window.scrollTo(0, 0); break;
      case 'timer': { const secs = Number(t.dataset.secs); ui.timers.push({ id: uid(), rid: t.dataset.rid, label: t.dataset.label, end: Date.now() + secs * 1000 });
        document.getElementById('running').innerHTML = runningTimersHtml(); buzz(10); break; }
      case 'stoptimer': ui.timers = ui.timers.filter(x => x.id !== id); document.getElementById('running').innerHTML = runningTimersHtml(); break;
      case 'addplan': await addToPlan(id); if (location.hash.startsWith('#/wheel')) { t.textContent = 'Added'; t.disabled = true; } else { toast('Added to your plan.'); rerender(); } break;
      case 'froze': { const r = recipeById(id);
        showModal(`<h3 style="margin-top:0">Froze some ${esc(r.title)}?</h3>
          <form id="frozeform" data-id="${esc(r.id)}"><label for="fr-n">How many portions?</label>
          <input id="fr-n" name="portions" type="number" inputmode="numeric" min="1" value="${esc(Math.max(1, Math.round((r.servings || 4) / 2)))}">
          <div class="actions"><button type="submit">${icon('snowflake')} Add to the freezer</button><button type="button" class="ghost" data-act="close">Cancel</button></div></form>`, 'sheet');
        break; }
      case 'copyask': { const ok = await copyText('Read the new recipe imports and photos in Recipe App'); toast(ok ? 'Copied. Paste it into Claude on your PC.' : 'Could not copy on this phone.', { bad: !ok }); break; }
      case 'backup': { const data = await Store.exportData();
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
        a.download = 'zest-backup-' + today() + '.json'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        toast('Backup saved to your downloads.'); break; }
      case 'restoreyes': { const out = await Store.restore(ui.restoring); ui.restoring = null; closeModal(); await load(); rerender();
        toast(`Restored ${out.recipes} recipe${out.recipes === 1 ? '' : 's'}, ${out.drafts} draft${out.drafts === 1 ? '' : 's'} and ${out.freezer} freezer item${out.freezer === 1 ? '' : 's'}.`); break; }
      case 'tokeep': document.getElementById('keep').scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'center' }); break;
      case 'bigtext': prefs.big = !prefs.big; savePrefs(); document.documentElement.classList.toggle('big', prefs.big); rerender(); break;
      case 'cover': { const r = recipeById(id); r.cover = t.dataset.p; await saveRecipe(r); rerender(); break; }
      case 'delmyphoto': { const r = recipeById(id), before = { myPhotos: [...(r.myPhotos || [])], cover: r.cover };
        undoable('Photo removed.', () => { r.myPhotos = r.myPhotos.filter(p => p.file !== t.dataset.p); if (r.cover === t.dataset.p) r.cover = (r.myPhotos[0] || {}).file || null; saveRecipe(r); },
          () => { Object.assign(r, before); return saveRecipe(r); });
        break; }
      case 'delrecipe': { const r = recipeById(id), meals = [...st.plan.meals];
        st.plan.meals = st.plan.meals.filter(m => m.id !== id); await saveState();
        location.hash = '#/recipes';
        deleteLater('recipes', id, `Deleted “${r.title}”.`, () => { st.plan.meals = meals; return saveState(); });
        break; }
      case 'deldraft': location.hash = '#/recipes'; deleteLater('drafts', id, 'Draft thrown away.'); break;
      case 'deljob': deleteLater('imports', id, 'Removed.'); break;
      case 'addrow': document.getElementById('ings').insertAdjacentHTML('beforeend', ingRow()); break;
      case 'delrow': t.closest('.ing').remove(); break;
      case 'addtag': { const inp = document.querySelector('[name=tags]'); inp.value = inp.value.trim().replace(/,$/, '') + (inp.value.trim() ? ', ' : '') + t.dataset.tag; t.remove(); break; }
      case 'newrecipe': { ui.newRecipe = { id: uid(), title: '', servings: 2, ingredients: [], method: [], tags: [], addedAt: new Date().toISOString() };
        go('#/edit/' + ui.newRecipe.id); break; }
      case 'mode': ui.wheelMode = t.dataset.m; ui.wheel = null; rerender(); break;
      case 'wheeltag': { const tg = t.dataset.tag; ui.wheelTags = ui.wheelTags.includes(tg) ? ui.wheelTags.filter(x => x !== tg) : [...ui.wheelTags, tg]; ui.wheel = null; rerender(); break; }
      case 'spin': spin(); break;
      case 'unplan': st.plan.meals = st.plan.meals.filter(m => m.id !== id); st.plan.have = {}; await saveState(); rerender(); break;
      case 'mealserv': { const m = st.plan.meals.find(x => x.id === id); m.servings = Math.max(1, m.servings + Number(t.dataset.d)); st.plan.have = {}; await saveState(); rerender(); break; }
      case 'fz': { const f = st.freezer.find(x => x.id === id); f.portions = Math.max(0, (Number(f.portions) || 0) + Number(t.dataset.d)); await saveState(); rerender(); break; }
      case 'fzdel': { const before = [...st.freezer], f = st.freezer.find(x => x.id === id);
        undoable(`Removed ${f.name}.`, () => { st.freezer = st.freezer.filter(x => x.id !== id); saveState(); }, () => { st.freezer = before; return saveState(); });
        break; }
      case 'stapledel': { const before = [...st.staples];
        undoable('Staple removed.', () => { st.staples.splice(Number(t.dataset.i), 1); saveState(); }, () => { st.staples = before; return saveState(); });
        break; }
      case 'makelist': {
        const have = L.haveNames(st.freezer, st.staples), ov = st.plan.have || {};
        const items = planItems().filter(it => !(ov[it.key] != null ? ov[it.key] : L.isHave(it, have)))
          .map(it => ({ key: it.key, nameKey: it.nameKey, name: it.name, qty: it.qty, unit: it.unit, section: sectionOf(it), ticked: false }));
        st.list = { items, updated: 0 }; await saveList(); location.hash = '#/list'; break; }
      case 'move': {
        const it = st.list.items.find(i => i.key === t.dataset.key);
        showModal(`<h3 style="margin-top:0">Move “${esc(it.name)}” to…</h3><div class="chips">${L.SECTIONS.map(s => `<button class="chip ${s === it.section ? 'on' : ''}" data-act="moveto" data-key="${esc(it.key)}" data-s="${esc(s)}">${esc(s)}</button>`).join('')}</div>
          <p><button class="ghost" data-act="close">Cancel</button></p>`, 'sheet'); break; }
      case 'moveto': {
        const it = st.list.items.find(i => i.key === t.dataset.key); it.section = t.dataset.s; await saveList();
        showModal(`<h3 style="margin-top:0">Remember this?</h3><p>Every time you need <b>${esc(it.name)}</b>, put it under <b>${esc(it.section)}</b>?</p>
          <div class="row wrap"><button data-act="remember" data-key="${esc(it.key)}">Yes, remember</button><button class="ghost" data-act="close">Just this once</button></div>`, 'sheet');
        rerender(); break; }
      case 'remember': { const it = st.list.items.find(i => i.key === t.dataset.key); st.sections[it.nameKey] = it.section; await saveState(); closeModal(); toast('Remembered.'); break; }
      case 'copylist': { const ok = await copyText(L.listToText(st.list.items)); toast(ok ? 'Copied. Paste it into your notes.' : 'Could not copy on this phone.', { bad: !ok }); break; }
      case 'clearticked': { const before = [...st.list.items];
        if (!before.some(i => i.ticked)) { toast('Nothing ticked yet.'); break; }
        undoable('Ticked items cleared.', () => { st.list.items = st.list.items.filter(i => !i.ticked); saveList(); }, () => { st.list.items = before; return saveList(); });
        break; }
      case 'clearlist': { const before = [...st.list.items];
        undoable('List cleared.', () => { st.list.items = []; saveList(); }, () => { st.list.items = before; return saveList(); });
        break; }
    }
  } catch (err) { toast('Something went wrong: ' + err.message, { bad: true }); }
});
$modal.addEventListener('click', e => { if (e.target === $modal) closeModal(); });
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey && e.target.closest && e.target.closest('#additem textarea')) { e.preventDefault(); e.target.form.requestSubmit(); return; }
  if (e.key === 'Escape' && !$modal.hidden) closeModal();
  if (ui.cook && !e.target.closest('input, textarea') && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
    const b = document.querySelector(`[data-act=step][data-d="${e.key === 'ArrowRight' ? 1 : -1}"]`); if (b && !b.disabled) b.click();
  }
});

document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.in === 'search') { ui.search = t.value; document.getElementById('rlist').innerHTML = gridHtml(); }
});
document.addEventListener('change', async e => {
  const t = e.target, st = D.state;
  try {
    if (t.dataset.in === 'sort') { if (t.value !== 'shuffle') { prefs.sort = t.value; ui.shuffled = false; savePrefs(); const o = t.querySelector('option[value=shuffle]'); if (o) o.remove(); } regrid(); }
    if (t.dataset.in === 'have') { st.plan.have = st.plan.have || {}; st.plan.have[t.dataset.key] = t.checked;
      const lab = t.closest('.item').querySelector('.state'); lab.className = 'state ' + (t.checked ? 'got' : 'need'); lab.textContent = t.checked ? 'In the house' : 'To buy';
      await saveState(); }
    if (t.dataset.in === 'tick') { const it = st.list.items.find(i => i.key === t.dataset.key); it.ticked = t.checked; if (t.checked) buzz(10); await saveList(); rerender(); }
    if (t.dataset.in === 'myphotos') {
      const r = recipeById(t.dataset.id), files = [...t.files]; if (!files.length) return;
      toast(files.length > 1 ? `Adding ${files.length} photos…` : 'Adding your photo…');
      r.myPhotos = r.myPhotos || [];
      for (const f of files) {
        const blob = await downscale(f, Store.photoSize.edge, Store.photoSize.quality);
        r.myPhotos.push({ file: await Store.uploadMyPhoto(blob), date: today() });
      }
      if (!r.cover) r.cover = r.myPhotos[0].file;
      await saveRecipe(r); toast('Lovely. Saved.'); rerender();
    }
    if (t.dataset.in === 'restore') {
      const file = t.files[0]; if (!file) return;
      t.value = '';
      let backup; try { backup = JSON.parse(await file.text()); } catch { throw new Error('That file is not a Zest backup.'); }
      if (!backup || backup.app !== 'Zest') throw new Error('That file is not a Zest backup.');
      const m = L.mergeBackup(D, backup); ui.restoring = backup;
      const n = m.recipes.length + m.drafts.length + m.counts.freezer + m.counts.staples + m.counts.sections;
      const pl = (k, w) => k + ' ' + w + (k === 1 ? '' : 's');
      showModal(n ? `<h3 style="margin-top:0">Restore from this backup?</h3>
        <p>It adds ${pl(m.recipes.length, 'recipe')}, ${pl(m.drafts.length, 'draft')} and ${pl(m.counts.freezer, 'freezer item')} that are not here now${m.counts.staples || m.counts.sections ? ', plus some cupboard staples and aisle choices' : ''}.</p>
        <p class="muted">Nothing here is changed or deleted. Photos are not in the backup.</p>
        <div class="actions"><button data-act="restoreyes">Restore</button><button class="ghost" data-act="close">Cancel</button></div>`
        : '<h3 style="margin-top:0">Nothing to add</h3><p>Everything in that backup is already here.</p><p><button data-act="close">OK</button></p>', 'sheet');
    }
    if (t.dataset.in === 'pagephotos') {
      const files = [...t.files]; if (!files.length) return;
      sheetMsg('Uploading…');
      for (const f of files) await Store.uploadPagePhoto(f);
      await load();
      sheetMsg(`${files.length} photo${files.length > 1 ? 's' : ''} saved. In a Claude session on your PC, say <b>“Read the new recipe photos in Recipe App”</b>.`);
    }
  } catch (err) {
    if (t.dataset.in === 'pagephotos') sheetMsg(esc(err.message), true); else toast(err.message, { bad: true });
  }
});
document.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, st = D.state;
  try {
    if (f.id === 'editform') {
      const { id, kind } = f.dataset, old = (kind === 'drafts' ? D.drafts : D.recipes).find(r => r.id === id) || (ui.newRecipe && ui.newRecipe.id === id ? ui.newRecipe : {});
      const r = { ...old, ...readForm(f), id };
      if (kind === 'drafts') {
        r.addedAt = r.addedAt || new Date().toISOString();
        await Store.approve(id, r);
        D.drafts = D.drafts.filter(x => x.id !== id);
        D.recipes.push(r); location.hash = '#/recipe/' + id; toast('Kept. It is in your recipes now.');
      } else { await saveRecipe(r); ui.newRecipe = null; location.hash = '#/recipe/' + id; toast('Saved.'); }
    } else if (f.id === 'linkform') {
      const url = String(new FormData(f).get('url')).trim(), btn = f.querySelector('button');
      btn.disabled = true; btn.textContent = 'Fetching…';
      sheetMsg(/youtu|tiktok/i.test(url) ? 'Reading the video’s title, description and captions. This can take half a minute.' : 'Looking for the recipe…');
      try {
        const out = await Store.importLink(url);
        await load();
        if (out.draft) { go('#/draft/' + encodeURIComponent(out.draft)); toast('Found it. Check it over, then keep it.'); }
        else { sheetMsg('Saved. <b>Waiting for Claude</b>: in a Claude session on your PC, say “Read the new recipe imports in Recipe App”. It then appears under To check.'); rerender(); }
      } catch (err) {
        sheetMsg(`${esc(err.message)} <button class="linkbtn" data-act="pastetext">Paste the recipe text yourself</button>`, true);
      } finally { btn.disabled = false; btn.textContent = 'Fetch'; }
    } else if (f.id === 'textform') {
      const fd = new FormData(f);
      await Store.importText(String(fd.get('text')), String(fd.get('url') || ''));
      await load(); closeModal(); rerender();
      toast('Saved for Claude to read.');
    } else if (f.id === 'frozeform') {
      const r = recipeById(f.dataset.id), n = Math.max(1, parseInt(new FormData(f).get('portions')) || 1);
      st.freezer.push({ id: uid(), name: r.title, portions: n, frozen: today(), fromRecipe: r.id });
      await saveState(); closeModal(); toast(`${n} portion${n === 1 ? '' : 's'} of ${r.title} in the freezer.`);
    } else if (f.id === 'fzform') {
      const fd = new FormData(f), name = String(fd.get('name')).trim(); if (!name) return;
      st.freezer.push({ id: uid(), name, portions: Math.max(0, parseInt(fd.get('portions')) || 1), frozen: fd.get('frozen') });
      await saveState(); rerender();
    } else if (f.id === 'stapleform') {
      const s = String(new FormData(f).get('s')).trim(); if (!s) return;
      st.staples.push(s); await saveState(); rerender();
    } else if (f.id === 'additem') {
      const names = L.splitItems(new FormData(f).get('t')); if (!names.length) return;
      for (const name of names) { const it = { key: 'x' + uid(), nameKey: L.normName(name), name, qty: null, unit: '', ticked: false }; it.section = sectionOf(it); st.list.items.push(it); }
      await saveList(); rerender();
      if (names.length > 1) toast(`Added ${names.length} items.`);
      document.querySelector('#additem textarea').focus();
    }
  } catch (err) { toast('Something went wrong: ' + err.message, { bad: true }); }
});

hydrateIcons(document);
document.documentElement.classList.toggle('big', !!prefs.big);
(async () => { await load(); route(); })();
