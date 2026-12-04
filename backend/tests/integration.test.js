const assert = require('assert');
const path = require('path');
const fs = require('fs');
const mongoose = require('mongoose');
const { io: ioClient } = require(path.resolve(__dirname, '../../client/node_modules/socket.io-client'));

const { server } = require('../src/server');
const User = require('../src/models/User');
const Appointment = require('../src/models/Appointment');
const Prescription = require('../src/models/Prescription');
const RefillRequest = require('../src/models/RefillRequest');
const VideoCall = require('../src/models/VideoCall');

const TEST_PORT = 5099;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;

const request = async (method, route, { token, body, raw = false } = {}) => {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${BASE_URL}${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });

  if (raw) {
    const buf = Buffer.from(await res.arrayBuffer());
    return { status: res.status, headers: res.headers, buffer: buf };
  }

  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, headers: res.headers, data: json };
};

const connectSocket = (token) =>
  new Promise((resolve, reject) => {
    const sock = ioClient(BASE_URL, {
      auth: token ? { token } : undefined,
      transports: ['websocket'],
      reconnection: false
    });
    const timer = setTimeout(() => {
      sock.disconnect();
      reject(new Error('Socket connection timed out'));
    }, 5000);
    sock.on('connect', () => {
      clearTimeout(timer);
      resolve(sock);
    });
    sock.on('connect_error', (err) => {
      clearTimeout(timer);
      sock.disconnect();
      reject(err);
    });
  });

