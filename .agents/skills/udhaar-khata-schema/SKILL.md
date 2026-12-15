---
name: udhaar-khata-schema
description: PostgreSQL schema specification, dynamic balance calculation SQL, and offline-to-cloud sync protocol for Udhaar Khata (PGlite local + Neon cloud). Use when writing SQL migrations, queries, seed data, or sync logic.
---

# Udhaar Khata — PostgreSQL Schema & Sync Protocol

## 1. Schema Design Rules
- Use the **exact same three tables** in local PGlite and cloud PostgreSQL (Neon).
- All primary keys are **device-generated UUIDs** (`crypto.randomUUID()`) so offline records created on multiple devices never collide.
- The `synced BOOLEAN DEFAULT false` column is **local-only** (used in PGlite to track pending uploads; omit or ignore in cloud tables).
- Never store a `balance` column on `customers`. Balances are always calculated from `transactions`.
- `transactions` is **append-only**: never `UPDATE` or `DELETE` a transaction to fix an error; insert a compensating entry instead.

## 2. Canonical DDL (Local PGlite)

```sql
CREATE TABLE IF NOT EXISTS customers (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  synced BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS transactions (
  id UUID PRIMARY KEY,
  customer_id UUID NOT NULL REFERENCES customers(id),
  type TEXT NOT NULL CHECK (type IN ('credit', 'payment')),
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  item_note TEXT,
  txn_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  synced BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS reminders (
  id UUID PRIMARY KEY,
  customer_id UUID NOT NULL REFERENCES customers(id),
  due_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done')),
  synced BOOLEAN NOT NULL DEFAULT false
);

CREATE INDEX IF NOT EXISTS idx_transactions_customer_id ON transactions(customer_id);
CREATE INDEX IF NOT EXISTS idx_transactions_txn_date ON transactions(txn_date);
CREATE INDEX IF NOT EXISTS idx_reminders_customer_id ON reminders(customer_id);
```

> **Cloud DDL Note**: In cloud PostgreSQL (Neon), create the same tables without the local-only `synced` column (or keep `updated_at` indexed for incremental pulls).

## 3. Balance & Report Queries

### Per-Customer Balance
```sql
SELECT
  c.id,
  c.name,
  c.phone,
  COALESCE(
    SUM(CASE WHEN t.type = 'credit' THEN t.amount WHEN t.type = 'payment' THEN -t.amount ELSE 0 END),
    0
  )::NUMERIC(12,2) AS balance
FROM customers c
LEFT JOIN transactions t ON t.customer_id = c.id
GROUP BY c.id, c.name, c.phone
ORDER BY balance DESC, c.name ASC;
```

### Core Balance Expression (Canonical)
```sql
SELECT customer_id,
       SUM(CASE WHEN type = 'credit' THEN amount ELSE -amount END) AS balance
FROM transactions
GROUP BY customer_id;
```

### Total Outstanding Across Shop
```sql
SELECT COALESCE(
  SUM(CASE WHEN type = 'credit' THEN amount ELSE -amount END),
  0
)::NUMERIC(12,2) AS total_outstanding
FROM transactions;
```

## 4. Offline-to-Cloud Sync Protocol

Follow this exact 4-step cycle when connectivity is available:

1. **Local Write (`synced = false`)**:
   - Every local insert/update writes to PGlite immediately with `synced = false` (and updates `updated_at = now()` for `customers`).
2. **Push Unsynced Rows (Idempotent Upserts)**:
   - Upload in foreign-key dependency order: `customers` first, then `transactions`, then `reminders`.
   - Use idempotent upserts so retries after dropped connections never create duplicates:
     ```sql
     INSERT INTO customers (id, name, phone, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (id) DO UPDATE
     SET name = EXCLUDED.name,
         phone = EXCLUDED.phone,
         updated_at = EXCLUDED.updated_at
     WHERE EXCLUDED.updated_at >= customers.updated_at;
     ```
     ```sql
     INSERT INTO transactions (id, customer_id, type, amount, item_note, txn_date, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (id) DO NOTHING;
     ```
     ```sql
     INSERT INTO reminders (id, customer_id, due_date, status)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (id) DO UPDATE
     SET due_date = EXCLUDED.due_date,
         status = EXCLUDED.status;
     ```
3. **Acknowledge Local Sync**:
   - Only after the cloud confirms success, mark uploaded local rows `synced = true`.
4. **Pull Remote Changes**:
   - Fetch rows changed on other devices since `last_synced_at` (using `updated_at` for `customers` and `created_at` for `transactions`), upsert them into local PGlite with `synced = true`, and update the persisted `last_synced_at` timestamp.

## 5. Conflict Resolution Rules
- **`transactions`**: Append-only, immutable once created -> **zero conflicts**.
- **`customers`**: Last-write-wins based on `updated_at`.
- **`reminders`**: Upsert by `id` (`open` / `done` status).
