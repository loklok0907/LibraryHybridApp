const pool = require('../config/database');
const bcrypt = require('bcryptjs');

/** Safe substring pattern for ILIKE ... ESCAPE '\\' */
function adminUserSearchPattern(raw) {
  const q = String(raw || '').trim();
  if (!q) {
    return null;
  }
  const escaped = q.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
  return `%${escaped}%`;
}

function buildUsername(lastName, firstName, email) {
  const ln = String(lastName || '').trim();
  const fn = String(firstName || '').trim();
  const combined = `${ln}${fn}`.trim();
  if (combined.length) {
    return combined.slice(0, 50);
  }
  const local = String(email || '').split('@')[0] || 'user';
  return local.slice(0, 50);
}

class User {
  static async create(userData) {
    const {
      last_name,
      first_name,
      email,
      password,
      username: usernameRaw,
      role = 0,
      phone = null,
      id_card_number = null
    } = userData;
    const password_hash = await bcrypt.hash(password, 10);
    const emailNorm = String(email).trim().toLowerCase();
    const usernameTrim = String(usernameRaw || '').trim().slice(0, 50);
    const username = usernameTrim || buildUsername(last_name, first_name, emailNorm);
    const idNorm = id_card_number != null ? String(id_card_number).trim() : null;

    const result = await pool.query(
      `INSERT INTO users (username, last_name, first_name, phone, password_hash, email, id_card_number, role, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 1)
       RETURNING user_id, username, last_name, first_name, phone, email, role, status, created_at,
        mobile_phone, residential_address, id_card_number`,
      [
        username,
        String(last_name).trim(),
        String(first_name).trim(),
        phone,
        password_hash,
        emailNorm,
        idNorm || null,
        role
      ]
    );
    return result.rows[0];
  }

  static async findByEmail(email) {
    const norm = String(email || '').trim().toLowerCase();
    const result = await pool.query('SELECT * FROM users WHERE LOWER(email) = $1', [norm]);
    return result.rows[0];
  }

  static async findByUsername(username) {
    const u = String(username || '').trim();
    if (!u) {
      return undefined;
    }
    const result = await pool.query('SELECT * FROM users WHERE username = $1', [u]);
    return result.rows[0];
  }

  static async findByPhone(phone) {
    const result = await pool.query('SELECT * FROM users WHERE phone = $1', [phone]);
    return result.rows[0];
  }

  /** Exact match on stored id_card_number (caller should pass normalized value). */
  static async findByIdCardNumber(idCard) {
    const s = String(idCard || '').trim();
    if (!s) {
      return undefined;
    }
    const result = await pool.query('SELECT * FROM users WHERE id_card_number = $1', [s]);
    return result.rows[0];
  }

  static async findById(userId) {
    const result = await pool.query(
      `SELECT user_id, username, last_name, first_name, phone, email, role, status, created_at, last_login, avatar_url,
              mobile_phone, residential_address, id_card_number
       FROM users WHERE user_id = $1`,
      [userId]
    );
    return result.rows[0];
  }

  static async updateProfile(userId, profile) {
    const {
      username,
      last_name,
      first_name,
      phone,
      email,
      mobile_phone,
      residential_address,
      id_card_number
    } = profile;

    const emailNorm = String(email).trim().toLowerCase();
    const emailTaken = await pool.query(
      'SELECT user_id FROM users WHERE LOWER(email) = $1 AND user_id <> $2',
      [emailNorm, userId]
    );
    if (emailTaken.rows.length) {
      throw new Error('Email already in use');
    }

    if (phone != null && String(phone).length) {
      const taken = await pool.query(
        'SELECT user_id FROM users WHERE phone = $1 AND user_id <> $2',
        [phone, userId]
      );
      if (taken.rows.length) {
        throw new Error('Phone number already in use');
      }
    }

    const result = await pool.query(
      `UPDATE users SET
        username = $1,
        last_name = $2,
        first_name = $3,
        phone = $4,
        email = $5,
        mobile_phone = $6,
        residential_address = $7,
        id_card_number = $8
      WHERE user_id = $9
      RETURNING user_id, username, last_name, first_name, phone, email, role, status, created_at, last_login, avatar_url,
        mobile_phone, residential_address, id_card_number`,
      [
        username,
        String(last_name).trim(),
        String(first_name).trim(),
        phone || null,
        emailNorm,
        mobile_phone || null,
        residential_address || null,
        id_card_number || null,
        userId
      ]
    );
    return result.rows[0];
  }

  static async updateLastLogin(userId) {
    await pool.query('UPDATE users SET last_login = NOW() WHERE user_id = $1', [userId]);
  }

  static async findAll(limit = 100, offset = 0, searchQuery) {
    const pattern = adminUserSearchPattern(searchQuery);
    const select = `SELECT user_id, username, last_name, first_name, phone, email, id_card_number, mobile_phone,
       role, status, created_at, last_login
       FROM users`;
    const orderBy = 'ORDER BY user_id';

    if (!pattern) {
      const result = await pool.query(`${select} ${orderBy} LIMIT $1 OFFSET $2`, [limit, offset]);
      return result.rows;
    }

    const where = `WHERE (
       email ILIKE $3 ESCAPE '\\'
       OR COALESCE(phone::text, '') ILIKE $3 ESCAPE '\\'
       OR COALESCE(mobile_phone::text, '') ILIKE $3 ESCAPE '\\'
       OR COALESCE(id_card_number, '') ILIKE $3 ESCAPE '\\'
       OR username ILIKE $3 ESCAPE '\\'
       OR COALESCE(last_name, '') ILIKE $3 ESCAPE '\\'
       OR COALESCE(first_name, '') ILIKE $3 ESCAPE '\\'
       OR CAST(user_id AS TEXT) ILIKE $3 ESCAPE '\\'
     )`;
    const result = await pool.query(`${select} ${where} ${orderBy} LIMIT $1 OFFSET $2`, [
      limit,
      offset,
      pattern
    ]);
    return result.rows;
  }

