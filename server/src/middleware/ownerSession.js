const crypto = require('crypto');

const COOKIE_NAME = 'snip_owner';
const HEADER_NAME = 'x-snip-owner';
const MIN_TOKEN_LENGTH = 16;
const ONE_YEAR_MS = 1000 * 60 * 60 * 24 * 365;

function readValidToken(candidate) {
  if (typeof candidate !== 'string') return null;
  const trimmed = candidate.trim();
  if (trimmed.length < MIN_TOKEN_LENGTH || trimmed.length > 256) return null;
  return trimmed;
}

function hashOwnerToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function ownerSession(req, res, next) {
  const cookieToken = readValidToken(req.cookies && req.cookies[COOKIE_NAME]);
  const headerToken = readValidToken(req.get(HEADER_NAME));
  let rawToken = cookieToken || headerToken;

  if (!rawToken) {
    rawToken = crypto.randomBytes(32).toString('hex');
    res.cookie(COOKIE_NAME, rawToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL),
      maxAge: ONE_YEAR_MS,
      path: '/',
    });
  }

  req.ownerId = hashOwnerToken(rawToken);
  next();
}

module.exports = {
  COOKIE_NAME,
  HEADER_NAME,
  ownerSession,
  hashOwnerToken,
};
