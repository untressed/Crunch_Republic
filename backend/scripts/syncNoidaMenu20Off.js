const mongoose = require('mongoose');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../.env') });

const User = require('../models/User');
const Category = require('../models/Category');
const Dish = require('../models/Dish');

const calcOriginalMrp = (finalPrice) => Math.round(Number(finalPrice) / 0.8);

/**
 * Exact Noida menu price overrides (matched case-insensitively to existing MongoDB dish names)
 */
const PRICE_OVERRIDES = {
  // Tea & Cold Coffee
  'hot coffee': 40,
  'tea': 20,
  'hazelnut cold coffee': 129,
  'crunch republic special cappuccino': 60,

  // Fries
  'classic salted fries': 59,
  'peri peri fries': 79,
  'cheesy fries': 129,
  'the crunch republic special (animal fries)': 169,
  'butter chicken fries': 179,

  // Snacks (Chinese)
  'veg stir fry': 129,
  'chilli potato': 149,
  'honey chilli potato': 149,
  'chilli paneer (dry/gravy)': 149,
  'veg manchurian (dry/gravy)': 169,
  'chilli mushroom': 219,
  'stuffed mushroom': 279,
  'chilli garlic soya chaap': 149,
  'crispy corn': 109,
  'hunan chilli chicken (dry/gravy)': 259,
  'chicken manchurian (dry/gravy)': 249,
  'garlic chicken (dry/gravy)': 209,
  'korean bbq chicken': 289,
  'fried chicken tenders': 199,
  'thai chicken popcorn': 149,

  // Burgers
  'crunch republic special burger (veg)': 119,
  'paneer burger (with american coleslaw)': 149,
  'crunch republic special burger (non-veg)': 149,

  // Wraps
  'crunch republic special wrap (veg)': 119,
  'crunch republic special wrap (non-veg)': 159,

  // Sandwiches
  'paneer bahubali sandwich': 139,
  'paneer stuffed kulcha': 59,

  // Pasta
  'red sauce pasta (veg)': 129,
  'red sauce pasta (non-veg)': 149,
  'alfredo pasta (veg)': 139,
  'alfredo pasta (non-veg)': 179,
  'makhani sauce pasta (veg)': 129,
  'makhani sauce pasta (non-veg)': 149,
  'desi macaroni': 59,

  // Maggie
  'veg maggie': 65,
  'cheesy maggie': 89,
  'korean maggie': 99,
  'egg maggie': 99,
  'makhani maggie': 99,

  // Soups
  'chicken soup': 149,
  'mutton kharodey soup': 169,

  // Noodles
  'street style noodles (veg)': 99,
  'street style noodles (egg)': 119,
  'street style noodles (non-veg)': 179,
  'chilli garlic noodles (veg)': 129,
  'chilli garlic noodles (egg)': 149,
  'chilli garlic noodles (non-veg)': 189,
  'singapuri noodles (veg)': 119,
  'singapuri noodles (egg)': 159,
  'singapuri noodles (non-veg)': 199,
  'hakka noodles (veg)': 109,
  'hakka noodles (egg)': 129,
  'hakka noodles (non-veg)': 149,
  'schezwan noodles (veg)': 109,
  'schezwan noodles (egg)': 149,
  'schezwan noodles (non-veg)': 179,

  // Rice
  'schezwan rice (veg)': 129,
  'schezwan rice (egg)': 149,
  'schezwan rice (non-veg)': 179,
  'street style fried rice (veg)': 99,
  'street style fried rice (egg)': 129,
  'street style fried rice (non-veg)': 149,

  // Tandoor
  'malai chaap': 139,
  'tandoori chaap': 139,
  'paneer tikka': 159,
  'achari chaap': 139,
  'tandoori mushroom': 249,

  // Kebabs & Rolls
  'chicken seekh kebab': 199,
  'mutton seekh kebab': 399,
  'chaap / paneer tandoori roll': 139,
};

/**
 * Items visible on the Noida printed menu that should be added if missing
 */
