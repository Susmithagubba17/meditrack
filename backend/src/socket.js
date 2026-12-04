const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('./models/User');
const Appointment = require('./models/Appointment');

let io = null;

const getIdString = (val) => {
  if (!val) return null;
  if (typeof val === 'string') return val;
  if (val._id) return val._id.toString();
  return val.toString();
};

const initSocket = (httpServer, corsOriginCheck) => {
  io = new Server(httpServer, {
    cors: {
      origin: corsOriginCheck,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'DELETE']
    }
  });

  // Authenticate every socket connection with JWT
  io.use(async (socket, next) => {
    try {
      const authHeader = socket.handshake.headers?.authorization;
      const rawToken =
        socket.handshake.auth?.token ||
        (authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null);

      if (!rawToken) {
        return next(new Error('Authentication error: token required'));
      }

      const decoded = jwt.verify(rawToken, process.env.JWT_SECRET);
      const user = await User.findById(decoded.id).select('-password');
      if (!user || !user.isActive) {
        return next(new Error('Authentication error: user not found or inactive'));
      }

      socket.user = user;
      return next();
    } catch (err) {
      return next(new Error('Authentication error: invalid token'));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.user._id.toString();
    socket.join(`user:${userId}`);
    socket.join(`role:${socket.user.role}`);

    socket.on('appointment:join', async (appointmentId, ack) => {
      try {
        if (!mongoose.Types.ObjectId.isValid(appointmentId)) {
          if (typeof ack === 'function') ack({ ok: false, message: 'Invalid appointment ID' });
          return;
        }

        const appointment = await Appointment.findById(appointmentId);
        if (!appointment) {
          if (typeof ack === 'function') ack({ ok: false, message: 'Appointment not found' });
          return;
        }

        const isReceptionist = socket.user.role === 'receptionist';
        const isPatient = appointment.patientId?.toString() === userId;
        const isDoctor = appointment.doctorId?.toString() === userId;

        if (!isReceptionist && !isPatient && !isDoctor) {
          if (typeof ack === 'function') ack({ ok: false, message: 'Not authorized for this appointment' });
          return;
        }

        socket.join(`appointment:${appointmentId}`);
        if (typeof ack === 'function') ack({ ok: true });
      } catch (error) {
        if (typeof ack === 'function') ack({ ok: false, message: 'Failed to join appointment room' });
      }
    });
  });

  return io;
};

const getIO = () => io;

const emitAppointmentEvent = (eventName, appointment) => {
  if (!io || !appointment) return;
  const patientId = getIdString(appointment.patientId);
  const doctorId = getIdString(appointment.doctorId);
  const appointmentId = getIdString(appointment._id);

  let emitter = io.to('role:receptionist');
  if (patientId) emitter = emitter.to(`user:${patientId}`);
  if (doctorId) emitter = emitter.to(`user:${doctorId}`);
  if (appointmentId) emitter = emitter.to(`appointment:${appointmentId}`);

  emitter.emit(eventName, appointment);
};

const emitRefillEvent = (eventName, refill) => {
  if (!io || !refill) return;
  const patientId = getIdString(refill.patientId);
  const doctorId = getIdString(refill.doctorId);

  let emitter = io.to('role:receptionist');
  if (patientId) emitter = emitter.to(`user:${patientId}`);
  if (doctorId) emitter = emitter.to(`user:${doctorId}`);

  emitter.emit(eventName, refill);
};

module.exports = {
  initSocket,
  getIO,
  emitAppointmentEvent,
  emitRefillEvent
};
