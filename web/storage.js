(() => {
  'use strict';

  const databaseName = 'cloudy-calculator';
  const legacyKey = 'cloudy-v1';
  const stateKey = 'state';
  let connection;

  function openDatabase() {
    connection ??= new Promise((resolve, reject) => {
      const request = window.indexedDB.open(databaseName, 1);
      let blocked = false;

      request.onupgradeneeded = () => {
        const database = request.result;
        database.createObjectStore('history', { keyPath: 'id', autoIncrement: true });
        database.createObjectStore('settings');
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => {
        blocked = true;
        reject(new Error('Another tab is blocking calculator storage.'));
      };
      request.onsuccess = () => {
        const database = request.result;
        if (blocked) {
          database.close();
          return;
        }
        database.onversionchange = () => {
          database.close();
          connection = undefined;
        };
        database.onclose = () => { connection = undefined; };
        resolve(database);
      };
    }).catch(error => {
      connection = undefined;
      throw error;
    });
    return connection;
  }

  function readLegacy() {
    let value;
    try {
      value = window.localStorage.getItem(legacyKey);
    } catch {
      return undefined;
    }

    try {
      return value === null ? null : JSON.parse(value) ?? null;
    } catch {
      return null;
    }
  }

  function migrate(history, settings, state) {
    if (state.migrated) return;
    const legacy = readLegacy();
    if (legacy === undefined) return;

    if (!state.historyCleared && Array.isArray(legacy?.history)) {
      for (const [index, entry] of legacy.history.entries()) {
        if (entry === null || typeof entry !== 'object') continue;
        // Older entries must sort below any calculations saved while localStorage was unavailable.
        history.add({ ...entry, id: -index - 1 });
      }
    }
    if (state.snapshot === undefined && legacy !== null) {
      state.snapshot = typeof legacy.snapshot === 'string' ? legacy.snapshot : null;
    }
    state.migrated = true;
    settings.put(state, stateKey);
  }

  async function transact(action) {
    const database = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(['history', 'settings'], 'readwrite');
      const history = transaction.objectStore('history');
      const settings = transaction.objectStore('settings');
      let result;
      let failure;

      transaction.oncomplete = () => resolve(result);
      transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('Calculator storage was interrupted.'));
      const request = settings.get(stateKey);
      request.onsuccess = () => {
        try {
          const state = request.result ?? {};
          migrate(history, settings, state);
          action(history, settings, state, value => { result = value; });
        } catch (error) {
          failure = error;
          transaction.abort();
        }
      };
    });
  }

  function load() {
    return transact((history, settings, state, setResult) => {
      const request = history.getAll();
      request.onsuccess = () => {
        setResult({ history: request.result.reverse(), snapshot: state.snapshot ?? null });
      };
    });
  }

  function append(entry, snapshot) {
    return transact((history, settings, state, setResult) => {
      const record = { ...entry };
      delete record.id;
      const request = history.add(record);
      request.onsuccess = () => setResult({ ...record, id: request.result });
      state.snapshot = typeof snapshot === 'string' ? snapshot : null;
      settings.put(state, stateKey);
    });
  }

  function clearHistory() {
    return transact((history, settings, state) => {
      history.clear();
      if (!state.migrated) {
        state.historyCleared = true;
        settings.put(state, stateKey);
      }
    });
  }

  function saveScope(snapshot) {
    return transact((history, settings, state) => {
      state.snapshot = snapshot;
      settings.put(state, stateKey);
    });
  }

  window.CloudyStorage = { load, append, clearHistory, saveScope };
})();
