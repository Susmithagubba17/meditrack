const mongoose = require('mongoose');
const VideoCall = require('../models/VideoCall');
const Appointment = require('../models/Appointment');

const buildJitsiUrl = (roomName) => `https://meet.jit.si/${roomName}`;

// Create or retrieve Jitsi Meet video call room for an appointment
const createVideoRoom = async (req, res) => {
  try {
    const { appointmentId } = req.body;

    if (!appointmentId || !mongoose.Types.ObjectId.isValid(appointmentId)) {
      return res.status(400).json({
        success: false,
        message: 'Valid appointmentId is required'
      });
    }

    const appointment = await Appointment.findById(appointmentId);
    if (!appointment) {
      return res.status(404).json({
        success: false,
        message: 'Appointment not found'
      });
    }

    const userId = req.user._id.toString();
    const isParticipant =
      req.user.role === 'receptionist' ||
      appointment.patientId.toString() === userId ||
      appointment.doctorId.toString() === userId;

    if (!isParticipant) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to start a video call for this appointment'
      });
    }

    // Reuse active/waiting room for the same appointment if one exists
    let videoCall = await VideoCall.findOne({
      appointmentId,
      status: { $in: ['waiting', 'active'] }
    });

    if (!videoCall) {
      const roomName = `mediTrack_${appointmentId}_${Date.now()}`;
      videoCall = await VideoCall.create({
        appointmentId,
        patientId: appointment.patientId,
        doctorId: appointment.doctorId,
        roomName,
        status: 'active',
        startedAt: new Date()
      });
    }

    const roomUrl = buildJitsiUrl(videoCall.roomName);

    res.status(201).json({
      success: true,
      data: {
        ...videoCall.toObject(),
        roomId: videoCall.roomName,
        roomUrl
      }
    });
  } catch (error) {
    console.error('❌ Error creating video room:', error);
    res.status(500).json({ success: false, message: 'Server Error' });
  }
};

// Get video call details
const getVideoCall = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid video call ID' });
    }

    const videoCall = await VideoCall.findById(req.params.id)
      .populate('patientId', 'name email')
      .populate('doctorId', 'name email');

    if (!videoCall) {
      return res.status(404).json({ success: false, message: 'Video call not found' });
    }

    const userId = req.user._id.toString();
    const isParticipant =
      req.user.role === 'receptionist' ||
      videoCall.patientId?._id?.toString() === userId ||
      videoCall.doctorId?._id?.toString() === userId;

    if (!isParticipant) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }

    res.status(200).json({
      success: true,
      data: {
        ...videoCall.toObject(),
        roomUrl: buildJitsiUrl(videoCall.roomName)
      }
    });
  } catch (error) {
    console.error('❌ Error getting video call:', error);
    res.status(500).json({ success: false, message: 'Server Error' });
  }
};

module.exports = { createVideoRoom, getVideoCall };
