const mongoose = require('mongoose');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../.env') });

const Order = require('../models/Order');
const Offer = require('../models/Offer');
const Restaurant = require('../models/Restaurant');
const Category = require('../models/Category');
const Dish = require('../models/Dish');
const User = require('../models/User');

/**
 * Go-Live Database Reset Script
 * Clears all previous/test orders and resets offer usage counts to 0,
 * while preserving Restaurant settings, GST/FSSAI, Cashfree/Shadowfax config,
 * corporate partners, menu categories, dual-priced dishes, and admin users.
 */
const resetLiveOrders = async () => {
  try {
    const mongoUri = process.env.MONGODB_URI;
    if (!mongoUri) {
      throw new Error('MONGODB_URI is not defined in backend/.env');
    }

    await mongoose.connect(mongoUri);
    console.log('Connected to MongoDB for Go-Live reset...');

    const existingOrders = await Order.countDocuments();
    const orderResult = await Order.deleteMany({});
    const offerResult = await Offer.updateMany({}, { $set: { usageCount: 0 } });

    const [ordersLeft, usersCount, restCount, catCount, dishCount, offerCount] = await Promise.all([
      Order.countDocuments(),
      User.countDocuments(),
      Restaurant.countDocuments(),
      Category.countDocuments(),
      Dish.countDocuments(),
      Offer.countDocuments(),
    ]);

    console.log(`Cleared ${orderResult.deletedCount} orders (was ${existingOrders}).`);
    console.log(`Reset usageCount to 0 on ${offerResult.modifiedCount} offers.`);
    console.log('Current live DB state:', {
      orders: ordersLeft,
      users: usersCount,
      restaurants: restCount,
      categories: catCount,
      dishes: dishCount,
      offers: offerCount,
    });

    process.exit(0);
  } catch (err) {
    console.error('Go-Live DB reset error:', err.message);
    process.exit(1);
  }
};

resetLiveOrders();
