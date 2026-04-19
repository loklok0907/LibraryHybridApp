const express = require('express');
const Resource = require('../models/Resource');
const BorrowRecord = require('../models/BorrowRecord');
const { readText, downloadFile } = require('../controllers/resourceContentController');
const { authenticate, authorize, optionalAuthenticate } = require('../middleware/auth');

const router = express.Router();

router.get('/', async (req, res) => {
  try {
    const { type, title, author, limit = 50, offset = 0 } = req.query;
    const resources = await Resource.findAll({ type, title, author }, parseInt(limit), parseInt(offset));
    res.json(resources);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id/read-text', optionalAuthenticate, readText);
router.get('/:id/file-download', optionalAuthenticate, downloadFile);

/** Must be before `/:id` or `/isbn` is handled as id=isbn. */
router.get('/isbn/:isbn', async (req, res) => {
  try {
    const { isbn } = req.params;
    const resource = await Resource.findByISBN(isbn);

    if (!resource) {
      return res.status(404).json({ error: 'Resource not found with ISBN: ' + isbn });
    }

    res.json(resource);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/isbnBorrowCheck/:resource_id', authenticate, async (req, res) => {
  try {
    const { resource_id } = req.params;
    const userId = req.userId;

    const current = await BorrowRecord.getCurrentBorrows(userId);
    const recordToReturn = current.find(record => Number(record.resource_id) === Number(resource_id));

    if(recordToReturn) {
      const result = await BorrowRecord.returnBook(recordToReturn.borrow_id)
      return res.json({
        action: 'returned',
        data: result
      });
    }else {
      const book = await Resource.findById(resource_id);      
      return res.json({
        action: 'show_detail',
        book: book
      });
    }
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id', optionalAuthenticate, async (req, res) => {
  try {
    const resource = await Resource.findById(req.params.id);
    if (!resource || Number(resource.status) !== 1) {
      return res.status(404).json({ error: 'Resource not found' });
    }
    const payload = { ...resource };
    if (req.userId != null) {
      const staffBypass = [1, 2].includes(Number(req.userRole));
      payload.user_active_borrow = staffBypass
        ? true
        : await BorrowRecord.hasActiveBorrow(req.userId, Number(resource.resource_id));
    }
    res.json(payload);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/', authenticate, authorize(2), async (req, res) => {
  try {
    const resource = await Resource.create(req.body);
    res.status(201).json(resource);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.put('/:id', authenticate, authorize(2), async (req, res) => {
  try {
    const resource = await Resource.update(req.params.id, req.body);
    res.json(resource);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.patch('/:id/copies', authenticate, authorize(2), async (req, res) => {
  try {
    const row = await Resource.setTotalCopies(req.params.id, req.body.total_copies);
    if (!row) {
      return res.status(404).json({ error: 'Resource not found' });
    }
    res.json(row);
  } catch (error) {
    const msg = error.message || 'Update failed';
    const code = msg.includes('cannot be less') || msg.includes('positive integer') ? 400 : 500;
    res.status(code).json({ error: msg });
  }
});

/** POST alias for soft-delete (some proxies block DELETE; UI uses this). */
router.post('/:id/retire', authenticate, authorize(2), async (req, res) => {
  try {
    const row = await Resource.softDelete(req.params.id);
    if (!row) {
      return res.status(404).json({ error: 'Resource not found or already removed' });
    }
    res.json({ ok: true, resource: row });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.delete('/:id', authenticate, authorize(2), async (req, res) => {
  try {
    const row = await Resource.softDelete(req.params.id);
    if (!row) {
      return res.status(404).json({ error: 'Resource not found or already removed' });
    }
    res.json({ ok: true, resource: row });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
