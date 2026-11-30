const nodemailer = require('nodemailer');
const config = require('../config/env');
const { getOtpEmailTemplate, getWelcomeEmailTemplate } = require('../utils/templates');

let transporter = null;

function getTransporter() {
  if (transporter) return transporter;

  if (config.smtp.isConfigured()) {
    transporter = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.port === 465,
      auth: {
        user: config.smtp.user,
        pass: config.smtp.pass
      }
    });

    transporter.verify((err) => {
      if (err) {
        console.error('[EmailService] SMTP Verification Failed:', err.message);
      } else {
        console.log('[EmailService] SMTP Server connected and verified.');
      }
    });
  }
  return transporter;
}

async function sendOtpEmail(toEmail, otp, purpose = 'Account Verification') {
  const mailTransporter = getTransporter();

  if (!mailTransporter) {
    console.warn(`\n======================================================`);
    console.warn(`[EmailService] SMTP_HOST or SMTP_USER not configured in .env`);
    console.warn(`[EmailService] OTP FOR TESTING: ${otp} (sent to ${toEmail})`);
    console.warn(`======================================================\n`);
    return {
      success: true,
      mode: 'mock',
      message: 'SMTP not configured: OTP logged to server terminal for testing.'
    };
  }

  const mailOptions = {
    from: config.smtp.from,
    to: toEmail,
    subject: `HostelOS - ${otp} is your verification code`,
    html: getOtpEmailTemplate(otp, purpose, Math.round(config.otp.expirySeconds / 60))
  };

  const info = await mailTransporter.sendMail(mailOptions);
  return {
    success: true,
    mode: 'smtp',
    messageId: info.messageId
  };
}

async function sendWelcomeEmail(toEmail, fullName, role, hostelName) {
  const mailTransporter = getTransporter();
  if (!mailTransporter) return { success: true, mode: 'mock' };

  try {
    await mailTransporter.sendMail({
      from: config.smtp.from,
      to: toEmail,
      subject: `Welcome to HostelOS, ${fullName}!`,
      html: getWelcomeEmailTemplate(fullName, role, hostelName)
    });
  } catch (err) {
    console.error('[EmailService] Welcome email error:', err.message);
  }
}

module.exports = {
  sendOtpEmail,
  sendWelcomeEmail,
  getTransporter
};
