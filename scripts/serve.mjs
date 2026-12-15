import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Load local .env if present (without extra dependencies)
function loadDotEnv() {
  const envPath = path.join(root, '.env');
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, 'utf8').replace(/^\uFEFF/, '');
  const lines = raw.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadDotEnv();

const port = Number(process.env.PORT || 4173);
let databaseUrl = (process.env.DATABASE_URL || '').trim();
// Handle accidental Neon CLI copy prefix like: psql 'postgresql://...'
if (/^psql\s+/i.test(databaseUrl)) {
  databaseUrl = databaseUrl.replace(/^psql\s+/i, '').trim().replace(/^["']|["']$/g, '');
}

let pgPool = null;
let dbReady = false;
let dbError = null;

async function initPostgres() {
  if (!databaseUrl || databaseUrl.includes('<user>') || databaseUrl.includes('<password>')) {
    console.log('[DB] DATABASE_URL not configured — running in local/simulated sync mode.');
    return;
  }

  try {
    // Validate URL shape without logging credentials
    let parsedUrl;
    try {
      parsedUrl = new URL(databaseUrl);
    } catch {
      throw new Error(
        'Invalid URL format in .env. Make sure DATABASE_URL starts with postgres:// or postgresql://, has no spaces, and URL-encodes special characters in the password (e.g. @ -> %40, # -> %23).'
      );
    }

    const isLocalHost =
      parsedUrl.hostname === 'localhost' || parsedUrl.hostname === '127.0.0.1';

    // Strip sslmode from query string so pg respects our explicit ssl option (avoids managed-PG CA error & pg SSL warning)
    parsedUrl.searchParams.delete('sslmode');

    const pgMod = await import('pg');
    const Pool = pgMod.default?.Pool || pgMod.Pool;
    pgPool = new Pool({
      connectionString: parsedUrl.toString(),
      ssl: isLocalHost ? false : { rejectUnauthorized: false },
    });

    // Ensure the 3 core tables exist using db/schema.sql
    const schemaSql = fs.readFileSync(path.join(root, 'db', 'schema.sql'), 'utf8');
    await pgPool.query(schemaSql);
    dbReady = true;
    console.log('[DB] Connected to PostgreSQL and verified Udhaar Khata schema (customers, transactions, reminders).');
  } catch (err) {
    dbError = err.message;
    console.error('[DB] PostgreSQL connection failed (falling back to local mode):', err.message);
  }
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

async function handleApiSync(req, res) {
  let payload;
  try {
    payload = await readJsonBody(req);
  } catch (err) {
    return sendJson(res, 400, { ok: false, error: err.message });
  }

  const customers = Array.isArray(payload.customers) ? payload.customers : [];
  const transactions = Array.isArray(payload.transactions) ? payload.transactions : [];
  const reminders = Array.isArray(payload.reminders) ? payload.reminders : [];

  if (!dbReady || !pgPool) {
    return sendJson(res, 200, {
      ok: true,
      mode: 'simulated',
      message: 'DATABASE_URL not set; sync simulated locally. Add DATABASE_URL in .env to persist to PostgreSQL.',
      synced: {
        customers: customers.length,
        transactions: transactions.length,
        reminders: reminders.length,
        total: customers.length + transactions.length + reminders.length,
      },
    });
  }

  const client = await pgPool.connect();
  try {
    await client.query('BEGIN');

    // 1. Upsert customers first (FK parent) — last-write-wins via updated_at
    for (const c of customers) {
      await client.query(
        `INSERT INTO customers (id, name, phone, created_at, updated_at, synced)
         VALUES ($1, $2, $3, $4, $5, TRUE)
         ON CONFLICT (id) DO UPDATE
         SET name = EXCLUDED.name,
             phone = EXCLUDED.phone,
             updated_at = EXCLUDED.updated_at,
             synced = TRUE
         WHERE EXCLUDED.updated_at >= customers.updated_at`,
        [c.id, c.name, c.phone || null, c.created_at, c.updated_at]
      );
    }

    // 2. Upsert append-only transactions (idempotent ON CONFLICT DO NOTHING)
    for (const t of transactions) {
      await client.query(
        `INSERT INTO transactions (id, customer_id, type, amount, item_note, txn_date, created_at, synced)
         VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)
         ON CONFLICT (id) DO NOTHING`,
        [t.id, t.customer_id, t.type, t.amount, t.item_note || null, t.txn_date, t.created_at]
      );
    }

    // 3. Upsert reminders
    for (const r of reminders) {
      await client.query(
        `INSERT INTO reminders (id, customer_id, due_date, status, synced)
         VALUES ($1, $2, $3, $4, TRUE)
         ON CONFLICT (id) DO UPDATE
         SET due_date = EXCLUDED.due_date,
             status = EXCLUDED.status,
             synced = TRUE`,
        [r.id, r.customer_id, r.due_date, r.status]
      );
    }

    await client.query('COMMIT');
    return sendJson(res, 200, {
      ok: true,
      mode: 'postgres',
      synced: {
        customers: customers.length,
        transactions: transactions.length,
        reminders: reminders.length,
        total: customers.length + transactions.length + reminders.length,
      },
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[API /api/sync] PostgreSQL error:', err.message);
    return sendJson(res, 500, { ok: false, error: err.message });
  } finally {
    client.release();
  }
}

async function handleApiLedger(res) {
  if (!dbReady || !pgPool) {
    return sendJson(res, 200, {
      ok: false,
      mode: 'local-only',
      message: 'Set DATABASE_URL in .env to read live rows from PostgreSQL.',
    });
  }

  try {
    const [customersRes, balancesRes, txnsRes, remindersRes] = await Promise.all([
      pgPool.query('SELECT id, name, phone, created_at, updated_at FROM customers ORDER BY created_at DESC'),
      pgPool.query('SELECT customer_id, balance FROM customer_balances'),
      pgPool.query('SELECT id, customer_id, type, amount, item_note, txn_date, created_at FROM transactions ORDER BY created_at DESC LIMIT 100'),
      pgPool.query('SELECT id, customer_id, due_date, status FROM reminders ORDER BY due_date ASC'),
    ]);
    return sendJson(res, 200, {
      ok: true,
      mode: 'postgres',
      customers: customersRes.rows,
      balances: balancesRes.rows,
      transactions: txnsRes.rows,
      reminders: remindersRes.rows,
    });
  } catch (err) {
    return sendJson(res, 500, { ok: false, error: err.message });
  }
}

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json; charset=utf-8',
  '.sql': 'text/plain; charset=utf-8',
};

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  // API endpoints
  if (urlPath === '/api/health' && req.method === 'GET') {
    return sendJson(res, 200, {
      ok: true,
      mode: dbReady ? 'postgres' : 'local-only',
      database: dbReady ? 'connected' : 'not_configured',
      error: dbError,
    });
  }

  if (urlPath === '/api/sync' && req.method === 'POST') {
    return handleApiSync(req, res);
  }

  if (urlPath === '/api/ledger' && req.method === 'GET') {
    return handleApiLedger(res);
  }

  // Static PWA assets
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const fullPath = path.resolve(root, rel);

  if (!fullPath.startsWith(root) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }

  const ext = path.extname(fullPath).toLowerCase();
  res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'application/octet-stream' });
  fs.createReadStream(fullPath).pipe(res);
});

await initPostgres();

server.listen(port, '127.0.0.1', () => {
  console.log(`Udhaar Khata running at http://127.0.0.1:${port}`);
});
