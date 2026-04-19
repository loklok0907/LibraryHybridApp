const pool = require('../config/database');

class BorrowRecord {
  static async borrow(userId, resourceId, daysToDue = 14) {
    const client = await pool.connect();
    
    try {
      await client.query('BEGIN');
      
      const user = await client.query('SELECT status FROM users WHERE user_id = $1', [userId]);
      if (!user.rows[0] || user.rows[0].status !== 1) {
        throw new Error('User is not active');
      }
      
      const available = await client.query(
        `SELECT total_copies - COALESCE(
          (SELECT COUNT(*) FROM borrow_records WHERE resource_id = $1 AND status = 1), 0
         ) as available
         FROM resources WHERE resource_id = $1 AND status = 1 FOR UPDATE`,
        [resourceId]
      );

      if (!available.rows[0]) {
        throw new Error('Resource not found or not available for borrowing');
      }

      if (available.rows[0].available <= 0) {
        throw new Error('No copies available');
      }
      
      const borrowTime = new Date();
      const dueTime = new Date();
      dueTime.setDate(dueTime.getDate() + daysToDue);
      
      const result = await client.query(
        `INSERT INTO borrow_records (user_id, resource_id, borrow_time, due_time, status) 
         VALUES ($1, $2, $3, $4, 1) 
         RETURNING *`,
        [userId, resourceId, borrowTime, dueTime]
      );
      
      await client.query('COMMIT');
      return result.rows[0];
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  static async returnBook(borrowId) {
    const client = await pool.connect();
    
    try {
      await client.query('BEGIN');
      
      const record = await client.query(
        'SELECT * FROM borrow_records WHERE borrow_id = $1 FOR UPDATE',
        [borrowId]
      );
      
      if (!record.rows[0]) {
        throw new Error('Borrow record not found');
      }
      
      if (record.rows[0].status !== 1) {
        throw new Error('Book already returned');
      }
      
      const returnTime = new Date();
      let fine = 0;
      
      if (returnTime > record.rows[0].due_time) {
        const daysLate = Math.ceil((returnTime - record.rows[0].due_time) / (1000 * 60 * 60 * 24));
        fine = daysLate * 1.0; // $1 per day late
      }
      
      const result = await client.query(
        `UPDATE borrow_records 
         SET return_time = $1, status = 2, fine = $2 
         WHERE borrow_id = $3 
         RETURNING *`,
        [returnTime, fine, borrowId]
      );
      
      await client.query('COMMIT');
      return result.rows[0];
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  static async getUserBorrowHistory(userId, limit = 50, offset = 0) {
    const result = await pool.query(
      `SELECT b.*, r.title, r.author, r.type, r.cover_url
       FROM borrow_records b
       JOIN resources r ON b.resource_id = r.resource_id
       WHERE b.user_id = $1
       ORDER BY b.borrow_time DESC
       LIMIT $2 OFFSET $3`,
      [userId, limit, offset]
    );
    return result.rows;
  }

  static async getCurrentBorrows(userId) {
    const result = await pool.query(
      `SELECT b.*, r.title, r.author, r.type, r.cover_url,
              EXTRACT(DAY FROM (b.due_time - NOW())) as days_left
       FROM borrow_records b
       JOIN resources r ON b.resource_id = r.resource_id
       WHERE b.user_id = $1 AND b.status = 1
       ORDER BY b.due_time ASC`,
      [userId]
    );
    return result.rows;
  }

  static async getCurrentBorrowsAll() {
    const result = await pool.query(
      `SELECT b.*, r.title, r.author, r.type, r.cover_url,
              u.username, u.first_name, u.last_name,
              EXTRACT(DAY FROM (b.due_time - NOW())) as days_left
       FROM borrow_records b
       JOIN resources r ON b.resource_id = r.resource_id
       JOIN users u ON b.user_id = u.user_id
       WHERE b.status = 1
       ORDER BY b.due_time ASC`
    );
    return result.rows;
  }

  static async getBorrowHistoryAll(limit = 200, offset = 0) {
    const result = await pool.query(
      `SELECT b.*, r.title, r.author, r.type, r.cover_url,
              u.username, u.first_name, u.last_name
       FROM borrow_records b
       JOIN resources r ON b.resource_id = r.resource_id
       JOIN users u ON b.user_id = u.user_id
       ORDER BY b.borrow_time DESC
       LIMIT $1 OFFSET $2`,
      [limit, offset]
    );
    return result.rows;
  }

  /** status = 1: currently borrowed (not returned) */
  static async hasActiveBorrow(userId, resourceId) {
    const result = await pool.query(
      `SELECT 1 FROM borrow_records
       WHERE user_id = $1 AND resource_id = $2 AND status = 1
       LIMIT 1`,
      [userId, resourceId]
    );
    return result.rowCount > 0;
  }
}

module.exports = BorrowRecord;
