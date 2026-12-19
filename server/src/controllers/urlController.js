const mongoose = require('mongoose');
const QRCode = require('qrcode');
const Url = require('../models/Url');
const { connectDB, getDbStatus } = require('../config/db');
const {
  DAY_MS,
  isValidHttpUrl,
  isSelfReferencingUrl,
  validateCustomAlias,
  generateUniqueShortCode,
  escapeRegex,
  getBaseUrl,
  buildShortUrl,
  getLinkStatus,
  buildSparkline,
  buildAnalyticsBuckets,
  renderErrorPage,
} = require('../utils/urlHelpers');

function parseExpiryInput(expiresAt) {
  if (expiresAt === undefined || expiresAt === null || expiresAt === '') {
    return { valid: true, value: null };
  }
  const date = new Date(expiresAt);
  if (Number.isNaN(date.getTime())) {
    return { valid: false, message: 'Expiration date must be a valid ISO date/time.' };
  }
  if (date.getTime() <= Date.now()) {
    return { valid: false, message: 'Expiration date must be in the future.' };
  }
  return { valid: true, value: date };
}

function serializeLink(doc, req, options = {}) {
  const nowMs = options.nowMs || Date.now();
  const shortUrl = buildShortUrl(req, doc.shortCode);
  const status = getLinkStatus(doc, nowMs);
  const sparkline = buildSparkline(doc.clickHistory, nowMs);

  const base = {
    id: String(doc._id),
    _id: String(doc._id),
    originalUrl: doc.originalUrl,
    shortCode: doc.shortCode,
    shortUrl,
    isCustomAlias: Boolean(doc.isCustomAlias),
    clicks: doc.clicks || 0,
    expiresAt: doc.expiresAt || null,
    status,
    sparkline,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };

  if (options.includeDetails) {
    const history = Array.isArray(doc.clickHistory)
      ? [...doc.clickHistory]
          .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
          .slice(0, 100)
      : [];
    base.clickHistory = history;
    base.analytics = buildAnalyticsBuckets(doc.clickHistory, nowMs);
  }

  return base;
}

function wantsJson(req) {
  const accept = (req.get('accept') || '').toLowerCase();
  return accept.includes('application/json') && !accept.includes('text/html');
}

function validateObjectId(id, res) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    res.status(400).json({
      error: 'INVALID_ID',
      message: 'Provided ID is not a valid MongoDB ObjectId.',
    });
    return false;
  }
  return true;
}

async function getHealth(_req, res) {
  try {
    await connectDB();
  } catch {
    // Report disconnected cleanly without exposing credentials or stack traces
  }
  res.status(200).json({
    status: 'ok',
    database: getDbStatus(),
    uptime: Math.floor(process.uptime()),
  });
}

async function getStats(req, res, next) {
  try {
    const now = new Date();
    const soon = new Date(now.getTime() + DAY_MS);

    const [result] = await Url.aggregate([
      {
        $match: { ownerId: req.ownerId },
      },
      {
        $facet: {
          totals: [
            {
              $group: {
                _id: null,
                totalLinks: { $sum: 1 },
                totalClicks: { $sum: '$clicks' },
                expiredLinks: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          { $ne: ['$expiresAt', null] },
                          { $lte: ['$expiresAt', now] },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
                expiringSoonLinks: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          { $ne: ['$expiresAt', null] },
                          { $gt: ['$expiresAt', now] },
                          { $lte: ['$expiresAt', soon] },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
              },
            },
          ],
          topLink: [
            { $sort: { clicks: -1, createdAt: -1 } },
            { $limit: 1 },
            {
              $project: {
                originalUrl: 1,
                shortCode: 1,
                clicks: 1,
                expiresAt: 1,
                createdAt: 1,
              },
            },
          ],
        },
      },
    ]);

    const totals = (result && result.totals && result.totals[0]) || {
      totalLinks: 0,
      totalClicks: 0,
      expiredLinks: 0,
      expiringSoonLinks: 0,
    };

    const activeLinks = Math.max(0, totals.totalLinks - totals.expiredLinks);
    const rawTop = result && result.topLink && result.topLink[0];
    const topLink = rawTop
      ? {
          id: String(rawTop._id),
          shortCode: rawTop.shortCode,
          shortUrl: buildShortUrl(req, rawTop.shortCode),
          originalUrl: rawTop.originalUrl,
          clicks: rawTop.clicks || 0,
        }
      : null;

    res.status(200).json({
      totalLinks: totals.totalLinks,
      totalClicks: totals.totalClicks,
      activeLinks,
      expiringSoonLinks: totals.expiringSoonLinks,
      expiredLinks: totals.expiredLinks,
      topLink,
    });
  } catch (err) {
    next(err);
  }
}

