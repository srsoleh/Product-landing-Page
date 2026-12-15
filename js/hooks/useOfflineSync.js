// Udhaar Khata - Offline & Cloud Sync Hook
// Monitors browser connectivity, simulated airplane mode, and unsynced local rows.
// Performs idempotent PostgreSQL upsert simulation to Neon on reconnect or manual sync.

const SYNC_DELAY_MS = 450;
const MAX_SYNC_LOG = 20;

function escapeSql(value) {
  if (value === null || value === undefined) return 'NULL';
  return `'${String(value).replace(/'/g, "''")}'`;
}

function getUnsyncedRows(ledgerState) {
  const customers = (ledgerState.customers || []).filter((c) => !c.synced);
  const transactions = (ledgerState.transactions || []).filter((t) => !t.synced);
  const reminders = (ledgerState.reminders || []).filter((r) => !r.synced);
  return {
    customers,
    transactions,
    reminders,
    total: customers.length + transactions.length + reminders.length,
  };
}

/**
 * Generates an idempotent PostgreSQL upsert SQL preview for the synced batch.
 */
function buildUpsertSqlPreview(unsynced) {
  const statements = [];

  if (unsynced.customers.length > 0) {
    const c = unsynced.customers[0];
    statements.push(
      `INSERT INTO customers (id, name, phone, created_at, updated_at, synced) ` +
        `VALUES (${escapeSql(c.id)}, ${escapeSql(c.name)}, ${escapeSql(c.phone)}, ${escapeSql(c.created_at)}, ${escapeSql(c.updated_at)}, TRUE) ` +
        `ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, phone = EXCLUDED.phone, updated_at = EXCLUDED.updated_at, synced = TRUE;`
    );
  }

  if (unsynced.transactions.length > 0) {
    const t = unsynced.transactions[0];
    statements.push(
      `INSERT INTO transactions (id, customer_id, type, amount, item_note, txn_date, created_at, synced) ` +
        `VALUES (${escapeSql(t.id)}, ${escapeSql(t.customer_id)}, ${escapeSql(t.type)}, ${Number(t.amount).toFixed(2)}, ${escapeSql(t.item_note)}, ${escapeSql(t.txn_date)}, ${escapeSql(t.created_at)}, TRUE) ` +
        `ON CONFLICT (id) DO UPDATE SET item_note = EXCLUDED.item_note, synced = TRUE;`
    );
  }

  if (unsynced.reminders.length > 0) {
    const r = unsynced.reminders[0];
    statements.push(
      `INSERT INTO reminders (id, customer_id, due_date, status, synced) ` +
        `VALUES (${escapeSql(r.id)}, ${escapeSql(r.customer_id)}, ${escapeSql(r.due_date)}, ${escapeSql(r.status)}, TRUE) ` +
        `ON CONFLICT (id) DO UPDATE SET due_date = EXCLUDED.due_date, status = EXCLUDED.status, synced = TRUE;`
    );
  }

  if (statements.length === 0) {
    return '-- No pending rows to upsert.';
  }

  const remaining = unsynced.total - statements.length;
  if (remaining > 0) {
    statements.push(`-- ... and ${remaining} more idempotent upsert(s) in this batch.`);
  }

  return statements.join('\n');
}

function getBrowserOffline() {
  if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') {
    return !navigator.onLine;
  }
  return false;
}

/**
 * Creates an offline-first sync hook bound to a ledgerStore instance.
 * @param {ReturnType<import('./useLedger.js').createLedgerStore>} ledgerStore
 */
