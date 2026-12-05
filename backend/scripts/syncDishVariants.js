const mongoose = require('mongoose');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../.env') });

const User = require('../models/User');
const Dish = require('../models/Dish');

const makeVariant = (label, onlineMrp, offlinePrice) => ({
  label,
  originalPrice: onlineMrp,
  price: Math.round(onlineMrp * 0.8),
  offlinePrice,
});

/**
 * Exact Half/Full, Dry/Gravy, Regular/Large, and Cup variants
 * matching both the Online 2-page menu (20% OFF MRP) & Offline Board.
 */
const DISH_VARIANTS_MAP = {
  // Soups
  'chicken soup': [makeVariant('Half', 119, 100), makeVariant('Full', 249, 100)],
  'mutton kharodey soup': [makeVariant('Half', 169, 150), makeVariant('Full', 279, 150)],

  // Rice
  'schezwan rice (veg)': [makeVariant('Half', 119, 69), makeVariant('Full', 219, 129)],
  'schezwan rice (egg)': [makeVariant('Half', 149, 89), makeVariant('Full', 219, 149)],
  'schezwan rice (non-veg)': [makeVariant('Half', 199, 119), makeVariant('Full', 299, 179)],
  'street style fried rice (veg)': [makeVariant('Half', 99, 59), makeVariant('Full', 169, 99)],
  'street style fried rice (egg)': [makeVariant('Half', 139, 79), makeVariant('Full', 219, 129)],
  'street style fried rice (non-veg)': [makeVariant('Half', 149, 89), makeVariant('Full', 249, 149)],

  // Noodles
  'street style noodles (veg)': [makeVariant('Half', 99, 59), makeVariant('Full', 169, 99)],
  'street style noodles (egg)': [makeVariant('Half', 139, 79), makeVariant('Full', 199, 119)],
  'street style noodles (non-veg)': [makeVariant('Half', 189, 100), makeVariant('Full', 299, 179)],
  'chilli garlic noodles (veg)': [makeVariant('Half', 119, 69), makeVariant('Full', 219, 129)],
  'chilli garlic noodles (egg)': [makeVariant('Half', 149, 69), makeVariant('Full', 249, 149)],
  'chilli garlic noodles (non-veg)': [makeVariant('Half', 169, 99), makeVariant('Full', 319, 199)],
  'singapuri noodles (veg)': [makeVariant('Half', 139, 79), makeVariant('Full', 199, 139)],
  'singapuri noodles (egg)': [makeVariant('Half', 149, 69), makeVariant('Full', 269, 159)],
  'singapuri noodles (non-veg)': [makeVariant('Half', 169, 99), makeVariant('Full', 329, 199)],
  'hakka noodles (veg)': [makeVariant('Half', 99, 59), makeVariant('Full', 189, 109)],
  'hakka noodles (egg)': [makeVariant('Half', 119, 69), makeVariant('Full', 219, 129)],
  'hakka noodles (non-veg)': [makeVariant('Half', 139, 79), makeVariant('Full', 249, 149)],
  'schezwan noodles (veg)': [makeVariant('Half', 119, 69), makeVariant('Full', 219, 129)],
  'schezwan noodles (egg)': [makeVariant('Half', 149, 79), makeVariant('Full', 249, 149)],
  'schezwan noodles (non-veg)': [makeVariant('Half', 149, 89), makeVariant('Full', 299, 179)],

  // Snacks Dry / Gravy
  'chilli paneer (dry/gravy)': [makeVariant('Dry', 249, 149), makeVariant('Gravy', 299, 179)],
  'veg manchurian (dry/gravy)': [makeVariant('Dry', 279, 169), makeVariant('Gravy', 329, 199)],
  'hunan chilli chicken (dry/gravy)': [makeVariant('Dry', 429, 259), makeVariant('Gravy', 479, 289)],
  'chicken manchurian (dry/gravy)': [makeVariant('Dry', 419, 249), makeVariant('Gravy', 469, 279)],
  'garlic chicken (dry/gravy)': [makeVariant('Dry', 349, 209), makeVariant('Gravy', 379, 229)],

  // Tandoor
  'malai chaap': [makeVariant('Half', 139, 79), makeVariant('Full', 229, 139)],
  'tandoori chaap': [makeVariant('Half', 139, 79), makeVariant('Full', 279, 139)],
  'paneer tikka': [makeVariant('Half', 149, 99), makeVariant('Full', 269, 159)],
  'afghani chaap': [makeVariant('Half', 139, 79), makeVariant('Full', 229, 139)],
  'achari chaap': [makeVariant('Half', 139, 79), makeVariant('Full', 229, 139)],

  // Tea & Coffee
  'cold coffee': [makeVariant('Regular', 89, 49), makeVariant('Large', 169, 99)],
  'hot coffee': [makeVariant('Regular', 39, 20), makeVariant('Large', 69, 40)],
  'tea': [makeVariant('Paper Cup', 29, 15), makeVariant('Glass', 39, 20), makeVariant('Kulhad', 39, 20)],
};

const syncVariants = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB.');

    const owner = (await User.findOne({ role: 'owner' })) || (await User.findOne());
    if (!owner) throw new Error('Owner not found.');

    const dishes = await Dish.find({ owner: owner._id });
    let updated = 0;

    for (const dish of dishes) {
      const key = dish.name.toLowerCase().trim();
      if (DISH_VARIANTS_MAP[key]) {
        dish.variants = DISH_VARIANTS_MAP[key];
        await dish.save();
        updated++;
      } else if (dish.variants && dish.variants.length > 0) {
        dish.variants = [];
        await dish.save();
      }
    }

    console.log(`Synced Half/Full/Dry/Gravy/Cup variants on ${updated} dishes.`);
    process.exit(0);
  } catch (err) {
    console.error('Variant sync error:', err);
    process.exit(1);
  }
};

syncVariants();
