const { Pool } = require('pg');
require('dotenv').config();

function resolveDbHost() {
  const rawHost = process.env.DB_HOST;
  if (!rawHost || rawHost.trim() === '') {
    return '127.0.0.1';
  }
  // Avoid IPv6 localhost resolution issues on some setups.
  if (rawHost.trim().toLowerCase() === 'localhost') {
    return '127.0.0.1';
  }
  return rawHost.trim();
}

function resolvePassword() {
  const p = process.env.DB_PASSWORD;
  if (p == null || p === '') return p;
  const s = String(p).trim();
  if (
    (s.startsWith('"') && s.endsWith('"')) ||
    (s.startsWith("'") && s.endsWith("'"))
  ) {
    return s.slice(1, -1);
  }
  return s;
}

const pool = new Pool({
  host: resolveDbHost(),
  port: Number(process.env.DB_PORT) || 5432,
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: resolvePassword(),
});

pool.on('error', (error) => {
  console.error('PostgreSQL pool error:', error?.code || 'UNKNOWN', error?.message || '(empty message)');
});

module.exports = pool;
