const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { createVideoRoom, getVideoCall } = require('../controllers/videoController');

router.use(protect);

router.post('/create-room', createVideoRoom);
router.get('/:id', getVideoCall);

module.exports = router;