async function checkAlias(req, res, next) {
  try {
    const rawAlias = req.params.alias;
    if (typeof rawAlias !== 'string') {
      return res.status(400).json({
        error: 'INVALID_ALIAS',
        message: 'Alias must be a string.',
      });
    }
    const check = validateCustomAlias(rawAlias);
    if (!check.valid) {
      return res.status(200).json({
        alias: rawAlias.trim(),
        available: false,
        reason: check.reason,
      });
    }

    const exists = await Url.exists({ shortCode: check.alias });
    if (exists) {
      return res.status(200).json({
        alias: check.alias,
        available: false,
        reason: `Alias "${check.alias}" is already taken.`,
      });
    }

    return res.status(200).json({
      alias: check.alias,
      available: true,
    });
  } catch (err) {
    next(err);
  }
}

async function createUrl(req, res, next) {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({
        error: 'INVALID_BODY',
        message: 'Request body must be a JSON object.',
      });
    }

    const { originalUrl, customAlias, expiresAt } = req.body;

    if (!originalUrl || typeof originalUrl !== 'string' || !isValidHttpUrl(originalUrl)) {
      return res.status(400).json({
        error: 'INVALID_URL',
        message: 'Please provide a valid URL starting with http:// or https://.',
      });
    }

    const trimmedUrl = originalUrl.trim();
    const requestOrigin = `${req.protocol}://${req.get('host')}`;
    if (
      isSelfReferencingUrl(trimmedUrl, getBaseUrl(req)) ||
      isSelfReferencingUrl(trimmedUrl, requestOrigin)
    ) {
      return res.status(400).json({
        error: 'SELF_SHORTENING_FORBIDDEN',
        message: 'Cannot shorten a URL pointing back to this shortener host.',
      });
    }

    if (expiresAt !== undefined && expiresAt !== null && typeof expiresAt !== 'string') {
      return res.status(400).json({
        error: 'INVALID_EXPIRY',
        message: 'Expiration date must be a valid ISO date string or null.',
      });
    }

    const expiryResult = parseExpiryInput(expiresAt);
    if (!expiryResult.valid) {
      return res.status(400).json({
        error: 'INVALID_EXPIRY',
        message: expiryResult.message,
      });
    }

    let shortCode;
    let isCustomAlias = false;

    if (customAlias !== undefined && customAlias !== null) {
      if (typeof customAlias !== 'string') {
        return res.status(400).json({
          error: 'INVALID_ALIAS',
          message: 'Custom alias must be a string.',
        });
      }
      if (customAlias.trim() !== '') {
        const check = validateCustomAlias(customAlias);
        if (!check.valid) {
          return res.status(400).json({
            error: 'INVALID_ALIAS',
            message: check.reason,
          });
        }

        const existing = await Url.exists({ shortCode: check.alias });
        if (existing) {
          return res.status(409).json({
            error: 'ALIAS_CONFLICT',
            message: `Alias "${check.alias}" is already taken.`,
          });
        }

        shortCode = check.alias;
        isCustomAlias = true;
      } else {
        shortCode = await generateUniqueShortCode(Url, 6);
      }
    } else {
      shortCode = await generateUniqueShortCode(Url, 6);
    }

    const created = await Url.create({
      ownerId: req.ownerId,
      originalUrl: trimmedUrl,
      shortCode,
      isCustomAlias,
      expiresAt: expiryResult.value,
    });

    return res.status(201).json(serializeLink(created, req));
  } catch (err) {
    next(err);
  }
}

