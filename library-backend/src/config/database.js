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

const pool = new Pool({
  host: resolveDbHost(),
  port: process.env.DB_PORT,
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
});

pool.on('error', (error) => {
  console.error('PostgreSQL pool error:', error?.code || 'UNKNOWN', error?.message || '(empty message)');
});

module.exports = pool;
