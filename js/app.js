// Udhaar Khata â€” Interactive Landing Page & Offline-First Ledger Controller
// Connects the UI to the modular PostgreSQL-mirrored ledger, offline sync, and NL parser hooks.

import { createLedgerStore } from './hooks/useLedger.js';
import { createOfflineSyncHook } from './hooks/useOfflineSync.js';
import { parseLedgerEntry } from './hooks/useNaturalLanguageParser.js';
import { initLandingMotion } from './motion.js';

// ==========================================================================
// Helpers
// ==========================================================================

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatRs(amount) {
  const num = Number(amount) || 0;
  const abs = Math.abs(num);
  const formatted = abs.toLocaleString('en-PK', {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${num < 0 ? '-' : ''}Rs. ${formatted}`;
}

function formatTimestamp(isoString) {
  if (!isoString) return 'Not yet synced';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Recently';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function getTodayISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// ==========================================================================
// PostgreSQL Schema Definitions (Section 7 of Proposal)
// ==========================================================================

const SCHEMA_SPECS = {
  customers: {
    title: 'Table: customers',
    description: 'Stores shopkeeper customers with device-generated UUIDs so offline records never clash across devices.',
    columns: [
      { name: 'id', type: 'UUID, PRIMARY KEY', notes: 'Generated on the device' },
      { name: 'name', type: 'TEXT, NOT NULL', notes: 'Customer name' },
      { name: 'phone', type: 'TEXT', notes: 'Optional phone number' },
      { name: 'created_at', type: 'TIMESTAMPTZ', notes: 'DEFAULT now()' },
      { name: 'updated_at', type: 'TIMESTAMPTZ', notes: 'Updated on every edit; used for delta sync' },
      { name: 'synced', type: 'BOOLEAN', notes: 'FALSE until uploaded (local only)' },
    ],
    sql: `CREATE TABLE customers (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  synced BOOLEAN NOT NULL DEFAULT FALSE
);`,
  },
  transactions: {
    title: 'Table: transactions',
    description: 'Append-only ledger of credits (udhaar) and repayments. Mistakes are corrected by adding a new entry, preventing sync conflicts.',
    columns: [
      { name: 'id', type: 'UUID, PRIMARY KEY', notes: 'Generated on the device' },
      { name: 'customer_id', type: 'UUID, FOREIGN KEY', notes: 'REFERENCES customers(id)' },
      { name: 'type', type: 'TEXT', notes: "'credit' or 'payment' (CHECK constraint)" },
      { name: 'amount', type: 'NUMERIC(12,2)', notes: 'CHECK (amount > 0)' },
      { name: 'item_note', type: 'TEXT', notes: 'Optional item or payment description' },
      { name: 'txn_date', type: 'DATE', notes: 'Date of the transaction' },
      { name: 'created_at', type: 'TIMESTAMPTZ', notes: 'DEFAULT now()' },
      { name: 'synced', type: 'BOOLEAN', notes: 'FALSE until uploaded (local only)' },
    ],
    sql: `CREATE TABLE transactions (
  id UUID PRIMARY KEY,
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('credit', 'payment')),
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  item_note TEXT,
  txn_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  synced BOOLEAN NOT NULL DEFAULT FALSE
);`,
  },
  reminders: {
    title: 'Table: reminders',
    description: 'Tracks follow-up dates for customers with outstanding balances.',
    columns: [
      { name: 'id', type: 'UUID, PRIMARY KEY', notes: 'Generated on the device' },
      { name: 'customer_id', type: 'UUID, FOREIGN KEY', notes: 'REFERENCES customers(id)' },
      { name: 'due_date', type: 'DATE', notes: 'When to follow up' },
      { name: 'status', type: 'TEXT', notes: "'open' or 'done' (CHECK constraint)" },
      { name: 'synced', type: 'BOOLEAN', notes: 'FALSE until uploaded (local only)' },
    ],
    sql: `CREATE TABLE reminders (
  id UUID PRIMARY KEY,
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  due_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done')),
  synced BOOLEAN NOT NULL DEFAULT FALSE
);`,
  },
  balance_query: {
    title: 'Computed Balance SQL Query',
    description: "A customer's balance is calculated dynamically from append-only transactions rather than stored, so it can never drift out of date.",
    columns: [],
    sql: `-- Exact balance query (runs identically in PGlite & Neon PostgreSQL)
SELECT
  customer_id,
  SUM(CASE WHEN type = 'credit' THEN amount ELSE -amount END) AS balance
FROM transactions
GROUP BY customer_id;`,
  },
};

// ==========================================================================
// Application Bootstrap
// ==========================================================================

function initApp() {
  const ledger = createLedgerStore();
  const syncHook = createOfflineSyncHook(ledger);

  // Local UI state
  let activeTab = 'customers';
  let activeSchemaTab = 'customers';
  let selectedCustomerId = null;
  let searchQuery = '';
  let currentParsedNL = null;
  let toastTimer = null;

  // DOM References
  const el = {
    mobileMenuBtn: document.getElementById('mobile-menu-btn'),
    mainNav: document.getElementById('main-nav'),
    navNetworkPill: document.getElementById('nav-network-pill'),
    navNetworkText: document.getElementById('nav-network-text'),

    offlineToggle: document.getElementById('offline-mode-toggle'),
    offlineToggleHint: document.getElementById('offline-toggle-hint'),
    unsyncedBadge: document.getElementById('unsynced-badge'),
    lastSyncedText: document.getElementById('last-synced-text'),
    syncNowBtn: document.getElementById('sync-now-btn'),
    resetDemoBtn: document.getElementById('reset-demo-btn'),
    demoToast: document.getElementById('demo-toast'),

    nlInput: document.getElementById('nl-input'),
    nlClearBtn: document.getElementById('nl-clear-btn'),
    nlPreview: document.getElementById('nl-preview'),
    nlPrevCustomer: document.getElementById('nl-prev-customer'),
    nlPrevType: document.getElementById('nl-prev-type'),
    nlPrevAmount: document.getElementById('nl-prev-amount'),
    nlPrevNote: document.getElementById('nl-prev-note'),
    nlPrevConfidence: document.getElementById('nl-prev-confidence'),
    nlConfirmBtn: document.getElementById('nl-confirm-btn'),
    nlChipsContainer: document.querySelector('.nl-chips'),

    tabsContainer: document.querySelector('.ledger-tabs'),
    countCustomers: document.getElementById('count-customers'),
    countReminders: document.getElementById('count-reminders'),
    countSynclog: document.getElementById('count-synclog'),

    summaryTotalOutstanding: document.getElementById('summary-total-outstanding'),
    summaryCustomerCount: document.getElementById('summary-customer-count'),
    summaryTxnCount: document.getElementById('summary-txn-count'),
    summaryOverdueCount: document.getElementById('summary-overdue-count'),

    customerSearch: document.getElementById('customer-search'),
    addCustomerForm: document.getElementById('add-customer-form'),
    newCustomerName: document.getElementById('new-customer-name'),
    newCustomerPhone: document.getElementById('new-customer-phone'),

    quickTxnForm: document.getElementById('quick-txn-form'),
    quickTxnTitle: document.getElementById('quick-txn-title'),
    quickTxnCustomerId: document.getElementById('quick-txn-customer-id'),
    quickTxnType: document.getElementById('quick-txn-type'),
    quickTxnAmount: document.getElementById('quick-txn-amount'),
    quickTxnNote: document.getElementById('quick-txn-note'),
    quickTxnDate: document.getElementById('quick-txn-date'),
    quickTxnCancel: document.getElementById('quick-txn-cancel'),
    quickTxnSubmit: document.getElementById('quick-txn-submit'),

    customerList: document.getElementById('customer-list'),
    statementSelect: document.getElementById('statement-customer-select'),
    statementSummary: document.getElementById('statement-summary'),
    statementTbody: document.getElementById('statement-tbody'),
    reminderList: document.getElementById('reminder-list'),
    synclogList: document.getElementById('synclog-list'),
    synclogTriggerBtn: document.getElementById('synclog-trigger-btn'),

    schemaTabs: document.querySelector('.schema-tabs'),
    schemaBody: document.getElementById('schema-body'),

    swStatusBadge: document.getElementById('sw-status-badge'),
    swStatusText: document.getElementById('sw-status-text'),
  };

  // ==========================================================================
  // Toast Notification
  // ==========================================================================

  function showToast(message, variant = 'success') {
    if (!el.demoToast) return;
    clearTimeout(toastTimer);
    el.demoToast.textContent = message;
    el.demoToast.className = 'demo-toast';
    if (variant === 'warn') el.demoToast.classList.add('toast-warn');
    if (variant === 'error') el.demoToast.classList.add('toast-error');
    el.demoToast.hidden = false;
    toastTimer = setTimeout(() => {
      el.demoToast.hidden = true;
    }, 4000);
  }

  // ==========================================================================
  // Rendering Functions
  // ==========================================================================

  function renderSyncUI(syncState) {
    const isOffline = Boolean(syncState.isOffline);

    if (el.navNetworkPill && el.navNetworkText) {
      el.navNetworkPill.className = `status-pill ${isOffline ? 'status-offline' : 'status-online'}`;
      el.navNetworkText.textContent = isOffline ? 'Offline' : 'Online';
    }

    if (el.offlineToggle) {
      el.offlineToggle.checked = Boolean(syncState.simulatedOffline);
    }

    if (el.offlineToggleHint) {
      if (syncState.simulatedOffline) {
        el.offlineToggleHint.textContent = 'Simulated offline (local PGlite)';
      } else if (isOffline) {
        el.offlineToggleHint.textContent = 'Browser offline (local PGlite)';
      } else {
        el.offlineToggleHint.textContent = 'Device is online';
      }
    }

    if (el.unsyncedBadge) {
      const count = Number(syncState.unsyncedCount) || 0;
      el.unsyncedBadge.textContent = count > 0 ? `${count} unsynced` : 'All synced';
      el.unsyncedBadge.classList.toggle('has-pending', count > 0);
    }

    if (el.lastSyncedText) {
      el.lastSyncedText.textContent = `Last synced: ${formatTimestamp(syncState.lastSyncedAt)}`;
    }

    if (el.syncNowBtn) {
      el.syncNowBtn.disabled = isOffline || Boolean(syncState.isSyncing);
      el.syncNowBtn.textContent = syncState.isSyncing ? 'Syncing...' : 'Sync to Cloud';
    }

    if (el.synclogTriggerBtn) {
      el.synclogTriggerBtn.disabled = isOffline || Boolean(syncState.isSyncing);
    }

    renderSyncLog(syncState);
  }

  function renderSyncLog(syncState) {
    const logs = Array.isArray(syncState.syncLog) ? syncState.syncLog : [];
    if (el.countSynclog) {
      el.countSynclog.textContent = String(logs.length);
    }
    if (!el.synclogList) return;

    if (logs.length === 0) {
      el.synclogList.innerHTML = `
        <div class="empty-state">
          <p><strong>No cloud sync batches recorded yet.</strong></p>
          <p>Click <strong>Sync to Cloud</strong> (or add entries in Airplane Mode and reconnect) to inspect idempotent PostgreSQL <code>ON CONFLICT</code> upserts.</p>
        </div>
      `;
      return;
    }

    el.synclogList.innerHTML = logs
      .map((entry) => {
        if (typeof entry === 'string') {
          return `<div class="synclog-entry"><div class="synclog-sql">${escapeHtml(entry)}</div></div>`;
        }
        const timeStr = formatTimestamp(entry.timestamp);
        const countLabel = typeof entry.count === 'number' ? `${entry.count} row(s) upserted` : 'Synced';
        const sql = entry.sqlPreview || entry.sql || entry.message || 'Upsert completed.';
        return `
          <article class="synclog-entry">
            <div class="synclog-entry-head">
              <span>${escapeHtml(countLabel)} &middot; ${escapeHtml(entry.status || 'synced')}</span>
              <span>${escapeHtml(timeStr)}</span>
            </div>
            <div class="synclog-sql">${escapeHtml(sql)}</div>
          </article>
        `;
      })
      .join('');
  }

  function renderLedgerUI(ledgerState) {
    const customers = ledgerState.customers || [];
    const transactions = ledgerState.transactions || [];
    const reminders = ledgerState.reminders || [];
    const overdue = ledger.getOverdueReminders();

    // Ensure selectedCustomerId points to a valid customer
    if (!selectedCustomerId || !customers.some((c) => c.id === selectedCustomerId)) {
      selectedCustomerId = customers.length > 0 ? customers[0].id : null;
    }

    // Tab counts & KPIs
    if (el.countCustomers) el.countCustomers.textContent = String(customers.length);
    if (el.countReminders) {
      const openCount = reminders.filter((r) => r.status === 'open').length;
      el.countReminders.textContent = String(openCount);
    }
    if (el.summaryTotalOutstanding) {
      el.summaryTotalOutstanding.textContent = formatRs(ledger.getTotalOutstanding());
    }
    if (el.summaryCustomerCount) el.summaryCustomerCount.textContent = String(customers.length);
    if (el.summaryTxnCount) el.summaryTxnCount.textContent = String(transactions.length);
    if (el.summaryOverdueCount) el.summaryOverdueCount.textContent = String(overdue.length);

    renderCustomerList(customers);
    renderStatement(customers);
    renderReminders(customers, reminders, overdue);

    // Re-evaluate NL preview in case customer list changed
    if (el.nlInput && el.nlInput.value.trim()) {
      updateNLPreview(el.nlInput.value);
    }
  }

  function renderCustomerList(customers) {
    if (!el.customerList) return;
    const query = searchQuery.trim().toLowerCase();
    const filtered = query
      ? customers.filter(
          (c) =>
            c.name.toLowerCase().includes(query) ||
            String(c.phone || '').toLowerCase().includes(query)
        )
      : customers;

    if (filtered.length === 0) {
      el.customerList.innerHTML = `
        <div class="empty-state">
          <p>No matching customers found. Add a customer above or clear your search filter.</p>
        </div>
      `;
      return;
    }

    el.customerList.innerHTML = filtered
      .map((c) => {
        const balance = ledger.getCustomerBalance(c.id);
        const balanceClass = balance > 0 ? 'balance-owed' : 'balance-settled';
        const balanceLabel = balance > 0 ? 'Udhaar Owed' : balance < 0 ? 'Advance Credit' : 'Settled';
        const syncPill = c.synced
          ? '<span class="pill pill-synced">Synced</span>'
          : '<span class="pill pill-pending">Local Only</span>';

        return `
          <article class="customer-row" data-customer-id="${escapeHtml(c.id)}">
            <div class="customer-info">
              <div class="customer-name-line">
                <span class="customer-name">${escapeHtml(c.name)}</span>
                ${syncPill}
              </div>
              <span class="customer-meta">${escapeHtml(c.phone || 'No phone number')}</span>
            </div>

            <div class="customer-balance-block">
              <span class="balance-label">${escapeHtml(balanceLabel)}</span>
              <span class="balance-amount ${balanceClass}">${escapeHtml(formatRs(balance))}</span>
            </div>

            <div class="customer-actions">
              <button type="button" class="btn btn-credit btn-sm" data-action="credit" data-id="${escapeHtml(c.id)}">+ Credit</button>
              <button type="button" class="btn btn-payment btn-sm" data-action="payment" data-id="${escapeHtml(c.id)}">+ Payment</button>
              <button type="button" class="btn btn-ghost btn-sm" data-action="statement" data-id="${escapeHtml(c.id)}">Statement</button>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function renderStatement(customers) {
    if (!el.statementSelect || !el.statementTbody || !el.statementSummary) return;

    el.statementSelect.innerHTML = customers
      .map(
        (c) =>
          `<option value="${escapeHtml(c.id)}" ${c.id === selectedCustomerId ? 'selected' : ''}>${escapeHtml(
            c.name
          )} (${escapeHtml(formatRs(ledger.getCustomerBalance(c.id)))})</option>`
      )
      .join('');

    const customer = customers.find((c) => c.id === selectedCustomerId);
    if (!customer) {
      el.statementSummary.innerHTML = '';
      el.statementTbody.innerHTML = `<tr><td colspan="6" class="empty-state">Select a customer to view their statement.</td></tr>`;
      return;
    }

    const balance = ledger.getCustomerBalance(customer.id);
    const balanceClass = balance > 0 ? 'balance-owed' : 'balance-settled';
    el.statementSummary.innerHTML = `
      <div>
        <span class="balance-label">Current Balance</span>
        <div class="balance-amount ${balanceClass}">${escapeHtml(formatRs(balance))}</div>
      </div>
      <button type="button" class="btn btn-credit btn-sm" data-stmt-action="credit" data-id="${escapeHtml(customer.id)}">+ Credit</button>
      <button type="button" class="btn btn-payment btn-sm" data-stmt-action="payment" data-id="${escapeHtml(customer.id)}">+ Payment</button>
    `;

    const statement = ledger.getCustomerStatement(customer.id);
    if (statement.length === 0) {
      el.statementTbody.innerHTML = `<tr><td colspan="6" class="empty-state">No transactions recorded yet for ${escapeHtml(customer.name)}.</td></tr>`;
      return;
    }

    el.statementTbody.innerHTML = statement
      .map((txn) => {
        const isCredit = txn.type === 'credit';
        const typeBadge = isCredit
          ? '<span class="pill pill-credit">Credit</span>'
          : '<span class="pill pill-payment">Payment</span>';
        const signedAmt = `${isCredit ? '+' : '-'}${formatRs(txn.amount)}`;
        const runningText =
          typeof txn.runningBalance === 'number' ? formatRs(txn.runningBalance) : 'â€”';
        const syncBadge = txn.synced
          ? '<span class="pill pill-synced">Synced</span>'
          : '<span class="pill pill-pending">Unsynced</span>';

        return `
          <tr>
            <td class="mono">${escapeHtml(txn.txn_date || '')}</td>
            <td>${typeBadge}</td>
            <td>${escapeHtml(txn.item_note || 'â€”')}</td>
            <td class="num ${isCredit ? 'balance-owed' : 'balance-settled'}">${escapeHtml(signedAmt)}</td>
            <td class="num">${escapeHtml(runningText)}</td>
            <td>${syncBadge}</td>
          </tr>
        `;
      })
      .join('');
  }

  function renderReminders(customers, reminders, overdueList) {
    if (!el.reminderList) return;
    if (reminders.length === 0) {
      el.reminderList.innerHTML = `<div class="empty-state"><p>No reminders scheduled.</p></div>`;
      return;
    }

    const customerMap = new Map(customers.map((c) => [c.id, c]));
    const overdueMap = new Map(overdueList.map((r) => [r.id, r]));

    // Show open reminders first, sorted by due_date
    const sorted = reminders.slice().sort((a, b) => {
      if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
      return String(a.due_date).localeCompare(String(b.due_date));
    });

    el.reminderList.innerHTML = sorted
      .map((r) => {
        const customer = customerMap.get(r.customer_id);
        const name = customer ? customer.name : 'Unknown Customer';
        const balance = ledger.getCustomerBalance(r.customer_id);
        const overdueInfo = overdueMap.get(r.id);
        const isDone = r.status === 'done';

        const statusBadge = isDone
          ? '<span class="pill pill-payment">Done</span>'
          : overdueInfo
            ? `<span class="pill pill-credit">Overdue (${overdueInfo.daysOverdue}d)</span>`
            : '<span class="pill pill-pending">Upcoming</span>';

        const syncBadge = r.synced
          ? '<span class="pill pill-synced">Synced</span>'
          : '<span class="pill pill-pending">Unsynced</span>';

        return `
          <article class="reminder-card ${isDone ? 'reminder-done' : ''}">
            <div class="reminder-info">
              <div class="reminder-title">
                <span>${escapeHtml(name)}</span>
                ${statusBadge}
                ${syncBadge}
              </div>
              <div class="reminder-meta">
                Due: <span class="mono">${escapeHtml(r.due_date)}</span>
                &middot; Current Balance: <strong class="mono">${escapeHtml(formatRs(balance))}</strong>
              </div>
            </div>
            <button type="button" class="btn ${isDone ? 'btn-ghost' : 'btn-primary'} btn-sm" data-reminder-toggle="${escapeHtml(r.id)}">
              ${isDone ? 'Reopen' : 'Mark Done'}
            </button>
          </article>
        `;
      })
      .join('');
  }

  // ==========================================================================
  // Natural Language Quick Entry (Section 5.2)
  // ==========================================================================

  function updateNLPreview(rawText) {
    const trimmed = String(rawText || '').trim();
    if (!trimmed) {
      currentParsedNL = null;
      if (el.nlPreview) el.nlPreview.hidden = true;
      return;
    }

    const { customers } = ledger.getState();
    const parsed = parseLedgerEntry(trimmed, customers);
    currentParsedNL = parsed;

    if (!el.nlPreview) return;
    el.nlPreview.hidden = false;
    el.nlPreview.classList.toggle('nl-invalid', !parsed.valid);

    const customerBadge = parsed.matchedCustomerId
      ? '<span class="pill pill-synced">Existing</span>'
      : parsed.customerName
        ? '<span class="pill pill-pending">New Customer</span>'
        : '';

    el.nlPrevCustomer.innerHTML = parsed.customerName
      ? `${escapeHtml(parsed.customerName)} ${customerBadge}`
      : 'Not detected';

    el.nlPrevType.innerHTML =
      parsed.type === 'payment'
        ? '<span class="pill pill-payment">Payment</span>'
        : parsed.type === 'credit'
          ? '<span class="pill pill-credit">Credit (Udhaar)</span>'
          : 'â€”';

    el.nlPrevAmount.textContent = parsed.amount ? formatRs(parsed.amount) : 'â€”';
    el.nlPrevNote.textContent = parsed.item_note || 'â€”';

    const pct = Math.round((Number(parsed.confidence) || 0) * 100);
    el.nlPrevConfidence.textContent = parsed.valid
      ? `Rule-based parser confidence: ${pct}% â€” review and confirm to save.`
      : 'Include a customer name and amount (e.g., "Ali took flour for 500" or "Fatima paid 1200").';

    el.nlConfirmBtn.disabled = !parsed.valid;
  }

  function confirmNLEntry() {
    if (!currentParsedNL || !currentParsedNL.valid) return;

    try {
      let customerId = currentParsedNL.matchedCustomerId;
      let customerName = currentParsedNL.customerName;

      if (!customerId) {
        const created = ledger.addCustomer({ name: customerName, phone: '' });
        customerId = created.id;
        customerName = created.name;
      }

      ledger.recordTransaction({
        customer_id: customerId,
        type: currentParsedNL.type,
        amount: currentParsedNL.amount,
        item_note: currentParsedNL.item_note,
        txn_date: getTodayISO(),
      });

      const isOffline = syncHook.getState().isOffline;
      const typeWord = currentParsedNL.type === 'payment' ? 'Payment' : 'Credit';
      showToast(
        `${typeWord} of ${formatRs(currentParsedNL.amount)} saved for ${customerName}${
          isOffline ? ' (stored offline â€” pending sync)' : ' (ready to sync)'
        }.`,
        isOffline ? 'warn' : 'success'
      );

      el.nlInput.value = '';
      updateNLPreview('');
    } catch (err) {
      showToast(err.message || 'Could not save parsed entry.', 'error');
    }
  }

  // ==========================================================================
  // Quick Transaction Drawer & Tabs
  // ==========================================================================

  function openQuickTxnForm(customerId, type) {
    const { customers } = ledger.getState();
    const customer = customers.find((c) => c.id === customerId);
    if (!customer || !el.quickTxnForm) return;

    const isPayment = type === 'payment';
    el.quickTxnForm.hidden = false;
    el.quickTxnForm.classList.toggle('mode-payment', isPayment);
    el.quickTxnTitle.textContent = `${isPayment ? 'Record Payment from' : 'Record Credit (Udhaar) for'} ${customer.name}`;
    el.quickTxnCustomerId.value = customer.id;
    el.quickTxnType.value = isPayment ? 'payment' : 'credit';
    el.quickTxnAmount.value = '';
    el.quickTxnNote.value = '';
    el.quickTxnDate.value = getTodayISO();
    el.quickTxnSubmit.textContent = isPayment ? 'Save Payment' : 'Save Credit';

    switchTab('customers');
    el.quickTxnAmount.focus();
  }

  function closeQuickTxnForm() {
    if (el.quickTxnForm) el.quickTxnForm.hidden = true;
  }

  function switchTab(tabName) {
    activeTab = tabName;
    const buttons = document.querySelectorAll('.ledger-tabs .tab-btn');
    buttons.forEach((btn) => {
      const isMatch = btn.dataset.tab === tabName;
      btn.classList.toggle('active', isMatch);
      btn.setAttribute('aria-selected', String(isMatch));
    });

    const panels = ['customers', 'statement', 'reminders', 'synclog'];
    panels.forEach((name) => {
      const panel = document.getElementById(`panel-${name}`);
      if (!panel) return;
      const isMatch = name === tabName;
      panel.hidden = !isMatch;
      panel.classList.toggle('active', isMatch);
    });
  }

  // ==========================================================================
  // Interactive PostgreSQL Schema Explorer
  // ==========================================================================

  function renderSchemaTab(key) {
    activeSchemaTab = key;
    const spec = SCHEMA_SPECS[key] || SCHEMA_SPECS.customers;

    document.querySelectorAll('.schema-tab').forEach((btn) => {
      const isMatch = btn.dataset.schema === key;
      btn.classList.toggle('active', isMatch);
      btn.setAttribute('aria-selected', String(isMatch));
    });

    const columnsTable =
      spec.columns.length > 0
        ? `
          <div class="table-wrap">
            <table class="ledger-table">
              <thead>
                <tr>
                  <th>Column</th>
                  <th>Type &amp; Constraints</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                ${spec.columns
                  .map(
                    (col) => `
                  <tr>
                    <td class="mono"><strong>${escapeHtml(col.name)}</strong></td>
                    <td class="mono">${escapeHtml(col.type)}</td>
                    <td>${escapeHtml(col.notes)}</td>
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        `
        : '';

    el.schemaBody.innerHTML = `
      <div class="schema-meta">
        <div>
          <h3>${escapeHtml(spec.title)}</h3>
          <p>${escapeHtml(spec.description)}</p>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" data-copy-sql="${escapeHtml(key)}">Copy SQL</button>
      </div>
      ${columnsTable}
      <div class="sql-block"><pre>${escapeHtml(spec.sql)}</pre></div>
    `;
  }

  // ==========================================================================
  // Event Listeners
  // ==========================================================================

  // Mobile Menu
  if (el.mobileMenuBtn && el.mainNav) {
    el.mobileMenuBtn.addEventListener('click', () => {
      const isOpen = el.mainNav.classList.toggle('is-open');
      el.mobileMenuBtn.setAttribute('aria-expanded', String(isOpen));
    });

    el.mainNav.addEventListener('click', (e) => {
      if (e.target.closest('a')) {
        el.mainNav.classList.remove('is-open');
        el.mobileMenuBtn.setAttribute('aria-expanded', 'false');
      }
    });
  }

  // Offline / Airplane Mode Toggle
  if (el.offlineToggle) {
    el.offlineToggle.addEventListener('change', (e) => {
      const offline = Boolean(e.target.checked);
      syncHook.setSimulatedOffline(offline);
      showToast(
        offline
          ? 'Airplane Mode enabled. All ledger reads and writes now run 100% locally.'
          : 'Back online! Unsynced local rows will upload using duplicate-safe upserts.',
        offline ? 'warn' : 'success'
      );
    });
  }

  // Manual Sync Trigger
  async function handleManualSync() {
    const result = await syncHook.syncNow();
    if (!result.ok) {
      if (result.reason === 'offline') {
        showToast('Cannot sync while Airplane Mode is active. Turn off Airplane Mode first.', 'warn');
      }
      return;
    }
    if (result.count > 0) {
      showToast(`Synced ${result.count} local record(s) to Cloud PostgreSQL with zero duplicates.`, 'success');
    } else {
      showToast('All local PostgreSQL records are already synced with the cloud.', 'success');
    }
  }

  if (el.syncNowBtn) el.syncNowBtn.addEventListener('click', handleManualSync);
  if (el.synclogTriggerBtn) el.synclogTriggerBtn.addEventListener('click', handleManualSync);

  // Reset Demo
  if (el.resetDemoBtn) {
    el.resetDemoBtn.addEventListener('click', () => {
      ledger.resetDemo();
      closeQuickTxnForm();
      el.nlInput.value = '';
      updateNLPreview('');
      showToast('Demo ledger reset to realistic sample shopkeeper data.', 'success');
    });
  }

  // Natural Language Entry
  if (el.nlInput) {
    el.nlInput.addEventListener('input', (e) => updateNLPreview(e.target.value));
    el.nlInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && currentParsedNL && currentParsedNL.valid) {
        e.preventDefault();
        confirmNLEntry();
      }
    });
  }

  if (el.nlClearBtn) {
    el.nlClearBtn.addEventListener('click', () => {
      el.nlInput.value = '';
      updateNLPreview('');
      el.nlInput.focus();
    });
  }

  if (el.nlConfirmBtn) {
    el.nlConfirmBtn.addEventListener('click', confirmNLEntry);
  }

  if (el.nlChipsContainer) {
    el.nlChipsContainer.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-nl-example]');
      if (!chip) return;
      const sample = chip.dataset.nlExample || '';
      el.nlInput.value = sample;
      updateNLPreview(sample);
      el.nlInput.focus();
    });
  }

  // Ledger Tabs
  if (el.tabsContainer) {
    el.tabsContainer.addEventListener('click', (e) => {
      const btn = e.target.closest('.tab-btn[data-tab]');
      if (!btn) return;
      switchTab(btn.dataset.tab);
    });
  }

  // Search Customers
  if (el.customerSearch) {
    el.customerSearch.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      renderCustomerList(ledger.getState().customers);
    });
  }

  // Add Customer Form
  if (el.addCustomerForm) {
    el.addCustomerForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = el.newCustomerName.value.trim();
      const phone = el.newCustomerPhone.value.trim();
      if (!name) {
        showToast('Please enter a customer name.', 'error');
        el.newCustomerName.focus();
        return;
      }
      try {
        const created = ledger.addCustomer({ name, phone });
        el.newCustomerName.value = '';
        el.newCustomerPhone.value = '';
        selectedCustomerId = created.id;
        showToast(`Customer "${created.name}" added locally (UUID assigned).`, 'success');
      } catch (err) {
        showToast(err.message || 'Could not add customer.', 'error');
      }
    });
  }

  // Customer Row Action Delegation
  if (el.customerList) {
    el.customerList.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-action]');
      if (!btn) return;
      const { action, id } = btn.dataset;
      if (action === 'credit' || action === 'payment') {
        openQuickTxnForm(id, action);
      } else if (action === 'statement') {
        selectedCustomerId = id;
        renderStatement(ledger.getState().customers);
        switchTab('statement');
      }
    });
  }

  // Statement Action Delegation & Selector
  if (el.statementSelect) {
    el.statementSelect.addEventListener('change', (e) => {
      selectedCustomerId = e.target.value;
      renderStatement(ledger.getState().customers);
    });
  }

  if (el.statementSummary) {
    el.statementSummary.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-stmt-action]');
      if (!btn) return;
      openQuickTxnForm(btn.dataset.id, btn.dataset.stmtAction);
    });
  }

  // Quick Transaction Submit & Cancel
  if (el.quickTxnCancel) {
    el.quickTxnCancel.addEventListener('click', closeQuickTxnForm);
  }

  if (el.quickTxnForm) {
    el.quickTxnForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const customer_id = el.quickTxnCustomerId.value;
      const type = el.quickTxnType.value;
      const amount = Number(el.quickTxnAmount.value);
      const item_note = el.quickTxnNote.value.trim();
      const txn_date = el.quickTxnDate.value || getTodayISO();

      if (!Number.isFinite(amount) || amount <= 0) {
        showToast('Amount must be greater than 0.', 'error');
        el.quickTxnAmount.focus();
        return;
      }

      try {
        ledger.recordTransaction({ customer_id, type, amount, item_note, txn_date });
        closeQuickTxnForm();
        const isOffline = syncHook.getState().isOffline;
        showToast(
          `${type === 'payment' ? 'Payment' : 'Credit'} of ${formatRs(amount)} recorded${
            isOffline ? ' offline (pending sync)' : ' locally'
          }.`,
          isOffline ? 'warn' : 'success'
        );
      } catch (err) {
        showToast(err.message || 'Could not record transaction.', 'error');
      }
    });
  }

  // Reminders Toggle Delegation
  if (el.reminderList) {
    el.reminderList.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-reminder-toggle]');
      if (!btn) return;
      try {
        const updated = ledger.toggleReminderStatus(btn.dataset.reminderToggle);
        showToast(
          `Reminder marked as ${updated.status === 'done' ? 'Done' : 'Open'}.`,
          'success'
        );
      } catch (err) {
        showToast(err.message || 'Could not update reminder.', 'error');
      }
    });
  }

  // Schema Explorer Tabs & Copy SQL
  if (el.schemaTabs) {
    el.schemaTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('.schema-tab[data-schema]');
      if (!btn) return;
      renderSchemaTab(btn.dataset.schema);
    });
  }

  if (el.schemaBody) {
    el.schemaBody.addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-copy-sql]');
      if (!btn) return;
      const spec = SCHEMA_SPECS[btn.dataset.copySql];
      if (!spec) return;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(spec.sql);
          const original = btn.textContent;
          btn.textContent = 'Copied!';
          setTimeout(() => {
            btn.textContent = original;
          }, 1600);
        }
      } catch {
        // Ignore clipboard errors in restricted contexts
      }
    });
  }

  // ==========================================================================
  // Subscribe & Initial Render
  // ==========================================================================

  ledger.subscribe(renderLedgerUI);
  syncHook.subscribe(renderSyncUI);

  renderLedgerUI(ledger.getState());
  renderSyncUI(syncHook.getState());
  renderSchemaTab(activeSchemaTab);

  // ==========================================================================
  // Floating Scroll Section Dock & Dark-Section Logo Contrast
  // ==========================================================================

  initLandingMotion();

  // ==========================================================================
  // PWA Service Worker Registration
  // ==========================================================================

  registerServiceWorker(el.swStatusBadge, el.swStatusText);
}


function registerServiceWorker(badgeEl, textEl) {
  if (!('serviceWorker' in navigator)) {
    if (textEl) textEl.textContent = 'Service Worker: Not supported';
    return;
  }

  if (window.location.protocol === 'file:') {
    if (textEl) textEl.textContent = 'Service Worker: Serve via HTTP/HTTPS to activate';
    return;
  }

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js')
      .then((reg) => {
        if (badgeEl) badgeEl.classList.add('sw-ready');
        if (textEl) {
          textEl.textContent = reg.active
            ? 'PWA Offline Cache: Active'
            : 'PWA Offline Cache: Registered';
        }
      })
      .catch(() => {
        if (textEl) textEl.textContent = 'Service Worker: Registration unavailable';
      });
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}