async function listUrls(req, res, next) {
  try {
    const queryKeys = Object.keys(req.query || {});
    if (queryKeys.some((k) => k.includes('$') || k.includes('[') || k.includes(']'))) {
      return res.status(400).json({
        error: 'INVALID_QUERY',
        message: 'Unsupported query operator.',
      });
    }

    const rawSearch = req.query.search;
    const rawStatus = req.query.status;
    const rawSort = req.query.sort;

    if (
      (rawSearch !== undefined && typeof rawSearch !== 'string') ||
      (rawStatus !== undefined && typeof rawStatus !== 'string') ||
      (rawSort !== undefined && typeof rawSort !== 'string')
    ) {
      return res.status(400).json({
        error: 'INVALID_QUERY',
        message: 'Query parameters search, status, and sort must be strings.',
      });
    }

    const search = rawSearch ? rawSearch.trim().slice(0, 100) : '';
    const statusParam = rawStatus ? rawStatus.toLowerCase() : 'all';
    const sortParam = rawSort ? rawSort.toLowerCase() : 'recent';

    const now = new Date();
    const soon = new Date(now.getTime() + DAY_MS);
    const conditions = [{ ownerId: req.ownerId }];

    if (search) {
      const safe = escapeRegex(search);
      conditions.push({
        $or: [
          { shortCode: { $regex: safe, $options: 'i' } },
          { originalUrl: { $regex: safe, $options: 'i' } },
        ],
      });
    }

    if (statusParam === 'active') {
      conditions.push({
        $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
      });
    } else if (statusParam === 'expiring') {
      conditions.push({
        expiresAt: { $gt: now, $lte: soon },
      });
    } else if (statusParam === 'expired') {
      conditions.push({
        expiresAt: { $ne: null, $lte: now },
      });
    }

    const filter = conditions.length > 0 ? { $and: conditions } : {};
    let docs = await Url.find(filter).lean();

    if (sortParam === 'clicks') {
      docs.sort((a, b) => (b.clicks || 0) - (a.clicks || 0) || new Date(b.createdAt) - new Date(a.createdAt));
    } else if (sortParam === 'expiring') {
      docs.sort((a, b) => {
        const ta = a.expiresAt ? new Date(a.expiresAt).getTime() : Infinity;
        const tb = b.expiresAt ? new Date(b.expiresAt).getTime() : Infinity;
        return ta - tb;
      });
    } else {
      // 'recent' or 'newest'
      docs.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }

    const nowMs = now.getTime();
    const items = docs.map((doc) => serializeLink(doc, req, { nowMs }));

    res.status(200).json(items);
  } catch (err) {
    next(err);
  }
}

async function getUrlById(req, res, next) {
  try {
    const { id } = req.params;
    if (!validateObjectId(id, res)) return;

    const doc = await Url.findOne({ _id: id, ownerId: req.ownerId }).lean();
    if (!doc) {
      return res.status(404).json({
        error: 'NOT_FOUND',
        message: 'Short link not found.',
      });
    }

    return res.status(200).json(serializeLink(doc, req, { includeDetails: true }));
  } catch (err) {
    next(err);
  }
}

async function updateUrl(req, res, next) {
  try {
    const { id } = req.params;
    if (!validateObjectId(id, res)) return;

    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({
        error: 'INVALID_BODY',
        message: 'Request body must be a JSON object.',
      });
    }

    const { originalUrl, expiresAt } = req.body;
    const updates = {};

    if (originalUrl !== undefined) {
      if (typeof originalUrl !== 'string' || !isValidHttpUrl(originalUrl)) {
        return res.status(400).json({
          error: 'INVALID_URL',
          message: 'Original URL must be a valid http:// or https:// URL.',
        });
      }
      const trimmedUrl = originalUrl.trim();
      const requestOrigin = `${req.protocol}://${req.get('host')}`;
      if (
        isSelfReferencingUrl(trimmedUrl, getBaseUrl(req)) ||
        isSelfReferencingUrl(trimmedUrl, requestOrigin)
      ) {
        return res.status(400).json({
          error: 'SELF_SHORTENING_FORBIDDEN',
          message: 'Cannot redirect a short link back to this shortener host.',
        });
      }
      updates.originalUrl = trimmedUrl;
    }

    if (expiresAt !== undefined) {
      if (expiresAt !== null && typeof expiresAt !== 'string') {
        return res.status(400).json({
          error: 'INVALID_EXPIRY',
          message: 'Expiration date must be a valid ISO date string or null.',
        });
      }
      const expiryResult = parseExpiryInput(expiresAt);
      if (!expiryResult.valid) {
        return res.status(400).json({
          error: 'INVALID_EXPIRY',
          message: expiryResult.message,
        });
      }
      updates.expiresAt = expiryResult.value;
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        error: 'NO_UPDATES',
        message: 'Provide originalUrl and/or expiresAt to update.',
      });
    }

    const updated = await Url.findOneAndUpdate(
      { _id: id, ownerId: req.ownerId },
      { $set: updates },
      { returnDocument: 'after', runValidators: true }
    ).lean();

    if (!updated) {
      return res.status(404).json({
        error: 'NOT_FOUND',
        message: 'Short link not found.',
      });
    }

    return res.status(200).json(serializeLink(updated, req, { includeDetails: true }));
  } catch (err) {
    next(err);
  }
}

