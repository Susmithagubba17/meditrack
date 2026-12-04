const nodemailer = require('nodemailer');

const hasValidEmailCredentials = () => {
  const user = process.env.EMAIL_USER;
  const pass = process.env.EMAIL_PASSWORD;
  return Boolean(
    user &&
    pass &&
    user !== 'your_email@gmail.com' &&
    pass !== 'your_app_password'
  );
};

// Configure email transporter lazily after dotenv loads
const getTransporter = () => {
  if (!hasValidEmailCredentials()) {
    return null;
  }

  return nodemailer.createTransport({
    service: 'gmail', // or 'outlook', 'yahoo', etc.
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASSWORD
    }
  });
};

/**
 * Sends an email using configured SMTP credentials, returning false if skipped or failed.
 */
const sendMail = async ({ to, subject, html, successLabel }) => {
  try {
    const transporter = getTransporter();
    if (!transporter) {
      console.warn('⚠️ Email skipped: EMAIL_USER / EMAIL_PASSWORD not configured in backend/.env');
      return false;
    }

    await transporter.sendMail({
      from: process.env.EMAIL_USER,
      to,
      subject,
      html
    });
    console.log(successLabel, to);
    return true;
  } catch (error) {
    console.error('❌ Email error:', error);
    return false;
  }
};

// Send appointment confirmation email
const sendAppointmentConfirmation = async (patientEmail, patientName, doctorName, dateTime, reason) => {
  return sendMail({
    to: patientEmail,
    subject: 'Appointment Confirmation - MediTrack',
    successLabel: '✅ Email sent to:',
    html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2 style="color: #1a73e8;">🏥 Appointment Confirmation</h2>
          <p>Dear <strong>${patientName}</strong>,</p>
          <p>Your appointment has been confirmed with:</p>
          <div style="background: #f5f5f5; padding: 15px; border-radius: 8px; margin: 20px 0;">
            <p><strong>👨‍⚕️ Doctor:</strong> ${doctorName}</p>
            <p><strong>📅 Date:</strong> ${new Date(dateTime).toLocaleDateString()}</p>
            <p><strong>⏰ Time:</strong> ${new Date(dateTime).toLocaleTimeString()}</p>
            <p><strong>📝 Reason:</strong> ${reason}</p>
          </div>
          <p>Please arrive 15 minutes before your appointment.</p>
          <hr style="margin: 20px 0;" />
          <p style="color: #666; font-size: 14px;">This is an automated message from MediTrack.</p>
        </div>
      `
  });
};

// Send prescription confirmation email
const sendPrescriptionEmail = async (patientEmail, patientName, medications, prescriptionNumber) => {
  const medList = medications.map(med =>
    `<li><strong>${med.name}</strong> - ${med.dosage}, ${med.frequency}, ${med.duration}</li>`
  ).join('');

  return sendMail({
    to: patientEmail,
    subject: 'New Prescription - MediTrack',
    successLabel: '✅ Prescription email sent to:',
    html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2 style="color: #6f42c1;">💊 New Prescription</h2>
          <p>Dear <strong>${patientName}</strong>,</p>
          <p>A new prescription has been created for you:</p>
          <div style="background: #f5f5f5; padding: 15px; border-radius: 8px; margin: 20px 0;">
            <p><strong>📋 Prescription Number:</strong> ${prescriptionNumber}</p>
            <p><strong>💊 Medications:</strong></p>
            <ul>${medList}</ul>
          </div>
          <p>Please visit your pharmacy to fill this prescription.</p>
          <hr style="margin: 20px 0;" />
          <p style="color: #666; font-size: 14px;">This is an automated message from MediTrack.</p>
        </div>
      `
  });
};

// Send password reset email
const sendPasswordResetEmail = async (userEmail, userName, resetUrl, resetToken) => {
  return sendMail({
    to: userEmail,
    subject: 'Password Reset - MediTrack',
    successLabel: '✅ Password reset email sent to:',
    html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2 style="color: #1a73e8;">🔐 Password Reset Request</h2>
          <p>Dear <strong>${userName}</strong>,</p>
          <p>You requested a password reset for your MediTrack account.</p>
          <p style="margin: 20px 0;">
            <a href="${resetUrl}" style="background: #1a73e8; color: white; padding: 12px 20px; text-decoration: none; border-radius: 6px; display: inline-block;">
              Reset Password
            </a>
          </p>
          <p>Or use this reset token: <strong>${resetToken}</strong></p>
          <p style="color: #666; font-size: 13px;">This link and token expire in 15 minutes. If you did not request this, please ignore this email.</p>
          <hr style="margin: 20px 0;" />
          <p style="color: #666; font-size: 14px;">This is an automated message from MediTrack.</p>
        </div>
      `
  });
};

module.exports = {
  hasValidEmailCredentials,
  sendAppointmentConfirmation,
  sendPrescriptionEmail,
  sendPasswordResetEmail
};