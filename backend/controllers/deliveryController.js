const Order = require('../models/Order');
const Restaurant = require('../models/Restaurant');
const shadowfaxService = require('../services/shadowfaxService');

// @desc    Check delivery serviceability with Shadowfax
// @route   POST /api/delivery/shadowfax/serviceability
// @access  Public
const checkServiceability = async (req, res) => {
  try {
    const { restaurantId, dropLat, dropLng, dropPincode } = req.body;

    let restaurant;
    if (restaurantId && restaurantId !== 'default') {
      restaurant = await Restaurant.findById(restaurantId);
    }
    if (!restaurant) {
      restaurant = await Restaurant.findOne().sort({ createdAt: -1 });
    }

    const result = await shadowfaxService.checkServiceability({
      pickupLat: restaurant?.shadowfaxStoreLocation?.latitude,
      pickupLng: restaurant?.shadowfaxStoreLocation?.longitude,
      deliveryLat: dropLat || req.body.deliveryLat,
      deliveryLng: dropLng || req.body.deliveryLng,
      pincode: dropPincode || req.body.deliveryPincode || req.body.pincode,
      restaurant
    });

    res.status(200).json({ success: true, data: result });
  } catch (error) {
    console.error('Delivery serviceability error:', error.message);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Dispatch / Request Shadowfax Rider for an order
// @route   POST /api/delivery/shadowfax/dispatch/:orderId
// @access  Private (Restaurant Owner)
const dispatchShadowfax = async (req, res) => {
  try {
    const { orderId } = req.params;
    const order = await Order.findById(orderId).populate('items.dish');

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    const restaurant = await Restaurant.findOne({ owner: req.user._id });
    if (!restaurant) {
      return res.status(404).json({ success: false, message: 'Restaurant profile not found' });
    }

    // Call Shadowfax Service
    const dispatchResult = await shadowfaxService.createDeliveryOrder(order, restaurant);

    if (dispatchResult.success) {
      order.shadowfax = {
        sfxOrderId: dispatchResult.sfxOrderId,
        clientOrderId: dispatchResult.clientOrderId,
        status: dispatchResult.status || 'allocating',
        riderName: dispatchResult.riderName || 'Assigning Rider...',
        riderPhone: dispatchResult.riderPhone || '',
        trackingUrl: dispatchResult.trackingUrl || '',
        deliveryFee: dispatchResult.deliveryFee || 0,
        dispatchedAt: new Date(),
        lastWebhookPayload: dispatchResult.raw || {}
      };

      // If order is not accepted yet, mark accepted as cooking starts
      if (order.status === 'pending') {
        order.status = 'accepted';
      }

      await order.save();

      // Emit real-time socket event
      const io = req.app.get('socketio');
      if (io) {
        const ownerRoom = req.user._id.toString();
        io.to(ownerRoom).emit('order_status_updated', order);
        io.to(ownerRoom).emit('delivery_updated', {
          orderId: order._id,
          shadowfax: order.shadowfax
        });
        io.to(`order_${order._id}`).emit('delivery_updated', {
          orderId: order._id,
          shadowfax: order.shadowfax
        });
      }

      return res.status(200).json({
        success: true,
        message: dispatchResult.simulated 
          ? 'Shadowfax delivery simulated successfully'
          : 'Shadowfax rider request dispatched successfully',
        data: order
      });
    } else {
      return res.status(400).json({
        success: false,
        message: dispatchResult.message || 'Failed to dispatch with Shadowfax',
        data: dispatchResult.raw
      });
    }
  } catch (error) {
    console.error('Dispatch Shadowfax error:', error.message);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Track Shadowfax Delivery Status & GPS
// @route   GET /api/delivery/shadowfax/track/:orderId
// @access  Public (Customer & Restaurant)
const trackShadowfax = async (req, res) => {
  try {
    const { orderId } = req.params;
    const order = await Order.findById(orderId);

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    if (!order.shadowfax?.sfxOrderId) {
      return res.status(400).json({ success: false, message: 'No active Shadowfax delivery for this order' });
    }

    const restaurant = await Restaurant.findOne({ owner: order.restaurant });
    const trackingInfo = await shadowfaxService.getDeliveryStatus(order.shadowfax.sfxOrderId, restaurant);

    if (trackingInfo.success) {
      // Update order shadowfax object if changed
      let hasChanged = false;
      if (trackingInfo.status && trackingInfo.status !== order.shadowfax.status) {
        order.shadowfax.status = trackingInfo.status;
        hasChanged = true;
      }
      if (trackingInfo.riderName) {
        order.shadowfax.riderName = trackingInfo.riderName;
        hasChanged = true;
      }
      if (trackingInfo.riderPhone) {
        order.shadowfax.riderPhone = trackingInfo.riderPhone;
        hasChanged = true;
      }
      if (trackingInfo.riderLatitude) {
        order.shadowfax.riderLatitude = trackingInfo.riderLatitude;
        order.shadowfax.riderLongitude = trackingInfo.riderLongitude;
        hasChanged = true;
      }

      if (hasChanged) {
        await order.save();
      }

      return res.status(200).json({
        success: true,
        data: {
          ...order.shadowfax.toObject(),
          ...trackingInfo
        }
      });
    } else {
      return res.status(200).json({ success: true, data: order.shadowfax });
    }
  } catch (error) {
    console.error('Track Shadowfax error:', error.message);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Cancel Shadowfax Delivery
// @route   POST /api/delivery/shadowfax/cancel/:orderId
// @access  Private (Restaurant Owner)
const cancelShadowfax = async (req, res) => {
  try {
    const { orderId } = req.params;
    const { reason = 'Cancelled by restaurant' } = req.body;

    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    if (!order.shadowfax?.sfxOrderId) {
      return res.status(400).json({ success: false, message: 'No active Shadowfax delivery found' });
    }

    const restaurant = await Restaurant.findOne({ owner: req.user._id });
    const cancelResult = await shadowfaxService.cancelDeliveryOrder(
      order.shadowfax.sfxOrderId,
      reason,
      restaurant
    );

    if (cancelResult.success) {
      order.shadowfax.status = 'cancelled';
      order.shadowfax.cancelReason = reason;
      await order.save();

      // Emit socket event
      const io = req.app.get('socketio');
      if (io) {
        io.to(req.user._id.toString()).emit('delivery_updated', {
          orderId: order._id,
          shadowfax: order.shadowfax
        });
      }

      return res.status(200).json({ success: true, message: 'Delivery cancelled successfully', data: order });
    } else {
      return res.status(400).json({ success: false, message: cancelResult.message });
    }
  } catch (error) {
    console.error('Cancel Shadowfax error:', error.message);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Webhook receiver for real-time Shadowfax status updates
// @route   POST /api/delivery/shadowfax/webhook
// @access  Public (Shadowfax Servers)
const handleWebhook = async (req, res) => {
  try {
    console.log('--- SHADOWFAX WEBHOOK RECEIVED ---');
    console.log(JSON.stringify(req.body, null, 2));

    const payload = req.body;
    const sfxOrderId = payload.sfx_order_id || payload.order_id || payload.data?.sfx_order_id;
    const clientOrderId = payload.client_order_id || payload.data?.client_order_id;
    const statusRaw = payload.status || payload.event || payload.data?.status;

    if (!sfxOrderId && !clientOrderId) {
      return res.status(200).json({ success: true, message: 'Ignored: No order ID' });
    }

    // Find order by sfxOrderId or clientOrderId
    let query = {};
    if (sfxOrderId) query['shadowfax.sfxOrderId'] = sfxOrderId;
    else if (clientOrderId) query['shadowfax.clientOrderId'] = clientOrderId;

    const order = await Order.findOne(query);
    if (!order) {
      console.warn(`Shadowfax webhook: Order not found for SFX ID: ${sfxOrderId}`);
      return res.status(200).json({ success: true, message: 'Order not matched' });
    }

    const normalizedStatus = shadowfaxService.mapShadowfaxStatus(statusRaw);
    order.shadowfax.status = normalizedStatus;
    order.shadowfax.lastWebhookPayload = payload;

    // Update rider info if provided
    if (payload.rider_name || payload.delivery_executive?.name) {
      order.shadowfax.riderName = payload.rider_name || payload.delivery_executive?.name;
    }
    if (payload.rider_contact || payload.delivery_executive?.phone) {
      order.shadowfax.riderPhone = payload.rider_contact || payload.delivery_executive?.phone;
    }
    if (payload.tracking_url) {
      order.shadowfax.trackingUrl = payload.tracking_url;
    }

    if (normalizedStatus === 'picked_up') {
      order.shadowfax.pickedUpAt = new Date();
      order.status = 'served'; // Mark food as served/in transit
    } else if (normalizedStatus === 'delivered') {
      order.shadowfax.deliveredAt = new Date();
      order.status = 'completed';
    }

    await order.save();

    // Broadcast real-time socket event to restaurant and customer
    const io = req.app.get('socketio');
    if (io) {
      const ownerRoom = order.restaurant.toString();
      io.to(ownerRoom).emit('order_status_updated', order);
      io.to(ownerRoom).emit('delivery_updated', {
        orderId: order._id,
        shadowfax: order.shadowfax
      });
      io.to(`order_${order._id}`).emit('delivery_updated', {
        orderId: order._id,
        shadowfax: order.shadowfax
      });
    }

    res.status(200).json({ success: true, message: 'Webhook processed' });
  } catch (error) {
    console.error('Shadowfax webhook error:', error.message);
    res.status(200).json({ success: false, message: error.message });
  }
};

module.exports = {
  checkServiceability,
  dispatchShadowfax,
  trackShadowfax,
  cancelShadowfax,
  handleWebhook
};
