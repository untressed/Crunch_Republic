const mongoose = require('mongoose');

const OrderItemSchema = new mongoose.Schema({
  dish: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Dish',
    required: true,
  },
  name: {
    type: String,
    required: true,
  },
  variant: {
    type: String,
    default: '',
  },
  price: {
    type: Number,
    required: true,
  },
  quantity: {
    type: Number,
    required: true,
    min: [1, 'Quantity must be at least 1'],
  },
  isCombo: {
    type: Boolean,
    default: false,
  },
  comboBreakdown: {
    type: String,
    default: '',
  },
});

const OrderSchema = new mongoose.Schema(
  {
    restaurant: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    tableNumber: {
      type: String,
      default: 'Table 1',
    },
    orderType: {
      type: String,
      enum: ['dine_in', 'company_delivery', 'takeaway', 'delivery', 'counter'],
      default: 'dine_in',
    },
    tokenNumber: {
      type: String,
      default: '',
    },
    source: {
      type: String,
      enum: ['qr_menu', 'pos_counter'],
      default: 'qr_menu',
    },
    companyName: {
      type: String,
      default: '',
    },
    deliveryAddress: {
      type: String,
      default: '',
    },
    deliveryDetails: {
      address: { type: String, default: '' },
      landmark: { type: String, default: '' },
      city: { type: String, default: '' },
      pincode: { type: String, default: '' },
      latitude: { type: Number },
      longitude: { type: Number },
    },
    // Shadowfax On-Demand Hyperlocal Delivery Integration
    shadowfax: {
      sfxOrderId: { type: String, default: '' },
      clientOrderId: { type: String, default: '' },
      status: {
        type: String,
        enum: ['unassigned', 'allocating', 'assigned', 'arrived_pickup', 'picked_up', 'out_for_delivery', 'delivered', 'cancelled'],
        default: 'unassigned',
      },
      riderName: { type: String, default: '' },
      riderPhone: { type: String, default: '' },
      riderLatitude: { type: Number },
      riderLongitude: { type: Number },
      trackingUrl: { type: String, default: '' },
      deliveryFee: { type: Number, default: 0 },
      estimatedDeliveryTime: { type: Date },
      dispatchedAt: { type: Date },
      pickedUpAt: { type: Date },
      deliveredAt: { type: Date },
      cancelReason: { type: String, default: '' },
      lastWebhookPayload: { type: mongoose.Schema.Types.Mixed, default: {} },
    },
    deskNumber: {
      type: String,
      default: '',
    },
    customerName: {
      type: String,
      required: [true, 'Please add a customer name'],
    },
    customerMobile: {
      type: String,
      default: '',
    },
    specialInstructions: {
      type: String,
      default: '',
    },
    items: [OrderItemSchema],
    subtotal: {
      type: Number,
      required: true,
    },
    discount: {
      type: Number,
      default: 0,
    },
    couponCode: {
      type: String,
      default: '',
    },
    deliveryFee: {
      type: Number,
      default: 0,
    },
    grandTotal: {
      type: Number,
      default: function () {
        return Math.max(0, (this.subtotal || 0) - (this.discount || 0)) + (this.deliveryFee || 0);
      },
    },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'served', 'completed', 'paid'],
      default: 'pending',
    },
    paymentMethod: {
      type: String,
      enum: ['cash', 'upi', 'card', 'online_cashfree', 'unpaid'],
      default: 'unpaid',
    },
    paymentStatus: {
      type: String,
      enum: ['pending', 'paid', 'failed'],
      default: 'pending',
    },
    transactionId: {
      type: String,
      default: '',
    },
    cashfreeOrderId: {
      type: String,
      default: '',
    },
    cashfreePaymentSessionId: {
      type: String,
      default: '',
    },
    paymentDetails: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    paidAt: {
      type: Date,
    },
    billRequested: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('Order', OrderSchema);
