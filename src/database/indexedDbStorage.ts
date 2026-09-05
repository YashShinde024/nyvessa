/**
 * IndexedDB storage for persisting raw SQLite database binaries on device.
 * Operates 100% offline with zero network calls.
 */

const IDB_NAME = 'nyvessa_offline_db';
const LEGACY_IDB_NAME = 'smartexpense_offline_db';
const IDB_STORE = 'sqlite_storage';
const IDB_KEY = 'sqlite_binary_v1';
/** Quarantine slot for a binary that loaded but failed to open as SQLite.
 * Never auto-restored; preserved for future recovery/export instead of
 * being clobbered by the re-created empty database. */
const IDB_QUARANTINE_KEY = 'sqlite_binary_quarantine_v1';
/** Pre-restore safety snapshot. Written before any wipe, deleted after a
 * successful restore. Lets a future recovery flow rescue data even if the
 * process dies mid-restore. */
const IDB_RESTORE_SAFETY_KEY = 'sqlite_binary_restore_safety_v1';
const IDB_VERSION = 1;

function openIDB(name: string = IDB_NAME): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not supported in this environment'));
      return;
    }

    const request = indexedDB.open(name, IDB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Failed to open IndexedDB'));
  });
}

export async function loadSQLiteBinary(): Promise<Uint8Array | null> {
  try {
    const db = await openIDB();
    const primary = await new Promise<Uint8Array | null>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_KEY);

      req.onsuccess = () => {
        const val = req.result;
        if (val instanceof Uint8Array) {
          resolve(val);
        } else if (val instanceof ArrayBuffer) {
          resolve(new Uint8Array(val));
        } else {
          resolve(null);
        }
      };

      req.onerror = () => resolve(null);
    });
    if (primary) return primary;

    // One-time migration from the legacy product database (read-only copy)
    let legacyBinary: Uint8Array | null = null;
    try {
      const legacyDb = await openIDB(LEGACY_IDB_NAME);
      legacyBinary = await new Promise<Uint8Array | null>((resolve) => {
        const tx = legacyDb.transaction(IDB_STORE, 'readonly');
        const store = tx.objectStore(IDB_STORE);
        const req = store.get(IDB_KEY);
        req.onsuccess = () => {
          const val = req.result;
          if (val instanceof Uint8Array) resolve(val);
          else if (val instanceof ArrayBuffer) resolve(new Uint8Array(val));
          else resolve(null);
        };
        req.onerror = () => resolve(null);
      });
      legacyDb.close();
    } catch {
      // No legacy database — fresh install
    }

    if (legacyBinary) {
      try {
        await saveSQLiteBinary(legacyBinary);
      } catch {
        // Persistence of the migrated copy is retried on the next save
      }
      return legacyBinary;
    }
    return null;
  } catch (err) {
    console.warn('Could not read SQLite binary from IndexedDB:', err);
    return null;
  }
}

export async function saveSQLiteBinary(binary: Uint8Array): Promise<void> {
  try {
    const db = await openIDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const req = store.put(binary, IDB_KEY);

      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error || new Error('Failed to save SQLite binary'));
    });
  } catch (err) {
    console.error('Could not save SQLite binary to IndexedDB:', err);
    throw err;
  }
}

/** Preserve a corrupt/unopenable binary under the quarantine key. */
export async function saveQuarantineBinary(binary: Uint8Array): Promise<void> {
  const db = await openIDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    const req = store.put(binary, IDB_QUARANTINE_KEY);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error || new Error('Failed to quarantine SQLite binary'));
  });
}

/** Whether a quarantined (corrupt, unopenable) binary exists for inspection. */
export async function hasQuarantineBinary(): Promise<boolean> {
  try {
    const db = await openIDB();
    const val = await new Promise<unknown>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_QUARANTINE_KEY);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    });
    return val instanceof Uint8Array || val instanceof ArrayBuffer;
  } catch {
    return false;
  }
}

/** Discard the quarantined binary (user-acknowledged, after recovery/export). */
export async function clearQuarantineBinary(): Promise<void> {
  await deleteKeyedBinary(IDB_QUARANTINE_KEY);
}

async function writeKeyedBinary(key: string, binary: Uint8Array): Promise<void> {
  const db = await openIDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    const req = store.put(binary, key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error || new Error(`Failed to write ${key}`));
  });
}

async function deleteKeyedBinary(key: string): Promise<void> {
  try {
    const db = await openIDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const req = store.delete(key);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
  } catch {
    // ignore — safety key cleanup is best-effort
  }
}

/** Persist the pre-restore safety snapshot (see IDB_RESTORE_SAFETY_KEY). */
export async function saveRestoreSafetySnapshot(binary: Uint8Array): Promise<void> {
  await writeKeyedBinary(IDB_RESTORE_SAFETY_KEY, binary);
}

/** Read back the pre-restore safety snapshot, if one exists. */
export async function loadRestoreSafetySnapshot(): Promise<Uint8Array | null> {
  try {
    const db = await openIDB();
    const val = await new Promise<Uint8Array | null>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_RESTORE_SAFETY_KEY);
      req.onsuccess = () => {
        const v = req.result;
        if (v instanceof Uint8Array) resolve(v);
        else if (v instanceof ArrayBuffer) resolve(new Uint8Array(v));
        else resolve(null);
      };
      req.onerror = () => resolve(null);
    });
    return val;
  } catch {
    return null;
  }
}

/** Whether a pre-restore safety snapshot exists (crash leftovers). */
export async function hasRestoreSafetySnapshot(): Promise<boolean> {
  return (await loadRestoreSafetySnapshot()) !== null;
}

/** Recover by restoring the safety snapshot as the live database. */
export async function recoverFromSafetySnapshot(): Promise<boolean> {
  const snap = await loadRestoreSafetySnapshot();
  if (!snap) return false;
  await saveSQLiteBinary(snap);
  return true;
}

/** Remove the safety snapshot after a successful restore. */
export async function clearRestoreSafetySnapshot(): Promise<void> {
  await deleteKeyedBinary(IDB_RESTORE_SAFETY_KEY);
}

export async function clearSQLiteBinary(): Promise<void> {
  try {
    const db = await openIDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const req = store.delete(IDB_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
  try {
    // Also purge the legacy database so deleted data cannot resurface
    const legacyDb = await openIDB(LEGACY_IDB_NAME);
    await new Promise<void>((resolve) => {
      const tx = legacyDb.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const req = store.delete(IDB_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
    legacyDb.close();
  } catch {
    // ignore
  }
}
