const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const Prescription = require('../models/Prescription');
const {
  getPrescriptions,
  getPrescription,
  createPrescription,
  deactivatePrescription
} = require('../controllers/prescriptionController');
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roleCheck');
const { generatePrescriptionPDF } = require('../services/pdfService');

router.use(protect);

router.get('/', getPrescriptions);
router.get('/:id', getPrescription);
router.post('/', authorize('doctor'), createPrescription);
router.put('/:id/deactivate', authorize('doctor'), deactivatePrescription);

router.get('/:id/pdf', async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid prescription ID' });
    }

    const prescription = await Prescription.findById(req.params.id)
      .populate('patientId')
      .populate('doctorId');

    if (!prescription) {
      return res.status(404).json({ success: false, message: 'Prescription not found' });
    }

    if (
      req.user.role === 'patient' &&
      prescription.patientId?._id?.toString() !== req.user._id.toString()
    ) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }

    if (
      req.user.role === 'doctor' &&
      prescription.doctorId?._id?.toString() !== req.user._id.toString()
    ) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }

    const pdfPath = await generatePrescriptionPDF(
      prescription,
      prescription.patientId,
      prescription.doctorId
    );

    return res.download(pdfPath);
  } catch (error) {
    console.error('❌ PDF download error:', error);
    return res.status(500).json({ success: false, message: 'Server Error' });
  }
});

module.exports = router;
