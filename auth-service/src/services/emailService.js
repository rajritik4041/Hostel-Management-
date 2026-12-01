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
      connectionTimeout: 6000,
      greetingTimeout: 6000,
      socketTimeout: 8000,
      auth: {
        user: config.smtp.user,
        pass: config.smtp.pass
      }
    });
  }
  return transporter;
}

async function sendViaHttpsProvider(toEmail, subject, html) {
  // 1. Brevo (Sendinblue) HTTPS API - works on Render Free Plan with Gmail sender
  const brevoKey = process.env.BREVO_API_KEY;
  if (brevoKey) {
    const senderEmail = (config.smtp.user || 'no-reply@hostelos.app').trim();
    const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': brevoKey,
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify({
        sender: { name: 'HostelOS Administration', email: senderEmail },
        to: [{ email: toEmail }],
        subject,
        htmlContent: html
      })
    });
    if (!resp.ok) {
      const txt = await resp.text();
      throw new Error(`Brevo API ${resp.status}: ${txt}`);
    }
    const data = await resp.json();
    return { success: true, mode: 'brevo_https', messageId: data.messageId };
  }

  // 2. Resend HTTPS API - works on Render Free Plan
  const resendKey = process.env.RESEND_API_KEY;
  if (resendKey) {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${resendKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: process.env.RESEND_FROM || 'HostelOS <onboarding@resend.dev>',
        to: [toEmail],
        subject,
        html
      })
    });
    if (!resp.ok) {
      const txt = await resp.text();
      throw new Error(`Resend API ${resp.status}: ${txt}`);
    }
    const data = await resp.json();
    return { success: true, mode: 'resend_https', messageId: data.id };
  }

  // 3. Custom HTTPS Email Webhook (e.g., Google Apps Script)
  const webhookUrl = process.env.EMAIL_WEBHOOK_URL;
  if (webhookUrl) {
    const resp = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: toEmail, subject, html })
    });
    if (!resp.ok) {
      const txt = await resp.text();
      throw new Error(`Email Webhook ${resp.status}: ${txt}`);
    }
    return { success: true, mode: 'https_webhook' };
  }

  return null;
}

async function sendOtpEmail(toEmail, otp, purpose = 'Account Verification') {
  const subject = `HostelOS - ${otp} is your verification code`;
  const html = getOtpEmailTemplate(otp, purpose, Math.round(config.otp.expirySeconds / 60));

  // Prefer HTTPS email providers first (never blocked by Render Free Plan)
  const httpsRes = await sendViaHttpsProvider(toEmail, subject, html);
  if (httpsRes) return httpsRes;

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
    subject,
    html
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
