const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const OtpVerification = require('../models/OtpVerification');
const ApprovedUser = require('../models/ApprovedUser');
const User = require('../models/User');
const config = require('../config/env');
const { sendOtpEmail, sendPasswordResetConfirmationEmail } = require('../services/emailService');
const { sendMobileOtp } = require('../services/smsService');
const { revokeAllUserSessions } = require('../services/tokenService');

function hashOtp(otp) {
  return crypto.createHash('sha256').update(String(otp)).digest('hex');
}

function generateNumericOtp() {
  return crypto.randomInt(100000, 1000000).toString();
}

/**
 * Send Email OTP with cooldown, rate-limiting, and SHA-256 hashing
 */
exports.sendEmailOtp = async (req, res) => {
  try {
    const { email, purpose = 'registration' } = req.body;
    if (!email || !email.includes('@')) {
      return res.status(400).json({ success: false, message: 'Valid official email address is required' });
    }

    const cleanEmail = email.toLowerCase().trim();

    // If registration purpose, verify against approved_users and ensure no active user exists
    if (purpose === 'registration') {
      const existingUser = await User.findOne({ email: cleanEmail, is_deleted: { $ne: true } });
      if (existingUser) {
        return res.status(409).json({
          success: false,
          code: 'ALREADY_REGISTERED',
          message: 'An account is already registered with this email. Please log in.'
        });
      }
      const approved = await ApprovedUser.findOne({ official_email: cleanEmail });
      if (!approved) {
        return res.status(403).json({
          success: false,
          code: 'NOT_APPROVED',
          message: 'This email is not approved by the college administration for registration.'
        });
      }
      if (approved.account_status === 'registered') {
        return res.status(409).json({
          success: false,
          code: 'ALREADY_REGISTERED',
          message: 'An account is already registered with this email. Please log in.'
        });
      }
      if (approved.account_status === 'revoked') {
        return res.status(403).json({
          success: false,
          code: 'ACCESS_REVOKED',
          message: 'Access has been revoked by administration.'
        });
      }
    } else if (purpose === 'student_creation') {
      const existingUser = await User.findOne({ email: cleanEmail, is_deleted: { $ne: true } });
      if (existingUser) {
        return res.status(409).json({
          success: false,
          code: 'ALREADY_EXISTS',
          message: `An account with this email already exists (${existingUser.role}).`
        });
      }
    } else if (purpose === 'password_reset' || purpose === 'login_otp') {
      const user = await User.findOne({ email: cleanEmail });
      if (!user) {
        return res.status(404).json({
          success: false,
          message: 'No active account found with this email address.'
        });
      }
    }

    // Cooldown check (60 seconds)
    const recentOtp = await OtpVerification.findOne({
      identifier: cleanEmail,
      type: 'email'
    }).sort({ created_at: -1 });

    if (recentOtp) {
      const elapsedSeconds = (Date.now() - new Date(recentOtp.created_at).getTime()) / 1000;
      if (elapsedSeconds < config.otp.resendCooldownSeconds) {
        const waitSec = Math.ceil(config.otp.resendCooldownSeconds - elapsedSeconds);
        return res.status(429).json({
          success: false,
          code: 'COOLDOWN_ACTIVE',
          message: `Please wait ${waitSec} seconds before requesting a new verification code.`
        });
      }
    }

    // Hourly rate check: max 5 requests per hour for this email
    const oneHourAgo = new Date(Date.now() - 3600 * 1000);
    const hourlyCount = await OtpVerification.countDocuments({
      identifier: cleanEmail,
      type: 'email',
      created_at: { $gt: oneHourAgo }
    });

    if (hourlyCount >= config.otp.maxPerHour) {
      return res.status(429).json({
        success: false,
        code: 'HOURLY_LIMIT_EXCEEDED',
        message: 'Maximum OTP requests for this email reached (5/hour). Please try again later.'
      });
    }

    // Invalidate existing active unverified OTPs
    await OtpVerification.deleteMany({ identifier: cleanEmail, type: 'email', is_verified: false });

    // Generate new secure OTP
    const rawOtp = generateNumericOtp();
    const otpHash = hashOtp(rawOtp);
    const expiresAt = new Date(Date.now() + config.otp.expirySeconds * 1000);

    await OtpVerification.create({
      identifier: cleanEmail,
      type: 'email',
      otp_hash: otpHash,
      attempts: 0,
      is_verified: false,
      expires_at: expiresAt
    });

    const purposeText = purpose === 'password_reset'
      ? 'Password Reset'
      : purpose === 'student_creation'
        ? 'Student Email Verification'
        : 'Account Verification';
    let emailResult;
    try {
      emailResult = await sendOtpEmail(cleanEmail, rawOtp, purposeText);
    } catch (emailErr) {
      // Remove unsent OTP so user is not blocked by cooldown on failed delivery
      await OtpVerification.deleteOne({ identifier: cleanEmail, type: 'email', otp_hash: otpHash }).catch(() => {});
      console.error('[sendEmailOtp] Resend delivery failed:', emailErr.code || 'EMAIL_ERROR', emailErr.message);

      if (emailErr.code === 'EMAIL_NOT_CONFIGURED') {
        return res.status(503).json({
          success: false,
          code: 'EMAIL_NOT_CONFIGURED',
          message: 'Email service is not configured on the server. Set RESEND_API_KEY and EMAIL_FROM.'
        });
      }
      if (emailErr.code === 'EMAIL_TIMEOUT') {
        return res.status(504).json({
          success: false,
          code: 'EMAIL_TIMEOUT',
          message: 'Email delivery timed out. Please try again.'
        });
      }
      const safeDetail = String(emailErr.message || '').replace(/re_[A-Za-z0-9_]+/g, '[REDACTED]');
      return res.status(502).json({
        success: false,
        code: 'EMAIL_DELIVERY_FAILED',
        message: safeDetail
          ? `Email delivery failed: ${safeDetail}`
          : 'Unable to deliver verification email right now. Please verify sender domain or try again later.'
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Verification code sent to your official email.',
      expiry_seconds: config.otp.expirySeconds,
      mode: emailResult.mode,
      details: emailResult.message || undefined
    });
  } catch (error) {
    console.error('[sendEmailOtp] Error:', error);
    return res.status(500).json({ success: false, message: 'Internal server error processing OTP request' });
  }
};

/**
 * Verify Email OTP
 */
exports.verifyEmailOtp = async (req, res) => {
  try {
    const { email, otp } = req.body;
    if (!email || !otp) {
      return res.status(400).json({ success: false, message: 'Email and 6-digit OTP code are required' });
    }

    const cleanEmail = email.toLowerCase().trim();
    const cleanOtp = String(otp).trim();

    const record = await OtpVerification.findOne({
      identifier: cleanEmail,
      type: 'email',
      is_verified: false
    }).sort({ created_at: -1 });

    if (!record) {
      return res.status(400).json({
        success: false,
        code: 'OTP_NOT_FOUND',
        message: 'No active verification code found or code already used. Please request a new one.'
      });
    }

    if (new Date() > new Date(record.expires_at)) {
      await OtpVerification.deleteOne({ _id: record._id });
      return res.status(400).json({
        success: false,
        code: 'OTP_EXPIRED',
        message: 'Verification code has expired. Please request a new one.'
      });
    }

    if (record.attempts >= config.otp.maxAttempts) {
      await OtpVerification.deleteOne({ _id: record._id });
      return res.status(429).json({
        success: false,
        code: 'MAX_ATTEMPTS_EXCEEDED',
        message: 'Maximum verification attempts exceeded. Code has been invalidated.'
      });
    }

    const inputHash = hashOtp(cleanOtp);
    if (inputHash !== record.otp_hash) {
      record.attempts += 1;
      await record.save();
      const remaining = config.otp.maxAttempts - record.attempts;
      return res.status(400).json({
        success: false,
        code: 'INVALID_OTP',
        message: `Invalid verification code. ${remaining} attempt(s) remaining.`
      });
    }

    // Success: mark as verified
    record.is_verified = true;
    await record.save();

    return res.status(200).json({
      success: true,
      message: 'Email verified successfully.'
    });
  } catch (error) {
    console.error('[verifyEmailOtp] Error:', error);
    return res.status(500).json({ success: false, message: 'Internal server error verifying OTP' });
  }
};

/**
 * Send Mobile OTP
 */
exports.sendMobileOtp = async (req, res) => {
  try {
    const { phone_number } = req.body;
    if (!phone_number || phone_number.length < 10) {
      return res.status(400).json({ success: false, message: 'Valid phone number required' });
    }

    const cleanPhone = phone_number.replace(/\s+/g, '');

    // Invalidate existing
    await OtpVerification.deleteMany({ identifier: cleanPhone, type: 'mobile', is_verified: false });

    const rawOtp = generateNumericOtp();
    const otpHash = hashOtp(rawOtp);
    const expiresAt = new Date(Date.now() + config.otp.expirySeconds * 1000);

    await OtpVerification.create({
      identifier: cleanPhone,
      type: 'mobile',
      otp_hash: otpHash,
      attempts: 0,
      is_verified: false,
      expires_at: expiresAt
    });

    const smsResult = await sendMobileOtp(cleanPhone, rawOtp);

    return res.status(200).json({
      success: true,
      message: 'Mobile OTP sent successfully.',
      expiry_seconds: config.otp.expirySeconds,
      mode: smsResult.mode,
      details: smsResult.message
    });
  } catch (error) {
    console.error('[sendMobileOtp] Error:', error);
    return res.status(500).json({ success: false, message: 'Error sending mobile OTP' });
  }
};

/**
 * Verify Mobile OTP
 */
exports.verifyMobileOtp = async (req, res) => {
  try {
    const { phone_number, otp } = req.body;
    if (!phone_number || !otp) {
      return res.status(400).json({ success: false, message: 'Phone number and OTP code required' });
    }

    const cleanPhone = phone_number.replace(/\s+/g, '');
    const cleanOtp = String(otp).trim();

    const record = await OtpVerification.findOne({
      identifier: cleanPhone,
      type: 'mobile',
      is_verified: false
    }).sort({ created_at: -1 });

    if (!record || new Date() > new Date(record.expires_at)) {
      return res.status(400).json({ success: false, message: 'Invalid or expired mobile OTP' });
    }

    if (record.attempts >= config.otp.maxAttempts) {
      await OtpVerification.deleteOne({ _id: record._id });
      return res.status(429).json({ success: false, message: 'Max attempts exceeded' });
    }

    const inputHash = hashOtp(cleanOtp);
    if (inputHash !== record.otp_hash) {
      record.attempts += 1;
      await record.save();
      return res.status(400).json({ success: false, message: 'Incorrect mobile OTP' });
    }

    record.is_verified = true;
    await record.save();

    return res.status(200).json({
      success: true,
      message: 'Mobile number verified successfully'
    });
  } catch (error) {
    console.error('[verifyMobileOtp] Error:', error);
    return res.status(500).json({ success: false, message: 'Error verifying mobile OTP' });
  }
};

/**
 * Forgot password - initiates email OTP for password reset
 */
exports.forgotPassword = async (req, res) => {
  req.body.purpose = 'password_reset';
  return exports.sendEmailOtp(req, res);
};

/**
 * Reset password using verified OTP
 */
exports.resetPassword = async (req, res) => {
  try {
    const { email, otp, new_password } = req.body;
    if (!email || !otp || !new_password) {
      return res.status(400).json({ success: false, message: 'Email, OTP, and new password are required' });
    }

    if (new_password.length < 8) {
      return res.status(400).json({ success: false, message: 'Password must be at least 8 characters long' });
    }

    const cleanEmail = email.toLowerCase().trim();
    const cleanOtp = String(otp).trim();

    // Verify OTP record
    const record = await OtpVerification.findOne({
      identifier: cleanEmail,
      type: 'email'
    }).sort({ created_at: -1 });

    if (!record || new Date() > new Date(record.expires_at)) {
      return res.status(400).json({ success: false, message: 'Invalid or expired OTP' });
    }

    const inputHash = hashOtp(cleanOtp);
    if (inputHash !== record.otp_hash) {
      return res.status(400).json({ success: false, message: 'Invalid OTP code' });
    }

    const user = await User.findOne({ email: cleanEmail });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    // Hash password using bcrypt
    const salt = await bcrypt.genSalt(12);
    user.password_hash = await bcrypt.hash(new_password, salt);
    await user.save();

    // Delete used OTP
    await OtpVerification.deleteOne({ _id: record._id });

    // Revoke all existing refresh sessions for security
    await revokeAllUserSessions(user._id);

    // Send password reset confirmation email (non-blocking)
    sendPasswordResetConfirmationEmail(cleanEmail, user.full_name).catch(() => {});

    return res.status(200).json({
      success: true,
      message: 'Password reset successful. Please log in with your new password.'
    });
  } catch (error) {
    console.error('[resetPassword] Error:', error);
    return res.status(500).json({ success: false, message: 'Error resetting password' });
  }
};
