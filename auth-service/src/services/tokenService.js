const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const config = require('../config/env');
const RefreshSession = require('../models/RefreshSession');

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function generateAccessToken(user) {
  const payload = {
    userId: user._id.toString(),
    email: user.email,
    role: user.role,
    hostelId: user.hostel_id || null,
    fullName: user.full_name,
    permissions: user.permissions || []
  };

  return jwt.sign(payload, config.jwtSecret, {
    expiresIn: `${config.jwtAccessExpiryMinutes}m`
  });
}

async function createRefreshSession(userId, deviceInfo = 'Mobile App', ipAddress = '') {
  const rawRefreshToken = crypto.randomBytes(40).toString('hex');
  const hashedToken = hashToken(rawRefreshToken);
  const expiresAt = new Date(Date.now() + config.jwtRefreshExpiryDays * 24 * 60 * 60 * 1000);

  await RefreshSession.create({
    user_id: userId,
    refresh_token_hash: hashedToken,
    device_info: deviceInfo,
    ip_address: ipAddress,
    expires_at: expiresAt
  });

  return {
    refreshToken: rawRefreshToken,
    expiresAt
  };
}

async function verifyAndRotateRefreshToken(rawRefreshToken, deviceInfo = 'Mobile App', ipAddress = '') {
  const hashedToken = hashToken(rawRefreshToken);
  const session = await RefreshSession.findOne({
    refresh_token_hash: hashedToken,
    is_revoked: false,
    expires_at: { $gt: new Date() }
  });

  if (!session) {
    throw new Error('Invalid or expired refresh token');
  }

  // Revoke the old session to enforce rotation
  session.is_revoked = true;
  await session.save();

  // Create new refresh session
  const newSession = await createRefreshSession(session.user_id, deviceInfo, ipAddress);
  return {
    userId: session.user_id,
    newRefreshToken: newSession.refreshToken
  };
}

async function revokeAllUserSessions(userId) {
  await RefreshSession.updateMany({ user_id: userId, is_revoked: false }, { is_revoked: true });
}

module.exports = {
  hashToken,
  generateAccessToken,
  createRefreshSession,
  verifyAndRotateRefreshToken,
  revokeAllUserSessions
};
