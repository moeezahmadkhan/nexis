const nodemailer = require('nodemailer');
require('dotenv').config({ path: '.env' });

async function test() {
  console.log('Testing with USER:', process.env.MAIL_USER);
  const transporter = nodemailer.createTransport({
    service: 'Gmail',
    auth: { user: process.env.MAIL_USER, pass: process.env.MAIL_PASS },
  });

  try {
    const info = await transporter.sendMail({
      from: `"Silmaril Test" <${process.env.MAIL_USER}>`,
      to: 'moeezfounder@gmail.com',
      subject: 'Test Email from Silmaril',
      text: 'This is a test email to verify SMTP settings.',
    });
    console.log('Email sent successfully:', info.messageId);
  } catch (error) {
    console.error('Failed to send email:', error.message);
  }
}

test();
