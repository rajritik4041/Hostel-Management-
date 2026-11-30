const mongoose = require('mongoose');
const config = require('./env');

let isConnected = false;

async function connectDB() {
  if (isConnected) return;
  try {
    const conn = await mongoose.connect(config.mongodbUri, {
      serverSelectionTimeoutMS: 5000,
      autoIndex: true
    });
    isConnected = true;
    console.log(`[Auth-Service] MongoDB Connected successfully: ${conn.connection.host}/${conn.connection.name}`);
  } catch (error) {
    console.error(`[Auth-Service] MongoDB Connection Error: ${error.message}`);
    console.warn(`[Auth-Service] Please ensure MONGODB_URI is properly set in .env. Service will run with reconnection retries.`);
  }
}

mongoose.connection.on('disconnected', () => {
  isConnected = false;
  console.warn('[Auth-Service] MongoDB disconnected. Attempting to reconnect...');
});

mongoose.connection.on('error', (err) => {
  console.error('[Auth-Service] MongoDB error event:', err.message);
});

module.exports = { connectDB, mongoose };
