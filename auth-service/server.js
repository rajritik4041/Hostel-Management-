const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const config = require('./src/config/env');
const { connectDB, mongoose } = require('./src/config/db');
const authRoutes = require('./src/routes/authRoutes');
const { generalLimiter } = require('./src/middleware/rateLimiter');

const app = express();

// Trust the first proxy (Render reverse proxy) for accurate client IP in express-rate-limit
app.set('trust proxy', 1);

// Security Middleware
app.use(helmet({
  // Default same-origin policy blocks the mobile web client from reading JSON.
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}));
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(generalLimiter);

// Health check endpoint
app.get('/health', (req, res) => {
  const dbStatus = mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
  res.status(200).json({
    status: 'healthy',
    service: 'HostelOS Auth & OTP Service',
    timestamp: new Date().toISOString(),
    database: dbStatus,
    email_provider: config.email.provider,
    email_configured: config.email.isConfigured(),
    email_from_domain: (config.email.from.match(/@([^>\s]+)/) || [])[1] || 'unknown',
    google_oauth_configured: config.oauth.google.isConfigured(),
    github_oauth_configured: config.oauth.github.isConfigured()
  });
});

// Mount Routes
app.use('/auth', authRoutes);

// Global Error Handler
app.use((err, req, res, next) => {
  console.error('[AuthService Error]', err);
  res.status(err.status || 500).json({
    success: false,
    message: err.message || 'Internal server error'
  });
});

// Start Server
async function startServer() {
  await connectDB();
  const server = app.listen(config.port, '0.0.0.0', () => {
    console.log(`[AuthService] Listening on port ${config.port}`);
    console.log(`[AuthService] Health check: http://localhost:${config.port}/health`);
  });
  return server;
}

if (require.main === module) {
  startServer();
}

module.exports = { app, startServer };
