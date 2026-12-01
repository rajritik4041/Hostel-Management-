const { Resend } = require('resend');
const config = require('../config/env');
const {
  getOtpEmailTemplate,
  getWelcomeEmailTemplate,
  getPasswordResetConfirmationTemplate
} = require('../utils/templates');

let resendClient = null;

function getResendClient() {
  if (!config.email.isConfigured()) {
    return null;
  }
  if (!resendClient) {
    resendClient = new Resend(config.email.resendApiKey);
  }
  return resendClient;
}

/**
 * Reusable email sender backed by Resend HTTPS API (port 443, Render-compatible).
 */
async function sendEmail({ to, subject, html, text }) {
  const client = getResendClient();
  if (!client) {
    const err = new Error('Email service is not configured (missing RESEND_API_KEY).');
    err.code = 'EMAIL_NOT_CONFIGURED';
    throw err;
  }

  const payload = {
    from: config.email.from,
    to: Array.isArray(to) ? to : [to],
    subject,
    html,
    ...(text ? { text } : {})
  };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);

  try {
    const { data, error } = await client.emails.send(payload);
    if (error) {
      const err = new Error(error.message || 'Resend API rejected the email request.');
      err.code = error.name || 'RESEND_API_ERROR';
      err.statusCode = error.statusCode || 502;
      throw err;
    }
    return {
      success: true,
      mode: 'resend',
      messageId: data?.id || null
    };
  } catch (err) {
    if (err.name === 'AbortError') {
      const timeoutErr = new Error('Email delivery request timed out.');
      timeoutErr.code = 'EMAIL_TIMEOUT';
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function sendOtpEmail(toEmail, otp, purpose = 'Account Verification') {
  const expiryMinutes = Math.round(config.otp.expirySeconds / 60);
  const subject = `HostelOS - ${otp} is your ${purpose} code`;
  const html = getOtpEmailTemplate(otp, purpose, expiryMinutes);
  const text = `HostelOS ${purpose}\n\nYour verification code is: ${otp}\nThis code expires in ${expiryMinutes} minutes.\n\nIf you did not request this code, please ignore this email.`;

  return sendEmail({ to: toEmail, subject, html, text });
}

async function sendWelcomeEmail(toEmail, fullName, role, hostelName) {
  const subject = `Welcome to HostelOS, ${fullName}!`;
  const html = getWelcomeEmailTemplate(fullName, role, hostelName);
  const text = `Welcome to HostelOS, ${fullName}! Your ${role} account has been activated.${hostelName ? ` Assigned Hostel: ${hostelName}.` : ''}`;

  try {
    return await sendEmail({ to: toEmail, subject, html, text });
  } catch (err) {
    console.error('[EmailService] Welcome email error:', err.code || err.message);
    return { success: false, error: err.message };
  }
}

async function sendPasswordResetConfirmationEmail(toEmail, fullName) {
  const subject = 'HostelOS - Your password has been reset';
  const html = getPasswordResetConfirmationTemplate(fullName);
  const text = `Hello ${fullName || 'User'},\n\nYour HostelOS account password was successfully reset. If you did not perform this action, contact your hostel administrator immediately.`;

  try {
    return await sendEmail({ to: toEmail, subject, html, text });
  } catch (err) {
    console.error('[EmailService] Password reset confirmation email error:', err.code || err.message);
    return { success: false, error: err.message };
  }
}

module.exports = {
  sendEmail,
  sendOtpEmail,
  sendWelcomeEmail,
  sendPasswordResetConfirmationEmail
};
