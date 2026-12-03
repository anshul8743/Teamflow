const nodemailer = require('nodemailer');

module.exports = async function sendEmail({ to, subject, html, text }) {
  // Dev fallback: no SMTP configured -> print the email to the console.
  if (!process.env.SMTP_HOST) {
    console.log('\n--- EMAIL (dev mode) ---\nTo:', to, '\nSubject:', subject, '\n', text, '\n------------------------\n');
    return;
  }
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  await transporter.sendMail({ from: process.env.MAIL_FROM, to, subject, html, text });
};
