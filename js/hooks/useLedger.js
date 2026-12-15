// Udhaar Khata - Ledger Store Hook (PostgreSQL-mirrored local persistence)
// Mirrors the 3 PostgreSQL tables: customers, transactions, reminders.
// Customer balances are ALWAYS computed dynamically from transactions.

const STORAGE_KEY = 'udhaar_khata_pg_v1';

/**
 * Generates an RFC4122 v4 UUID using crypto.randomUUID with a safe fallback.
 * @returns {string}
 */
function generateUUID() {
  if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Returns today's local date as YYYY-MM-DD, or a date offset by `daysOffset`.
 * @param {number} [daysOffset=0]
 * @returns {string}
 */
function toISODate(daysOffset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Returns a fresh copy of realistic sample shopkeeper data.
 * Matches db/seed.sql with 5 customers, 14 transactions, and 3 reminders.
 * Two recent transactions start with synced: false so the demo immediately
 * demonstrates unsynced offline records ready to push to Neon PostgreSQL.
 */
function createSeedData() {
  return {
    customers: [
      {
        id: '11111111-1111-4111-8111-111111111101',
        name: 'Ali',
        phone: '0300-4123890',
        created_at: '2026-11-10T09:15:00.000Z',
        updated_at: '2026-11-10T09:15:00.000Z',
        synced: true,
      },
      {
        id: '11111111-1111-4111-8111-111111111102',
        name: 'Fatima',
        phone: '0321-8845120',
        created_at: '2026-11-12T11:30:00.000Z',
        updated_at: '2026-11-12T11:30:00.000Z',
        synced: true,
      },
      {
        id: '11111111-1111-4111-8111-111111111103',
        name: 'Bilal',
        phone: '0333-5590214',
        created_at: '2026-11-15T14:20:00.000Z',
        updated_at: '2026-11-15T14:20:00.000Z',
        synced: true,
      },
      {
        id: '11111111-1111-4111-8111-111111111104',
        name: 'Zainab',
        phone: '0345-7721903',
        created_at: '2026-11-18T10:05:00.000Z',
        updated_at: '2026-11-18T10:05:00.000Z',
        synced: true,
      },
      {
        id: '11111111-1111-4111-8111-111111111105',
        name: 'Tariq',
        phone: '0301-6642318',
        created_at: '2026-11-22T16:45:00.000Z',
        updated_at: '2026-11-22T16:45:00.000Z',
        synced: true,
      },
    ],
    transactions: [
      // Ali: +1200 +850 -1000 +500 = 1550
      {
        id: '22222222-2222-4222-8222-222222222201',
        customer_id: '11111111-1111-4111-8111-111111111101',
        type: 'credit',
        amount: 1200,
        item_note: '10kg Atta (flour) bag',
        txn_date: toISODate(-22),
        created_at: '2026-11-18T09:30:00.000Z',
        synced: true,
      },
      {
        id: '22222222-2222-4222-8222-222222222202',
        customer_id: '11111111-1111-4111-8111-111111111101',
        type: 'credit',
        amount: 850,
        item_note: 'Cooking oil 2L & tea pack',
        txn_date: toISODate(-15),
        created_at: '2026-11-25T13:10:00.000Z',
        synced: true,
      },
      {
        id: '22222222-2222-4222-8222-222222222203',
        customer_id: '11111111-1111-4111-8111-111111111101',
        type: 'payment',
        amount: 1000,
        item_note: 'Partial cash payment',
        txn_date: toISODate(-9),
        created_at: '2026-12-01T17:00:00.000Z',
        synced: true,
      },
      {
        id: '22222222-2222-4222-8222-222222222204',
        customer_id: '11111111-1111-4111-8111-111111111101',
        type: 'credit',
        amount: 500,
        item_note: 'Flour & lentils (daal)',
        txn_date: toISODate(-1),
        created_at: '2026-12-09T10:40:00.000Z',
        synced: false,
      },

      // Fatima: +1800 -1200 +650 = 1250
      {
        id: '22222222-2222-4222-8222-222222222205',
        customer_id: '11111111-1111-4111-8111-111111111102',
        type: 'credit',
        amount: 1800,
        item_note: 'Monthly groceries & rice',
        txn_date: toISODate(-20),
        created_at: '2026-11-20T11:45:00.000Z',
        synced: true,
      },
      {
        id: '22222222-2222-4222-8222-222222222206',
        customer_id: '11111111-1111-4111-8111-111111111102',
        type: 'payment',
        amount: 1200,
        item_note: 'Cash payment received',
        txn_date: toISODate(-8),
        created_at: '2026-12-02T15:20:00.000Z',
        synced: true,
      },
      {
        id: '22222222-2222-4222-8222-222222222207',
        customer_id: '11111111-1111-4111-8111-111111111102',
        type: 'credit',
        amount: 650,
        item_note: 'Milk cartons & biscuits',
        txn_date: toISODate(-2),
        created_at: '2026-12-08T18:10:00.000Z',
        synced: true,
      },

      // Bilal: +950 -400 +350 = 900
      {
        id: '22222222-2222-4222-8222-222222222208',
        customer_id: '11111111-1111-4111-8111-111111111103',
        type: 'credit',
        amount: 950,
        item_note: 'Ghee 1kg & washing soap',
        txn_date: toISODate(-18),
        created_at: '2026-11-22T12:00:00.000Z',
        synced: true,
      },
      {
        id: '22222222-2222-4222-8222-222222222209',
        customer_id: '11111111-1111-4111-8111-111111111103',
        type: 'payment',
        amount: 400,
        item_note: 'Cash repayment',
        txn_date: toISODate(-11),
        created_at: '2026-11-29T19:05:00.000Z',
        synced: true,
      },
      {
        id: '22222222-2222-4222-8222-222222222210',
        customer_id: '11111111-1111-4111-8111-111111111103',
        type: 'credit',
        amount: 350,
        item_note: 'Sugar 2kg',
        txn_date: toISODate(0),
        created_at: '2026-12-10T08:50:00.000Z',
        synced: false,
      },

      // Zainab: +1100 -600 = 500
      {
        id: '22222222-2222-4222-8222-222222222211',
        customer_id: '11111111-1111-4111-8111-111111111104',
        type: 'credit',
        amount: 1100,
        item_note: 'Basmati rice 5kg',
        txn_date: toISODate(-12),
        created_at: '2026-11-28T14:30:00.000Z',
        synced: true,
      },
      {
        id: '22222222-2222-4222-8222-222222222212',
        customer_id: '11111111-1111-4111-8111-111111111104',
        type: 'payment',
        amount: 600,
        item_note: 'Payment for rice',
        txn_date: toISODate(-4),
        created_at: '2026-12-06T16:15:00.000Z',
        synced: true,
      },

      // Tariq: +750 -750 = 0 (Settled)
      {
        id: '22222222-2222-4222-8222-222222222213',
        customer_id: '11111111-1111-4111-8111-111111111105',
        type: 'credit',
        amount: 750,
        item_note: 'Tea leaves & spices',
        txn_date: toISODate(-16),
        created_at: '2026-11-24T17:10:00.000Z',
        synced: true,
      },
      {
        id: '22222222-2222-4222-8222-222222222214',
        customer_id: '11111111-1111-4111-8111-111111111105',
        type: 'payment',
        amount: 750,
        item_note: 'Full balance cleared',
        txn_date: toISODate(-6),
        created_at: '2026-12-04T11:00:00.000Z',
        synced: true,
      },
    ],
    reminders: [
      {
        id: '33333333-3333-4333-8333-333333333301',
        customer_id: '11111111-1111-4111-8111-111111111101',
        due_date: toISODate(-7),
        status: 'open',
        synced: true,
      },
      {
        id: '33333333-3333-4333-8333-333333333302',
        customer_id: '11111111-1111-4111-8111-111111111103',
        due_date: toISODate(-5),
        status: 'open',
        synced: true,
      },
      {
        id: '33333333-3333-4333-8333-333333333303',
        customer_id: '11111111-1111-4111-8111-111111111102',
        due_date: toISODate(8),
        status: 'open',
        synced: true,
      },
    ],
  };
}

function loadPersistedState() {
  if (typeof localStorage === 'undefined') {
    return createSeedData();
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = createSeedData();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      Array.isArray(parsed.customers) &&
      Array.isArray(parsed.transactions) &&
      Array.isArray(parsed.reminders)
    ) {
      return parsed;
    }
  } catch {
    // Fall back to seed data if storage is unavailable or corrupted
  }
  const seed = createSeedData();
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
  } catch {
    // Ignore storage write errors (e.g. private browsing quota)
  }
  return seed;
}