async function deleteUrl(req, res, next) {
  try {
    const { id } = req.params;
    if (!validateObjectId(id, res)) return;

    const deleted = await Url.findOneAndDelete({ _id: id, ownerId: req.ownerId }).lean();
    if (!deleted) {
      return res.status(404).json({
        error: 'NOT_FOUND',
        message: 'Short link not found.',
      });
    }

    return res.status(200).json({
      deleted: true,
      id: String(deleted._id),
    });
  } catch (err) {
    next(err);
  }
}

async function getQrCode(req, res, next) {
  try {
    const { id } = req.params;
    if (!validateObjectId(id, res)) return;

    const doc = await Url.findOne({ _id: id, ownerId: req.ownerId }).select('shortCode').lean();
    if (!doc) {
      return res.status(404).json({
        error: 'NOT_FOUND',
        message: 'Short link not found.',
      });
    }

    const shortUrl = buildShortUrl(req, doc.shortCode);
    const format = (req.query.format || 'png').toString().toLowerCase();
    const shouldDownload = req.query.download === '1' || req.query.download === 'true';

    const qrOptions = {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 320,
      color: {
        dark: '#111113',
        light: '#FFFFFF',
      },
    };

    if (format === 'svg') {
      const svg = await QRCode.toString(shortUrl, { ...qrOptions, type: 'svg' });
      res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
      if (shouldDownload) {
        res.setHeader('Content-Disposition', `attachment; filename="snip-${doc.shortCode}.svg"`);
      }
      return res.status(200).send(svg);
    }

    const pngBuffer = await QRCode.toBuffer(shortUrl, { ...qrOptions, type: 'png' });
    res.setHeader('Content-Type', 'image/png');
    if (shouldDownload) {
      res.setHeader('Content-Disposition', `attachment; filename="snip-${doc.shortCode}.png"`);
    }
    return res.status(200).send(pngBuffer);
  } catch (err) {
    next(err);
  }
}

async function redirectShortCode(req, res, next) {
  try {
    const { shortCode } = req.params;
    if (!shortCode || shortCode.length > 64) {
      if (wantsJson(req)) {
        return res.status(404).json({ error: 'NOT_FOUND', message: 'Short link not found.' });
      }
      return res.status(404).type('html').send(
        renderErrorPage({
          statusCode: 404,
          badge: 'NOT FOUND',
          title: 'Short link does not exist',
          message: 'No active or archived destination is mapped to this slug in SNIP.',
          shortCode,
        })
      );
    }

    const doc = await Url.findOne({ shortCode }).select('_id originalUrl shortCode expiresAt').lean();
    if (!doc) {
      if (wantsJson(req)) {
        return res.status(404).json({ error: 'NOT_FOUND', message: 'Short link not found.' });
      }
      return res.status(404).type('html').send(
        renderErrorPage({
          statusCode: 404,
          badge: 'NOT FOUND',
          title: 'Short link does not exist',
          message: 'This short link could not be found. It may have been deleted or mistyped.',
          shortCode,
        })
      );
    }

    if (doc.expiresAt && new Date(doc.expiresAt).getTime() <= Date.now()) {
      if (wantsJson(req)) {
        return res.status(410).json({
          error: 'LINK_EXPIRED',
          message: 'This short link has expired and is no longer available.',
        });
      }
      return res.status(410).type('html').send(
        renderErrorPage({
          statusCode: 410,
          badge: 'LINK EXPIRED',
          title: 'This link has expired',
          message: 'The expiration window for this short link has passed and redirects are disabled.',
          shortCode: doc.shortCode,
        })
      );
    }

    await Url.updateOne(
      { _id: doc._id },
      {
        $inc: { clicks: 1 },
        $push: {
          clickHistory: {
            $each: [
              {
                timestamp: new Date(),
                userAgent: (req.get('user-agent') || '').slice(0, 512),
                referrer: (req.get('referer') || 'direct').slice(0, 512),
              },
            ],
            $slice: -5000,
          },
        },
      }
    );

    return res.redirect(302, doc.originalUrl);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getHealth,
  getStats,
  checkAlias,
  createUrl,
  listUrls,
  getUrlById,
  updateUrl,
  deleteUrl,
  getQrCode,
  redirectShortCode,
};
