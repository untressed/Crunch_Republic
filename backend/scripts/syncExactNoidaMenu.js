const mongoose = require('mongoose');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../.env') });

const User = require('../models/User');
const Category = require('../models/Category');
const Dish = require('../models/Dish');

const calcOriginalMrp = (finalPrice) => Math.round(Number(finalPrice) / 0.8);

const KEEP_DISH_NAMES = new Set([
  // Soups (2)
  'chicken soup',
  'mutton kharodey soup',

  // Rice (6)
  'schezwan rice (veg)',
  'schezwan rice (egg)',
  'schezwan rice (non-veg)',
  'street style fried rice (veg)',
  'street style fried rice (egg)',
  'street style fried rice (non-veg)',

  // Noodles (15)
  'street style noodles (veg)',
  'street style noodles (egg)',
  'street style noodles (non-veg)',
  'chilli garlic noodles (veg)',
  'chilli garlic noodles (egg)',
  'chilli garlic noodles (non-veg)',
  'singapuri noodles (veg)',
  'singapuri noodles (egg)',
  'singapuri noodles (non-veg)',
  'hakka noodles (veg)',
  'hakka noodles (egg)',
  'hakka noodles (non-veg)',
  'schezwan noodles (veg)',
  'schezwan noodles (egg)',
  'schezwan noodles (non-veg)',

  // Snacks - Veg & Chinese Potato (9)
  'chilli paneer (dry/gravy)',
  'veg manchurian (dry/gravy)',
  'chilli mushroom',
  'stuffed mushroom',
  'chilli garlic soya chaap',
  'crispy corn',
  'veg stir fry',
  'chilli potato',
  'honey chilli potato',

  // Snacks - Non-Veg (8)
  'hunan chilli chicken (dry/gravy)',
  'chicken manchurian (dry/gravy)',
  'garlic chicken (dry/gravy)',
  'kung pao chicken',
  'korean bbq chicken',
  'fried chicken tenders',
  'thai chicken popcorn',
  'chicken lollipop (4 pcs)',

  // Fries (5)
  'classic salted fries',
  'peri peri fries',
  'cheesy fries',
  'the crunch republic special (animal fries)',
  'butter chicken fries',

  // Tandoor (6)
  'malai chaap',
  'tandoori chaap',
  'paneer tikka',
  'afghani chaap',
  'achari chaap',
  'tandoori mushroom',

  // Kebabs & Fish (3)
  'chicken seekh kebab',
  'mutton seekh kebab',
  'fish fry (4 pcs)',

  // Rolls (10)
  'veg roll',
  'chap roll',
  'paneer roll',
  'egg roll',
  'egg chicken roll',
  'chicken roll',
  'chicken tikka roll',
  'chicken kabab roll',
  'mutton kabab roll',
  'chaap / paneer tandoori roll',

  // Burgers (6)
  'crunch republic special burger (veg)',
  'veg burger grilled',
  'paneer burger (with american coleslaw)',
  'paneer burger grilled',
  'crunch republic special burger (non-veg)',
  'chicken burger grilled',

  // Wraps (6)
  'crunch republic special wrap (veg)',
  'veggie wrap',
  'paneer wrap special',
  'paneer delight wrap',
  'crunch republic special wrap (non-veg)',
  'chicken wrap delight',

  // Sandwiches (8)
  'veg jumbo sandwich',
  'veg sandwich grilled',
  'paneer bahubali sandwich',
  'paneer grilled sandwich',
  'chicken pepperoni sandwich',
  'chicken salami sandwich',
  'veg stuffed kulcha',
  'paneer stuffed kulcha',

  // Pasta (7)
  'red sauce pasta (veg)',
  'red sauce pasta (non-veg)',
  'alfredo pasta (veg)',
  'alfredo pasta (non-veg)',
  'makhani sauce pasta (veg)',
  'makhani sauce pasta (non-veg)',
  'desi macaroni',

  // Maggie (8)
  'veg maggie',
  'veg maggie butter',
  'plain maggie',
  'plain maggie butter',
  'cheesy maggie',
  'korean maggie',
  'egg maggie',
  'makhani maggie',

  // Tea & Coffee (7)
  'tea',
  'make your own tea',
  'hot coffee',
  'crunch republic special cappuccino',
  'cold coffee',
  'hazelnut cold coffee',
  'hazelnut cold coffee ice-cream',
]);

