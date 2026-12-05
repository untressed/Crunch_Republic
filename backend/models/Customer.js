const mongoose = require('mongoose');

const CustomerSchema = new mongoose.Schema(
  {
    restaurant: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    name: {
      type: String,
      trim: true,
      default: 'Guest',
    },
    phone: {
      type: String,
      required: [true, 'Phone number is required'],
      trim: true,
    },
    totalOrders: {
      type: Number,
      default: 0,
    },
    totalSpend: {
      type: Number,
      default: 0,
    },
    lastOrderAt: {
      type: Date,
      default: Date.now,
    },
    lastChannel: {
      type: String,
      default: 'counter',
    },
    lastAddress: {
      type: String,
      default: '',
      trim: true,
    },
    notes: {
      type: String,
      default: '',
      trim: true,
    },
  },
  {
    timestamps: true,
  }
);

CustomerSchema.index({ restaurant: 1, phone: 1 }, { unique: true });

module.exports = mongoose.model('Customer', CustomerSchema);
