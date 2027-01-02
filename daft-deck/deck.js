// The Daft Deck: shuffles two piles and turns over a card from each. The words come from cards.js.
{
  const wait = ms => new Promise(r => setTimeout(r, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : ms));
  const pile = kind => document.getElementById(kind), buttons = document.querySelectorAll('.deck button'), line = document.querySelector('.dealt');
  const piles = {}, shown = {};
  let dealt = false;
  const img = (name, cls) => Object.assign(new Image(), { src: `/daft-deck/cards/${name}.webp`, className: cls, alt: '' });

  // Each pile is drawn without repeats until it runs out, then reshuffled.
  const draw = kind => {
    if (!piles[kind]?.length) {
      const p = CARDS[kind].filter(c => c !== shown[kind]);
      for (let i = p.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
      piles[kind] = p;
    }
    return shown[kind] = piles[kind].pop();
  };

  const deal = async kinds => {
    buttons.forEach(b => b.disabled = true);
    line.textContent = '';
    const drawn = kinds.map(kind => {
      const [name, text] = draw(kind), face = img(name, 'face');
      face.alt = text;
      return { kind, face, el: pile(kind), ready: face.decode().catch(() => {}) };
    });
    drawn.forEach(d => d.el.firstElementChild.classList.remove('up'));
    await wait(dealt ? 600 : 0);
    for (const d of drawn) {
      for (let i = 0; i < 4; i++) d.el.append(img('back-' + d.kind, 'ghost'));
      d.el.classList.add('shuffling');
    }
    await wait(950);
    await Promise.all(drawn.map(d => d.ready));
    for (const d of drawn) {
      d.el.classList.remove('shuffling');
      d.el.querySelectorAll('.ghost').forEach(g => g.remove());
      d.el.querySelector('.face').replaceWith(d.face);
      d.el.firstElementChild.classList.add('up');
      await wait(250);
    }
    dealt = true;
    buttons.forEach(b => b.disabled = false);
    line.textContent = shown.sentence[1].replace('blank.', () => shown.thing[1].replace(/\.$/, '') + '.').replaceAll("'", '’');
  };

  document.getElementById('deal').addEventListener('click', () => deal(['sentence', 'thing']));
  document.querySelectorAll('[data-change]').forEach(b => b.addEventListener('click', () => deal([b.dataset.change])));
}
