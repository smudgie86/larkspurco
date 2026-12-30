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
// The box: tip first (Ko-fi's own form), then the download, then the emails. It opens on every download and
// from any tip link. The emails part shows once a visit. Some browsers block storage, so that can fail quietly.
const box = document.querySelector('#box');
if (box) {
  const get = (s, k) => { try { return window[s].getItem(k); } catch { return null; } };
  const put = (s, k) => { try { window[s].setItem(k, '1'); } catch {} };
  const $ = s => box.querySelector(s), ask = $('.ask'), after = $('.after'), kofi = $('.kofi'), go = $('#go'), form = $('form'), said = $('.said');
  let asked = false, tipping = false;
  const plain = e => !(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey);
  const open = link => {
    const f = document.createElement('iframe');
    f.src = 'https://ko-fi.com/larkspurco/?hidefeed=true&widget=true&embed=true&preview=true';
    f.title = 'Leave a tip through Ko-fi'; f.allow = 'payment';
    kofi.replaceChildren(f);
    tipping = false; ask.hidden = false; after.hidden = true; box.classList.add('wide');
    box.setAttribute('aria-labelledby', 'ask-h');
    go.hidden = !link; go.textContent = 'Download without a tip';
    if (link) go.href = link.href;
    box.showModal(); box.scrollTop = 0;
  };
  document.querySelectorAll('a[download]:not(#go)').forEach(a => a.addEventListener('click', e => {
    if (!plain(e)) return;
    e.preventDefault(); open(a);
  }));
  document.querySelectorAll('a[href="https://ko-fi.com/larkspurco"]').forEach(a => {
    if (!box.contains(a)) a.addEventListener('click', e => { if (plain(e)) { e.preventDefault(); open(); } });
  });
  // Clicking into the Ko-fi form means they might be tipping, so the button changes and the form stays put.
  addEventListener('blur', () => setTimeout(() => {
    if (document.activeElement === kofi.firstChild) { tipping = true; go.textContent = 'Download it now'; }
  }));
  go.addEventListener('click', () => {
    const seen = asked || get('sessionStorage', 'asked');
    asked = true; put('sessionStorage', 'asked');
    setTimeout(() => {  // after the browser has taken the link
      if (seen && !tipping) return box.close();
      ask.hidden = true; after.hidden = false; form.hidden = !!get('localStorage', 'joined');
      if (!tipping) { kofi.replaceChildren(); box.classList.remove('wide'); }
      box.setAttribute('aria-labelledby', 'after-h'); box.scrollTop = 0; $('#after-h').focus();
    }, 300);
  });
  box.addEventListener('click', e => { if ((e.target === box && !tipping) || e.target.closest('.shut,.x')) box.close(); });
  box.addEventListener('close', () => { if (!box.open) kofi.replaceChildren(); });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const b = form.querySelector('button');
    b.disabled = true; said.textContent = '';
    try {
      const r = await (await fetch(form.action, { method: 'POST', body: new FormData(form) })).json();
      if (r.success) {
        put('localStorage', 'joined'); form.hidden = true;
        said.textContent = 'Nearly there. Check your inbox and click the link to confirm. If it isn’t there, have a look in junk.';
      } else said.textContent = 'That email address doesn’t look right. Could you check it?';
    } catch { said.textContent = 'That didn’t go through. Give it another go in a minute.'; }
    b.disabled = false;
  });
}
