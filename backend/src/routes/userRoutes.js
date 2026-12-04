const express = require('express');
const router = express.Router();
const { 
  getDoctors, 
  getPatients, 
  getProfile, 
  updateProfile, 
  changePassword,
  createStaffUser
} = require('../controllers/userController');
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roleCheck');

router.get('/doctors', protect, getDoctors);
router.get('/patients', protect, authorize('doctor', 'receptionist'), getPatients);
router.post('/staff', protect, authorize('receptionist'), createStaffUser);
router.get('/profile', protect, getProfile);           // ✅ NEW
router.put('/profile', protect, updateProfile);        // ✅ NEW
router.put('/change-password', protect, changePassword); // ✅ NEW

module.exports = router;