export function createOfflineSyncHook(ledgerStore) {
  if (!ledgerStore || typeof ledgerStore.getState !== 'function') {
    throw new Error('createOfflineSyncHook requires a valid ledgerStore');
  }

  const listeners = new Set();

  let browserOffline = getBrowserOffline();
  let state = {
    isOffline: browserOffline,
    simulatedOffline: false,
    isSyncing: false,
    lastSyncedAt: null,
    unsyncedCount: getUnsyncedRows(ledgerStore.getState()).total,
    syncLog: [],
  };

  function getState() {
    return {
      ...state,
      syncLog: state.syncLog.map((entry) => ({ ...entry })),
    };
  }

  function notify() {
    const snapshot = getState();
    listeners.forEach((listener) => {
      try {
        listener(snapshot);
      } catch (err) {
        console.error('[useOfflineSync] subscriber error:', err);
      }
    });
  }

  function updateState(patch) {
    state = { ...state, ...patch };
    notify();
  }

  function refreshUnsyncedCount() {
    const count = getUnsyncedRows(ledgerStore.getState()).total;
    if (count !== state.unsyncedCount) {
      updateState({ unsyncedCount: count });
    }
  }

  // Subscribe to ledger mutations so unsyncedCount stays accurate
  ledgerStore.subscribe(() => {
    refreshUnsyncedCount();
  });

  async function syncNow() {
    if (state.isOffline) {
      return { ok: false, reason: 'offline', count: 0 };
    }
    if (state.isSyncing) {
      return { ok: false, reason: 'already_syncing', count: 0 };
    }

    const unsynced = getUnsyncedRows(ledgerStore.getState());
    if (unsynced.total === 0) {
      const now = new Date().toISOString();
      updateState({
        lastSyncedAt: now,
        unsyncedCount: 0,
      });
      return { ok: true, count: 0 };
    }

    updateState({ isSyncing: true });

    const sqlPreview = buildUpsertSqlPreview(unsynced);
    let syncMode = 'simulated';

    // Try real PostgreSQL backend sync (POST /api/sync) when running on Node server
    if (typeof fetch === 'function' && typeof window !== 'undefined' && window.location.protocol.startsWith('http')) {
      try {
        const response = await fetch('/api/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            customers: unsynced.customers,
            transactions: unsynced.transactions,
            reminders: unsynced.reminders,
          }),
        });
        if (response.ok) {
          const data = await response.json();
          if (data && data.ok) {
            syncMode = data.mode || 'postgres';
          }
        }
      } catch {
        // Static hosting (GitHub Pages/Netlify) or offline — fall back to simulated delay
        await new Promise((resolve) => setTimeout(resolve, SYNC_DELAY_MS));
      }
    } else {
      await new Promise((resolve) => setTimeout(resolve, SYNC_DELAY_MS));
    }

    // Guard in case user toggled offline mid-flight
    if (state.isOffline) {
      updateState({ isSyncing: false });
      return { ok: false, reason: 'offline_during_sync', count: 0 };
    }

    const syncedCount = ledgerStore.markAllSynced();
    const timestamp = new Date().toISOString();
    const modeNote =
      syncMode === 'postgres'
        ? '-- Committed to live Cloud PostgreSQL via POST /api/sync\n'
        : '-- Local sync preview (set DATABASE_URL in .env to commit to live PostgreSQL)\n';
    const logEntry = {
      id: `sync-${Date.now()}`,
      timestamp,
      count: syncedCount,
      sqlPreview: modeNote + sqlPreview,
      status: 'synced',
    };

    updateState({
      isSyncing: false,
      lastSyncedAt: timestamp,
      unsyncedCount: getUnsyncedRows(ledgerStore.getState()).total,
      syncLog: [logEntry, ...state.syncLog].slice(0, MAX_SYNC_LOG),
    });

    return { ok: true, count: syncedCount };
  }

  function setSimulatedOffline(flag) {
    const nextSimulated = Boolean(flag);
    const wasOffline = state.isOffline;
    const nextOffline = nextSimulated || browserOffline;

    updateState({
      simulatedOffline: nextSimulated,
      isOffline: nextOffline,
    });

    if (wasOffline && !nextOffline && state.unsyncedCount > 0) {
      void syncNow();
    }
  }

  // Bind browser online/offline listeners when running in a browser context
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('offline', () => {
      browserOffline = true;
      updateState({ isOffline: true });
    });

    window.addEventListener('online', () => {
      browserOffline = false;
      const nextOffline = state.simulatedOffline || browserOffline;
      updateState({ isOffline: nextOffline });
      if (!nextOffline && state.unsyncedCount > 0) {
        void syncNow();
      }
    });
  }

  function subscribe(listener) {
    if (typeof listener !== 'function') {
      throw new TypeError('subscribe(listener) requires a function');
    }
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  return {
    getState,
    subscribe,
    setSimulatedOffline,
    syncNow,
  };
}
