const mongoose = require('mongoose');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../.env') });

const User = require('../models/User');
const Dish = require('../models/Dish');

/**
 * Exact Online Menu Image MRPs (20% OFF selling price = Math.round(mrp * 0.8), GST included)
 * Offline prices (offlinePrice) are intentionally left untouched here.
 */
const ONLINE_MRP_MAP = {
  // Soups (Full)
  'chicken soup': 249,
  'mutton kharodey soup': 279,

  // Rice (Full)
  'schezwan rice (veg)': 219,
  'schezwan rice (egg)': 219,
  'schezwan rice (non-veg)': 299,
  'street style fried rice (veg)': 169,
  'street style fried rice (egg)': 219,
  'street style fried rice (non-veg)': 249,

  // Noodles (Full)
  'street style noodles (veg)': 169,
  'street style noodles (egg)': 199,
  'street style noodles (non-veg)': 299,
  'chilli garlic noodles (veg)': 219,
  'chilli garlic noodles (egg)': 249,
  'chilli garlic noodles (non-veg)': 319,
  'singapuri noodles (veg)': 199,
  'singapuri noodles (egg)': 269,
  'singapuri noodles (non-veg)': 329,
  'hakka noodles (veg)': 189,
  'hakka noodles (egg)': 219,
  'hakka noodles (non-veg)': 249,
  'schezwan noodles (veg)': 219,
  'schezwan noodles (egg)': 249,
  'schezwan noodles (non-veg)': 299,

  // Snacks - Veg
  'chilli paneer (dry/gravy)': 249,
  'veg manchurian (dry/gravy)': 279,
  'chilli mushroom': 369,
  'stuffed mushroom': 469,
  'chilli garlic soya chaap': 249,
  'crispy corn': 189,

  // Rolls
  'veg roll': 99,
  'chap roll': 189,
  'paneer roll': 169,
  'egg roll': 139,
  'egg chicken roll': 219,
  'chicken roll': 189,
  'chicken tikka roll': 239,
  'chicken kabab roll': 239,
  'mutton kabab roll': 289,
  'chaap / paneer tandoori roll': 229,

  // Tandoor (Full)
  'malai chaap': 229,
  'tandoori chaap': 279,
  'paneer tikka': 269,
  'afghani chaap': 229,
  'achari chaap': 229,
  'tandoori mushroom': 419,

  // Kebabs & Fish
  'chicken seekh kebab': 329,
  'mutton seekh kebab': 659,
  'fish fry (4 pcs)': 249,

  // Snacks - Non-Veg
  'hunan chilli chicken (dry/gravy)': 429,
  'chicken manchurian (dry/gravy)': 419,
  'garlic chicken (dry/gravy)': 349,
  'korean bbq chicken': 479,
  'fried chicken tenders': 329,
  'thai chicken popcorn': 249,
  'chicken lollipop (4 pcs)': 249,

  // Burgers
  'crunch republic special burger (veg)': 199,
  'veg burger grilled': 139,
  'paneer burger (with american coleslaw)': 249,
  'paneer burger grilled': 149,
  'crunch republic special burger (non-veg)': 249,
  'chicken burger grilled': 169,

  // Wraps
  'crunch republic special wrap (veg)': 199,
  'veggie wrap': 139,
  'paneer wrap special': 249,
  'paneer delight wrap': 169,
  'crunch republic special wrap (non-veg)': 269,
  'chicken wrap delight': 169,

  // Sandwiches
  'veg jumbo sandwich': 249,
  'veg sandwich grilled': 219,
  'paneer bahubali sandwich': 229,
  'paneer grilled sandwich': 229,
  'chicken pepperoni sandwich': 249,
  'chicken salami sandwich': 269,
  'veg stuffed kulcha': 89,
  'paneer stuffed kulcha': 99,

  // Pasta
  'red sauce pasta (veg)': 219,
  'red sauce pasta (non-veg)': 249,
  'alfredo pasta (veg)': 229,
  'alfredo pasta (non-veg)': 299,
  'makhani sauce pasta (veg)': 219,
  'makhani sauce pasta (non-veg)': 249,
  'desi macaroni': 99,

  // Maggie
  'veg maggie': 109,
  'veg maggie butter': 129,
  'plain maggie': 79,
  'plain maggie butter': 99,
  'cheesy maggie': 149,
  'korean maggie': 169,
  'egg maggie': 169,
  'makhani maggie': 169,

  // Fries & Chinese Potato
  'classic salted fries': 99,
  'peri peri fries': 139,
  'cheesy fries': 219,
  'veg stir fry': 219,
  'chilli potato': 249,
  'honey chilli potato': 249,
  'the crunch republic special (animal fries)': 279,
  'butter chicken fries': 299,

  // Tea & Cold Coffee
  'cold coffee': 169,
  'hazelnut cold coffee ice-cream': 229,
  'hazelnut cold coffee': 219,
  'hot coffee': 69,
  'crunch republic special cappuccino': 99,
  'tea': 39,
  'make your own tea': 59,
};

const syncNewOnlineMenu = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB.');

    const owner = (await User.findOne({ role: 'owner' })) || (await User.findOne());
    if (!owner) throw new Error('Owner not found.');

    const dishes = await Dish.find({ owner: owner._id });
    let updatedCount = 0;

    for (const dish of dishes) {
      const key = dish.name.toLowerCase().trim();
      if (ONLINE_MRP_MAP[key] !== undefined) {
        const mrp = ONLINE_MRP_MAP[key];
        dish.originalPrice = mrp;
        dish.price = Math.round(mrp * 0.8);
        await dish.save();
        updatedCount++;
      }
    }

    const samples = await Dish.find({
      owner: owner._id,
      name: { $in: ['Classic Salted Fries', 'Schezwan Rice (Veg)', 'Chicken Soup', 'Tea', 'Veg Roll'] },
    }).select('name originalPrice price offlinePrice').lean();

    console.log(`Updated Online MRP & 20% OFF price on ${updatedCount} dishes (offlinePrice preserved).`);
    console.log('Sample dishes:', samples);
    process.exit(0);
  } catch (err) {
    console.error('Online menu sync failed:', err);
    process.exit(1);
  }
};

syncNewOnlineMenu();