const waitForEvent = (sock, eventName, timeoutMs = 4000) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${eventName}`)), timeoutMs);
    sock.once(eventName, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });

async function run() {
  const mongoUri = process.env.TEST_MONGO_URI || process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/meditrack_test';
  await mongoose.connect(mongoUri);

  // Clean test collections
  await Promise.all([
    User.deleteMany({}),
    Appointment.deleteMany({}),
    Prescription.deleteMany({}),
    RefillRequest.deleteMany({}),
    VideoCall.deleteMany({})
  ]);

  await new Promise((resolve) => server.listen(TEST_PORT, resolve));

  let patientSocket;
  let doctorSocket;
  let receptionistSocket;

  try {
    // 1. Health check
    const health = await request('GET', '/api/health');
    assert.strictEqual(health.status, 200);
    assert.strictEqual(health.data.status, 'OK');
    assert.strictEqual(health.data.database, 'connected');
    console.log('PASS: Health check');

    // 2. Public registration restrictions & patient registration
    const blockedDoctorReg = await request('POST', '/api/auth/register', {
      body: {
        name: 'Fake Doc',
        email: 'fakedoc@test.com',
        password: 'password123',
        phone: '1112223333',
        role: 'doctor'
      }
    });
    assert.strictEqual(blockedDoctorReg.status, 403);

    const blockedReceptReg = await request('POST', '/api/auth/register', {
      body: {
        name: 'Fake Recept',
        email: 'fakerecept@test.com',
        password: 'password123',
        phone: '1112223333',
        role: 'receptionist'
      }
    });
    assert.strictEqual(blockedReceptReg.status, 403);

    const patientReg = await request('POST', '/api/auth/register', {
      body: {
        name: 'Alice Patient',
        email: ' Alice@Test.com ',
        password: 'password123',
        phone: '9876543210',
        allergies: ['Penicillin']
      }
    });
    assert.strictEqual(patientReg.status, 201);
    assert.strictEqual(patientReg.data.data.role, 'patient');
    assert.strictEqual(patientReg.data.data.password, undefined);
    const patientId = patientReg.data.data._id;

    // Seed initial receptionist in DB (bootstrap clinic admin)
    const bcrypt = require('bcryptjs');
    const hashed = await bcrypt.hash('recept123', 10);
    await User.create({
      name: 'Rachel Receptionist',
      email: 'receptionist@test.com',
      password: hashed,
      phone: '5550001111',
      role: 'receptionist'
    });

    // Login all + test case/space normalization and forgot/reset password
    const receptLogin = await request('POST', '/api/auth/login', {
      body: { email: 'receptionist@test.com', password: 'recept123' }
    });
    assert.strictEqual(receptLogin.status, 200);
    const receptionistToken = receptLogin.data.data.token;

    // Receptionist creates Doctor account via protected endpoint
    const createDoc = await request('POST', '/api/users/staff', {
      token: receptionistToken,
      body: {
        name: 'Dr. Gregory House',
        email: 'doctor@test.com',
        password: 'doctor123',
        phone: '5552223333',
        role: 'doctor',
        specialty: 'Cardiologist'
      }
    });
    assert.strictEqual(createDoc.status, 201);
    const doctorId = createDoc.data.data._id;

    const docLogin = await request('POST', '/api/auth/login', {
      body: { email: 'DOCTOR@test.com ', password: 'doctor123' }
    });
    assert.strictEqual(docLogin.status, 200);
    const doctorToken = docLogin.data.data.token;

    // Forgot & reset password for patient
    const forgotRes = await request('POST', '/api/auth/forgot-password', {
      body: { email: 'alice@test.com' }
    });
    assert.strictEqual(forgotRes.status, 200);
    assert.ok(forgotRes.data.resetToken);

    const resetRes = await request('POST', `/api/auth/reset-password/${forgotRes.data.resetToken}`, {
      body: { password: 'newpassword123' }
    });
    assert.strictEqual(resetRes.status, 200);

    const patientLogin = await request('POST', '/api/auth/login', {
      body: { email: ' ALICE@test.com ', password: 'newpassword123' }
    });
    assert.strictEqual(patientLogin.status, 200);
    const patientToken = patientLogin.data.data.token;
    console.log('PASS: Auth, RBAC registration guard, normalization & forgot/reset password');

    // 3. Protected endpoint & RBAC checks
    const unauthMe = await request('GET', '/api/auth/me');
    assert.strictEqual(unauthMe.status, 401);

    const patientListAsPatient = await request('GET', '/api/users/patients', { token: patientToken });
    assert.strictEqual(patientListAsPatient.status, 403);

    const patientListAsDoctor = await request('GET', '/api/users/patients', { token: doctorToken });
    assert.strictEqual(patientListAsDoctor.status, 200);
    assert.strictEqual(patientListAsDoctor.data.count, 1);
    console.log('PASS: Role-based access control on user endpoints');

    // 4. Socket.IO authentication & real-time events
    let unauthSocketFailed = false;
    try {
      await connectSocket(null);
    } catch {
      unauthSocketFailed = true;
    }
    assert.strictEqual(unauthSocketFailed, true);

    patientSocket = await connectSocket(patientToken);
    doctorSocket = await connectSocket(doctorToken);
    receptionistSocket = await connectSocket(receptionistToken);
    console.log('PASS: Socket.IO JWT auth & rejection of unauthenticated sockets');

    // 5. Appointment booking, double-book guard, status updates + Socket.IO notifications
    const apptDate = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const docCreatedPromise = waitForEvent(doctorSocket, 'appointment:created');
    const receptCreatedPromise = waitForEvent(receptionistSocket, 'appointment:created');

    const bookRes = await request('POST', '/api/appointments', {
      token: patientToken,
      body: {
        doctorId,
        dateTime: apptDate,
        reason: 'Routine checkup'
      }
    });
    assert.strictEqual(bookRes.status, 201);
    const appointmentId = bookRes.data.data._id;

    const [docEvt, receptEvt] = await Promise.all([docCreatedPromise, receptCreatedPromise]);
    assert.strictEqual(docEvt._id, appointmentId);
    assert.strictEqual(receptEvt._id, appointmentId);

    // Double booking guard
    const doubleBook = await request('POST', '/api/appointments', {
      token: patientToken,
      body: {
        doctorId,
        dateTime: apptDate,
        reason: 'Overlap check'
      }
    });
    assert.strictEqual(doubleBook.status, 400);

    // Patient cannot complete appointment
    const patientStatusHack = await request('PUT', `/api/appointments/${appointmentId}`, {
      token: patientToken,
      body: { status: 'completed' }
    });
    assert.strictEqual(patientStatusHack.status, 403);

    // Receptionist checks in, patient gets real-time socket event
    const patientUpdatePromise = waitForEvent(patientSocket, 'appointment:updated');
    const checkInRes = await request('PUT', `/api/appointments/${appointmentId}`, {
      token: receptionistToken,
      body: { status: 'arrived' }
    });
    assert.strictEqual(checkInRes.status, 200);
    assert.strictEqual(checkInRes.data.data.status, 'arrived');
    const updatedEvt = await patientUpdatePromise;
    assert.strictEqual(updatedEvt.status, 'arrived');
    console.log('PASS: Appointments workflow & real-time Socket.IO events');

    // 6. Video consultation (Jitsi Meet)
    const videoRes = await request('POST', '/api/video/create-room', {
      token: doctorToken,
      body: { appointmentId }
    });
    assert.strictEqual(videoRes.status, 201);
    assert.ok(videoRes.data.data.roomUrl.startsWith('https://meet.jit.si/'));
    console.log('PASS: Video call room creation & authorization');

    // 7. Payment validation & simulated vs clinic cash verification
    const invalidCardPay = await request('PUT', `/api/payments/appointments/${appointmentId}/pay`, {
      token: patientToken,
      body: {
        paymentMethod: 'card',
        amount: 50,
        cardDetails: { cardNumber: '1234', expiry: '12/26', cvc: '123' }
      }
    });
    assert.strictEqual(invalidCardPay.status, 400);

    const validCardPay = await request('PUT', `/api/payments/appointments/${appointmentId}/pay`, {
      token: patientToken,
      body: {
        paymentMethod: 'card',
        amount: 50,
        cardDetails: { cardNumber: '4242 4242 4242 4242', expiry: '12/26', cvc: '123' }
      }
    });
    assert.strictEqual(validCardPay.status, 200);
    assert.strictEqual(validCardPay.data.data.paymentStatus, 'paid');
    assert.strictEqual(validCardPay.data.data.isSimulated, true);
    assert.strictEqual(validCardPay.data.data.paymentVerificationStatus, 'simulated_verified');

    const payHistory = await request('GET', '/api/payments/history', { token: patientToken });
    assert.strictEqual(payHistory.status, 200);
    assert.strictEqual(payHistory.data.count, 1);

    // Cash payment remains pending until confirmed by receptionist
    const appt2Date = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
    const book2 = await request('POST', '/api/appointments', {
      token: patientToken,
      body: { doctorId, dateTime: appt2Date, reason: 'Follow-up' }
    });
    assert.strictEqual(book2.status, 201);
    const cashPay = await request('PUT', `/api/payments/appointments/${book2.data.data._id}/pay`, {
      token: patientToken,
      body: { paymentMethod: 'cash', amount: 50 }
    });
    assert.strictEqual(cashPay.status, 200);
    assert.strictEqual(cashPay.data.data.paymentStatus, 'pending');
    assert.strictEqual(cashPay.data.data.paymentVerificationStatus, 'pay_at_clinic');

    const confirmCash = await request('PUT', `/api/payments/appointments/${book2.data.data._id}/confirm-cash`, {
      token: receptionistToken
    });
    assert.strictEqual(confirmCash.status, 200);
    assert.strictEqual(confirmCash.data.data.paymentStatus, 'paid');
    console.log('PASS: Payment verification, simulated metadata & cash clinic confirmation');

    // 8. Medical history & visit notes RBAC
    const patientEditHistory = await request('PUT', `/api/patients/${patientId}/medical-history`, {
      token: patientToken,
      body: { medicalHistory: 'Hacked' }
    });
    assert.strictEqual(patientEditHistory.status, 403);

    const docUpdateHistory = await request('PUT', `/api/patients/${patientId}/medical-history`, {
      token: doctorToken,
      body: { medicalHistory: 'Mild hypertension', bloodGroup: 'O+' }
    });
    assert.strictEqual(docUpdateHistory.status, 200);
    assert.strictEqual(docUpdateHistory.data.data.password, undefined);

    const patientReadHistory = await request('GET', `/api/patients/${patientId}/medical-history`, {
      token: patientToken
    });
    assert.strictEqual(patientReadHistory.status, 200);
    assert.strictEqual(patientReadHistory.data.data.patient.medicalHistory, 'Mild hypertension');
    console.log('PASS: Patient medical history read/write RBAC');

    // 9. Prescriptions, PDF export (both endpoints), and Refill Requests + Socket.IO
    const patientCreateRx = await request('POST', '/api/prescriptions', {
      token: patientToken,
      body: {
        patientId,
        medications: [{ name: 'Amoxicillin', dosage: '500mg', frequency: 'Twice daily', duration: '7 days' }]
      }
    });
    assert.strictEqual(patientCreateRx.status, 403);

    const docCreateRx = await request('POST', '/api/prescriptions', {
      token: doctorToken,
      body: {
        patientId,
        medications: [{ name: 'Amoxicillin', dosage: '500mg', frequency: 'Twice daily', duration: '7 days' }],
        refillsRemaining: 2
      }
    });
    assert.strictEqual(docCreateRx.status, 201);
    const rxId = docCreateRx.data.data._id;

    const pdf1 = await request('GET', `/api/export/prescription/${rxId}/pdf`, { token: patientToken, raw: true });
    assert.strictEqual(pdf1.status, 200);
    assert.ok(pdf1.buffer.slice(0, 5).toString('utf8').startsWith('%PDF-'));

    const pdf2 = await request('GET', `/api/prescriptions/${rxId}/pdf`, { token: doctorToken, raw: true });
    assert.strictEqual(pdf2.status, 200);
    assert.ok(pdf2.buffer.slice(0, 5).toString('utf8').startsWith('%PDF-'));

    const docRefillPromise = waitForEvent(doctorSocket, 'refill:requested');
    const reqRefill = await request('POST', '/api/refills', {
      token: patientToken,
      body: { prescriptionId: rxId }
    });
    assert.strictEqual(reqRefill.status, 201);
    const refillId = reqRefill.data.data._id;
    await docRefillPromise;

    const patRefillPromise = waitForEvent(patientSocket, 'refill:updated');
    const approveRefill = await request('PUT', `/api/refills/${refillId}/approve`, {
      token: doctorToken
    });
    assert.strictEqual(approveRefill.status, 200);
    assert.strictEqual(approveRefill.data.data.refillsRemaining, 1);
    const refillUpdatedEvt = await patRefillPromise;
    assert.strictEqual(refillUpdatedEvt.status, 'approved');
    console.log('PASS: Prescriptions, PDF exports & Refill Requests with Socket.IO');

    // 10. CSV Exports
    const csvAppt = await request('GET', '/api/export/appointments', { token: receptionistToken, raw: true });
    assert.strictEqual(csvAppt.status, 200);
    assert.ok(csvAppt.buffer.toString('utf8').includes('Routine checkup'));

    const csvPatientsForbidden = await request('GET', '/api/export/patients', { token: patientToken });
    assert.strictEqual(csvPatientsForbidden.status, 403);

    const csvPatients = await request('GET', '/api/export/patients', { token: receptionistToken, raw: true });
    assert.strictEqual(csvPatients.status, 200);
    assert.ok(csvPatients.buffer.toString('utf8').includes('Alice Patient'));
    console.log('PASS: CSV report exports');

    console.log('\nALL BACKEND INTEGRATION TESTS PASSED');
  } finally {
    if (patientSocket) patientSocket.disconnect();
    if (doctorSocket) doctorSocket.disconnect();
    if (receptionistSocket) receptionistSocket.disconnect();
    // Clean up generated temp PDF files from test run
    const tempDir = path.resolve(__dirname, '../src/temp');
    if (fs.existsSync(tempDir)) {
      for (const f of fs.readdirSync(tempDir)) {
        if (f.startsWith('prescription-RX-')) {
          try { fs.unlinkSync(path.join(tempDir, f)); } catch {}
        }
      }
    }
    await mongoose.disconnect();
    await new Promise((resolve) => server.close(resolve));
  }
}

run().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
