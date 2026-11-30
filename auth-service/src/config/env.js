const path = require('path');
const dotenv = require('dotenv');

// Load .env from current directory or root
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const config = {
  port: parseInt(process.env.PORT || process.env.PORT_AUTH || '5001', 10),
  mongodbUri: process.env.MONGODB_URI || 'mongodb://localhost:27017/hostelos',
  jwtSecret: process.env.JWT_SECRET_KEY || 'hostelos-super-secret-jwt-signing-key-min-32-chars-long-2026',
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || 'hostelos-super-secret-refresh-token-signing-key-32-chars-2026',
  jwtAccessExpiryMinutes: parseInt(process.env.JWT_ACCESS_TOKEN_EXPIRE_MINUTES || '60', 10),
  jwtRefreshExpiryDays: parseInt(process.env.JWT_REFRESH_TOKEN_EXPIRE_DAYS || '7', 10),

  // Nodemailer SMTP
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: parseInt(process.env.SMTP_PORT || '587', 10),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASSWORD || '',
    from: process.env.SMTP_FROM_EMAIL || 'HostelOS <no-reply@college.edu>',
    isConfigured() {
      return Boolean(this.host && this.user && this.pass);
    }
  },

  // SMS Service
  sms: {
    provider: process.env.SMS_PROVIDER || 'mock',
    apiKey: process.env.SMS_API_KEY || '',
    senderId: process.env.SMS_SENDER_ID || 'HOSTEL',
    isConfigured() {
      return this.provider !== 'mock' && Boolean(this.apiKey);
    }
  },

  // OAuth
  oauth: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID || '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
      redirectUri: process.env.GOOGLE_REDIRECT_URI || 'http://localhost:5001/auth/google/callback',
      isConfigured() {
        return Boolean(this.clientId && this.clientSecret);
      }
    },
    github: {
      clientId: process.env.GITHUB_CLIENT_ID || '',
      clientSecret: process.env.GITHUB_CLIENT_SECRET || '',
      redirectUri: process.env.GITHUB_REDIRECT_URI || 'http://localhost:5001/auth/github/callback',
      isConfigured() {
        return Boolean(this.clientId && this.clientSecret);
      }
    }
  },

  // OTP constraints
  otp: {
    expirySeconds: parseInt(process.env.OTP_EXPIRY_SECONDS || '300', 10),
    maxAttempts: parseInt(process.env.OTP_MAX_ATTEMPTS || '5', 10),
    resendCooldownSeconds: parseInt(process.env.OTP_RESEND_COOLDOWN || '60', 10),
    maxPerHour: 5
  }
};

module.exports = config;