const MISSING_NOIDA_ITEMS = [
  // Burgers
  { category: 'Burgers', name: 'Veg Burger Grilled', price: 79, isVeg: true, description: 'Herb-seasoned grilled veg patty in toasted sesame bun with fresh veggies.', image: '/assets/dishes/burger_veg.webp' },
  { category: 'Burgers', name: 'Paneer Burger Grilled', price: 89, isVeg: true, description: 'Char-grilled spiced paneer slab layered with mint mayo and crisp lettuce.', image: '/assets/dishes/burger_paneer.webp' },
  { category: 'Burgers', name: 'Chicken Burger Grilled', price: 99, isVeg: false, description: 'Flame-grilled tender chicken patty with smoky pepper mayo and fresh greens.', image: '/assets/dishes/burger_chicken.webp' },

  // Wraps
  { category: 'Wraps', name: 'Veggie Wrap', price: 79, isVeg: true, description: 'Crisp garden veggies and house sauces wrapped in a warm grilled tortilla.', image: '/assets/dishes/wrap_veg.webp' },
  { category: 'Wraps', name: 'Paneer Wrap Special', price: 149, isVeg: true, description: 'Loaded spiced cottage cheese wrap with signature garlic & cheese drizzle.', image: '/assets/dishes/wrap_veg.webp' },
  { category: 'Wraps', name: 'Paneer Delight Wrap', price: 99, isVeg: true, description: 'Soft paneer cubes tossed in herbs and light mayo rolled to perfection.', image: '/assets/dishes/wrap_veg.webp' },
  { category: 'Wraps', name: 'Chicken Wrap Delight', price: 99, isVeg: false, description: 'Juicy grilled chicken strips with crisp onions and mint sauce in a tortilla.', image: '/assets/dishes/wrap_chicken.webp' },

  // Sandwiches
  { category: 'Sandwiches', name: 'Veg Jumbo Sandwich', price: 149, isVeg: true, description: 'Triple-layer club grilled sandwich loaded with veggies, cheese & signature dip.', image: '/assets/dishes/sandwich_veg.webp' },
  { category: 'Sandwiches', name: 'Veg Sandwich Grilled', price: 129, isVeg: true, description: 'Golden toasted vegetable sandwich layered with spiced herbs and melted cheese.', image: '/assets/dishes/sandwich_veg.webp' },
  { category: 'Sandwiches', name: 'Paneer Grilled Sandwich', price: 139, isVeg: true, description: 'Tandoori-spiced cottage cheese and bell peppers grilled between crispy bread.', image: '/assets/dishes/sandwich_bahubali.webp' },
  { category: 'Sandwiches', name: 'Chicken Pepperoni Sandwich', price: 149, isVeg: false, description: 'Savory chicken pepperoni slices with melted mozzarella in toasted sourdough.', image: '/assets/dishes/sandwich_chicken.webp' },
  { category: 'Sandwiches', name: 'Chicken Salami Sandwich', price: 159, isVeg: false, description: 'Smoked chicken salami, crisp greens & mustard mayo grilled golden brown.', image: '/assets/dishes/sandwich_chicken.webp' },
  { category: 'Sandwiches', name: 'Veg Stuffed Kulcha', price: 49, isVeg: true, description: 'Soft tandoor-baked kulcha generously stuffed with spiced mashed potato & herbs.', image: '/assets/dishes/kulcha_stuffed.webp' },

  // Maggie
  { category: 'Maggie', name: 'Plain Maggie', price: 45, isVeg: true, description: 'Classic hot piping masala noodles cooked to comforting perfection.', image: '/assets/dishes/maggie_veg.webp' },
  { category: 'Maggie', name: 'Plain Maggie Butter', price: 55, isVeg: true, description: 'Classic hot masala maggie finished with a rich dollop of Amul butter.', image: '/assets/dishes/maggie_veg.webp' },
  { category: 'Maggie', name: 'Veg Maggie Butter', price: 75, isVeg: true, description: 'Loaded vegetable masala maggie generously topped with melted butter.', image: '/assets/dishes/maggie_veg.webp' },

  // Tea & Coffee
  { category: 'Tea & Coffee', name: 'Cold Coffee', price: 99, isVeg: true, description: 'Chilled creamy blended espresso coffee topped with rich froth.', image: '/assets/dishes/mocktail_cold_coffee.webp' },
  { category: 'Tea & Coffee', name: 'Hazelnut Cold Coffee Ice-Cream', price: 139, isVeg: true, description: 'Rich hazelnut cold coffee crowned with a scoop of creamy vanilla ice cream.', image: '/assets/dishes/mocktail_cold_coffee.webp' },
  { category: 'Tea & Coffee', name: 'Make Your Own Tea', price: 35, isVeg: true, description: 'Customizable fresh brewed tea with your choice of ginger, cardamom & spice.', image: '/assets/dishes/tea.webp' },

  // Tandoor
  { category: 'Tandoor', name: 'Afghani Chaap', price: 139, isVeg: true, description: 'Creamy cashew-marinated soya chaap roasted over charcoal with mild spices.', image: '/assets/dishes/malai_chaap.webp' },

  // Kebabs & Fish
  { category: 'Kebabs', name: 'Fish Fry (4 Pcs)', price: 150, isVeg: false, description: 'Crispy Amritsari-style spiced fish fillets served with mint chutney.', image: '/assets/dishes/chicken_tenders.webp' },

  // Snacks (Chinese)
  { category: 'Snacks (Chinese)', name: 'Chicken Lollipop (4 Pcs)', price: 150, isVeg: false, description: 'Crispy batter-fried chicken winglets tossed with spicy Schezwan glaze.', image: '/assets/dishes/chicken_tenders.webp' },

  // Rolls
  { category: 'Rolls', name: 'Veg Roll', price: 60, isVeg: true, description: 'Crispy flaky paratha rolled with spiced stir-fried veggies and tangy chutney.', image: '/assets/dishes/spring_roll.webp' },
  { category: 'Rolls', name: 'Chap Roll', price: 110, isVeg: true, description: 'Smoky tandoori soya chaap wrapped with pickled onions and mint mayo.', image: '/assets/dishes/chaap_paneer_roll.webp' },
  { category: 'Rolls', name: 'Paneer Roll', price: 100, isVeg: true, description: 'Roasted paneer tikka strips rolled inside a soft paratha with house dressing.', image: '/assets/dishes/chaap_paneer_roll.webp' },
  { category: 'Rolls', name: 'Egg Roll', price: 80, isVeg: false, description: 'Classic street-style double-egg omelette paratha roll with onions & sauces.', image: '/assets/dishes/chaap_paneer_roll.webp' },
  { category: 'Rolls', name: 'Egg Chicken Roll', price: 130, isVeg: false, description: 'Egg-layered paratha stuffed with juicy spiced chicken chunks and chutney.', image: '/assets/dishes/chaap_paneer_roll.webp' },
  { category: 'Rolls', name: 'Chicken Roll', price: 110, isVeg: false, description: 'Tender pulled chicken tossed in spices wrapped in a crisp flaky paratha.', image: '/assets/dishes/chaap_paneer_roll.webp' },
  { category: 'Rolls', name: 'Chicken Tikka Roll', price: 140, isVeg: false, description: 'Charcoal-roasted chicken tikka wrapped with mint chutney and crunchy onions.', image: '/assets/dishes/chaap_paneer_roll.webp' },
  { category: 'Rolls', name: 'Chicken Kabab Roll', price: 140, isVeg: false, description: 'Juicy seekh-style chicken kabab rolled in warm paratha with spicy mayo.', image: '/assets/dishes/chaap_paneer_roll.webp' },
  { category: 'Rolls', name: 'Mutton Kabab Roll', price: 170, isVeg: false, description: 'Rich minced mutton kabab wrapped with spiced onions and mint dip.', image: '/assets/dishes/chaap_paneer_roll.webp' },
];

