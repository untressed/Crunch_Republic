const Customer = require('../models/Customer');
const Order = require('../models/Order');

const normalizeIndianPhone = (raw = '') => {
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length < 10) return '';
  return digits.slice(-10);
};

/**
 * Helper called automatically whenever an order is created (Online, Shop QR, or Counter POS)
 */
const upsertCustomerFromOrder = async ({
  restaurantId,
  name,
  mobile,
  amount = 0,
  channel = 'counter',
  address = '',
}) => {
  const phone = normalizeIndianPhone(mobile);
  if (!restaurantId || !phone) return null;

  const cleanName = (name || '').trim();
  const setFields = {
    lastOrderAt: new Date(),
    lastChannel: channel || 'counter',
  };
  if (cleanName && cleanName.toLowerCase() !== 'walk-in guest') {
    setFields.name = cleanName;
  }
  if (address && address.trim()) {
    setFields.lastAddress = address.trim();
  }

  return Customer.findOneAndUpdate(
    { restaurant: restaurantId, phone },
    {
      $set: setFields,
      $setOnInsert: { name: cleanName || 'Guest' },
      $inc: {
        totalOrders: 1,
        totalSpend: Number(amount) || 0,
      },
    },
    { upsert: true, new: true }
  );
};

// @desc    Get all saved customers for the logged-in owner
// @route   GET /api/customers
// @access  Private
const getCustomers = async (req, res) => {
  try {
    const customers = await Customer.find({ restaurant: req.user._id }).sort({ lastOrderAt: -1 });
    const totalCustomers = customers.length;
    const repeatCustomers = customers.filter((c) => c.totalOrders >= 2).length;
    const totalSpend = customers.reduce((sum, c) => sum + (Number(c.totalSpend) || 0), 0);

    res.status(200).json({
      success: true,
      stats: { totalCustomers, repeatCustomers, totalSpend },
      data: customers,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Save or update a customer manually (e.g. from Counter POS WhatsApp share)
// @route   POST /api/customers
// @access  Private
const upsertCustomer = async (req, res) => {
  try {
    const { name = 'Guest', phone, orderAmount = 0, channel = 'counter', address = '', notes = '' } = req.body;
    const cleanPhone = normalizeIndianPhone(phone);
    if (!cleanPhone) {
      return res.status(400).json({ success: false, message: 'Please enter a valid 10-digit mobile number' });
    }

    const existing = await Customer.findOne({ restaurant: req.user._id, phone: cleanPhone });
    if (existing) {
      if (name && name.trim() && name.trim().toLowerCase() !== 'walk-in guest') {
        existing.name = name.trim();
      }
      if (address) existing.lastAddress = address.trim();
      if (notes) existing.notes = notes.trim();
      if (orderAmount > 0 && existing.totalOrders === 0) {
        existing.totalOrders = 1;
        existing.totalSpend = Number(orderAmount);
      }
      existing.lastOrderAt = new Date();
      await existing.save();
      return res.status(200).json({ success: true, data: existing });
    }

    const created = await Customer.create({
      restaurant: req.user._id,
      name: (name || 'Guest').trim(),
      phone: cleanPhone,
      totalOrders: orderAmount > 0 ? 1 : 0,
      totalSpend: Number(orderAmount) || 0,
      lastChannel: channel,
      lastAddress: address.trim(),
      notes: notes.trim(),
      lastOrderAt: new Date(),
    });

    res.status(201).json({ success: true, data: created });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Backfill/Sync customer database from all historical orders
// @route   POST /api/customers/sync
// @access  Private
const syncCustomersFromOrders = async (req, res) => {
  try {
    const orders = await Order.find({
      restaurant: req.user._id,
      customerMobile: { $exists: true, $ne: '' },
    }).sort({ createdAt: 1 });

    const aggregated = new Map();

    for (const ord of orders) {
      const phone = normalizeIndianPhone(ord.customerMobile);
      if (!phone) continue;

      const amt = Number(ord.grandTotal ?? ord.subtotal ?? 0);
      const curr = aggregated.get(phone) || {
        name: 'Guest',
        totalOrders: 0,
        totalSpend: 0,
        lastOrderAt: ord.createdAt,
        lastChannel: ord.orderType || 'counter',
        lastAddress: '',
      };

      if (ord.customerName && ord.customerName.trim().toLowerCase() !== 'walk-in guest') {
        curr.name = ord.customerName.trim();
      }
      curr.totalOrders += 1;
      curr.totalSpend += amt;
      if (!curr.lastOrderAt || new Date(ord.createdAt) > new Date(curr.lastOrderAt)) {
        curr.lastOrderAt = ord.createdAt;
        curr.lastChannel = ord.orderType || curr.lastChannel;
      }
      if (ord.deliveryDetails?.address || ord.deliveryAddress) {
        curr.lastAddress = ord.deliveryDetails?.address || ord.deliveryAddress;
      }
      aggregated.set(phone, curr);
    }

    let synced = 0;
    for (const [phone, info] of aggregated.entries()) {
      await Customer.findOneAndUpdate(
        { restaurant: req.user._id, phone },
        {
          $set: {
            name: info.name,
            totalOrders: info.totalOrders,
            totalSpend: Number(info.totalSpend.toFixed(2)),
            lastOrderAt: info.lastOrderAt,
            lastChannel: info.lastChannel,
            lastAddress: info.lastAddress,
          },
        },
        { upsert: true }
      );
      synced++;
    }

    res.status(200).json({
      success: true,
      message: `Synced ${synced} unique customers from order history.`,
      synced,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Delete a customer entry
// @route   DELETE /api/customers/:id
// @access  Private
const deleteCustomer = async (req, res) => {
  try {
    await Customer.findOneAndDelete({ _id: req.params.id, restaurant: req.user._id });
    res.status(200).json({ success: true, message: 'Customer removed' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = {
  upsertCustomerFromOrder,
  getCustomers,
  upsertCustomer,
  syncCustomersFromOrders,
  deleteCustomer,
};
