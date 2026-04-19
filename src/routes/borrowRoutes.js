const express = require('express');
const BorrowRecord = require('../models/BorrowRecord');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

router.post('/borrow', authenticate, async (req, res) => {
  try {
    const { resource_id, days_to_due = 14 } = req.body;
    const record = await BorrowRecord.borrow(req.userId, resource_id, days_to_due);
    res.status(201).json(record);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

router.post('/return/:borrowId', authenticate, async (req, res) => {
  try {
    const record = await BorrowRecord.returnBook(req.params.borrowId);
    res.json(record);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

router.get('/my-borrows', authenticate, async (req, res) => {
  try {
    const current = await BorrowRecord.getCurrentBorrows(req.userId);
    const { limit = 50, offset = 0 } = req.query;
    const history = await BorrowRecord.getUserBorrowHistory(req.userId, parseInt(limit), parseInt(offset));
    
    res.json({
      current,
      history,
      history_total: history.length
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/all-borrows', authenticate, authorize(2), async (req, res) => {
  try {
    const limit = Math.min(500, Math.max(1, parseInt(req.query.limit, 10) || 200));
    const offset = Math.max(0, parseInt(req.query.offset, 10) || 0);
    const current = await BorrowRecord.getCurrentBorrowsAll();
    const history = await BorrowRecord.getBorrowHistoryAll(limit, offset);

    res.json({
      current,
      history,
      history_total: history.length
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
