PROJECT PROPOSAL
Udhaar Khata
An offline-first credit ledger for small shops, built on PostgreSQL
Field	Details
Student name	[Your name]
Registration / ID	[Your ID]
Course	Forward Deployed Engineering (AI)
Supervisor	[Supervisor's name]
Date	December 2026
Project type	Offline-first web application (PWA) with cloud sync

1. Abstract
Small shops in towns and villages record customer credit ("udhaar") in paper notebooks. Entries get lost, amounts are disputed, and the shopkeeper has no quick way to see who owes what. Udhaar Khata is a simple web app that lets a shopkeeper record credit and repayments from a phone, even with no internet connection, and shows each customer's balance instantly.
The app stores data in a PostgreSQL database running inside the browser (PGlite), so it works fully offline. When a connection is available, new records are synchronised to a cloud PostgreSQL database (Neon serverless free tier) for backup and for use on more than one device. Both sides use the same SQL schema, which keeps the design simple.
2. Problem Statement
Many small shopkeepers sell on credit and track it by hand. This causes:
•	Lost or damaged notebooks, with no backup.
•	Arithmetic mistakes and disputes over amounts owed.
•	No overview of total money outstanding or which customers are overdue.
•	Existing digital ledger apps that need a reliable internet connection and an account, which is a problem in areas with weak or no network.
3. Objectives
1.	Build a ledger app that records credit and payments in a few taps.
2.	Make every core feature work with no internet connection.
3.	Synchronise data automatically to a cloud PostgreSQL database when a connection returns, without losing or duplicating records.
4.	Run on an ordinary Android phone browser, with no hardware and no paid services.
5.	Test the app with at least one real shopkeeper and report measured results.
4. Scope
In scope
•	Customer list, credit entries, payment entries, running balances.
•	Offline use as an installable Progressive Web App (PWA).
•	One-way and two-way sync with a cloud PostgreSQL database.
•	Simple reports: total outstanding, per-customer statement, overdue list.
Out of scope
•	Payment processing, banking integration, or handling real money transfers.
•	Multi-shop accounts with complex permissions.
•	Tax, invoicing, or full accounting features.
5. Proposed Solution
5.1 Core features
Feature	Description
Add customer	Name and optional phone number.
Record credit (udhaar)	Customer, amount, optional item note, date.
Record payment	Reduces the customer's balance.
Balance view	Current balance per customer and total outstanding.
Customer statement	Full history of credits and payments for one customer.
Reminders list	Customers whose balance has been outstanding longer than a set number of days.
Offline mode	All of the above work with no connection.
Sync	Unsent records upload automatically when the device is online.

5.2 Optional extension: natural-language entry
As an optional AI component, the shopkeeper could type or paste a short sentence such as "Ali took flour for 500" and the app would extract the customer name, amount and item to pre-fill the entry form. The user always confirms before saving. A simple rule-based parser is the baseline; a language model is used only if time allows. This extension is not required for the core system to work.
6. System Architecture
The app follows an offline-first design: the phone is the primary data store, and the cloud is a backup and sync target.
Layer	Offline mode	Online mode
Interface	PWA (HTML, JavaScript) served from the device cache via a Service Worker	Same PWA, loaded from static hosting (GitHub Pages or Netlify)
Database	PGlite: PostgreSQL running in the browser, saved to the device	Cloud PostgreSQL (Neon serverless free tier)
Data flow	All reads and writes go to the local database	Unsynced rows are pushed to the cloud; changes from other devices are pulled
Network need	None after first load	Only during sync

6.1 Technology stack
Component	Tool (all free)
Front end	HTML, CSS, JavaScript (optionally React)
Offline support	PWA with a Service Worker
Local database	PGlite (PostgreSQL compiled to WebAssembly)
Cloud database	PostgreSQL on Neon (free tier)
Hosting	GitHub Pages or Netlify
Database inspection	DBeaver (connects to the cloud PostgreSQL during development)
Version control	Git and GitHub

7. Database Design
The same three tables exist locally and in the cloud. Primary keys are UUIDs generated on the device, so records created offline never clash with records from other devices.
Table: customers
Column	Type	Notes
id	UUID, primary key	Generated on the device
name	TEXT, not null	Customer name
phone	TEXT	Optional
created_at	TIMESTAMPTZ	Default now()
updated_at	TIMESTAMPTZ	Updated on every edit; used for sync
synced	BOOLEAN	False until uploaded (local only)

Table: transactions
Column	Type	Notes
id	UUID, primary key	Generated on the device
customer_id	UUID, foreign key	References customers(id)
type	TEXT	'credit' or 'payment' (CHECK constraint)
amount	NUMERIC(12,2)	Must be greater than 0
item_note	TEXT	Optional description
txn_date	DATE	Date of the transaction
created_at	TIMESTAMPTZ	Default now()
synced	BOOLEAN	False until uploaded (local only)

Table: reminders
Column	Type	Notes
id	UUID, primary key	Generated on the device
customer_id	UUID, foreign key	References customers(id)
due_date	DATE	When to follow up
status	TEXT	'open' or 'done'
synced	BOOLEAN	False until uploaded (local only)

A customer's balance is calculated, not stored, so it cannot drift out of date:
SELECT customer_id, SUM(CASE WHEN type = 'credit' THEN amount ELSE -amount END) AS balance FROM transactions GROUP BY customer_id;
8. Offline and Online Synchronisation
The sync design is deliberately simple, because sync is the hardest part of any offline-first system.
1.	Every record created or edited offline is saved locally with synced = false.
2.	When the device detects a connection, the app uploads all unsynced rows to the cloud database using an upsert (INSERT ... ON CONFLICT (id) DO UPDATE). Because the same id always maps to the same row, a retry after a dropped connection cannot create duplicates.
3.	After a successful upload, the rows are marked synced = true.
4.	The app then downloads rows changed on other devices since the last sync, using updated_at.
Conflict handling: transactions are append-only (a mistake is corrected by adding a new entry, not by editing), so they never conflict. For customer details edited on two devices, the most recent updated_at wins.
Online options considered
Option	Advantage	Limitation
Neon (free tier)	Serverless PostgreSQL, simple to connect, standard Postgres driver	Needs a lightweight API layer in front of it
Docker PostgreSQL (local)	100% local, instant DBeaver inspection, zero cloud limits	Runs on the host machine or local network
Local PostgreSQL on a laptop	Fully offline, no account needed	Works only on that computer, not on phones
Sync engine (e.g. ElectricSQL)	Automatic two-way sync with PGlite	Extra complexity; better as a later improvement

Recommended: PGlite on the device with Neon (free-tier serverless PostgreSQL) as the cloud database, using the simple sync method above.
9. Implementation Plan
Week	Task	Output
1	Requirements and field research	Interview 2 to 3 shopkeepers; confirm what they record and how
2	Database design	Final schema in PostgreSQL; sample data
3	Core app	Customers, credit, payment, balance screens using PGlite
4	Offline support	Service Worker, installable PWA, tested with network off
5	Cloud sync	Neon PostgreSQL database, upload and download sync, duplicate-safe upserts
6	Testing and report	Test with a real shop; measure results; final report and demo

10. Evaluation Plan
Measure	Method
Time to record one entry	Time 20 entries on a phone and compare with writing in a notebook. Target: under 15 seconds per entry (to be validated).
Balance accuracy	Re-enter 50 past notebook entries and check every balance against a manual calculation.
Offline correctness	Switch the phone to airplane mode, add entries, reconnect, and confirm all records reach the cloud with no loss or duplicates.
Sync reliability	Interrupt the connection during sync and confirm a retry produces no duplicates.
User feedback	Short interview with at least one shopkeeper after one week of use.

11. Risks and Mitigation
Risk	Mitigation
PGlite is relatively new and may be slow on older phones	Test early on a low-end phone; fall back to IndexedDB (Dexie.js) with the same data model if needed
Sync bugs cause duplicate or missing records	UUID keys, idempotent upserts, and a dedicated sync test plan
Browser storage can be cleared by the user	Regular cloud backup and a visible "last synced" indicator
Shopkeeper unfamiliar with apps	Keep the interface to a few large buttons; test with a real user
Free cloud tier limits	Keep data small; document the limits; allow switching provider

12. Expected Outcomes
•	A working installable web app that a shopkeeper can use with no internet connection.
•	A PostgreSQL schema and a documented offline-to-cloud sync method.
•	Measured results from real use, showing time saved and balance accuracy.
•	A final report and live demo for the course.
13. Relevance to Forward Deployed Engineering
This project follows the forward deployed engineering approach: start from a real customer's workflow, build a working solution inside their constraints (weak connectivity, low-cost phones, no budget), integrate it with an existing data system (PostgreSQL), and measure the result against the way the work was done before.
