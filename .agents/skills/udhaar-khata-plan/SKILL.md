---
name: udhaar-khata-plan
description: Project roadmap, 6-week implementation schedule, evaluation metrics, and risk mitigations for the Udhaar Khata offline-first credit ledger. Use when planning milestones, designing tests, evaluating performance, or reviewing project scope and risks.
---

# Udhaar Khata — Implementation Plan, Evaluation & Risks

## 1. Objectives & Scope
- **Objectives**:
  1. Record credit (`udhaar`) and payments in a few taps.
  2. Make every core feature work with no internet connection.
  3. Sync automatically to cloud PostgreSQL when online without losing or duplicating records.
  4. Run on an ordinary Android phone browser with zero hardware and zero paid services.
  5. Test with at least one real shopkeeper and report measured results.
- **In Scope**: Customer list, credit/payment entries, calculated running balances, installable PWA offline mode, one-way/two-way cloud PostgreSQL sync, simple reports (total outstanding, per-customer statement, overdue reminders list).
- **Optional Extension**: Natural-language entry (e.g., `"Ali took flour for 500"`) using a rule-based parser baseline (LLM only if time allows) that pre-fills the form and always requires user confirmation before saving.
- **Out of Scope**: Payment processing, banking/money transfers, multi-shop permissions, tax/invoicing, full accounting.

## 2. 6-Week Implementation Plan

| Week | Task | Expected Output |
| :--- | :--- | :--- |
| **Week 1** | Requirements & field research | Interview 2–3 shopkeepers; confirm what they record and how. |
| **Week 2** | Database design | Final 3-table PostgreSQL schema (`customers`, `transactions`, `reminders`); sample data. |
| **Week 3** | Core app | Customers, credit, payment, and balance screens powered by local PGlite. |
| **Week 4** | Offline support | Service Worker, installable PWA manifest, verified with network turned off. |
| **Week 5** | Cloud sync | Neon Serverless PostgreSQL setup, upload/download sync, duplicate-safe idempotent upserts. |
| **Week 6** | Testing & report | Real shopkeeper field test, measured evaluation results, final report, and live demo. |

## 3. Evaluation Plan & Success Metrics

Run and document all five evaluations before final submission:

1. **Entry Speed (< 15 seconds target)**:
   - Time 20 credit/payment entries on a phone and compare against writing in a paper notebook.
   - Target: **under 15 seconds per entry**.
2. **Balance Accuracy (50-entry audit)**:
   - Re-enter 50 historical notebook entries into the app.
   - Verify every customer's calculated balance and total outstanding matches manual calculation with 100% accuracy.
3. **Offline Correctness (Airplane Mode test)**:
   - Switch the phone to airplane mode, add customers and transactions, reconnect to the internet, and verify all records reach cloud PostgreSQL with zero data loss and zero duplicates.
4. **Sync Reliability (Interrupted Sync Retry test)**:
   - Interrupt network connectivity mid-sync, then reconnect and retry sync.
   - Confirm idempotent upserts produce zero duplicate rows in cloud PostgreSQL.
5. **User Feedback**:
   - Conduct a short structured interview with at least one real shopkeeper after one week of use.

## 4. Risks & Mitigations

| Risk | Mitigation |
| :--- | :--- |
| **PGlite slow on older/low-end Android phones** | Benchmark early on a low-end phone; keep fallback option to IndexedDB (Dexie.js) using the same 3-table data model if needed. |
| **Sync bugs cause duplicate or missing records** | Device-generated UUID primary keys, idempotent `ON CONFLICT (id) DO UPDATE` upserts, and dedicated interrupted-sync testing. |
| **User clears browser storage** | Regular automatic cloud backup when online and a prominent `"Last synced"` status indicator in the UI. |
| **Shopkeeper unfamiliar with digital apps** | Limit core UI to a few large, clearly labeled buttons; validate usability with a real shopkeeper. |
| **Free cloud tier limits** | Keep dataset compact, document Neon free-tier compute/storage limits, and keep schema standard PostgreSQL so switching providers (e.g., local Docker or self-hosted Postgres) is straightforward. |
