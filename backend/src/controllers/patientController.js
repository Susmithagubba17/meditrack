const mongoose = require('mongoose');
const User = require('../models/User');
const Appointment = require('../models/Appointment');
const Prescription = require('../models/Prescription');

const canReadPatientRecord = (reqUser, patientId) => {
  if (reqUser.role === 'doctor' || reqUser.role === 'receptionist') return true;
  return reqUser.role === 'patient' && reqUser._id.toString() === patientId.toString();
};

// @desc    Get patient medical history
// @route   GET /api/patients/:id/medical-history
// @access  Private (Doctor, Receptionist, or owning Patient)
const getMedicalHistory = async (req, res) => {
  try {
    const patientId = req.params.id;
    if (!mongoose.Types.ObjectId.isValid(patientId)) {
      return res.status(400).json({ success: false, message: 'Invalid patient ID' });
    }

    if (!canReadPatientRecord(req.user, patientId)) {
      return res.status(403).json({ success: false, message: 'Not authorized to view this patient record' });
    }

    const patient = await User.findById(patientId).select('-password -resetPasswordToken -resetPasswordExpire');
    if (!patient || patient.role !== 'patient') {
      return res.status(404).json({
        success: false,
        message: 'Patient not found'
      });
    }

    const appointments = await Appointment.find({ patientId })
      .populate('doctorId', 'name specialty')
      .sort({ dateTime: -1 });

    const prescriptions = await Prescription.find({ patientId })
      .populate('doctorId', 'name specialty')
      .sort({ createdAt: -1 });

    const upcomingAppointments = appointments.filter(
      (apt) => apt.status === 'scheduled' || apt.status === 'arrived'
    );

    const pastAppointments = appointments.filter(
      (apt) => apt.status === 'completed' || apt.status === 'cancelled'
    );

    res.status(200).json({
      success: true,
      data: {
        patient: {
          _id: patient._id,
          name: patient.name,
          email: patient.email,
          phone: patient.phone,
          dob: patient.dob,
          allergies: patient.allergies || [],
          medicalHistory: patient.medicalHistory || '',
          bloodGroup: patient.bloodGroup || 'Unknown',
          emergencyContact: patient.emergencyContact || {},
          visitNotes: patient.visitNotes || []
        },
        statistics: {
          totalAppointments: appointments.length,
          upcomingAppointments: upcomingAppointments.length,
          totalPrescriptions: prescriptions.length,
          activePrescriptions: prescriptions.filter((p) => p.isActive).length
        },
        appointments: {
          upcoming: upcomingAppointments,
          past: pastAppointments
        },
        prescriptions
      }
    });
  } catch (error) {
    console.error('❌ Get medical history error:', error);
    res.status(500).json({ success: false, message: 'Server Error' });
  }
};

// @desc    Update patient medical history
// @route   PUT /api/patients/:id/medical-history
// @access  Private (Doctor only)
const updateMedicalHistory = async (req, res) => {
  try {
    const patientId = req.params.id;
    if (!mongoose.Types.ObjectId.isValid(patientId)) {
      return res.status(400).json({ success: false, message: 'Invalid patient ID' });
    }

    const { medicalHistory, allergies, bloodGroup, emergencyContact } = req.body;

    const patient = await User.findById(patientId);
    if (!patient || patient.role !== 'patient') {
      return res.status(404).json({
        success: false,
        message: 'Patient not found'
      });
    }

    if (medicalHistory !== undefined) patient.medicalHistory = medicalHistory;
    if (allergies !== undefined) {
      patient.allergies = Array.isArray(allergies)
        ? allergies.map((a) => String(a).trim()).filter(Boolean)
        : String(allergies).split(',').map((a) => a.trim()).filter(Boolean);
    }
    if (bloodGroup !== undefined) patient.bloodGroup = bloodGroup;
    if (emergencyContact !== undefined) patient.emergencyContact = emergencyContact;

    await patient.save();

    res.status(200).json({
      success: true,
      message: 'Medical history updated successfully',
      data: patient
    });
  } catch (error) {
    console.error('❌ Update medical history error:', error);
    res.status(500).json({ success: false, message: 'Server Error' });
  }
};

// @desc    Add visit note
// @route   POST /api/patients/:id/visit-notes
// @access  Private (Doctor only)
const addVisitNote = async (req, res) => {
  try {
    const patientId = req.params.id;
    if (!mongoose.Types.ObjectId.isValid(patientId)) {
      return res.status(400).json({ success: false, message: 'Invalid patient ID' });
    }

    const { note, appointmentId } = req.body;
    if (!note || !String(note).trim()) {
      return res.status(400).json({ success: false, message: 'Visit note text is required' });
    }

    const patient = await User.findById(patientId);
    if (!patient || patient.role !== 'patient') {
      return res.status(404).json({
        success: false,
        message: 'Patient not found'
      });
    }

    if (!patient.visitNotes) {
      patient.visitNotes = [];
    }

    patient.visitNotes.push({
      date: new Date(),
      doctorId: req.user._id,
      doctorName: req.user.name,
      note: String(note).trim(),
      appointmentId: appointmentId && mongoose.Types.ObjectId.isValid(appointmentId) ? appointmentId : null
    });

    await patient.save();

    res.status(201).json({
      success: true,
      message: 'Visit note added successfully',
      data: patient.visitNotes
    });
  } catch (error) {
    console.error('❌ Add visit note error:', error);
    res.status(500).json({ success: false, message: 'Server Error' });
  }
};

// @desc    Get patient visit notes
// @route   GET /api/patients/:id/visit-notes
// @access  Private (Doctor or owning Patient)
const getVisitNotes = async (req, res) => {
  try {
    const patientId = req.params.id;
    if (!mongoose.Types.ObjectId.isValid(patientId)) {
      return res.status(400).json({ success: false, message: 'Invalid patient ID' });
    }

    if (!canReadPatientRecord(req.user, patientId)) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }

    const patient = await User.findById(patientId);
    if (!patient || patient.role !== 'patient') {
      return res.status(404).json({
        success: false,
        message: 'Patient not found'
      });
    }

    res.status(200).json({
      success: true,
      data: patient.visitNotes || []
    });
  } catch (error) {
    console.error('❌ Get visit notes error:', error);
    res.status(500).json({ success: false, message: 'Server Error' });
  }
};

module.exports = {
  getMedicalHistory,
  updateMedicalHistory,
  addVisitNote,
  getVisitNotes
};
