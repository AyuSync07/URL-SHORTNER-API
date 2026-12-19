const { rateLimit } = require('express-rate-limit');

const shortenRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 60, // 60 requests per window per IP
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      error: 'TOO_MANY_REQUESTS',
      message: 'Rate limit exceeded. Please wait before creating more short links.',
    });
  },
});

module.exports = {
  shortenRateLimiter,
};
