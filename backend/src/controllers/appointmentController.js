const mongoose = require('mongoose');
const Appointment = require('../models/Appointment');
const User = require('../models/User');
const { sendAppointmentConfirmation } = require('../services/emailService');
const { emitAppointmentEvent } = require('../socket');

const ALLOWED_STATUSES = ['scheduled', 'arrived', 'in-progress', 'completed', 'cancelled', 'no-show'];

const getAppointments = async (req, res) => {
  try {
    const query = {};

    if (req.user.role === 'doctor') {
      query.doctorId = req.user._id;
    } else if (req.user.role === 'patient') {
      query.patientId = req.user._id;
    }

    const appointments = await Appointment.find(query)
      .populate('patientId', 'name email phone')
      .populate('doctorId', 'name email specialty')
      .sort({ dateTime: 1 });

    res.status(200).json({ success: true, count: appointments.length, data: appointments });
  } catch (error) {
    console.error('❌ Get appointments error:', error);
    res.status(500).json({ success: false, message: 'Server Error' });
  }
};

const getAppointment = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid appointment ID' });
    }

    const appointment = await Appointment.findById(req.params.id)
      .populate('patientId', 'name email phone')
      .populate('doctorId', 'name email specialty');

    if (!appointment) {
      return res.status(404).json({ success: false, message: 'Appointment not found' });
    }

    if (req.user.role === 'patient' && appointment.patientId?._id.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }
    if (req.user.role === 'doctor' && appointment.doctorId?._id.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }

    res.status(200).json({ success: true, data: appointment });
  } catch (error) {
    console.error('❌ Get appointment error:', error);
    res.status(500).json({ success: false, message: 'Server Error' });
  }
};

const createAppointment = async (req, res) => {
  try {
    const { patientId, doctorId, dateTime, duration, reason } = req.body;

    if (!doctorId || !mongoose.Types.ObjectId.isValid(doctorId)) {
      return res.status(400).json({ success: false, message: 'Valid doctorId is required' });
    }

    const parsedDate = new Date(dateTime);
    if (!dateTime || Number.isNaN(parsedDate.getTime())) {
      return res.status(400).json({ success: false, message: 'Valid appointment dateTime is required' });
    }

    if (!reason || !String(reason).trim()) {
      return res.status(400).json({ success: false, message: 'Reason for visit is required' });
    }

    let finalPatientId = patientId;
    if (req.user.role === 'patient') {
      finalPatientId = req.user._id;
    } else if (!finalPatientId || !mongoose.Types.ObjectId.isValid(finalPatientId)) {
      return res.status(400).json({ success: false, message: 'Valid patientId is required' });
    }

    const patient = await User.findById(finalPatientId);
    if (!patient || patient.role !== 'patient') {
      return res.status(404).json({ success: false, message: 'Patient not found' });
    }

    const doctor = await User.findById(doctorId);
    if (!doctor || doctor.role !== 'doctor') {
      return res.status(404).json({ success: false, message: 'Doctor not found' });
    }

    const slotDuration = Number(duration) > 0 ? Number(duration) : 30;
    const slotStart = parsedDate;
    const slotEnd = new Date(slotStart.getTime() + slotDuration * 60 * 1000);

    // Check for overlapping non-cancelled appointments for the same doctor
    const doctorAppointments = await Appointment.find({
      doctorId,
      status: { $nin: ['cancelled', 'no-show'] },
      dateTime: {
        $gte: new Date(slotStart.getTime() - 24 * 60 * 60 * 1000),
        $lte: slotEnd
      }
    });

    const hasConflict = doctorAppointments.some((existing) => {
      const existingStart = new Date(existing.dateTime);
      const existingEnd = new Date(existingStart.getTime() + (existing.duration || 30) * 60 * 1000);
      return slotStart < existingEnd && existingStart < slotEnd;
    });

    if (hasConflict) {
      return res.status(400).json({ success: false, message: 'Doctor already booked at this time' });
    }

    const appointment = await Appointment.create({
      patientId: finalPatientId,
      doctorId,
      dateTime: parsedDate,
      duration: slotDuration,
      reason: String(reason).trim(),
      createdBy: req.user._id
    });

    const populated = await Appointment.findById(appointment._id)
      .populate('patientId', 'name email phone')
      .populate('doctorId', 'name email specialty');

    // Send email confirmation (non-blocking if SMTP unconfigured)
    try {
      const emailSent = await sendAppointmentConfirmation(
        patient.email,
        patient.name,
        doctor.name,
        parsedDate,
        reason
      );
      if (emailSent) {
        console.log('📧 Confirmation email sent to:', patient.email);
      }
    } catch (emailError) {
      console.error('❌ Email error (appointment created anyway):', emailError);
    }

    emitAppointmentEvent('appointment:created', populated);

    res.status(201).json({ success: true, data: populated });
  } catch (error) {
    console.error('❌ Create appointment error:', error);
    res.status(500).json({ success: false, message: 'Server Error' });
  }
};