const syncMenu = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB.');

    const owner = await User.findOne({ role: 'owner' }) || await User.findOne();
    if (!owner) throw new Error('No owner user found.');

    const categories = await Category.find({ owner: owner._id });
    const catMap = Object.fromEntries(categories.map(c => [c.name.toLowerCase().trim(), c._id]));

    // 1. Update all existing dishes with Noida price overrides + 20% OFF originalPrice
    const existingDishes = await Dish.find({ owner: owner._id });
    let updatedCount = 0;

    for (const dish of existingDishes) {
      const key = dish.name.toLowerCase().trim();
      const finalPrice = PRICE_OVERRIDES[key] !== undefined ? PRICE_OVERRIDES[key] : dish.price;
      const computedMrp = calcOriginalMrp(finalPrice);

      dish.price = finalPrice;
      // Preserve higher combo MRP if combo already has a larger originalPrice, otherwise set 20% OFF MRP
      dish.originalPrice = (dish.isCombo && dish.originalPrice > computedMrp) ? dish.originalPrice : computedMrp;
      await dish.save();
      updatedCount++;
    }

    // 2. Insert missing Noida menu items
    const existingNames = new Set(existingDishes.map(d => d.name.toLowerCase().trim()));
    let addedCount = 0;

    for (const item of MISSING_NOIDA_ITEMS) {
      const key = item.name.toLowerCase().trim();
      if (existingNames.has(key)) continue;

      const catId = catMap[item.category.toLowerCase().trim()];
      if (!catId) {
        console.warn(`Category not found for ${item.name}: ${item.category}`);
        continue;
      }

      await Dish.create({
        owner: owner._id,
        category: catId,
        name: item.name,
        price: item.price,
        originalPrice: calcOriginalMrp(item.price),
        isVeg: item.isVeg,
        description: item.description,
        isAvailable: true,
        image: item.image,
      });
      existingNames.add(key);
      addedCount++;
    }

    console.log(`Synced ${updatedCount} existing dishes and added ${addedCount} missing Noida menu items with 20% OFF pricing.`);
    process.exit(0);
  } catch (err) {
    console.error('Sync failed:', err);
    process.exit(1);
  }
};

syncMenu();
