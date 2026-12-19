const path = require('path');
const fs = require('fs');
const dotenv = require('dotenv');

// Explicitly load root .env regardless of working directory
dotenv.config({ path: path.resolve(__dirname, '../.env') });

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

app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: true, credentials: true }));
app.use(cookieParser());
app.use(express.json({ limit: '100kb' }));

// REST API routes
app.use('/api', urlRoutes);
app.use('/api', notFoundApiHandler);

// Production static serving of built React client
const clientDistPath = path.resolve(__dirname, '../client/dist');
const clientIndexHtml = path.join(clientDistPath, 'index.html');
const hasClientBuild = fs.existsSync(clientIndexHtml);

if (hasClientBuild) {
  app.use(express.static(clientDistPath, { index: false }));
}

// Root route
app.get('/', (req, res, next) => {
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
app.get('/:shortCode', redirectShortCode);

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

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

async function start() {
  try {
    await connectDB();
    httpServer = app.listen(PORT, () => {
      console.log(`SNIP server listening on port ${PORT}`);
    });
  } catch (err) {
    console.error('Failed to start server:', err && err.message ? err.message : 'Unknown error');
    process.exit(1);
  }
}

start();
