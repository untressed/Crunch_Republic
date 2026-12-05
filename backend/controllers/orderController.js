const mongoose = require('mongoose');
const Order = require('../models/Order');
const Dish = require('../models/Dish');
const Restaurant = require('../models/Restaurant');
const Offer = require('../models/Offer');
const jwt = require('jsonwebtoken');
const QRCode = require('qrcode');
const { upsertCustomerFromOrder } = require('./customerController');

const FREE_DELIVERY_THRESHOLD = 249;
const DELIVERY_CHARGE = 49;

/**
 * Resolves unit price & display name for a dish, supporting Half/Full/Dry/Gravy/Cup variants.
 */
const resolveDishPricing = (dish, requestedVariant = '', isOnlinePricing = false) => {
  const variants = Array.isArray(dish.variants) ? dish.variants : [];
  if (variants.length > 0 && requestedVariant) {
    const matched = variants.find(
      (v) => v.label && v.label.toLowerCase().trim() === String(requestedVariant).toLowerCase().trim()
    );
    if (matched) {
      const unitPrice = isOnlinePricing
        ? matched.price
        : (matched.offlinePrice > 0 ? matched.offlinePrice : matched.price);
      return {
        itemPrice: Number(unitPrice),
        itemName: `${dish.name} (${matched.label})`,
        variantLabel: matched.label,
      };
    }
  }
  const unitPrice = isOnlinePricing
    ? dish.price
    : (dish.offlinePrice > 0 ? dish.offlinePrice : dish.price);
  return {
    itemPrice: Number(unitPrice),
    itemName: dish.name,
    variantLabel: '',
  };
};

/**
 * Computes GST-inclusive billing (5% GST is already included in menu prices)
 * and applies ₹49 delivery fee for delivery/corporate orders below ₹249.
 */
const computeInclusiveBilling = (subtotal, discount = 0, orderType = 'dine_in', explicitDeliveryFee = null) => {
  const taxableAmount = Math.max(0, Number(subtotal || 0) - Number(discount || 0));
  const baseAmount = Number((taxableAmount / 1.05).toFixed(2));
  const taxAmount = Number((taxableAmount - baseAmount).toFixed(2));
  const cgst = Number((taxAmount / 2).toFixed(2));
  const sgst = Number((taxAmount - cgst).toFixed(2));
  const isDelivery = orderType === 'delivery' || orderType === 'company_delivery';
  const deliveryFee = explicitDeliveryFee !== null
    ? Number(explicitDeliveryFee)
    : (isDelivery && taxableAmount > 0 && taxableAmount < FREE_DELIVERY_THRESHOLD ? DELIVERY_CHARGE : 0);
  const grandTotal = Number((taxableAmount + deliveryFee).toFixed(2));
  return { taxableAmount, baseAmount, taxAmount, cgst, sgst, deliveryFee, grandTotal };
};