function saveState(state) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage write errors
  }
}

function roundCurrency(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

/**
 * Creates a reactive ledger store mirroring the PostgreSQL schema.
 */
export function createLedgerStore() {
  let state = loadPersistedState();
  const listeners = new Set();

  function getState() {
    return {
      customers: state.customers.map((c) => ({ ...c })),
      transactions: state.transactions.map((t) => ({ ...t })),
      reminders: state.reminders.map((r) => ({ ...r })),
    };
  }

  function notify() {
    const snapshot = getState();
    listeners.forEach((listener) => {
      try {
        listener(snapshot);
      } catch (err) {
        console.error('[useLedger] subscriber error:', err);
      }
    });
  }

  function commit(nextState) {
    state = nextState;
    saveState(state);
    notify();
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

  function addCustomer({ name, phone = '' }) {
    const cleanName = String(name ?? '').trim();
    if (!cleanName) {
      throw new Error('Customer name is required');
    }
    const now = new Date().toISOString();
    const customer = {
      id: generateUUID(),
      name: cleanName,
      phone: String(phone ?? '').trim() || null,
      created_at: now,
      updated_at: now,
      synced: false,
    };
    commit({
      ...state,
      customers: [...state.customers, customer],
    });
    return { ...customer };
  }

  function recordTransaction({ customer_id, type, amount, item_note = '', txn_date }) {
    if (!customer_id || !state.customers.some((c) => c.id === customer_id)) {
      throw new Error('Valid customer_id is required');
    }
    if (type !== 'credit' && type !== 'payment') {
      throw new Error("Transaction type must be 'credit' or 'payment'");
    }
    const numericAmount = roundCurrency(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      throw new Error('Transaction amount must be greater than 0');
    }
    const transaction = {
      id: generateUUID(),
      customer_id,
      type,
      amount: numericAmount,
      item_note: String(item_note ?? '').trim() || (type === 'payment' ? 'Payment received' : 'Credit entry'),
      txn_date: txn_date && /^\d{4}-\d{2}-\d{2}$/.test(txn_date) ? txn_date : toISODate(0),
      created_at: new Date().toISOString(),
      synced: false,
    };
    commit({
      ...state,
      transactions: [...state.transactions, transaction],
    });
    return { ...transaction };
  }

  function toggleReminderStatus(reminderId) {
    let updatedReminder = null;
    const reminders = state.reminders.map((r) => {
      if (r.id !== reminderId) return r;
      updatedReminder = {
        ...r,
        status: r.status === 'open' ? 'done' : 'open',
        synced: false,
      };
      return updatedReminder;
    });
    if (!updatedReminder) {
      throw new Error(`Reminder not found: ${reminderId}`);
    }
    commit({
      ...state,
      reminders,
    });
    return { ...updatedReminder };
  }

  /**
   * Computes a customer's current balance dynamically from transactions.
   * Mirrors SQL: SUM(CASE WHEN type = 'credit' THEN amount ELSE -amount END)
   */
  function getCustomerBalance(customerId) {
    const sum = state.transactions.reduce((acc, txn) => {
      if (txn.customer_id !== customerId) return acc;
      return txn.type === 'credit' ? acc + Number(txn.amount) : acc - Number(txn.amount);
    }, 0);
    return roundCurrency(sum);
  }

  /**
   * Returns a customer's full statement with dynamically calculated running balances,
   * ordered newest-first for ledger display.
   */
  function getCustomerStatement(customerId) {
    const chronological = state.transactions
      .filter((txn) => txn.customer_id === customerId)
      .slice()
      .sort((a, b) => {
        const dateCmp = String(a.txn_date).localeCompare(String(b.txn_date));
        if (dateCmp !== 0) return dateCmp;
        return String(a.created_at).localeCompare(String(b.created_at));
      });

    let running = 0;
    const withRunning = chronological.map((txn) => {
      running = roundCurrency(
        txn.type === 'credit' ? running + Number(txn.amount) : running - Number(txn.amount)
      );
      return {
        ...txn,
        runningBalance: running,
      };
    });

    return withRunning.reverse();
  }

  /**
   * Computes total outstanding credit across all customers.
   */
  function getTotalOutstanding() {
    const total = state.customers.reduce((acc, customer) => {
      const bal = getCustomerBalance(customer.id);
      return bal > 0 ? acc + bal : acc;
    }, 0);
    return roundCurrency(total);
  }

  /**
   * Returns open reminders whose due_date is on or before today (or referenceDate),
   * enriched with customer details, current balance, and daysOverdue.
   */
  function getOverdueReminders(referenceDate = toISODate(0)) {
    const refMs = Date.parse(`${referenceDate}T00:00:00Z`);
    const customerMap = new Map(state.customers.map((c) => [c.id, c]));

    return state.reminders
      .filter((r) => r.status === 'open' && String(r.due_date) <= referenceDate)
      .map((r) => {
        const customer = customerMap.get(r.customer_id);
        const dueMs = Date.parse(`${r.due_date}T00:00:00Z`);
        const daysOverdue = Math.max(0, Math.floor((refMs - dueMs) / (1000 * 60 * 60 * 24)));
        return {
          ...r,
          customerName: customer ? customer.name : 'Unknown',
          customerPhone: customer ? customer.phone : null,
          balance: getCustomerBalance(r.customer_id),
          daysOverdue,
        };
      })
      .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)));
  }

  /**
   * Marks all unsynced local rows as synced = true after cloud upsert succeeds.
   * @returns {number} Count of records marked synced
   */
  function markAllSynced() {
    let syncedCount = 0;

    const customers = state.customers.map((c) => {
      if (c.synced) return c;
      syncedCount += 1;
      return { ...c, synced: true };
    });

    const transactions = state.transactions.map((t) => {
      if (t.synced) return t;
      syncedCount += 1;
      return { ...t, synced: true };
    });

    const reminders = state.reminders.map((r) => {
      if (r.synced) return r;
      syncedCount += 1;
      return { ...r, synced: true };
    });

    if (syncedCount > 0) {
      commit({ customers, transactions, reminders });
    }
    return syncedCount;
  }

  /**
   * Restores the demo dataset in localStorage and notifies subscribers.
   */
  function resetDemo() {
    const seed = createSeedData();
    commit(seed);
    return getState();
  }

  return {
    getState,
    subscribe,
    addCustomer,
    recordTransaction,
    toggleReminderStatus,
    getCustomerBalance,
    getCustomerStatement,
    getTotalOutstanding,
    getOverdueReminders,
    markAllSynced,
    resetDemo,
  };
}
