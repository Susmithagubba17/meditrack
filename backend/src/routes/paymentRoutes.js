const express = require('express');
const router = express.Router();
const {
  processPayment,
  confirmCashPayment,
  getPaymentStatus,
  getPaymentHistory
} = require('../controllers/paymentController');
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roleCheck');

router.use(protect);

// Process simulated payment or select pay-at-clinic cash (patient owner)
router.put('/appointments/:appointmentId/pay', authorize('patient'), processPayment);

// Receptionist confirms cash payment received at clinic
router.put('/appointments/:appointmentId/confirm-cash', authorize('receptionist'), confirmCashPayment);

// Get payment status for an appointment
router.get('/appointments/:appointmentId/status', getPaymentStatus);

// Get payment history for patient
router.get('/history', authorize('patient'), getPaymentHistory);

module.exports = router;
