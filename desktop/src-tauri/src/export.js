// Runs in the start-up window, once: hands what the system web view stored to the Chrome window.
if (location.pathname.endsWith('boot.html')) (async () => {
  const wait = (request) => new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  const data = { settings: Object.fromEntries(Object.entries(localStorage)), databases: [] };
  for (const { name, version } of await indexedDB.databases()) {
    const base = await wait(indexedDB.open(name)), stores = [];
    for (const label of base.objectStoreNames) {
      const store = base.transaction(label).objectStore(label), [keys, values] = await Promise.all([wait(store.getAllKeys()), wait(store.getAll())]);
      stores.push({ name: label, keyPath: store.keyPath, rows: keys.map((key, index) => [key, values[index]]) });
    }
    data.databases.push({ name, version, stores }); base.close();
  }
  await window.__TAURI_INTERNALS__.invoke('export_storage', { data: JSON.stringify(data) });
})();