  static async countAll(searchQuery) {
    const pattern = adminUserSearchPattern(searchQuery);
    if (!pattern) {
      const result = await pool.query('SELECT COUNT(*)::int AS c FROM users');
      return result.rows[0].c;
    }
    const where = `WHERE (
       email ILIKE $1 ESCAPE '\\'
       OR COALESCE(phone::text, '') ILIKE $1 ESCAPE '\\'
       OR COALESCE(mobile_phone::text, '') ILIKE $1 ESCAPE '\\'
       OR COALESCE(id_card_number, '') ILIKE $1 ESCAPE '\\'
       OR username ILIKE $1 ESCAPE '\\'
       OR COALESCE(last_name, '') ILIKE $1 ESCAPE '\\'
       OR COALESCE(first_name, '') ILIKE $1 ESCAPE '\\'
       OR CAST(user_id AS TEXT) ILIKE $1 ESCAPE '\\'
     )`;
    const result = await pool.query(`SELECT COUNT(*)::int AS c FROM users ${where}`, [pattern]);
    return result.rows[0].c;
  }

  /**
   * Admin account-status: partial match on same fields as the user list filter.
   * Requires exactly one matching row.
   */
  static async resolveToUserIdByFuzzySearch(rawIdentifier) {
    const pattern = adminUserSearchPattern(rawIdentifier);
    if (!pattern) {
      throw new Error('identifier is required');
    }
    const where = `WHERE (
       email ILIKE $1 ESCAPE '\\'
       OR COALESCE(phone::text, '') ILIKE $1 ESCAPE '\\'
       OR COALESCE(mobile_phone::text, '') ILIKE $1 ESCAPE '\\'
       OR COALESCE(id_card_number, '') ILIKE $1 ESCAPE '\\'
       OR username ILIKE $1 ESCAPE '\\'
       OR COALESCE(last_name, '') ILIKE $1 ESCAPE '\\'
       OR COALESCE(first_name, '') ILIKE $1 ESCAPE '\\'
       OR CAST(user_id AS TEXT) ILIKE $1 ESCAPE '\\'
     )`;
    const result = await pool.query(
      `SELECT user_id FROM users ${where} ORDER BY user_id ASC LIMIT 2`,
      [pattern]
    );
    if (result.rows.length === 0) {
      throw new Error('User not found');
    }
    if (result.rows.length > 1) {
      throw new Error('Multiple users match; enter a more specific value');
    }
    return result.rows[0].user_id;
  }

  /** Match 8-digit phone on `phone` or `mobile_phone`. */
  static async findByPhoneDigits(digits) {
    const d = String(digits || '').replace(/\D/g, '');
    if (!d) {
      return undefined;
    }
    const result = await pool.query(
      `SELECT user_id FROM users WHERE phone = $1 OR mobile_phone = $1 LIMIT 1`,
      [d]
    );
    return result.rows[0];
  }

  /**
   * Resolve admin lookup to user_id. identifier_type: user_id | email | phone | id_card
   */
  static async resolveToUserId(identifierType, rawIdentifier) {
    const t = String(identifierType || '').toLowerCase().trim();
    const v = String(rawIdentifier || '').trim();
    if (!v) {
      throw new Error('identifier is required');
    }
    if (t === 'user_id' || t === 'id') {
      const id = parseInt(v, 10);
      if (!Number.isFinite(id) || id < 1) {
        throw new Error('Invalid user id');
      }
      const row = await User.findById(id);
      if (!row) {
        throw new Error('User not found');
      }
      return row.user_id;
    }
    if (t === 'email') {
      const row = await User.findByEmail(v);
      if (!row) {
        throw new Error('User not found');
      }
      return row.user_id;
    }
    if (t === 'phone') {
      const row = await User.findByPhoneDigits(v);
      if (!row) {
        throw new Error('User not found');
      }
      return row.user_id;
    }
    if (t === 'id_card' || t === 'idcard') {
      const norm = v.replace(/[（﹙]/g, '(').replace(/[）﹚]/g, ')');
      const result = await pool.query(
        'SELECT user_id FROM users WHERE id_card_number = $1 LIMIT 1',
        [norm]
      );
      if (!result.rows[0]) {
        throw new Error('User not found');
      }
      return result.rows[0].user_id;
    }
    throw new Error('Invalid identifier type');
  }

  static async updateStatus(userId, status) {
    const result = await pool.query(
      'UPDATE users SET status = $1 WHERE user_id = $2 RETURNING *',
      [status, userId]
    );
    return result.rows[0];
  }

  static async countByRole(role) {
    const result = await pool.query('SELECT COUNT(*)::int AS c FROM users WHERE role = $1', [role]);
    return result.rows[0].c;
  }

  static async updateRole(userId, role) {
    const result = await pool.query(
      'UPDATE users SET role = $1 WHERE user_id = $2 RETURNING *',
      [role, userId]
    );
    return result.rows[0];
  }

  static async comparePassword(plainPassword, hashedPassword) {
    return await bcrypt.compare(plainPassword, hashedPassword);
  }
}

module.exports = User;
