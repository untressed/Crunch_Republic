const express = require('express');
const router = express.Router();
const {
  checkServiceability,
  dispatchShadowfax,
  trackShadowfax,
  cancelShadowfax,
  handleWebhook
} = require('../controllers/deliveryController');
const { protect } = require('../middleware/authMiddleware');

// Public endpoints
router.post('/shadowfax/serviceability', checkServiceability);
router.get('/shadowfax/track/:orderId', trackShadowfax);
router.post('/shadowfax/webhook', handleWebhook);

// Private restaurant owner endpoints
router.post('/shadowfax/dispatch/:orderId', protect, dispatchShadowfax);
router.post('/shadowfax/cancel/:orderId', protect, cancelShadowfax);

module.exports = router;