const syncExactNoidaMenu = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB.');

    const owner = (await User.findOne({ role: 'owner' })) || (await User.findOne());
    if (!owner) throw new Error('Owner not found.');

    const categories = await Category.find({ owner: owner._id });
    const teaCat = categories.find((c) => c.name.toLowerCase().trim() === 'tea & coffee');
    if (!teaCat) throw new Error('Tea & Coffee category not found.');

    // 1. Add missing Tea if absent
    const existingTea = await Dish.findOne({ owner: owner._id, name: /^tea$/i });
    if (!existingTea) {
      await Dish.create({
        owner: owner._id,
        category: teaCat._id,
        name: 'Tea',
        price: 20,
        originalPrice: calcOriginalMrp(20),
        offlinePrice: 20,
        isVeg: true,
        isAvailable: true,
        image: '/assets/dishes/tea.webp',
        description: 'Classic hot brewed aromatic Indian masala chai (Glass / Kulhad / Paper Cup).',
      });
      console.log('Added missing dish: Tea (₹20)');
    }

    // 2. Move Hazelnut Cold Coffee into Tea & Coffee category
    const hazelnutMove = await Dish.updateOne(
      { owner: owner._id, name: /^hazelnut cold coffee$/i },
      { $set: { category: teaCat._id } }
    );
    if (hazelnutMove.modifiedCount > 0) {
      console.log('Moved Hazelnut Cold Coffee into Tea & Coffee category.');
    }

    // 3. Fix Chilli Garlic Noodles (Non-Veg) online price to 199 (matching menu & offlinePrice)
    const cgUpdate = await Dish.updateOne(
      { owner: owner._id, name: /^chilli garlic noodles \(non-veg\)$/i },
      { $set: { price: 199, originalPrice: calcOriginalMrp(199), offlinePrice: 199 } }
    );
    if (cgUpdate.modifiedCount > 0) {
      console.log('Updated Chilli Garlic Noodles (Non-Veg) to ₹199 online & offline.');
    }

    // 4. Delete all extra/old dishes not in the updated 106-SKU Noida menu
    const allDishes = await Dish.find({ owner: owner._id });
    const toDeleteIds = [];
    const deletedNames = [];

    for (const d of allDishes) {
      const key = d.name.toLowerCase().trim();
      if (!KEEP_DISH_NAMES.has(key)) {
        toDeleteIds.push(d._id);
        deletedNames.push(d.name);
      }
    }

    if (toDeleteIds.length > 0) {
      await Dish.deleteMany({ _id: { $in: toDeleteIds } });
    }
    console.log(`Removed ${toDeleteIds.length} extra/old dishes:`, deletedNames.join(', '));

    // 5. Remove empty categories so customer & POS category tabs stay clean
    const remainingDishes = await Dish.find({ owner: owner._id }).select('category').lean();
    const usedCategoryIds = new Set(remainingDishes.map((d) => String(d.category)));
    const emptyCategories = categories.filter((c) => !usedCategoryIds.has(String(c._id)));

    if (emptyCategories.length > 0) {
      await Category.deleteMany({ _id: { $in: emptyCategories.map((c) => c._id) } });
      console.log(
        `Removed ${emptyCategories.length} empty categories:`,
        emptyCategories.map((c) => c.name).join(', ')
      );
    }

    const finalCatCount = await Category.countDocuments({ owner: owner._id });
    const finalDishCount = await Dish.countDocuments({ owner: owner._id });
    console.log(`Final Live Menu: ${finalCatCount} categories, ${finalDishCount} dishes.`);
    process.exit(0);
  } catch (err) {
    console.error('Exact menu sync failed:', err);
    process.exit(1);
  }
};

syncExactNoidaMenu();
