const pool = require('../config/database');

class Resource {
  static async create(resourceData) {
    const {
      title,
      author,
      cover_url,
      description,
      type,
      file_url,
      file_format,
      total_copies = 1,
      isbn
    } = resourceData;

    const isbnVal =
      isbn != null && String(isbn).trim() !== '' ? String(isbn).trim().slice(0, 20) : null;

    const result = await pool.query(
      `INSERT INTO resources (title, author, cover_url, isbn, description, type, file_url, file_format, total_copies, status) 
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 1) 
       RETURNING *`,
      [title, author, cover_url, isbnVal, description, type, file_url, file_format, total_copies]
    );
    return result.rows[0];
  }

  static async findAll(filters = {}, limit = 50, offset = 0) {
    let query = `
      SELECT resource_id, title, author, cover_url, isbn, description, type,
             file_url, file_format, total_copies,
             (SELECT COUNT(*) FROM borrow_records WHERE resource_id = resources.resource_id AND status = 1) as borrowed_count,
             status, created_at
      FROM resources 
      WHERE status = 1 
    `;
    const values = [];
    let paramCount = 1;

    if (filters.type) {
      query += ` AND type = $${paramCount}`;
      values.push(filters.type);
      paramCount++;
    }

    if (filters.title) {
      query += ` AND title ILIKE $${paramCount}`;
      values.push(`%${filters.title}%`);
      paramCount++;
    }

    if (filters.author) {
      query += ` AND author ILIKE $${paramCount}`;
      values.push(`%${filters.author}%`);
      paramCount++;
    }

    query += ` ORDER BY created_at DESC NULLS LAST, resource_id DESC LIMIT $${paramCount} OFFSET $${paramCount + 1}`;
    values.push(limit, offset);

    const result = await pool.query(query, values);
    return result.rows;
  }

  static async findById(resourceId) {
    const result = await pool.query(
      `SELECT r.*, 
              (SELECT COUNT(*) FROM borrow_records WHERE resource_id = r.resource_id AND status = 1) as borrowed_count
       FROM resources r 
       WHERE resource_id = $1`,
      [resourceId]
    );
    return result.rows[0];
  }

  static async findByISBN(isbn) {
    const result = await pool.query(
      `SELECT * FROM resources 
      WHERE isbn = $1 AND status = 1 
      LIMIT 1`,
      [isbn.trim()]
    );
    return result.rows[0]; // 如果找不到會回傳 undefined
  }

  static async findByISBNWithBorrowed(resourceId, userId) {
    const result = await pool.query(
      `SELECT borrow_id FROM borrow_records 
      WHERE resource_id = $1 AND user_id = $2 AND status = 1 
      LIMIT 1`,
      [resourceId, userId]
    );
    return result.rows[0]; // 如果找不到會回傳 undefined
  }

  // static async findById(resourceId) {
  //   const result = await pool.query(
  //     `SELECT r.*, 
  //             (SELECT COUNT(*) FROM borrow_records WHERE resource_id = r.resource_id AND status = 1) as borrowed_count
  //      FROM resources r 
  //      WHERE resource_id::text = $1 
  //         OR description ILIKE $2`,
  //     [resourceId, `%${resourceId}%`]
  //   );
  //   return result.rows[0];
  // }

  static async update(resourceId, updateData) {
    const fields = [];
    const values = [];
    let paramCount = 1;

    for (const [key, value] of Object.entries(updateData)) {
      fields.push(`${key} = $${paramCount}`);
      values.push(value);
      paramCount++;
    }
    values.push(resourceId);

    const query = `UPDATE resources SET ${fields.join(', ')} WHERE resource_id = $${paramCount} RETURNING *`;
    const result = await pool.query(query, values);
    return result.rows[0];
  }

  static async getAvailableCopies(resourceId) {
    const result = await pool.query(
      `SELECT total_copies - COALESCE(
        (SELECT COUNT(*) FROM borrow_records WHERE resource_id = $1 AND status = 1), 0
       ) as available_copies
       FROM resources WHERE resource_id = $1`,
      [resourceId]
    );
    return result.rows[0]?.available_copies || 0;
  }

  static async getActiveBorrowCount(resourceId) {
    const result = await pool.query(
      `SELECT COUNT(*)::int AS c FROM borrow_records WHERE resource_id = $1 AND status = 1`,
      [resourceId]
    );
    return result.rows[0]?.c ?? 0;
  }

  /** Set status = 0 (hidden from catalog). Active borrow records remain until returned. */
  static async softDelete(resourceId) {
    const id = Number(resourceId);
    if (!Number.isFinite(id)) {
      return null;
    }
    const result = await pool.query(
      `UPDATE resources SET status = 0 WHERE resource_id = $1 AND status = 1 RETURNING *`,
      [id]
    );
    return result.rows[0] || null;
  }

  static async setTotalCopies(resourceId, totalCopies) {
    const id = Number(resourceId);
    if (!Number.isFinite(id)) {
      return null;
    }
    const n = Math.floor(Number(totalCopies));
    if (!Number.isFinite(n) || n < 1) {
      throw new Error('total_copies must be a positive integer');
    }
    const borrowed = await Resource.getActiveBorrowCount(id);
    if (n < borrowed) {
      throw new Error(`total_copies cannot be less than active loans (${borrowed})`);
    }
    const result = await pool.query(
      `UPDATE resources SET total_copies = $1 WHERE resource_id = $2 AND status = 1 RETURNING *`,
      [n, id]
    );
    return result.rows[0] || null;
  }
}

module.exports = Resource;
