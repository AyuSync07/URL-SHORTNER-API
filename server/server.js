const path = require('path');
const fs = require('fs');
const dotenv = require('dotenv');

// Explicitly load root .env for local runs (no-op on Vercel where env vars are injected)
if (!process.env.VERCEL) {
  dotenv.config({ path: path.resolve(__dirname, '../.env') });
}

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const { connectDB, disconnectDB } = require('./src/config/db');
const urlRoutes = require('./src/routes/urlRoutes');
const { redirectShortCode } = require('./src/controllers/urlController');
const { notFoundApiHandler, errorHandler } = require('./src/middleware/errorHandler');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);

// Build strict CORS allowlist (never reflect arbitrary origins with credentials in production)
function buildAllowedOrigins() {
  const allowed = new Set();
  if (process.env.BASE_URL) {
    allowed.add(process.env.BASE_URL.trim().replace(/\/+$/, ''));
  }
  if (process.env.VERCEL_URL) {
    const vHost = process.env.VERCEL_URL.trim()
      .replace(/^https?:\/\//i, '')
      .replace(/\/+$/, '');
    allowed.add(`https://${vHost}`);
  }
  if (!isProduction) {
    allowed.add('http://localhost:5173');
    allowed.add(`http://localhost:${PORT}`);
    allowed.add('http://127.0.0.1:5173');
    allowed.add(`http://127.0.0.1:${PORT}`);
  }
  return allowed;
}

const allowedOrigins = buildAllowedOrigins();

app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(
  cors({
    credentials: true,
    origin(origin, callback) {
      // Allow same-origin / server-to-server / curl requests without an Origin header
      if (!origin) return callback(null, true);
      const normalized = origin.replace(/\/+$/, '');
      if (allowedOrigins.has(normalized)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
  })
);
app.use(cookieParser());
app.use(express.json({ limit: '16kb' }));

// Ensure MongoDB connection is ready (serverless cold-start safe, cached on globalThis)
async function ensureDbConnected(req, res, next) {
  if (req.path === '/health') return next();
  try {
    await connectDB();
    next();
  } catch (err) {
    next(err);
  }
}

// REST API routes
app.use('/api', ensureDbConnected, urlRoutes);
app.use('/api', notFoundApiHandler);

// Production static serving of built React client (local single-service mode; CDN serves on Vercel)
const clientDistPath = path.resolve(__dirname, '../client/dist');
const clientIndexHtml = path.join(clientDistPath, 'index.html');
const hasClientBuild = fs.existsSync(clientIndexHtml);

if (hasClientBuild) {
  app.use(express.static(clientDistPath, { index: false }));
}

// Root route
app.get('/', (_req, res) => {
  if (fs.existsSync(clientIndexHtml)) {
    return res.sendFile(clientIndexHtml);
  }
  return res.status(200).json({
    service: 'SNIP URL Shortener API',
    status: 'ok',
    docs: '/api/health',
  });
});

// Ignore favicon/robots misses cleanly without querying MongoDB
app.get('/favicon.ico', (_req, res) => res.status(204).end());
app.get('/robots.txt', (_req, res) => res.type('text/plain').send('User-agent: *\nDisallow: /api/\n'));

// Dynamic short-code redirect handler (MUST remain last)
app.get('/:shortCode', ensureDbConnected, redirectShortCode);

// Centralized error middleware
app.use(errorHandler);

let httpServer = null;
let isShuttingDown = false;

async function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`\nReceived ${signal}. Shutting down gracefully...`);

  const closeServer = new Promise((resolve) => {
    if (!httpServer) return resolve();
    httpServer.close(() => resolve());
  });

  try {
    await closeServer;
    await disconnectDB();
    process.exit(0);
  } catch (err) {
    console.error('Error during shutdown:', err && err.message ? err.message : 'Unknown error');
    process.exit(1);
  }
}

async function start() {
  try {
    await connectDB();
    httpServer = app.listen(PORT, () => {
      console.log(`SNIP server listening on port ${PORT}`);
    });
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  } catch (err) {
    console.error('Failed to start server:', err && err.message ? err.message : 'Unknown error');
    process.exit(1);
  }
}

// Only bind a TCP port outside Vercel and when executed directly
if (!process.env.VERCEL && require.main === module) {
  start();
}

module.exports = app;
