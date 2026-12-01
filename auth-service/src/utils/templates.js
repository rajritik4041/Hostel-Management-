function getOtpEmailTemplate(otp, purpose = 'Account Verification', expiryMinutes = 5) {
  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>HostelOS Verification Code</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f1f5f9; margin: 0; padding: 24px; color: #1e293b; }
    .container { max-width: 520px; margin: 0 auto; background: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 20px rgba(0, 0, 0, 0.05); }
    .header { background: linear-gradient(135deg, #0f172a 0%, #1e1b4b 100%); padding: 32px 24px; text-align: center; color: #ffffff; }
    .logo { font-size: 26px; font-weight: 800; letter-spacing: -0.5px; margin: 0; }
    .subtitle { font-size: 13px; color: #94a3b8; margin-top: 4px; text-transform: uppercase; letter-spacing: 1px; }
    .content { padding: 36px 32px; text-align: center; }
    .title { font-size: 20px; font-weight: 700; color: #0f172a; margin-bottom: 12px; }
    .desc { font-size: 15px; color: #64748b; line-height: 1.5; margin-bottom: 28px; }
    .otp-card { background: #f8fafc; border: 2px dashed #6366f1; border-radius: 12px; padding: 20px; margin: 0 auto 28px; display: inline-block; min-width: 240px; }
    .otp-code { font-size: 38px; font-weight: 800; letter-spacing: 10px; color: #4338ca; margin: 0; font-family: 'Courier New', Courier, monospace; }
    .expiry { font-size: 13px; color: #ef4444; font-weight: 600; margin-top: 8px; }
    .footer { background: #f8fafc; padding: 20px 24px; text-align: center; font-size: 12px; color: #94a3b8; border-top: 1px solid #e2e8f0; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1 class="logo">HostelOS</h1>
      <div class="subtitle">Smart College Hostel Management</div>
    </div>
    <div class="content">
      <h2 class="title">${purpose}</h2>
      <p class="desc">Please use the verification code below to proceed with your request. Do not share this code with anyone.</p>
      <div class="otp-card">
        <div class="otp-code">${otp}</div>
        <div class="expiry">Expires in ${expiryMinutes} minutes</div>
      </div>
      <p class="desc" style="font-size: 13px; margin-bottom: 0;">If you did not request this verification code, please ignore this email or notify your hostel administrator.</p>
    </div>
    <div class="footer">
      &copy; ${new Date().getFullYear()} HostelOS Platform. All rights reserved.<br>
      Automated system email &bull; Do not reply
    </div>
  </div>
</body>
</html>
  `;
}

function getWelcomeEmailTemplate(fullName, role, hostelName = null) {
  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Welcome to HostelOS</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #f1f5f9; padding: 24px; color: #1e293b; }
    .container { max-width: 520px; margin: 0 auto; background: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 20px rgba(0, 0, 0, 0.05); }
    .header { background: linear-gradient(135deg, #0f172a 0%, #1e1b4b 100%); padding: 32px 24px; text-align: center; color: #ffffff; }
    .content { padding: 36px 32px; }
    .badge { display: inline-block; background: #e0e7ff; color: #4338ca; padding: 4px 12px; border-radius: 999px; font-size: 12px; font-weight: 600; text-transform: uppercase; margin-bottom: 16px; }
    .footer { background: #f8fafc; padding: 20px 24px; text-align: center; font-size: 12px; color: #94a3b8; border-top: 1px solid #e2e8f0; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1 style="margin:0; font-size: 26px;">HostelOS</h1>
      <div style="font-size: 13px; color: #94a3b8; margin-top: 4px;">Smart College Hostel Platform</div>
    </div>
    <div class="content">
      <div class="badge">${role}</div>
      <h2 style="margin: 0 0 16px; color: #0f172a;">Welcome, ${fullName}!</h2>
      <p style="color: #64748b; line-height: 1.6;">Your official HostelOS account has been activated successfully. You can now log in via the mobile application to access attendance marking, room facilities, mess menus, notices, and payment services.</p>
      ${hostelName ? `<p style="background: #f1f5f9; padding: 12px 16px; border-radius: 8px; font-size: 14px; font-weight: 500;">Assigned Hostel: <strong>${hostelName}</strong></p>` : ''}
    </div>
    <div class="footer">
      &copy; ${new Date().getFullYear()} HostelOS Platform. All rights reserved.
    </div>
  </div>
</body>
</html>
  `;
}

function getPasswordResetConfirmationTemplate(fullName = 'Resident') {
  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Password Reset Successful</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #f1f5f9; padding: 24px; color: #1e293b; }
    .container { max-width: 520px; margin: 0 auto; background: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 20px rgba(0, 0, 0, 0.05); }
    .header { background: linear-gradient(135deg, #0f172a 0%, #1e1b4b 100%); padding: 32px 24px; text-align: center; color: #ffffff; }
    .content { padding: 36px 32px; }
    .footer { background: #f8fafc; padding: 20px 24px; text-align: center; font-size: 12px; color: #94a3b8; border-top: 1px solid #e2e8f0; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1 style="margin:0; font-size: 26px;">HostelOS</h1>
      <div style="font-size: 13px; color: #94a3b8; margin-top: 4px;">Security Notification</div>
    </div>
    <div class="content">
      <h2 style="margin: 0 0 16px; color: #0f172a;">Password Updated, ${fullName}</h2>
      <p style="color: #64748b; line-height: 1.6;">Your HostelOS account password has been successfully changed, and all previous active sessions have been signed out for your security.</p>
      <p style="color: #64748b; line-height: 1.6; margin-bottom: 0;">If you did not make this change, please contact your hostel administration immediately.</p>
    </div>
    <div class="footer">
      &copy; ${new Date().getFullYear()} HostelOS Platform. All rights reserved.
    </div>
  </div>
</body>
</html>
  `;
}

module.exports = {
  getOtpEmailTemplate,
  getWelcomeEmailTemplate,
  getPasswordResetConfirmationTemplate
};
