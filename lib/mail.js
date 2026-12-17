import nodemailer from 'nodemailer';

export function createMailer(smtp) {
  const t = smtp && nodemailer.createTransport({
    host: smtp.host, port: smtp.port, secure: smtp.port === 465,
    auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined,
    connectionTimeout: 10000, socketTimeout: 15000,
  });
  // Returns a status string and never throws: the order is already saved, so a mail fault must not lose it.
  return async ({ to, subject, text, replyTo }) => {
    if (!to) return 'no address set';
    if (!t) return 'email not set up';
    try { await t.sendMail({ from: smtp.from, to, subject, text, replyTo: replyTo || undefined }); return 'sent'; }
    catch (e) { console.error('Email failed:', e.message); return 'failed'; }
  };
}
