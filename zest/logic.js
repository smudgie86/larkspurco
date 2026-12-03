// Zest: the thinking parts (names, units, merging, sections, the wheel).
// No page or network code in here, so src/test.js can run it in Node.
(function (root) {
  const SECTIONS = ['Fruit and veg', 'Meat and fish', 'Dairy and eggs', 'Bread and bakery',
    'Tins and jars', 'Dry goods and baking', 'Frozen', 'Other'];

  // Lower case, no punctuation, simple singular. Applied to both sides of every
  // comparison, so an odd singular ("leave" for "leaves") still matches itself.
  function singular(w) {
    if (w.length < 4) return w;
    if (w === 'chillies') return 'chilli';
    if (/leaves$/.test(w)) return w.slice(0, -3) + 'f';
    if (/ies$/.test(w)) return w.slice(0, -3) + 'y';
    if (/(oes|ches|shes|sses)$/.test(w)) return w.slice(0, -2);
    if (/(ss|us|is)$/.test(w)) return w;
    if (/s$/.test(w)) return w.slice(0, -1);
    return w;
  }
  function normName(name) {
    return String(name || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/).filter(Boolean).map(singular).join(' ');
  }

  // Which family a unit belongs to, and how many base units it is (g and ml are base).
  function unitInfo(u) {
    const t = String(u || '').toLowerCase().trim().replace(/\./g, '');
    if (['g', 'gram', 'grams', 'gm'].includes(t)) return { fam: 'g', mult: 1 };
    if (['kg', 'kilo', 'kilos', 'kilogram', 'kilograms'].includes(t)) return { fam: 'g', mult: 1000 };
    if (['ml', 'millilitre', 'millilitres'].includes(t)) return { fam: 'ml', mult: 1 };
    if (['l', 'litre', 'litres', 'liter', 'liters'].includes(t)) return { fam: 'ml', mult: 1000 };
    if (['tsp', 'teaspoon', 'teaspoons'].includes(t)) return { fam: 'tsp', mult: 1 };
    if (['tbsp', 'tablespoon', 'tablespoons'].includes(t)) return { fam: 'tbsp', mult: 1 };
    if (t === '') return { fam: '', mult: 1 };
    return { fam: 'x:' + singular(t), mult: 1, label: t };
  }

  function round(n) { return Math.round(n * 100) / 100; }

  // What someone types in the Qty box: "2", "0.5", "1,5", "1/2", "1 1/2", "½", "1½". Null if empty or not a number.
  const VULGAR = { '¼': 0.25, '½': 0.5, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125 };
  function parseQty(text) {
    const t = String(text == null ? '' : text).trim().replace(',', '.');
    if (!t) return null;
    const m = t.match(/^(\d+(?:\.\d+)?)?\s*(?:([¼½¾⅓⅔⅛])|(\d+)\s*\/\s*(\d+))?$/);
    if (m && (m[1] || m[2] || m[3])) {
      if (m[4] === '0') return null;
      return Math.round(((Number(m[1]) || 0) + (VULGAR[m[2]] || 0) + (m[3] ? m[3] / m[4] : 0)) * 1e4) / 1e4;
    }
    const n = parseFloat(t);   // "2-3" keeps the first number, as before
    return isNaN(n) ? null : n;
  }

  // 0.5 -> "½", 1.25 -> "1¼", 0.1 -> "0.1". Used for spoons, counts and tins, where cooks think in halves and quarters.
  // Only snaps to a fraction when it is really close, so a scaled ⅜ shows as 0.4 rather than pretending to be ⅓.
  const FRACS = [[0, ''], [0.25, '¼'], [1 / 3, '⅓'], [0.5, '½'], [2 / 3, '⅔'], [0.75, '¾'], [1, '']];
  function fraction(q) {
    let whole = Math.floor(q + 1e-9);
    const rest = q - whole;
    const [val, sym] = FRACS.reduce((best, f) => Math.abs(f[0] - rest) < Math.abs(best[0] - rest) ? f : best);
    if (Math.abs(val - rest) > 0.03) return String(Math.round(q * 10) / 10);
    if (val === 1) whole += 1;
    if (!whole && !sym) return String(Math.round(q * 100) / 100);
    return (whole || '') + sym;
  }

  function formatQty(qty, unit) {
    if (qty == null || qty === '') return unit ? unit : '';
    let q = Number(qty), u = unit || '';
    const info = unitInfo(u);
    const metric = info.fam === 'g' || info.fam === 'ml';
    if (metric) {   // 0.75 l shows as 750ml, 1500 g as 1.5kg
      q = q * info.mult; u = info.fam;
      if (q >= 1000) { q = q / 1000; u = info.fam === 'g' ? 'kg' : 'l'; }
    }
    const shown = metric ? String(u === 'kg' || u === 'l' ? round(q) : Math.round(q)) : fraction(q);
    const sp = /^(g|kg|ml|l)$/.test(u) ? '' : ' ';
    return shown + (u ? sp + u : '');
  }

  // meals: [{ recipe, servings }]. Returns merged items, one per ingredient and unit family.
  function aggregate(meals) {
    const map = new Map();
    for (const m of meals) {
      const r = m.recipe;
      const factor = (r.servings > 0 && m.servings > 0) ? m.servings / r.servings : 1;
      for (const ing of (r.ingredients || [])) {
        const name = String(ing.name || '').trim();
        if (!name) continue;
        const info = unitInfo(ing.unit);
        const nk = normName(name);
        const key = nk + '|' + info.fam;
        let it = map.get(key);
        if (!it) {
          it = { key, nameKey: nk, name: name.toLowerCase(), fam: info.fam, qty: null,
            unit: info.fam === 'g' || info.fam === 'ml' || info.fam === 'tsp' || info.fam === 'tbsp' ? info.fam : (info.label || ''), sources: [], ids: [] };
          map.set(key, it);
        }
        if (ing.qty != null && ing.qty !== '' && !isNaN(Number(ing.qty))) {
          it.qty = (it.qty || 0) + Number(ing.qty) * info.mult * factor;
        }
        if (!it.sources.includes(r.title)) it.sources.push(r.title);
        if (r.id && !it.ids.includes(r.id)) it.ids.push(r.id);
      }
    }
    return [...map.values()].map(it => ({ ...it, qty: it.qty == null ? null : round(it.qty) }));
  }

  // Ordered rules; the first match wins. A moved-and-remembered item beats them all.
  const RULES = [
    ['Frozen', ['frozen', 'ice cream']],
    ['Tins and jars', ['juice', 'tinned', 'canned', 'passata', 'puree', 'paste', 'tomato paste', 'chopped tomato', 'stock', 'sauce', 'oil', 'vinegar',
      'honey', 'jam', 'mustard', 'ketchup', 'mayonnaise', 'chutney', 'coconut milk', 'olive', 'pickle', 'syrup', 'peanut butter', 'baked bean', 'kidney bean', 'chickpea', 'sweetcorn']],
    ['Dairy and eggs', ['milk', 'cheese', 'cheddar', 'butter', 'cream', 'yoghurt', 'yogurt', 'egg', 'mozzarella', 'parmesan',
      'feta', 'fraiche', 'buttermilk', 'halloumi', 'margarine', 'ricotta', 'brie']],
    ['Meat and fish', ['chicken', 'turkey', 'beef', 'mince', 'pork', 'lamb', 'bacon', 'sausage', 'ham', 'chorizo', 'salmon', 'cod',
      'haddock', 'prawn', 'tuna', 'fish', 'steak', 'gammon', 'duck', 'fillet', 'mackerel', 'sardine', 'pancetta', 'salami']],
    ['Bread and bakery', ['bread', 'bread roll', 'burger roll', 'bun', 'wrap', 'tortilla', 'pitta', 'pita', 'naan', 'bagel', 'baguette', 'croissant', 'muffin', 'crumpet']],
    ['Dry goods and baking', ['flour', 'sugar', 'rice', 'pasta', 'spaghetti', 'noodle', 'oat', 'oatmeal', 'lentil', 'couscous', 'cereal', 'yeast',
      'baking', 'cocoa', 'breadcrumb', 'cornflour', 'semolina', 'salt', 'black pepper', 'white pepper', 'cumin', 'paprika', 'oregano',
      'cinnamon', 'turmeric', 'curry powder', 'chilli flake', 'chilli powder', 'garam masala', 'peppercorn', 'nutmeg', 'bay leaf', 'cinnamon', 'bouquet garni', 'dried', 'seed', 'nut', 'raisin', 'chocolate', 'gravy']],
    ['Fruit and veg', ['onion', 'shallot', 'leek', 'garlic', 'ginger', 'carrot', 'potato', 'tomato', 'pepper', 'chilli', 'courgette',
      'aubergine', 'broccoli', 'cauliflower', 'cabbage', 'lettuce', 'spinach', 'kale', 'cucumber', 'celery', 'mushroom', 'pea', 'corn',
      'parsley', 'coriander', 'basil', 'mint', 'rosemary', 'thyme', 'sage', 'dill', 'chive', 'lemon', 'lime', 'orange', 'apple', 'banana',
      'berry', 'strawberry', 'raspberry', 'blueberry', 'blackberry', 'grape', 'mango', 'avocado', 'pear', 'peach', 'squash', 'pumpkin', 'swede', 'parsnip', 'beetroot', 'radish', 'asparagus',
      'bean', 'salad', 'herb', 'fruit', 'veg', 'vegetable', 'spring onion', 'plum', 'melon', 'pineapple', 'rocket', 'sprout', 'turnip']],
  ];
  function hits(name, w) {   // whole words only, so "toothpaste" is not "paste"
    return (' ' + name + ' ').includes(' ' + w + ' ');
  }
  function sectionFor(item, overrides) {
    const nk = item.nameKey;
    if (overrides && overrides[nk]) return overrides[nk];
    if (['tin', 'can', 'jar'].includes(unitInfo(item.unit).fam.replace('x:', ''))) return 'Tins and jars';
    for (const [sec, words] of RULES) if (words.some(w => hits(nk, w))) return sec;
    return 'Other';
  }

  // Do we already have this? Freezer items and cupboard staples count.
  // A meal frozen with "Froze some" (it has fromRecipe) covers that whole recipe, never its separate ingredients:
  // frozen leek and potato soup does not mean there are leeks in the house.
  function haveNames(freezer, staples) {
    const names = [], meals = [];
    for (const f of freezer || []) {
      if (!((f.portions || 0) > 0)) continue;
      if (f.fromRecipe) meals.push(f.fromRecipe); else if (f.name) names.push(normName(f.name));
    }
    for (const s of staples || []) if (s) names.push(normName(s));
    return { names, meals };
  }
  // "peas" in the freezer covers "frozen peas"; "chicken" does not cover "chicken stock" the other way round.
  function isHave(item, have) {
    if (item.ids && item.ids.length && item.ids.every(id => have.meals.includes(id))) return true;
    return have.names.some(h => h && (h === item.nameKey || (' ' + item.nameKey + ' ').includes(' ' + h + ' ')));
  }

  // The wheel: choose which recipes appear on it, then pick the winner.
  function wheelPool(recipes, opts) {
    const { mode, tags = [], freezer = [], now = Date.now(), recentDays = 14, exclude = [] } = opts;
    let pool = recipes.filter(r => !exclude.includes(r.id));
    if (tags.length) pool = pool.filter(r => (r.tags || []).some(t => tags.includes(t)));
    if (mode === 'freezer') {
      const have = haveNames(freezer, []), loose = { names: have.names, meals: [] };
      const scored = pool.map(r => {
        if (have.meals.includes(r.id)) return { r, score: 10 };   // portions of the meal itself are in the freezer
        const ings = r.ingredients || [];
        const n = ings.filter(i => i.name && isHave({ nameKey: normName(i.name) }, loose)).length;
        return { r, score: ings.length ? n / ings.length : 0 };
      }).filter(x => x.score > 0);
      return { pool: scored.map(x => x.r), weights: scored.map(x => x.score), matched: scored.length };
    }
    const cutoff = now - recentDays * 86400000;
    const fresh = pool.filter(r => !r.lastCooked || new Date(r.lastCooked).getTime() < cutoff);
    const use = fresh.length ? fresh : pool;
    return { pool: use, weights: use.map(() => 1), matched: use.length };
  }
  function weightedPick(weights, rand) {
    const total = weights.reduce((a, b) => a + b, 0);
    let x = (rand || Math.random)() * total;
    for (let i = 0; i < weights.length; i++) { x -= weights[i]; if (x < 0) return i; }
    return weights.length - 1;
  }

  function listToText(list) {
    const out = [];
    for (const sec of SECTIONS) {
      const items = list.filter(i => i.section === sec && !i.ticked);
      if (!items.length) continue;
      out.push(sec.toUpperCase());
      for (const i of items) out.push('- ' + [formatQty(i.qty, i.unit), i.name].filter(Boolean).join(' '));
      out.push('');
    }
    return out.join('\n').trim();
  }


  // Timer chips for cook mode: finds "10 minutes", "1½ hours", "1 hour 15 mins", "20-25 mins" in a step.
  // Returns [{ text, secs }]; a range uses the lower number (check early, cook longer if needed).
  const TIME_RE = /(\d+(?:\.\d+)?)?\s*([½¼¾])?(?:\s*(?:-|–|to)\s*\d+(?:\.\d+)?\s*[½¼¾]?)?\s*(hours?|hrs?|minutes?|mins?|seconds?|secs?)\b(?:,?\s*(?:and\s*)?(\d+)\s*(?:minutes?|mins?)\b)?/gi;
  function findTimers(text) {
    const out = [];
    for (const m of String(text || '').matchAll(TIME_RE)) {
      if (!m[1] && !m[2]) continue;
      const n = (Number(m[1]) || 0) + ({ '½': 0.5, '¼': 0.25, '¾': 0.75 }[m[2]] || 0);
      const per = /^h/i.test(m[3]) ? 3600 : /^s/i.test(m[3]) ? 1 : 60;
      const secs = Math.round(n * per + (Number(m[4]) || 0) * 60);
      if (secs > 0) out.push({ text: m[0].trim(), secs });
    }
    return out;
  }

  // Recipe order for the card grid. "shuffle" uses the order passed in (a list of ids).
  function sortRecipes(list, mode, order) {
    const byTitle = (a, b) => String(a.title).localeCompare(String(b.title));
    const time = r => (Number(r.prepMins) || 0) + (Number(r.cookMins) || 0) || Infinity;
    const arr = [...list];
    if (mode === 'newest') return arr.sort((a, b) => String(b.addedAt || '').localeCompare(String(a.addedAt || '')) || byTitle(a, b));
    if (mode === 'cooked') return arr.sort((a, b) => String(b.lastCooked || '').localeCompare(String(a.lastCooked || '')) || byTitle(a, b));
    if (mode === 'quick') return arr.sort((a, b) => time(a) - time(b) || byTitle(a, b));
    if (mode === 'fav') return arr.sort((a, b) => (b.favourite ? 1 : 0) - (a.favourite ? 1 : 0) || byTitle(a, b));
    if (mode === 'shuffle' && order) { const pos = id => { const i = order.indexOf(id); return i < 0 ? 1e9 : i; }; return arr.sort((a, b) => pos(a.id) - pos(b.id)); }
    return arr.sort(byTitle);
  }

  // Restoring a backup only ever adds. A recipe, draft or freezer item whose id is already here is left alone,
  // remembered aisles and staples are added if missing, and the plan and list stay as they are now.
  // Returns what to add, so the caller can say how much before doing it.
  function mergeBackup(current, backup) {
    const ids = list => new Set((list || []).map(x => x.id));
    const newOnes = (have, incoming) => { const seen = ids(have); return (incoming || []).filter(x => x && x.id && !seen.has(x.id)); };
    const cur = current.state || {}, inc = (backup && backup.state) || {};
    const freezer = newOnes(cur.freezer, inc.freezer);
    const staples = (inc.staples || []).filter(s => !(cur.staples || []).includes(s));
    const sections = Object.fromEntries(Object.entries(inc.sections || {}).filter(([k]) => !(k in (cur.sections || {}))));
    return {
      recipes: newOnes(current.recipes, backup && backup.recipes),
      drafts: newOnes(current.drafts, backup && backup.drafts),
      state: { ...cur, freezer: [...(cur.freezer || []), ...freezer], staples: [...(cur.staples || []), ...staples], sections: { ...(cur.sections || {}), ...sections } },
      counts: { freezer: freezer.length, staples: staples.length, sections: Object.keys(sections).length },
    };
  }

  // Several shopping items typed or pasted at once: one per line, or separated by commas.
  function splitItems(text) {
    return String(text || '').split(/[\n,;]+/).map(s => s.replace(/^\s*[-•*]\s*/, '').trim().toLowerCase()).filter(Boolean);
  }

  const api = { SECTIONS, normName, unitInfo, parseQty, formatQty, aggregate, sectionFor, haveNames, isHave, wheelPool, weightedPick, listToText, findTimers, sortRecipes,
    mergeBackup, splitItems };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Logic = api;
})(typeof window !== 'undefined' ? window : globalThis);
