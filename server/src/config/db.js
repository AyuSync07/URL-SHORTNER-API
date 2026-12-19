const mongoose = require('mongoose');

const globalCache = globalThis.__snipMongooseCache || {
  conn: null,
  promise: null,
};
globalThis.__snipMongooseCache = globalCache;

async function connectDB() {
  if (globalCache.conn && mongoose.connection.readyState === 1) {
    return globalCache.conn;
  }

  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI is not configured in environment.');
  }

  if (!globalCache.promise) {
    globalCache.promise = mongoose
      .connect(uri, {
        serverSelectionTimeoutMS: 10000,
        maxPoolSize: 10,
      })
      .then((mongooseInstance) => {
        console.log('MongoDB connected');
        return mongooseInstance;
      })
      .catch((err) => {
        globalCache.promise = null;
        throw err;
      });
  }

  globalCache.conn = await globalCache.promise;
  return globalCache.conn;
}

function getDbStatus() {
  return mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
}

async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
  }
  globalCache.conn = null;
  globalCache.promise = null;
}

module.exports = {
  connectDB,
  getDbStatus,
  disconnectDB,
};