// @desc    Place a new order (Public for customer menu scanning QR)
// @route   POST /api/orders
// @desc    Place a new order (Public for customer menu scanning QR)
// @route   POST /api/orders
// @access  Public
const createOrder = async (req, res) => {
  try {
    const { 
      restaurantId, 
      tableNumber, 
      tableToken, 
      orderType = 'dine_in',
      companyName,
      deskNumber,
      deliveryAddress,
      deliveryDetails,
      customerName, 
      customerMobile, 
      specialInstructions, 
      items,
      couponCode,
      paymentMethod,
      paymentStatus,
      transactionId
    } = req.body;

    if (!customerName || !customerMobile || !items || items.length === 0) {
      return res.status(400).json({ success: false, message: 'Please provide all required fields' });
    }

    if (orderType === 'dine_in' && !tableNumber) {
      return res.status(400).json({ success: false, message: 'Please specify your table number' });
    }
    if (orderType === 'company_delivery' && !companyName) {
      return res.status(400).json({ success: false, message: 'Please specify your company name' });
    }

    // Strict Security: Dine-in and Company Delivery orders REQUIRE authentic QR scan
    if (orderType === 'dine_in' || orderType === 'company_delivery') {
      if (!tableToken) {
        return res.status(403).json({
          success: false,
          message: 'Security Restriction: Dine-in and Office orders can only be placed by scanning the official QR code.',
        });
      }

      try {
        const decoded = jwt.verify(tableToken, process.env.JWT_SECRET || 'supersecretjwtkeyforrestaurantqrmenusaas');
        if (orderType === 'company_delivery') {
          if (decoded.companyName && decoded.companyName !== companyName) {
            return res.status(403).json({
              success: false,
              message: `Security Warning: Tampering detected. QR is for "${decoded.companyName}", but order was submitted for "${companyName}".`,
            });
          }
        } else {
          if (decoded.tableNumber && decoded.tableNumber !== 'Shop Table' && decoded.tableNumber !== tableNumber) {
            return res.status(403).json({
              success: false,
              message: `Security Warning: Tampering detected. QR code is for ${decoded.tableNumber}, but order was submitted for ${tableNumber}.`,
            });
          }
        }
      } catch (tokenErr) {
        return res.status(403).json({
          success: false,
          message: 'Security Warning: Invalid or expired authorization token. Please scan the QR code again.',
        });
      }
    }

    // Verify restaurant exists or fallback to Crunch Republic default
    let restaurant;
    if (!restaurantId || restaurantId === 'default' || !mongoose.Types.ObjectId.isValid(restaurantId)) {
      restaurant = await Restaurant.findOne().sort({ createdAt: -1 });
    } else {
      restaurant = await Restaurant.findById(restaurantId);
      if (!restaurant) {
        restaurant = await Restaurant.findOne().sort({ createdAt: -1 });
      }
    }

    if (!restaurant) {
      return res.status(404).json({ success: false, message: 'Crunch Republic profile not found' });
    }

    // Calculate subtotal and populate items
    let subtotal = 0;
    const orderItems = [];

    for (const item of items) {
      const dish = await Dish.findById(item.dish);
      if (!dish) {
        return res.status(400).json({ success: false, message: `Dish with ID ${item.dish} not found` });
      }
      if (!dish.isAvailable) {
        return res.status(400).json({ success: false, message: `Dish ${dish.name} is currently unavailable` });
      }

      const isOnlinePricing = orderType === 'delivery' || orderType === 'company_delivery';
      const { itemPrice, itemName, variantLabel } = resolveDishPricing(dish, item.variant, isOnlinePricing);
      const quantity = Number(item.quantity);
      subtotal += itemPrice * quantity;

      let comboBreakdown = '';
      if (dish.isCombo && Array.isArray(dish.comboItems) && dish.comboItems.length > 0) {
        comboBreakdown = dish.comboItems.map(ci => `${ci.quantity || 1}x ${ci.name || 'Item'}`).join(' + ');
      }

      orderItems.push({
        dish: dish._id,
        name: itemName,
        variant: variantLabel,
        price: itemPrice,
        quantity,
        isCombo: Boolean(dish.isCombo),
        comboBreakdown,
      });
    }

    const isPaidOnline = paymentStatus === 'paid' || paymentMethod === 'upi_online';
    const finalPaymentMethod = isPaidOnline ? 'upi' : (paymentMethod || 'cash');
    const finalPaymentStatus = isPaidOnline ? 'paid' : 'pending';

    // Calculate Coupon Discount if applicable
    let discount = 0;
    let appliedCoupon = '';

    if (couponCode && typeof couponCode === 'string') {
      const codeUpper = couponCode.trim().toUpperCase();
      const offer = await Offer.findOne({ code: codeUpper, isActive: true });
      if (offer) {
        const now = new Date();
        const notExpired = !offer.endDate || new Date(offer.endDate) >= now;
        const channelAllowed = offer.applicableFor === 'all' || offer.applicableFor === orderType;
        const meetsMin = !offer.minOrderValue || subtotal >= offer.minOrderValue;

        const mobileDigits = customerMobile ? String(customerMobile).trim().replace(/\D/g, '').slice(-10) : '';

        // Check target audience eligibility (first order vs regular customer)
        let audienceEligible = true;
        if (offer.targetAudience && offer.targetAudience !== 'all' && mobileDigits) {
          const pastOrdersCount = await Order.countDocuments({
            customerMobile: { $regex: mobileDigits + '$' }
          });
          if (offer.targetAudience === 'first_order' && pastOrdersCount > 0) {
            audienceEligible = false;
          }
          if (offer.targetAudience === 'repeat_customers' && pastOrdersCount === 0) {
            audienceEligible = false;
          }
        }

        // Check redemption limit per phone number
        let userLimitEligible = true;
        if (offer.usageLimitPerUser && offer.usageLimitPerUser > 0 && mobileDigits) {
          const timesUsed = await Order.countDocuments({
            customerMobile: { $regex: mobileDigits + '$' },
            couponCode: offer.code
          });
          if (timesUsed >= offer.usageLimitPerUser) {
            userLimitEligible = false;
          }
        }

        if (notExpired && channelAllowed && meetsMin && audienceEligible && userLimitEligible) {
          if (offer.discountType === 'percentage') {
            discount = (subtotal * offer.discountValue) / 100;
            if (offer.maxDiscount && offer.maxDiscount > 0) {
              discount = Math.min(discount, offer.maxDiscount);
            }
          } else {
            discount = Math.min(subtotal, offer.discountValue);
          }
          discount = Math.round(discount * 100) / 100;
          appliedCoupon = offer.code;

          // Increment coupon usage count
          Offer.findByIdAndUpdate(offer._id, { $inc: { usageCount: 1 } }).exec();
        }
      }
    }

    const { deliveryFee, grandTotal } = computeInclusiveBilling(subtotal, discount, orderType);

    const assignedTable = orderType === 'company_delivery' 
      ? (companyName + (deskNumber ? ` [Desk: ${deskNumber}]` : ''))
      : (tableNumber || 'Table 1');

    // Resolve delivery details & company address fallback
    let resolvedDeliveryDetails = deliveryDetails && typeof deliveryDetails === 'object' ? { ...deliveryDetails } : {};
    let resolvedDeliveryAddress = deliveryAddress || resolvedDeliveryDetails.address || '';

    if (orderType === 'company_delivery' && companyName && !resolvedDeliveryAddress) {
      const matchedCompany = (restaurant.companies || []).find(
        c => c.name && c.name.toLowerCase() === companyName.trim().toLowerCase()
      );
      if (matchedCompany?.address) {
        resolvedDeliveryAddress = matchedCompany.address;
        resolvedDeliveryDetails.address = matchedCompany.address;
      } else {
        resolvedDeliveryAddress = companyName + (deskNumber ? `, Desk: ${deskNumber}` : '');
        resolvedDeliveryDetails.address = resolvedDeliveryAddress;
      }
    }

    // Create the order
    const order = await Order.create({
      restaurant: restaurant.owner,
      orderType,
      companyName: companyName || '',
      deskNumber: deskNumber || '',
      deliveryAddress: resolvedDeliveryAddress,
      deliveryDetails: Object.keys(resolvedDeliveryDetails).length > 0 ? {
        address: resolvedDeliveryDetails.address || '',
        landmark: resolvedDeliveryDetails.landmark || '',
        city: resolvedDeliveryDetails.city || '',
        pincode: resolvedDeliveryDetails.pincode || '',
        latitude: resolvedDeliveryDetails.latitude,
        longitude: resolvedDeliveryDetails.longitude,
      } : undefined,
      tableNumber: assignedTable,
      customerName,
      customerMobile,
      specialInstructions: specialInstructions || '',
      items: orderItems,
      subtotal,
      discount,
      couponCode: appliedCoupon,
      deliveryFee,
      grandTotal,
      status: 'pending',
      paymentMethod: finalPaymentMethod,
      paymentStatus: finalPaymentStatus,
      transactionId: isPaidOnline ? (transactionId || 'UPI-' + Date.now()) : '',
      paidAt: isPaidOnline ? new Date() : null,
    });

    const populatedOrder = await Order.findById(order._id).populate('items.dish');

    upsertCustomerFromOrder({
      restaurantId: restaurant.owner,
      name: customerName,
      mobile: customerMobile,
      amount: grandTotal,
      channel: orderType,
      address: resolvedDeliveryAddress,
    }).catch((err) => console.warn('Customer CRM sync warn:', err.message));

    // Emit Real-Time Order Socket Event to Owner Room
    const io = req.app.get('socketio');
    if (io) {
      const ownerRoom = restaurant.owner.toString();
      io.to(ownerRoom).emit('new_order', populatedOrder);
      console.log(`Socket event 'new_order' emitted to room: ${ownerRoom}`);
    } else {
      console.warn('Socket.IO instance not found on Express app');
    }

    res.status(201).json({ success: true, data: populatedOrder });
  } catch (error) {
    console.error('Create order error:', error.message);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get all orders for the logged-in owner with optional filters
// @route   GET /api/orders
// @access  Private
const getOrders = async (req, res) => {
  try {
    const { orderType, companyName } = req.query;
    const filter = { restaurant: req.user._id };

    if (orderType && orderType !== 'all') {
      filter.orderType = orderType;
    }
    if (companyName && companyName !== 'all') {
      filter.companyName = companyName;
    }

    const orders = await Order.find(filter)
      .populate('items.dish')
      .sort({ createdAt: -1 });

    res.status(200).json({ success: true, count: orders.length, data: orders });
  } catch (error) {
    console.error('Fetch orders error:', error.message);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get corporate delivery stats & revenue breakdown
// @route   GET /api/orders/company-stats
// @access  Private
const getCompanyOrderStats = async (req, res) => {
  try {
    const stats = await Order.aggregate([
      {
        $match: {
          restaurant: req.user._id,
          orderType: 'company_delivery',
          companyName: { $exists: true, $ne: '' }
        }
      },
      {
        $group: {
          _id: '$companyName',
          totalOrders: { $sum: 1 },
          totalRevenue: { $sum: '$subtotal' },
          paidRevenue: {
            $sum: {
              $cond: [{ $eq: ['$paymentStatus', 'paid'] }, '$subtotal', 0]
            }
          },
          lastOrderDate: { $max: '$createdAt' }
        }
      },
      {
        $sort: { totalRevenue: -1 }
      }
    ]);

    res.status(200).json({ success: true, data: stats });
  } catch (error) {
    console.error('Company stats error:', error.message);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Update order status
// @route   PUT /api/orders/:id/status
// @access  Private
const updateOrderStatus = async (req, res) => {
  try {
    const { status } = req.body;
    if (!status || !['pending', 'accepted', 'served', 'completed', 'paid'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid or missing status' });
    }

    let order = await Order.findById(req.params.id).populate('items.dish');
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    // Verify order belongs to owner
    if (order.restaurant.toString() !== req.user._id.toString()) {
      return res.status(401).json({ success: false, message: 'Not authorized to edit this order' });
    }

    order.status = status;
    if (status === 'paid' && order.paymentMethod === 'unpaid') {
      order.paymentMethod = req.body.paymentMethod || 'cash';
    }

    // Auto-dispatch Shadowfax if enabled and order is a delivery order
    if (status === 'accepted' && (order.orderType === 'delivery' || order.orderType === 'company_delivery')) {
      const restaurant = await Restaurant.findOne({ owner: req.user._id });
      if (restaurant && restaurant.shadowfaxEnabled && restaurant.shadowfaxAutoDispatch && (!order.shadowfax || order.shadowfax.status === 'unassigned')) {
        try {
          const shadowfaxService = require('../services/shadowfaxService');
          const sfxResult = await shadowfaxService.createDeliveryOrder(order, restaurant);
          if (sfxResult.success) {
            order.shadowfax = {
              sfxOrderId: sfxResult.sfxOrderId,
              clientOrderId: sfxResult.clientOrderId,
              status: sfxResult.status || 'allocating',
              riderName: sfxResult.riderName || 'Assigning Rider...',
              riderPhone: sfxResult.riderPhone || '',
              trackingUrl: sfxResult.trackingUrl || '',
              deliveryFee: sfxResult.deliveryFee || 0,
              dispatchedAt: new Date(),
              lastWebhookPayload: sfxResult.raw || {}
            };
          }
        } catch (err) {
          console.error('Auto dispatch error:', err.message);
        }
      }
    }

    await order.save();

    // Broadcast status change to owner and table room
    const io = req.app.get('socketio');
    if (io) {
      const ownerRoom = req.user._id.toString();
      io.to(ownerRoom).emit('order_status_updated', order);
      io.to(`table_${order.tableNumber}_${order.restaurant}`).emit('table_order_updated', order);
      io.to(`order_${order._id}`).emit('table_order_updated', order);
      io.to(`order_${order._id}`).emit('order_status_updated', order);
    }

    res.status(200).json({ success: true, data: order });
  } catch (error) {
    console.error('Update order status error:', error.message);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get active orders & running bill for a specific verified table
// @route   GET /api/orders/table
// @access  Public (Table verified)
const getTableOrders = async (req, res) => {
  try {
    const { restaurantId, tableNumber, tableToken } = req.query;

    if (!restaurantId || !tableNumber) {
      return res.status(400).json({ success: false, message: 'Restaurant and table number are required.' });
    }

    // Verify cryptographic table authorization if tableToken is present
    if (tableToken) {
      try {
        const decoded = jwt.verify(tableToken, process.env.JWT_SECRET || 'supersecretjwtkeyforrestaurantqrmenusaas');
        if (decoded.restaurantId !== restaurantId || (decoded.tableNumber !== 'Shop Table' && decoded.tableNumber !== tableNumber)) {
          return res.status(403).json({ success: false, message: 'Unauthorized table access.' });
        }
      } catch (e) {
        return res.status(403).json({ success: false, message: 'Invalid table session token.' });
      }
    }

    const restaurant = await Restaurant.findById(restaurantId);
    if (!restaurant) {
      return res.status(404).json({ success: false, message: 'Restaurant not found' });
    }

    // Fetch active orders for this table in the last 24 hours
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const orders = await Order.find({
      restaurant: restaurant.owner,
      tableNumber,
      createdAt: { $gte: yesterday },
    })
      .populate('items.dish')
      .sort({ createdAt: -1 });

    // Calculate itemized table subtotal
    const subtotal = orders.reduce((sum, o) => sum + (o.subtotal || 0), 0);
    const taxRate = 0.05; // 5% GST standard
    const taxAmount = Number((subtotal * taxRate).toFixed(2));
    const grandTotal = Number((subtotal + taxAmount).toFixed(2));

    const paidOrders = orders.filter(o => o.paymentStatus === 'paid');
    const pendingOrders = orders.filter(o => o.paymentStatus !== 'paid');
    const paidAmount = paidOrders.reduce((sum, o) => sum + (o.subtotal || 0), 0);
    const pendingAmount = pendingOrders.reduce((sum, o) => sum + (o.subtotal || 0), 0);
    const isFullyPaid = orders.length > 0 && pendingOrders.length === 0;

    res.status(200).json({
      success: true,
      data: orders,
      bill: {
        tableNumber,
        subtotal,
        taxRate: 5,
        taxAmount,
        grandTotal,
        currency: '₹',
        hasPendingOrders: orders.some(o => o.status === 'pending' || o.status === 'accepted'),
        isPaid: isFullyPaid,
        paidAmount: Number((paidAmount * 1.05).toFixed(2)),
        pendingAmount: Number((pendingAmount * 1.05).toFixed(2)),
        billRequested: orders.some(o => o.billRequested),
        restaurantUpiId: restaurant.upiId || 'merchant@okaxis',
        restaurantName: restaurant.name,
      },
    });
  } catch (error) {
    console.error('Fetch table orders error:', error.message);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Update order payment status (e.g. staff marks cash received or online payment confirms)
// @route   PUT /api/orders/:id/payment
// @access  Public
const updateOrderPayment = async (req, res) => {
  try {
    const { paymentStatus, paymentMethod, transactionId } = req.body;
    let order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    order.paymentStatus = paymentStatus || 'paid';
    if (paymentMethod) order.paymentMethod = paymentMethod;
    if (order.paymentStatus === 'paid') {
      order.paidAt = new Date();
      order.transactionId = transactionId || 'TXN-' + Date.now();
    }
    await order.save();

    // Broadcast to owner and table room
    const io = req.app.get('socketio');
    if (io) {
      const ownerRoom = order.restaurant.toString();
      io.to(ownerRoom).emit('order_payment_updated', order);
      io.to(`table_${order.tableNumber}_${order.restaurant}`).emit('table_order_updated', order);
      io.to(`order_${order._id}`).emit('table_order_updated', order);
    }

    res.status(200).json({ success: true, data: order });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Settle all active orders for a table (marks all pending items as paid)
// @route   POST /api/orders/table/settle
// @access  Public
const settleTableBill = async (req, res) => {
  try {
    const { restaurantId, tableNumber, tableToken, paymentMethod, transactionId } = req.body;

    if (!restaurantId || !tableNumber) {
      return res.status(400).json({ success: false, message: 'Restaurant and table number required' });
    }

    const restaurant = await Restaurant.findById(restaurantId);
    if (!restaurant) {
      return res.status(404).json({ success: false, message: 'Restaurant not found' });
    }

    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const result = await Order.updateMany(
      {
        restaurant: restaurant.owner,
        tableNumber,
        createdAt: { $gte: yesterday },
        paymentStatus: { $ne: 'paid' },
      },
      {
        $set: {
          paymentStatus: 'paid',
          paymentMethod: paymentMethod || 'cash',
          paidAt: new Date(),
          transactionId: transactionId || 'SETTLE-' + Date.now(),
        },
      }
    );

    const io = req.app.get('socketio');
    if (io) {
      const ownerRoom = restaurant.owner.toString();
      io.to(ownerRoom).emit('table_payment_settled', {
        tableNumber,
        paymentMethod: paymentMethod || 'cash',
        timestamp: new Date(),
      });
      io.to(`table_${tableNumber}_${restaurant.owner}`).emit('table_order_updated', {});
    }

    res.status(200).json({ 
      success: true, 
      message: `Table ${tableNumber} bill settled successfully!`, 
      modifiedCount: result.modifiedCount 
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Generate printable / downloadable invoice data with embedded payment UPI QR code
// @route   GET /api/orders/:id/invoice
// @access  Public
const getOrderInvoice = async (req, res) => {
  try {
    const order = await Order.findById(req.params.id).populate('items.dish');
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    const restaurant = await Restaurant.findOne({ owner: order.restaurant });
    const billing = computeInclusiveBilling(
      order.subtotal || 0,
      order.discount || 0,
      order.orderType,
      order.deliveryFee ?? 0
    );
    const grandTotal = order.grandTotal ?? billing.grandTotal;

    // Generate UPI string and QR code:
    // Format: upi://pay?pa=<upiId>&pn=<name>&am=<amount>&tn=<note>&cu=INR
    const upiId = restaurant?.upiId || 'merchant@okaxis';
    const upiString = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(restaurant?.name || 'Restaurant')}&am=${grandTotal}&tn=${encodeURIComponent('Table_' + order.tableNumber + '_Order_' + order._id.toString().slice(-4))}&cu=INR`;
    
    const upiQrCodeUrl = await QRCode.toDataURL(upiString, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 180,
    });

    res.status(200).json({
      success: true,
      data: {
        order,
        restaurant: {
          name: restaurant?.name || 'Restaurant',
          address: restaurant?.address || '',
          contactNumber: restaurant?.contactNumber || '',
          upiId: upiId,
          gstNumber: restaurant?.gstNumber || '09BTZPG5176J2ZR',
          fssaiNumber: restaurant?.fssaiNumber || '22726922000975',
          sacCode: restaurant?.sacCode || '996331',
        },
        billing: {
          subtotal: order.subtotal,
          discount: order.discount || 0,
          deliveryFee: billing.deliveryFee,
          cgst: billing.cgst,
          sgst: billing.sgst,
          taxAmount: billing.taxAmount,
          grandTotal,
        },
        upiQrCodeUrl,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Request bill / settlement for a table
// @route   POST /api/orders/request-bill
// @access  Public (Table verified)
const requestTableBill = async (req, res) => {
  try {
    const { restaurantId, tableNumber, tableToken, paymentMethod } = req.body;

    if (!restaurantId || !tableNumber) {
      return res.status(400).json({ success: false, message: 'Restaurant and table number are required.' });
    }

    if (tableToken) {
      try {
        const decoded = jwt.verify(tableToken, process.env.JWT_SECRET || 'supersecretjwtkeyforrestaurantqrmenusaas');
        if (decoded.restaurantId !== restaurantId || (decoded.tableNumber !== 'Shop Table' && decoded.tableNumber !== tableNumber)) {
          return res.status(403).json({ success: false, message: 'Unauthorized table access.' });
        }
      } catch (e) {
        return res.status(403).json({ success: false, message: 'Invalid table session token.' });
      }
    }

    const restaurant = await Restaurant.findById(restaurantId);
    if (!restaurant) {
      return res.status(404).json({ success: false, message: 'Restaurant not found' });
    }

    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const orders = await Order.find({
      restaurant: restaurant.owner,
      tableNumber,
      createdAt: { $gte: yesterday },
    });

    if (orders.length === 0) {
      return res.status(400).json({ success: false, message: 'No active orders found for this table to generate a bill.' });
    }

    // Mark orders with bill requested
    await Order.updateMany(
      {
        restaurant: restaurant.owner,
        tableNumber,
        createdAt: { $gte: yesterday },
      },
      {
        $set: {
          billRequested: true,
          paymentMethod: paymentMethod || 'cash',
        },
      }
    );

    const subtotal = orders.reduce((sum, o) => sum + (o.subtotal || 0), 0);
    const totalDiscount = orders.reduce((sum, o) => sum + (o.discount || 0), 0);
    const { taxAmount, grandTotal } = computeInclusiveBilling(subtotal, totalDiscount, 'dine_in', 0);

    // Emit live bill request notification to owner's dashboard
    const io = req.app.get('socketio');
    if (io) {
      const ownerRoom = restaurant.owner.toString();
      io.to(ownerRoom).emit('table_bill_requested', {
        tableNumber,
        paymentMethod: paymentMethod || 'cash',
        subtotal,
        taxAmount,
        grandTotal,
        orderCount: orders.length,
        timestamp: new Date(),
      });
      console.log(`Socket event 'table_bill_requested' emitted for ${tableNumber}`);
    }

    res.status(200).json({
      success: true,
      message: `Bill requested for ${tableNumber}. Staff will attend your table shortly.`,
      bill: {
        tableNumber,
        paymentMethod: paymentMethod || 'cash',
        subtotal,
        taxAmount,
        grandTotal,
        billRequested: true,
      },
    });
  } catch (error) {
    console.error('Request bill error:', error.message);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get aggregated table tax invoice with all items and embedded UPI QR code
// @route   GET /api/orders/table/invoice
// @access  Public
const getTableInvoice = async (req, res) => {
  try {
    const { restaurantId, tableNumber, tableToken } = req.query;
    if (!restaurantId || !tableNumber) {
      return res.status(400).json({ success: false, message: 'Restaurant and table number required' });
    }

    const restaurant = await Restaurant.findById(restaurantId);
    if (!restaurant) {
      return res.status(404).json({ success: false, message: 'Restaurant not found' });
    }

    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const orders = await Order.find({
      restaurant: restaurant.owner,
      tableNumber,
      createdAt: { $gte: yesterday },
    }).populate('items.dish');

    if (orders.length === 0) {
      return res.status(404).json({ success: false, message: 'No orders found for this table' });
    }

    // Consolidate all items across rounds
    const itemMap = {};
    orders.forEach((ord) => {
      ord.items.forEach((item) => {
        const key = item.name;
        if (!itemMap[key]) {
          itemMap[key] = {
            name: item.name,
            price: item.price,
            quantity: 0,
            total: 0,
          };
        }
        itemMap[key].quantity += item.quantity;
        itemMap[key].total += item.price * item.quantity;
      });
    });

    const consolidatedItems = Object.values(itemMap);
    const subtotal = consolidatedItems.reduce((sum, i) => sum + i.total, 0);
    const totalDiscount = orders.reduce((sum, o) => sum + (o.discount || 0), 0);
    const { cgst, sgst, taxAmount, grandTotal } = computeInclusiveBilling(subtotal, totalDiscount, 'dine_in', 0);

    const allPaid = orders.every((o) => o.paymentStatus === 'paid');
    const paymentMethod = orders[0]?.paymentMethod || 'cash';
    const customerName = orders[0]?.customerName || 'Guest';
    const customerMobile = orders[0]?.customerMobile || '';

    // Generate dynamic UPI QR string for the bill
    const upiId = restaurant.upiId || 'merchant@okaxis';
    const upiString = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(restaurant.name)}&am=${grandTotal}&tn=${encodeURIComponent('Table_' + tableNumber + '_Bill')}&cu=INR`;
    
    const upiQrCodeUrl = await QRCode.toDataURL(upiString, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 180,
    });

    res.status(200).json({
      success: true,
      data: {
        invoiceNumber: `INV-${tableNumber.replace(/\s+/g, '')}-${Date.now().toString().slice(-6)}`,
        date: new Date(),
        tableNumber,
        customerName,
        customerMobile,
        restaurant: {
          name: restaurant.name,
          address: restaurant.address,
          contactNumber: restaurant.contactNumber,
          upiId: upiId,
          gstNumber: restaurant.gstNumber || '09BTZPG5176J2ZR',
          fssaiNumber: restaurant.fssaiNumber || '22726922000975',
          sacCode: restaurant.sacCode || '996331',
        },
        items: consolidatedItems,
        subtotal,
        discount: totalDiscount,
        deliveryFee: 0,
        cgst,
        sgst,
        taxAmount,
        grandTotal,
        isPaid: allPaid,
        paymentStatus: allPaid ? 'paid' : 'pending',
        paymentMethod,
        upiQrCodeUrl,
        upiString,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Helper to generate sequential daily token numbers (e.g., C-01, C-02)
const generateDailyToken = async (ownerId, prefix = 'C') => {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const count = await Order.countDocuments({
    restaurant: ownerId,
    createdAt: { $gte: startOfDay },
  });
  return `${prefix}-${String(count + 1).padStart(2, '0')}`;
};

// @desc    Fast POS Counter Order Punch (Private for cashier/manager)
// @route   POST /api/orders/pos
// @access  Private
const createPosOrder = async (req, res) => {
  try {
    const ownerId = req.user._id;
    const {
      tableNumber = 'Counter Desk',
      orderType = 'counter',
      customerName = 'Walk-in Guest',
      customerMobile = '',
      items,
      discount = 0,
      paymentMethod = 'cash',
      paymentStatus = 'paid',
      specialInstructions = '',
    } = req.body;

    if (!items || items.length === 0) {
      return res.status(400).json({ success: false, message: 'Please add at least one dish to the order' });
    }

    let subtotal = 0;
    const orderItems = [];

    for (const item of items) {
      const dish = await Dish.findById(item.dish);
      if (!dish) {
        return res.status(400).json({ success: false, message: `Dish ID ${item.dish} not found` });
      }

      const { itemPrice, itemName, variantLabel } = resolveDishPricing(dish, item.variant, false);
      const quantity = Number(item.quantity) || 1;
      subtotal += itemPrice * quantity;

      orderItems.push({
        dish: dish._id,
        name: itemName,
        variant: variantLabel,
        price: itemPrice,
        quantity,
        isCombo: Boolean(dish.isCombo),
        comboBreakdown: dish.isCombo && dish.comboItems?.length
          ? dish.comboItems.map((ci) => `${ci.quantity}x ${ci.name}`).join(', ')
          : '',
      });
    }

    const discountAmount = Number(discount) || 0;
    const { grandTotal } = computeInclusiveBilling(subtotal, discountAmount, orderType, 0);
    const tokenNumber = await generateDailyToken(ownerId, orderType === 'counter' ? 'C' : 'T');

    const order = await Order.create({
      restaurant: ownerId,
      tableNumber: tableNumber || (orderType === 'takeaway' ? 'Takeaway Counter' : 'Counter Desk'),
      orderType,
      tokenNumber,
      source: 'pos_counter',
      customerName: customerName.trim() || 'Walk-in Guest',
      customerMobile: customerMobile.trim() || '',
      specialInstructions: specialInstructions || '',
      items: orderItems,
      subtotal,
      discount: discountAmount,
      deliveryFee: 0,
      grandTotal,
      status: 'accepted',
      paymentMethod,
      paymentStatus: paymentStatus || 'paid',
      transactionId: paymentMethod !== 'cash' ? `POS-${Date.now()}` : '',
      paidAt: paymentStatus === 'paid' ? new Date() : null,
    });

    const populatedOrder = await Order.findById(order._id).populate('items.dish');

    upsertCustomerFromOrder({
      restaurantId: ownerId,
      name: customerName,
      mobile: customerMobile,
      amount: grandTotal,
      channel: orderType,
    }).catch((err) => console.warn('POS Customer CRM sync warn:', err.message));

    const io = req.app.get('socketio');
    if (io) {
      const ownerRoom = ownerId.toString();
      io.to(ownerRoom).emit('new_order', populatedOrder);
      console.log(`POS new_order emitted to owner room ${ownerRoom}`);
    }

    res.status(201).json({ success: true, data: populatedOrder });
  } catch (error) {
    console.error('POS order error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = {
  createOrder,
  createPosOrder,
  getOrders,
  updateOrderStatus,
  getTableOrders,
  requestTableBill,
  updateOrderPayment,
  settleTableBill,
  getOrderInvoice,
  getTableInvoice,
  getCompanyOrderStats,
};
