const mongoose = require('mongoose');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../.env') });

const User = require('../models/User');
const Dish = require('../models/Dish');

/**
 * Exact Offline Board Prices (Counter POS, Dine-In Table QR, Takeaway QR, Corporate)
 * Matched from the Black/Yellow Offline Board menu card.
 * Items not listed here automatically keep their clean base price as offlinePrice.
 */
const OFFLINE_BOARD_PRICES = {
  // Rice
  'schezwan rice (veg)': 129,
  'schezwan rice (egg)': 149,
  'schezwan rice (non-veg)': 179,
  'street style fried rice (veg)': 89,
  'street style fried rice (egg)': 129,
  'street style fried rice (non-veg)': 149,

  // Noodles
  'street style noodles (veg)': 99,
  'street style noodles (egg)': 119,
  'street style noodles (non-veg)': 179,
  'chilli garlic noodles (veg)': 129,
  'chilli garlic noodles (egg)': 149,
  'chilli garlic noodles (non-veg)': 199,
  'singapuri noodles (veg)': 139,
  'singapuri noodles (egg)': 159,
  'singapuri noodles (non-veg)': 199,
  'hakka noodles (veg)': 109,
  'hakka noodles (egg)': 129,
  'hakka noodles (non-veg)': 149,
  'schezwan noodles (veg)': 129,
  'schezwan noodles (egg)': 149,
  'schezwan noodles (non-veg)': 179,

  // Snacks - Veg
  'chilli paneer (dry/gravy)': 149,
  'veg manchurian (dry/gravy)': 169,
  'chilli mushroom': 219,
  'stuffed mushroom': 279,
  'chilli garlic soya chaap': 149,
  'crispy corn': 109,

  // Snacks - Non-Veg
  'hunan chilli chicken (dry/gravy)': 259,
  'chicken manchurian (dry/gravy)': 249,
  'garlic chicken (dry/gravy)': 209,
  'kung pao chicken': 279,
  'korean bbq chicken': 289,
  'fried chicken tenders': 199,
  'thai chicken popcorn': 149,
  'chicken lollipop (4 pcs)': 150,

  // Fish
  'fish fry (4 pcs)': 150,

  // Fries & Chinese Potato
  'classic salted fries': 79,
  'peri peri fries': 99,
  'cheesy fries': 119,
  'veg stir fry': 179,
  'chilli potato': 139,
  'honey chilli potato': 179,
  'the crunch republic special (animal fries)': 139,
  'butter chicken fries': 179,

  // Tandoor
  'malai chaap': 139,
  'tandoori chaap': 139,
  'paneer tikka': 159,
  'afghani chaap': 139,
  'achari chaap': 139,
  'tandoori mushroom': 249,

  // Rolls
  'veg roll': 60,
  'chap roll': 110,
  'paneer roll': 100,
  'egg roll': 80,
  'egg chicken roll': 130,
  'chicken roll': 110,
  'chicken tikka roll': 140,
  'chicken kabab roll': 140,
  'mutton kabab roll': 170,
  'chaap / paneer tandoori roll': 139,

  // Kebabs
  'chicken seekh kebab': 199,
  'mutton seekh kebab': 399,

  // Soups
  'chicken soup': 100,
  'mutton kharodey soup': 150,
};

const syncDualPricing = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB.');

    const owner = await User.findOne({ role: 'owner' }) || await User.findOne();
    if (!owner) throw new Error('Owner not found.');

    const dishes = await Dish.find({ owner: owner._id });
    let overrideCount = 0;

    for (const dish of dishes) {
      const key = dish.name.toLowerCase().trim();
      if (OFFLINE_BOARD_PRICES[key] !== undefined) {
        dish.offlinePrice = OFFLINE_BOARD_PRICES[key];
        overrideCount++;
      } else {
        dish.offlinePrice = dish.price;
      }
      await dish.save();
    }

    console.log(`Synced offlinePrice across ${dishes.length} dishes (${overrideCount} exact board price overrides applied).`);
    process.exit(0);
  } catch (err) {
    console.error('Dual pricing sync error:', err);
    process.exit(1);
  }
};

syncDualPricing();
