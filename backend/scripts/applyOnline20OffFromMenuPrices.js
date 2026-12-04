const mongoose = require('mongoose');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../.env') });

const User = require('../models/User');
const Dish = require('../models/Dish');

/**
 * Sets Online Pricing to exact 20% OFF from the 2-page menu image price:
 *   originalPrice = menu image price (e.g. 100)
 *   price         = Math.round(originalPrice * 0.8) (e.g. 80, GST included)
 * Preserves offlinePrice untouched for Counter POS, Dine-In QR, and Takeaway QR.
 */
const applyOnline20Off = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB.');

    const owner = (await User.findOne({ role: 'owner' })) || (await User.findOne());
    if (!owner) throw new Error('Owner not found.');

    const dishes = await Dish.find({ owner: owner._id });
    let updatedCount = 0;

    for (const dish of dishes) {
      const menuImagePrice = Number(dish.price) || 0;
      const discountedOnlinePrice = Math.round(menuImagePrice * 0.8);

      dish.originalPrice = menuImagePrice;
      dish.price = discountedOnlinePrice;
      await dish.save();
      updatedCount++;
    }

    const samples = await Dish.find({
      owner: owner._id,
      name: { $in: ['Classic Salted Fries', 'Schezwan Rice (Veg)', 'Tea', 'Chilli Garlic Noodles (Non-Veg)'] },
    }).select('name originalPrice price offlinePrice').lean();

    console.log(`Applied 20% OFF Online pricing to ${updatedCount} dishes. Offline prices preserved.`);
    console.log('Sample dishes:', samples);
    process.exit(0);
  } catch (err) {
    console.error('Online 20% OFF sync error:', err);
    process.exit(1);
  }
};

applyOnline20Off();
