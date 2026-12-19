const express = require('express');
const { ownerSession } = require('../middleware/ownerSession');
const { shortenRateLimiter } = require('../middleware/rateLimiter');
const {
  getHealth,
  getStats,
  checkAlias,
  createUrl,
  listUrls,
  getUrlById,
  updateUrl,
  deleteUrl,
  getQrCode,
} = require('../controllers/urlController');

const router = express.Router();

router.get('/health', getHealth);
router.get('/stats', ownerSession, getStats);

// Scope all /api/urls endpoints with ownerSession (check/:alias still checks globally)
router.use('/urls', ownerSession);

// Place /urls/check/:alias BEFORE /urls/:id so "check" is not captured as an ObjectId
router.get('/urls/check/:alias', checkAlias);

router.get('/urls', listUrls);
router.post('/urls', shortenRateLimiter, createUrl);

router.get('/urls/:id/qr', getQrCode);
router.get('/urls/:id', getUrlById);
router.patch('/urls/:id', updateUrl);
router.put('/urls/:id', updateUrl);
router.delete('/urls/:id', deleteUrl);

module.exports = router;
