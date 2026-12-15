---
name: udhaar-khata-landing
description: Landing page structure, interactive offline ledger demo requirements, PWA Service Worker verification steps, and mobile-first design guidelines for Udhaar Khata. Use when building or refining the web UI, landing page, interactive demo, or PWA offline assets.
---

# Udhaar Khata — Landing Page, Demo & PWA Guidelines

## 1. Landing Page Structure
Design the landing page to clearly explain Udhaar Khata to shopkeepers, supervisors, and evaluators while letting visitors try the ledger immediately:
1. **Hero Section**:
   - Clear value proposition: *"Offline-first credit ledger for small shops, powered by PostgreSQL."*
   - Primary CTA: **Open Live Ledger / Try Interactive Demo** (and **Install App** PWA prompt when supported).
   - Live status badge showing **Offline-Ready (PWA)** and **Last Synced** indicator.
2. **Problem vs. Solution Summary**:
   - Contrast paper notebook pain points (lost notebooks, arithmetic disputes, no overdue visibility) with Udhaar Khata's instant balances, offline reliability, and cloud backup.
3. **Interactive Ledger Demo** (in-page or direct app view):
   - Pre-seeded with realistic small-shop sample data (e.g., flour, sugar, tea, oil entries).
   - Working actions: **Add Customer**, **Give Credit (Udhaar)**, **Record Payment**, **View Customer Statement**, and **Overdue Reminders**.
   - Optional **Quick Natural-Language Entry** bar (e.g., `"Ali took flour for 500"`) that parses customer, item, and amount into the entry form and requires explicit user confirmation before saving.
4. **Architecture & Sync Explainer**:
   - Concise visual summary of **Phone (PGlite + Service Worker)** <-> **Cloud (Neon Serverless PostgreSQL)** with UUIDs, calculated balances, and duplicate-safe upserts.
5. **Footer**:
   - Course/project metadata (Forward Deployed Engineering (AI)), zero-paid-services stack badges, and GitHub link.

## 2. Design Guidelines (Shopkeeper-First)
- **Mobile-First for Ordinary Android Phones**: Optimize for 360px–430px viewports first, scaling cleanly to desktop.
- **Fast Entry (< 15 seconds)**: Use large, high-contrast tap targets (minimum 44px–48px height), minimal form fields, numeric keypad (`inputmode="decimal"`) for amounts, and clear separation between **Credit (+)** and **Payment (-)** actions.
- **Visual Clarity**:
  - Distinct semantic colors: warm crimson/amber for outstanding credit (`udhaar` owed), emerald green for payments/settled balances, neutral slate/warm paper surfaces for readability in bright shop lighting.
  - Always display **Total Outstanding** at the top of the ledger and a visible **Offline / Online + Last Synced** indicator.
- **Zero Heavy Dependencies**: Keep bundles lightweight so first load over weak mobile networks is fast.

## 3. PWA & Service Worker Verification Steps
Before marking offline support complete, verify every item:
1. **Web App Manifest (`manifest.webmanifest` / `manifest.json`)**:
   - Valid `name`, `short_name`, `start_url`, `display: "standalone"`, `theme_color`, `background_color`, and icons (192x192, 512x512).
2. **Service Worker (`sw.js`)**:
   - Pre-caches app shell (`index.html`, CSS, JS, icons, PGlite WASM/assets) on `install`.
   - Serves cached assets offline on `fetch` so reload works with zero network.
   - Cleans up outdated caches on `activate`.
3. **Offline Verification Checklist**:
   - Load the app once online and verify Service Worker is **activated and running** in Chrome DevTools -> Application -> Service Workers.
   - Toggle **Offline** in DevTools Network tab (and test **Airplane Mode** on a real Android phone).
   - Hard-refresh the page: app shell must load without browser offline error.
   - Add a customer, record a credit and a payment while offline, reload again, and confirm data persists in local storage/PGlite with `synced = false`.
   - Re-enable network and confirm unsynced indicator updates once sync completes.
