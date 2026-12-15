# Udhaar Khata — Workspace Rules & Agent Instructions

## Project Description
**Udhaar Khata** (built by SR SOLEH) is an offline-first Progressive Web App (PWA) credit ledger for small shops, built on PostgreSQL. The shopkeeper's phone is the primary data store; cloud PostgreSQL is a backup and multi-device sync target.

## Tech Stack (100% Free & Offline-First)
- **Frontend**: HTML5, **Tailwind CSS v4** (`src/input.css` compiled locally to `styles.css`), modular ES6+ JavaScript (`index.html`, `js/app.js`, `js/motion.js`, `js/hooks/`).
- **Offline Support**: Installable PWA (`manifest.webmanifest`) + Network-First/Cache-Fallback Service Worker (`sw.js`).
- **Local Database**: PGlite (PostgreSQL compiled to WebAssembly) running in the browser.
- **Cloud / Sync Database**: PostgreSQL (local Docker or free-tier **Neon** serverless PostgreSQL).
- **Static Hosting**: GitHub Pages or Netlify (`dist/` output from `npm run build`).
- **Agentic Environment**: Antigravity (`.agents/agents/`, `.agents/skills/`, `.agents/hooks.json`, `.agents/mcp_config.json`).

## Commands (Install / Run / Lint / Build)
- **Install**: No third-party npm packages required (requires Node.js >= 18).
- **Run locally**: `npm start` (serves the PWA at `http://127.0.0.1:4173`).
- **Lint & verify**: `npm run lint` (checks JS/MJS syntax, JSON configs, and DOM ID bindings between `js/app.js` and `index.html`).
- **Build**: `npm run build` (packages all verified static PWA assets into `dist/`).

## Core Architecture Rules
1. **Offline-First Design**: Every core feature (add customer, record credit/payment, view balances/statements, reminders) must work with zero internet connectivity after first load.
2. **Exact 3-Table UUID Schema** (`db/schema.sql`):
   - `customers` (`id` UUID PK, `name` TEXT NOT NULL, `phone` TEXT, `created_at` TIMESTAMPTZ, `updated_at` TIMESTAMPTZ, `synced` BOOLEAN local-only)
   - `transactions` (`id` UUID PK, `customer_id` UUID FK -> `customers(id)`, `type` CHECK IN (`'credit'`, `'payment'`), `amount` NUMERIC(12,2) CHECK > 0, `item_note` TEXT, `txn_date` DATE, `created_at` TIMESTAMPTZ, `synced` BOOLEAN local-only)
   - `reminders` (`id` UUID PK, `customer_id` UUID FK -> `customers(id)`, `due_date` DATE, `status` CHECK IN (`'open'`, `'done'`), `synced` BOOLEAN local-only)
3. **Calculated Balances Only (Never Stored)**: Always compute balances dynamically from `transactions`:
   ```sql
   SELECT customer_id,
          SUM(CASE WHEN type = 'credit' THEN amount ELSE -amount END) AS balance
   FROM transactions
   GROUP BY customer_id;
   ```
4. **Append-Only Transactions**: Never `UPDATE` or `DELETE` existing rows in `transactions`; insert a compensating entry instead. Resolve `customers` conflicts using latest `updated_at`.
5. **Idempotent Sync Protocol**: Upload unsynced rows (`synced = false`) via `INSERT ... ON CONFLICT (id) DO UPDATE`, then mark `synced = true` only after confirmed cloud write.
6. **Natural-Language Entry Safety**: Natural-language parsing (e.g., `"Ali took flour for 500"`) must always pre-fill a preview and require explicit user confirmation before saving.

## Coding Conventions
- **Zero External CDN Dependencies**: Never rely on external font/CSS/JS CDNs so the app loads in 0ms offline.
- **No Inline JS Handlers**: Use clean event delegation in `js/app.js` and escape all user-supplied text via `escapeHtml()` to prevent XSS.
- **Mobile-First Tap Targets**: All interactive buttons and inputs must have at least `44px` tap height and readable contrast.
- **No Secrets in Repo**: Never commit `.env` files, API keys, or database passwords; use `${ENV_VAR}` placeholders in `.agents/mcp_config.json`.
- **Cache Busting**: Whenever modifying `index.html`, `styles.css`, or `js/app.js`, bump `CACHE_NAME` in `sw.js`.

## Definition of Done
A task is complete ONLY when:
1. All requested features work offline and online without console errors.
2. `npm run lint` exits with code `0` (all JS syntax, JSON configs, and DOM bindings pass).
3. `npm run build` exits with code `0` and produces a clean `dist/` bundle.
4. No `.env` or lock files were modified unexpectedly, and no secrets exist in any tracked file.
5. Changes adhere to `.agents/skills/brand-guidelines/SKILL.md`.
