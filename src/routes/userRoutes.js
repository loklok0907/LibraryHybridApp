const express = require('express');
const User = require('../models/User');
const { authenticate, authorize } = require('../middleware/auth');
const { createUserAsAdmin } = require('../controllers/authController');

const router = express.Router();

router.post('/', authenticate, authorize(2), createUserAsAdmin);

router.get('/', authenticate, authorize(2), async (req, res) => {
  try {
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const offset = (page - 1) * limit;
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const [users, total] = await Promise.all([User.findAll(limit, offset, q), User.countAll(q)]);
    const totalPages = Math.max(1, Math.ceil(total / limit) || 1);
    res.json({ users, total, page, limit, totalPages });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.patch('/account-status', authenticate, authorize(2), async (req, res) => {
  try {
    const { identifier, status } = req.body;
    if (identifier == null || identifier === '' || status === undefined || status === null) {
      return res.status(400).json({ error: 'identifier and status are required' });
    }
    const s = Number(status);
    if (![0, 1].includes(s)) {
      return res.status(400).json({ error: 'Invalid status' });
    }
    const userId = await User.resolveToUserIdByFuzzySearch(identifier);
    const user = await User.updateStatus(userId, s);
    res.json(user);
  } catch (error) {
    const msg = error.message || 'Update failed';
    if (msg === 'User not found') {
      return res.status(404).json({ error: msg });
    }
    if (msg.includes('Multiple users match')) {
      return res.status(400).json({ error: msg });
    }
    if (
      msg.includes('Invalid') ||
      msg.includes('required') ||
      msg.includes('identifier')
    ) {
      return res.status(400).json({ error: msg });
    }
    res.status(500).json({ error: msg });
  }
});

router.put('/:userId/status', authenticate, authorize(2), async (req, res) => {
  try {
    const userId = parseInt(req.params.userId, 10);
    if (!Number.isFinite(userId) || userId < 1) {
      return res.status(400).json({ error: 'Invalid user id' });
    }
    const { status } = req.body;
    const s = Number(status);
    if (![0, 1].includes(s)) {
      return res.status(400).json({ error: 'Invalid status' });
    }
    const user = await User.updateStatus(userId, s);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json(user);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.put('/:userId/role', authenticate, authorize(2), async (req, res) => {
  try {
    const userId = parseInt(req.params.userId, 10);
    if (!Number.isFinite(userId) || userId < 1) {
      return res.status(400).json({ error: 'Invalid user id' });
    }
    const r = Number(req.body.role);
    if (![0, 1, 2].includes(r)) {
      return res.status(400).json({ error: 'Invalid role' });
    }
    const target = await User.findById(userId);
    if (!target) {
      return res.status(404).json({ error: 'User not found' });
    }
    if (Number(target.role) === 2 && r !== 2) {
      const adminCount = await User.countByRole(2);
      if (adminCount <= 1) {
        return res.status(400).json({ error: 'Cannot remove the last administrator' });
      }
    }
    const user = await User.updateRole(userId, r);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json(user);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
