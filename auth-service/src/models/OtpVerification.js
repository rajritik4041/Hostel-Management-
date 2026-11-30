const mongoose = require('mongoose');

const otpVerificationSchema = new mongoose.Schema({
  identifier: { type: String, required: true, lowercase: true, trim: true, index: true },
  type: { 
    type: String, 
    required: true, 
    enum: ['email', 'mobile', 'password_reset', 'login_otp'] 
  },
  otp_hash: { type: String, required: true },
  attempts: { type: Number, default: 0 },
  is_verified: { type: Boolean, default: false },
  expires_at: { type: Date, required: true, index: { expires: 0 } }, // Auto-delete on expiration
  created_at: { type: Date, default: Date.now }
}, {
  collection: 'otp_verifications'
});

// Compound index for querying active unverified OTPs
otpVerificationSchema.index({ identifier: 1, type: 1, is_verified: 1 });

module.exports = mongoose.model('OtpVerification', otpVerificationSchema);
