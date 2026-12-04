const mongoose = require('mongoose');
const Appointment = require('../models/Appointment');
const { emitAppointmentEvent } = require('../socket');

const ALLOWED_METHODS = ['card', 'cash', 'upi'];

const validateCardPayload = (cardDetails = {}) => {
  const digits = String(cardDetails.cardNumber || '').replace(/\s+/g, '');
  const expiry = String(cardDetails.expiry || '').trim();
  const cvc = String(cardDetails.cvc || '').trim();

  if (!/^\d{16}$/.test(digits)) {
    return { valid: false, message: 'A valid 16-digit card number is required' };
  }
  if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(expiry)) {
    return { valid: false, message: 'A valid card expiry (MM/YY) is required' };
  }
  if (!/^\d{3,4}$/.test(cvc)) {
    return { valid: false, message: 'A valid 3 or 4 digit CVC is required' };
  }
  return { valid: true, cardLast4: digits.slice(-4) };
};

// Process payment (simulated mode with validation & clear distinction from live gateway)
const processPayment = async (req, res) => {
  try {
    const { appointmentId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(appointmentId)) {
      return res.status(400).json({ success: false, message: 'Invalid appointment ID' });
    }

    const { paymentMethod, amount, cardDetails, upiConfirmed } = req.body;

    if (!paymentMethod || !ALLOWED_METHODS.includes(paymentMethod)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid payment method. Allowed: card, cash, upi'
      });
    }

    const appointment = await Appointment.findById(appointmentId)
      .populate('patientId', 'name email phone')
      .populate('doctorId', 'name email specialty');

    if (!appointment) {
      return res.status(404).json({
        success: false,
        message: 'Appointment not found'
      });
    }

    if (appointment.patientId?._id.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized'
      });
    }

    if (appointment.status === 'cancelled') {
      return res.status(400).json({
        success: false,
        message: 'Cannot pay for a cancelled appointment'
      });
    }

    if (appointment.paymentStatus === 'paid') {
      return res.status(400).json({
        success: false,
        message: 'Appointment is already paid'
      });
    }

    const expectedAmount = Number(appointment.amount || 50);
    const requestedAmount = amount !== undefined ? Number(amount) : expectedAmount;
    if (!Number.isFinite(requestedAmount) || requestedAmount <= 0 || requestedAmount !== expectedAmount) {
      return res.status(400).json({
        success: false,
        message: `Payment amount must match appointment fee ($${expectedAmount.toFixed(2)})`
      });
    }

    const transactionRef = `SIM-${Date.now()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

    if (paymentMethod === 'card') {
      const cardCheck = validateCardPayload(cardDetails);
      if (!cardCheck.valid) {
        return res.status(400).json({ success: false, message: cardCheck.message });
      }
      appointment.paymentStatus = 'paid';
      appointment.paymentMethod = 'card';
      appointment.isSimulated = true;
      appointment.paymentVerificationStatus = 'simulated_verified';
      appointment.paymentDate = new Date();
      appointment.paymentId = transactionRef;
      appointment.paymentDetails = {
        cardLast4: cardCheck.cardLast4,
        gateway: 'MediTrack Simulated Card Gateway',
        transactionRef
      };
    } else if (paymentMethod === 'upi') {
      if (!upiConfirmed) {
        return res.status(400).json({
          success: false,
          message: 'UPI payment confirmation is required before marking as paid'
        });
      }
      appointment.paymentStatus = 'paid';
      appointment.paymentMethod = 'upi';
      appointment.isSimulated = true;
      appointment.paymentVerificationStatus = 'simulated_verified';
      appointment.paymentDate = new Date();
      appointment.paymentId = transactionRef;
      appointment.paymentDetails = {
        gateway: 'MediTrack Simulated UPI',
        transactionRef
      };
    } else {
      // Cash: confirm pay-at-clinic intent without falsely marking paid before clinic receipt
      appointment.paymentStatus = 'pending';
      appointment.paymentMethod = 'cash';
      appointment.isSimulated = true;
      appointment.paymentVerificationStatus = 'pay_at_clinic';
      appointment.paymentId = `CASH-PENDING-${Date.now()}`;
      appointment.paymentDetails = {
        gateway: 'Clinic Cash Desk',
        transactionRef: appointment.paymentId
      };
    }

    appointment.amount = expectedAmount;
    await appointment.save();

    emitAppointmentEvent('appointment:updated', appointment);

    res.status(200).json({
      success: true,
      message:
        paymentMethod === 'cash'
          ? 'Pay-at-clinic cash option confirmed. Payment remains pending until collected at clinic.'
          : 'Simulated payment verified successfully',
      data: {
        appointmentId: appointment._id,
        paymentStatus: appointment.paymentStatus,
        paymentMethod: appointment.paymentMethod,
        paymentId: appointment.paymentId,
        amount: appointment.amount,
        paymentDate: appointment.paymentDate,
        isSimulated: appointment.isSimulated,
        paymentVerificationStatus: appointment.paymentVerificationStatus,
        paymentDetails: appointment.paymentDetails
      }
    });
  } catch (error) {
    console.error('❌ Payment processing error:', error);
    res.status(500).json({
      success: false,
      message: 'Payment processing failed'
    });
  }
};

// Receptionist confirms cash received at clinic
const confirmCashPayment = async (req, res) => {
  try {
    const { appointmentId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(appointmentId)) {
      return res.status(400).json({ success: false, message: 'Invalid appointment ID' });
    }

    const appointment = await Appointment.findById(appointmentId)
      .populate('patientId', 'name email phone')
      .populate('doctorId', 'name email specialty');

    if (!appointment) {
      return res.status(404).json({ success: false, message: 'Appointment not found' });
    }

    if (appointment.paymentStatus === 'paid') {
      return res.status(400).json({ success: false, message: 'Appointment is already marked paid' });
    }

    appointment.paymentStatus = 'paid';
    appointment.paymentMethod = 'cash';
    appointment.isSimulated = false;
    appointment.paymentVerificationStatus = 'pay_at_clinic';
    appointment.paymentDate = new Date();
    appointment.paymentId = `CASH-${Date.now()}`;
    appointment.paymentDetails = {
      gateway: 'Clinic Cash Desk',
      transactionRef: appointment.paymentId
    };

    await appointment.save();
    emitAppointmentEvent('appointment:updated', appointment);

    res.status(200).json({
      success: true,
      message: 'Cash payment confirmed at clinic',
      data: appointment
    });
  } catch (error) {
    console.error('❌ Confirm cash error:', error);
    res.status(500).json({ success: false, message: 'Server Error' });
  }
};

// Get payment status
const getPaymentStatus = async (req, res) => {
  try {
    const { appointmentId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(appointmentId)) {
      return res.status(400).json({ success: false, message: 'Invalid appointment ID' });
    }

    const appointment = await Appointment.findById(appointmentId);
    if (!appointment) {
      return res.status(404).json({
        success: false,
        message: 'Appointment not found'
      });
    }

    const isOwner = appointment.patientId.toString() === req.user._id.toString();
    const isStaff = req.user.role === 'receptionist' || req.user.role === 'doctor';
    if (!isOwner && !isStaff) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized'
      });
    }

    res.status(200).json({
      success: true,
      data: {
        paymentStatus: appointment.paymentStatus,
        paymentMethod: appointment.paymentMethod,
        amount: appointment.amount,
        paymentDate: appointment.paymentDate,
        paymentId: appointment.paymentId,
        isSimulated: appointment.isSimulated,
        paymentVerificationStatus: appointment.paymentVerificationStatus,
        paymentDetails: appointment.paymentDetails
      }
    });
  } catch (error) {
    console.error('❌ Get payment status error:', error);
    res.status(500).json({
      success: false,
      message: 'Server Error'
    });
  }
};

// Get payment history for patient
const getPaymentHistory = async (req, res) => {
  try {
    const appointments = await Appointment.find({
      patientId: req.user._id,
      $or: [
        { paymentStatus: 'paid' },
        { paymentMethod: 'cash', paymentVerificationStatus: 'pay_at_clinic' }
      ]
    })
      .populate('doctorId', 'name specialty')
      .sort({ updatedAt: -1 });

    res.status(200).json({
      success: true,
      count: appointments.length,
      data: appointments
    });
  } catch (error) {
    console.error('❌ Get payment history error:', error);
    res.status(500).json({
      success: false,
      message: 'Server Error'
    });
  }
};

module.exports = {
  processPayment,
  confirmCashPayment,
  getPaymentStatus,
  getPaymentHistory
};
