const express = require('express');
const router = express.Router();
const {
  getCustomers,
  upsertCustomer,
  syncCustomersFromOrders,
  deleteCustomer,
} = require('../controllers/customerController');
const { protect } = require('../middleware/authMiddleware');

router.route('/')
  .get(protect, getCustomers)
  .post(protect, upsertCustomer);

router.post('/sync', protect, syncCustomersFromOrders);
router.delete('/:id', protect, deleteCustomer);

module.exports = router;
