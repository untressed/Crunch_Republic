const mongoose = require('mongoose');

const RestaurantSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    name: {
      type: String,
      required: [true, 'Please add a restaurant name'],
      trim: true,
    },
    logo: {
      type: String,
      default: '', // Cloudinary secure URL or base64 data string
    },
    address: {
      type: String,
      required: [true, 'Please add an address'],
    },
    contactNumber: {
      type: String,
      required: [true, 'Please add a contact number'],
    },
    openingHours: {
      type: String,
      default: '09:00 AM - 10:00 PM',
    },
    tables: {
      type: [String],
      default: ['Table 1', 'Table 2', 'Table 3', 'Table 4', 'Table 5'],
    },
    companies: [
      {
        name: { type: String, required: true },
        address: { type: String, default: '' },
        contactPerson: { type: String, default: '' },
        phone: { type: String, default: '' },
        createdAt: { type: Date, default: Date.now },
      },
    ],
    upiId: {
      type: String,
      default: 'merchant@okaxis',
    },
    // Statutory Tax & Food Safety Licenses (Printed on Tax Invoices / Bills)
    gstNumber: {
      type: String,
      default: '09BTZPG5176J2ZR',
      trim: true,
    },
    fssaiNumber: {
      type: String,
      default: '22726922000975',
      trim: true,
    },
    sacCode: {
      type: String,
      default: '996331',
      trim: true,
    },
    // Cashfree Payment Gateway Settings
    cashfreeAppId: {
      type: String,
      default: '',
    },
    cashfreeSecretKey: {
      type: String,
      default: '',
    },
    cashfreeEnvironment: {
      type: String,
      enum: ['sandbox', 'production'],
      default: 'sandbox',
    },
    cashfreeEnabled: {
      type: Boolean,
      default: true,
    },
    // Developer / Platform Fee Split Settings (Easy Split)
    developerSplitEnabled: {
      type: Boolean,
      default: false,
    },
    developerSplitVendorId: {
      type: String,
      default: '',
    },
    developerSplitPercentage: {
      type: Number,
      default: 5, // e.g. 5% developer cut
      min: 0,
      max: 100,
    },
    // Shadowfax On-Demand Hyperlocal Delivery Configuration
    shadowfaxEnabled: {
      type: Boolean,
      default: false,
    },
    shadowfaxEnvironment: {
      type: String,
      enum: ['sandbox', 'production'],
      default: 'sandbox',
    },
    shadowfaxApiKey: {
      type: String,
      default: '',
    },
    shadowfaxClientId: {
      type: String,
      default: '',
    },
    shadowfaxAutoDispatch: {
      type: Boolean,
      default: false, // Auto dispatch when kitchen accepts order
    },
    shadowfaxStoreLocation: {
      address: { type: String, default: 'Main Cafe Street, Near City Center, Crunch Republic HQ' },
      city: { type: String, default: 'Delhi' },
      state: { type: String, default: 'Delhi' },
      pincode: { type: String, default: '110001' },
      contactNumber: { type: String, default: '+91 98765 43210' },
      latitude: { type: Number, default: 28.6139 },
      longitude: { type: Number, default: 77.2090 },
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('Restaurant', RestaurantSchema);
