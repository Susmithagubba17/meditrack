const express = require('express');
const router = express.Router();
const {
  getMedicalHistory,
  updateMedicalHistory,
  addVisitNote,
  getVisitNotes
} = require('../controllers/patientController');
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roleCheck');

router.use(protect);

// Doctors, receptionists, or the patient themselves (enforced in controller)
router.get('/:id/medical-history', authorize('doctor', 'receptionist', 'patient'), getMedicalHistory);
router.get('/:id/visit-notes', authorize('doctor', 'patient'), getVisitNotes);

// Doctor-only mutations
router.put('/:id/medical-history', authorize('doctor'), updateMedicalHistory);
router.post('/:id/visit-notes', authorize('doctor'), addVisitNote);

module.exports = router;
