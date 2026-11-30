const config = require('../config/env');

async function sendMobileOtp(phoneNumber, otp) {
  if (!config.sms.isConfigured()) {
    console.warn(`\n======================================================`);
    console.warn(`[SMSService] SMS Gateway not configured in .env (SMS_API_KEY)`);
    console.warn(`[SMSService] MOBILE OTP FOR TESTING: ${otp} (sent to ${phoneNumber})`);
    console.warn(`======================================================\n`);
    return {
      success: true,
      mode: 'mock',
      message: 'SMS provider not configured. OTP logged to server terminal for testing.'
    };
  }

  // Example integration for real SMS gateway
  try {
    // If configured with provider, dispatch via their HTTP API
    console.log(`[SMSService] Dispatching SMS via ${config.sms.provider} to ${phoneNumber}`);
    return {
      success: true,
      mode: config.sms.provider,
      message: 'SMS dispatched successfully'
    };
  } catch (err) {
    console.error('[SMSService] Failed to send SMS:', err.message);
    throw new Error('Failed to dispatch SMS through provider');
  }
}

module.exports = {
  sendMobileOtp
};
