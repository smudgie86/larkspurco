// Zest storage. app.js only ever talks to window.Store, so the same app runs two ways:
//  - at home, against src/server.js, with recipes and photos in the data folder;
//  - as the public demo (window.ZEST_DEMO set by src/build-static.js), with everything kept in this browser.
// All paths are relative ("api/data", not "/api/data") so the demo works under a sub-path such as /zest/.
(function (root) {
  async function call(method, url, body) {
    const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body == null ? undefined : JSON.stringify(body) });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(out.error || r.statusText);
    return out;
  }

  const ServerStore = {
    demo: false,
    photoSize: { edge: 1600, quality: 0.85 },
    load: () => call('GET', 'api/data'),
    saveState: state => call('PUT', 'api/state', state),
    putRecipe: (kind, r) => call('PUT', `api/${kind}/${encodeURIComponent(r.id)}`, r),
    deleteRecipe: (kind, id) => call('DELETE', `api/${kind}/${encodeURIComponent(id)}`),
    approve: (id, r) => call('POST', `api/drafts/${encodeURIComponent(id)}/approve`, r),
    photoUrl: name => 'photo/' + encodeURIComponent(name),
    async uploadPagePhoto(file) {   // a recipe book page, kept full size for Claude to read
      const r = await fetch('api/photo?name=' + encodeURIComponent(file.name), { method: 'POST', body: file });
      const out = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(file.name + ': ' + (out.error || 'did not upload'));
      return out.name;
    },
    async uploadMyPhoto(blob) {   // a photo of the cooked dish, already made smaller
      const r = await fetch('api/myphoto', { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: blob });
      const out = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(out.error || 'The photo did not upload');
      return out.name;
    },
    importLink: url => call('POST', 'api/import', { url }),
    importText: (text, url) => call('POST', 'api/import', { text, url }),
    deleteImport: id => call('DELETE', 'api/imports/' + encodeURIComponent(id)),
    exportData: () => call('GET', 'api/export'),
    restore: backup => call('POST', 'api/restore', backup),
  };

  // ---------- the demo: this browser only ----------
  // ponytail: localStorage (about 5 MB) holds the demo's data and small photos; move photos to IndexedDB if people want lots.
  const DATA_KEY = 'zest-demo-data', PHOTO_KEY = 'zest-demo-photos';
  const HOME_ONLY = 'Only available in the home version.';
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  function write(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); }
    catch { throw new Error('This browser has run out of room. Remove a photo or two and try again.'); }
  }
  function demoData() {
    let d = read(DATA_KEY, null);
    if (!d) {
      d = { recipes: (root.ZEST_SAMPLES || []).map(r => ({ ...r })), drafts: [], waiting: [], imports: [], state: {
        freezer: [{ id: 'f1', name: 'chicken thighs', portions: 2, frozen: '2026-11-20' }, { id: 'f2', name: 'peas', portions: 3, frozen: '2026-11-02' }],
        staples: ['salt', 'black pepper', 'olive oil', 'plain flour', 'sugar', 'stock cube'], sections: {},
        plan: { meals: [], have: {} }, list: { items: [], updated: 0 } } };
      write(DATA_KEY, d);
    }
    return d;
  }
  function saveDemo(fn) { const d = demoData(); fn(d); write(DATA_KEY, d); return { ok: true }; }

  const LocalStore = {
    demo: true,
    photoSize: { edge: 900, quality: 0.75 },
    load: async () => demoData(),
    saveState: async state => saveDemo(d => { d.state = state; }),
    putRecipe: async (kind, r) => saveDemo(d => { const i = d[kind].findIndex(x => x.id === r.id); if (i >= 0) d[kind][i] = r; else d[kind].push(r); }),
    deleteRecipe: async (kind, id) => saveDemo(d => { d[kind] = d[kind].filter(x => x.id !== id); }),
    approve: async (id, r) => saveDemo(d => { d.drafts = d.drafts.filter(x => x.id !== id); d.recipes.push(r); }),
    photoUrl: name => read(PHOTO_KEY, {})[name] || '',
    async uploadPagePhoto() { throw new Error(HOME_ONLY); },
    async uploadMyPhoto(blob) {
      const url = await new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(f.result); f.onerror = rej; f.readAsDataURL(blob); });
      const name = Date.now().toString(36) + '-cooked.jpg';
      const photos = read(PHOTO_KEY, {});
      photos[name] = url;
      write(PHOTO_KEY, photos);
      return name;
    },
    async importLink() { throw new Error(HOME_ONLY); },
    async importText() { throw new Error(HOME_ONLY); },
    async deleteImport() { return { ok: true }; },
    async exportData() {
      const d = demoData();
      return { app: 'Zest', version: 1, exportedAt: new Date().toISOString(), note: 'Demo backup. Photos are not included.', recipes: d.recipes, drafts: d.drafts, state: d.state };
    },
    async restore(backup) {
      const d = demoData(), m = root.Logic.mergeBackup(d, backup);
      d.recipes.push(...m.recipes); d.drafts.push(...m.drafts); d.state = m.state;
      write(DATA_KEY, d);
      return { recipes: m.recipes.length, drafts: m.drafts.length, ...m.counts };
    },
  };

  root.Store = root.ZEST_DEMO ? LocalStore : ServerStore;
})(window);
