// Browse page: search box and section filters. Everything is already in the page, so it works without this too.
const grid = document.querySelector('#library');
if (grid) {
  const box = document.querySelector('#q'), items = [...grid.querySelectorAll('[data-cats]')], heads = [...grid.querySelectorAll('.head')];
  const chips = [...document.querySelectorAll('.chips a')], count = document.querySelector('.count'), none = document.querySelector('.none');
  box.value = new URLSearchParams(location.search).get('q') || '';
  const show = () => {
    let cat = location.hash.slice(1);
    if (!chips.some(c => c.dataset.cat === cat)) cat = '';
    const words = box.value.toLowerCase().match(/[a-z0-9£]+/g)?.map(w => w.replace(/^color(?!d)/, 'colour').replace(/(...)s$/, '$1')) || [];
    let n = 0;
    for (const li of items) {
      const ok = (!cat || li.dataset.cats.split(' ').includes(cat)) && words.every(w => li.dataset.s.includes(w));
      li.hidden = !ok; n += ok;
    }
    heads.forEach(h => h.hidden = !!cat || words.length > 0);
    chips.forEach(c => c.dataset.cat === cat ? c.setAttribute('aria-current', 'true') : c.removeAttribute('aria-current'));
    count.textContent = n === 1 ? '1 printable' : n + ' printables';
    none.hidden = n > 0; count.hidden = n === 0;
  };
  box.addEventListener('input', show);
  addEventListener('hashchange', show);
  box.form.addEventListener('submit', e => { e.preventDefault(); box.blur(); });
  chips.forEach(c => c.addEventListener('click', e => {
    e.preventDefault();
    history.replaceState(null, '', c.dataset.cat ? '#' + c.dataset.cat : location.pathname);
    show();
  }));
  document.querySelector('#clear').addEventListener('click', () => { box.value = ''; history.replaceState(null, '', location.pathname); show(); box.focus(); });
  show();
}
// Product page: tap a small picture to see it bigger.
const big = document.querySelector('.big img');
if (big) document.querySelectorAll('.strip a').forEach(a => a.addEventListener('click', e => {
  e.preventDefault();
  big.src = a.href; big.alt = a.firstElementChild.alt; big.width = a.dataset.w; big.height = a.dataset.h;
  document.querySelectorAll('.strip a').forEach(x => x === a ? x.setAttribute('aria-current', 'true') : x.removeAttribute('aria-current'));
}));
// The row of paperbacks: arrows for people without a trackpad.
const row = document.querySelector('.row'), arrows = document.querySelector('.arrows');
if (row) {
  arrows.hidden = false;
  arrows.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b) row.scrollBy({ left: b.dataset.go * row.clientWidth * .7, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  });
}
// After a download starts: ask once a visit about email, TikTok and tips. Some browsers block storage, so that can fail quietly.
const box = document.querySelector('#thanks');
if (box) {
  const get = (s, k) => { try { return window[s].getItem(k); } catch { return null; } };
  const put = (s, k) => { try { window[s].setItem(k, '1'); } catch {} };
  const form = box.querySelector('form'), said = box.querySelector('.said');
  let shown = false;
  document.querySelectorAll('a[download]').forEach(a => a.addEventListener('click', () => {
    if (shown || get('sessionStorage', 'asked')) return;
    shown = true; put('sessionStorage', 'asked');
    form.hidden = !!get('localStorage', 'joined');
    setTimeout(() => box.showModal(), 900);
  }));
  box.addEventListener('click', e => { if (e.target === box || e.target.closest('.shut')) box.close(); });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const b = form.querySelector('button');
    b.disabled = true; said.textContent = '';
    try {
      const r = await (await fetch(form.action, { method: 'POST', body: new FormData(form) })).json();
      if (r.success) {
        put('localStorage', 'joined'); form.hidden = true;
        said.textContent = 'Nearly there. Check your inbox and click the link to confirm. If it isn’t there, have a look in junk.';
        box.querySelector('.shut').textContent = 'Close';
      } else said.textContent = 'That email address doesn’t look right. Could you check it?';
    } catch { said.textContent = 'That didn’t go through. Give it another go in a minute.'; }
    b.disabled = false;
  });
}
