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
