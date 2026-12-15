-- ============================================================================
-- Udhaar Khata - PostgreSQL Schema (Local PGlite & Cloud Neon PostgreSQL)
-- Offline-first credit ledger for small shops
-- ============================================================================

-- 1. Customers Table
CREATE TABLE IF NOT EXISTS customers (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL,
    phone TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    synced BOOLEAN NOT NULL DEFAULT FALSE
);

-- 2. Transactions Table (Append-only credit & payment entries)
CREATE TABLE IF NOT EXISTS transactions (
    id UUID PRIMARY KEY,
    customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN ('credit', 'payment')),
    amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    item_note TEXT,
    txn_date DATE NOT NULL DEFAULT CURRENT_DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    synced BOOLEAN NOT NULL DEFAULT FALSE
);

-- 3. Reminders Table (Follow-up dates for overdue balances)
CREATE TABLE IF NOT EXISTS reminders (
    id UUID PRIMARY KEY,
    customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    due_date DATE NOT NULL,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done')),
    synced BOOLEAN NOT NULL DEFAULT FALSE
);

-- ============================================================================
-- Indexes for fast offline queries and sync scans
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_customers_synced
    ON customers (synced)
    WHERE synced = FALSE;

CREATE INDEX IF NOT EXISTS idx_customers_updated_at
    ON customers (updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_transactions_customer_id
    ON transactions (customer_id);

CREATE INDEX IF NOT EXISTS idx_transactions_txn_date
    ON transactions (txn_date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_transactions_synced
    ON transactions (synced)
    WHERE synced = FALSE;

CREATE INDEX IF NOT EXISTS idx_reminders_customer_id
    ON reminders (customer_id);

CREATE INDEX IF NOT EXISTS idx_reminders_status_due_date
    ON reminders (status, due_date);

CREATE INDEX IF NOT EXISTS idx_reminders_synced
    ON reminders (synced)
    WHERE synced = FALSE;

-- ============================================================================
-- Dynamic Balance View (Calculated on read, never stored)
-- ============================================================================

CREATE OR REPLACE VIEW customer_balances AS
SELECT
    customer_id,
    SUM(CASE WHEN type = 'credit' THEN amount ELSE -amount END) AS balance
FROM transactions
GROUP BY customer_id;

-- ============================================================================
-- Documented Idempotent Upsert SQL Statements for Cloud Sync
-- Same UUID primary key ensures safe retries with zero duplicates.
-- ============================================================================

-- Upsert customer (last-write-wins using updated_at):
-- INSERT INTO customers (id, name, phone, created_at, updated_at, synced)
-- VALUES ($1, $2, $3, $4, $5, TRUE)
-- ON CONFLICT (id) DO UPDATE
-- SET name = EXCLUDED.name,
--     phone = EXCLUDED.phone,
--     updated_at = EXCLUDED.updated_at,
--     synced = TRUE
-- WHERE EXCLUDED.updated_at >= customers.updated_at;

-- Upsert transaction (append-only, idempotent retry):
-- INSERT INTO transactions (id, customer_id, type, amount, item_note, txn_date, created_at, synced)
-- VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)
-- ON CONFLICT (id) DO UPDATE
-- SET item_note = EXCLUDED.item_note,
--     synced = TRUE;

-- Upsert reminder (idempotent status/date sync):
-- INSERT INTO reminders (id, customer_id, due_date, status, synced)
-- VALUES ($1, $2, $3, $4, TRUE)
-- ON CONFLICT (id) DO UPDATE
-- SET due_date = EXCLUDED.due_date,
--     status = EXCLUDED.status,
--     synced = TRUE;