const updateAppointment = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid appointment ID' });
    }

    const { status, dateTime, reason, duration, notes } = req.body;

    let appointment = await Appointment.findById(req.params.id);
    if (!appointment) {
      return res.status(404).json({ success: false, message: 'Appointment not found' });
    }

    if (req.user.role === 'patient' && appointment.patientId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }
    if (req.user.role === 'doctor' && appointment.doctorId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }

    const updates = {};

    if (status !== undefined) {
      if (!ALLOWED_STATUSES.includes(status)) {
        return res.status(400).json({ success: false, message: 'Invalid appointment status' });
      }
      if (req.user.role === 'patient' && status !== 'cancelled') {
        return res.status(403).json({
          success: false,
          message: 'Patients cannot change appointment status to ' + status
        });
      }
      updates.status = status;
    }

    if (dateTime !== undefined) {
      const parsed = new Date(dateTime);
      if (Number.isNaN(parsed.getTime())) {
        return res.status(400).json({ success: false, message: 'Invalid dateTime' });
      }
      updates.dateTime = parsed;
    }

    if (reason !== undefined) {
      if (!String(reason).trim()) {
        return res.status(400).json({ success: false, message: 'Reason cannot be empty' });
      }
      updates.reason = String(reason).trim();
    }

    if (duration !== undefined) {
      if (Number(duration) <= 0) {
        return res.status(400).json({ success: false, message: 'Duration must be positive' });
      }
      updates.duration = Number(duration);
    }

    if (notes !== undefined && req.user.role !== 'patient') {
      updates.notes = String(notes);
    }

    appointment = await Appointment.findByIdAndUpdate(
      req.params.id,
      updates,
      { new: true, runValidators: true }
    )
      .populate('patientId', 'name email phone')
      .populate('doctorId', 'name email specialty');

    emitAppointmentEvent('appointment:updated', appointment);

    res.status(200).json({ success: true, data: appointment });
  } catch (error) {
    console.error('❌ Update appointment error:', error);
    res.status(500).json({ success: false, message: 'Server Error' });
  }
};

const cancelAppointment = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid appointment ID' });
    }

    const appointment = await Appointment.findById(req.params.id);
    if (!appointment) {
      return res.status(404).json({ success: false, message: 'Appointment not found' });
    }

    if (req.user.role === 'patient' && appointment.patientId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }
    if (req.user.role === 'doctor' && appointment.doctorId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }

    appointment.status = 'cancelled';
    await appointment.save();

    const populated = await Appointment.findById(appointment._id)
      .populate('patientId', 'name email phone')
      .populate('doctorId', 'name email specialty');

    emitAppointmentEvent('appointment:updated', populated);

    res.status(200).json({ success: true, message: 'Appointment cancelled', data: populated });
  } catch (error) {
    console.error('❌ Cancel appointment error:', error);
    res.status(500).json({ success: false, message: 'Server Error' });
  }
};

module.exports = {
  getAppointments,
  getAppointment,
  createAppointment,
  updateAppointment,
  cancelAppointment
};
