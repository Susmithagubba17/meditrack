
const path = require('path');
const http = require('http');
const express = require('express');
const dotenv = require('dotenv');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const mongoose = require('mongoose');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const connectDB = require('./config/db');
const { startReminderWorker } = require('./workers/reminderWorker');
const { initSocket } = require('./socket');

const app = express();
const server = http.createServer(app);

// Allowed frontend origins
const buildAllowedOrigins = () => {
  const configured = (process.env.CLIENT_URL || '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter(Boolean);

  const defaults = [
    'https://meditrack-smoky.vercel.app',
    'https://meditrack-g1bm-hedp1axra-susmithagubba17s-projects.vercel.app'
  ];

  if (process.env.NODE_ENV !== 'production') {
    defaults.push('http://localhost:3000');
  }

  return Array.from(new Set([...configured, ...defaults]));
};

const allowedOrigins = buildAllowedOrigins();

// CORS origin validation
const corsOriginCheck = (origin, callback) => {
  if (!origin || allowedOrigins.includes(origin.replace(/\/$/, ''))) {
    return callback(null, true);
  }

  console.log('Blocked CORS origin:', origin);
  return callback(new Error(`CORS policy blocked origin: ${origin}`));
};

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

app.use(
  cors({
    origin: corsOriginCheck,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
  })
);

// Health check
app.get('/api/health', (req, res) => {
  const dbState =
    mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';

  res.json({
    status: 'OK',
    message: 'MediTrack API is running',
    database: dbState
  });
});

// API routes
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/appointments', require('./routes/appointmentRoutes'));
app.use('/api/prescriptions', require('./routes/prescriptionRoutes'));
app.use('/api/refills', require('./routes/refillRoutes'));
app.use('/api/users', require('./routes/userRoutes'));
app.use('/api/video', require('./routes/videoRoutes'));
app.use('/api/export', require('./routes/exportRoutes'));
app.use('/api/patients', require('./routes/patientRoutes'));
app.use('/api/payments', require('./routes/paymentRoutes'));

// Global error handler
app.use((err, req, res, next) => {
  console.error('Global error:', err);

  if (err.name === 'CastError') {
    return res.status(400).json({
      success: false,
      message: 'Invalid resource ID'
    });
  }

  if (err.name === 'ValidationError') {
    return res.status(400).json({
      success: false,
      message: err.message
    });
  }

  if (err.message && err.message.startsWith('CORS policy')) {
    return res.status(403).json({
      success: false,
      message: err.message
    });
  }

  return res.status(err.statusCode || 500).json({
    success: false,
    message: err.message || 'Server Error'
  });
});

// Socket.IO
initSocket(server, corsOriginCheck);

// Start server
const startServer = async () => {
  try {
    await connectDB();

    const PORT = process.env.PORT || 5000;

    server.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
      console.log(`Allowed frontend origins: ${allowedOrigins.join(', ')}`);
      console.log(`Health check: http://localhost:${PORT}/api/health`);

      startReminderWorker();
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
};

if (require.main === module) {
  startServer();
}

module.exports = { app, server, startServer };
