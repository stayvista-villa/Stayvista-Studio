const nodemailer = require('nodemailer');
const { supabase } = require('./supabase');

async function sendJobEmail(userId, propertyName, result) {
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
    console.warn('[Mailer] Warning: SMTP credentials are not configured. Skipping email.');
    return;
  }

  // Fetch user information from database
  const { data: user, error } = await supabase
    .from('users')
    .select('name, email')
    .eq('id', userId)
    .single();

  if (error || !user) {
    console.error(`[Mailer] Error fetching user ${userId} for email:`, error);
    return;
  }

  const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    family: 4,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    }
  });

  const appUrl = process.env.PUBLIC_URL || process.env.RAILWAY_STATIC_URL || 'http://localhost:3000';
  const baseUrl = appUrl.startsWith('http') ? appUrl : `https://${appUrl}`;
  const downloadLink = result.reelUrl ? `${baseUrl}${result.reelUrl}` : '';

  const mailOptions = {
    from: process.env.SMTP_FROM || `StayVista Content Tool <${process.env.SMTP_USER}>`,
    to: user.email,
    subject: `Your reel is ready — ${propertyName}`,
    text: `Hi ${user.name || 'StayVista User'},

Your reel for ${propertyName} is ready.

CAPTION:
${result.caption || ''}

HASHTAGS:
${result.hashtags || ''}

DOWNLOAD YOUR REEL:
${downloadLink || 'N/A'}
`
  };

  console.log(`[Mailer] Sending job completion email to ${user.email}...`);
  await transporter.sendMail(mailOptions);
  console.log(`[Mailer] Email sent successfully to ${user.email}`);
}

module.exports = { sendJobEmail };
