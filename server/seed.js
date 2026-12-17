// Yong's Food Hub starter menu. Runs automatically on first start when the menu is empty,
// or manually with: npm run setup
// Prices below are in PESOS (converted to centavos when saved).
const db = require('./db');

const flavors = (list, make, price) => list.map((f) => [make(f), price]);
const teas = ['Classic', 'Wintermelon', 'Okinawa', 'Brown Sugar', 'Dark Chocolate', 'Caramel', 'Matcha', 'Cookies & Cream'];

const MENU = [
  ['Baon Saver', [
    ['SM1 - 1pc Chicken', 60], ['SM2 - 2pcs Chicken Lumpia', 60],
    ['SM3 - 3pcs Siomai', 60], ['SM4 - 1pc Lumpia + 1pc Siomai', 60]]],
  ['Silog Meals', [
    ['Hotsilog', 70], ['Longsilog', 70], ['Chiksilog', 75], ['Cornsilog', 80]]],
  ['Value Meals', [
    ['VM1 - 2pcs Chicken', 80], ['VM2 - 1pc Chicken + 2pcs Lumpia', 80],
    ['VM3 - 1pc Pork Chop', 90], ['VM4 - 5pcs Siomai', 80]]],
  ['Shawarma & Pizza', [
    ['Shawarma Wrap - Pork (B1T1)', 130], ['Shawarma Wrap - Chicken (B1T1)', 130], ['Shawarma Wrap - Beef (B1T1)', 160],
    ['Shawarma Rice - Pork (B1T1)', 150], ['Shawarma Rice - Chicken (B1T1)', 150], ['Shawarma Rice - Beef (B1T1)', 180],
    ['Pizza Hawaiian - Medium', 199], ['Pizza Hawaiian - Large', 250],
    ['Pizza Ham & Cheese - Medium', 199], ['Pizza Ham & Cheese - Large', 250]]],
  ['Fries', flavors(['Cheese', 'Sour Cream & Onion', 'BBQ', 'Chili BBQ', 'Truffle', 'White Cheddar', 'Sweet Corn'], (f) => `Fries - ${f}`, 35)],
  ['Refreshments', [
    ...flavors(teas, (f) => `${f} Milk Tea 16oz`, 49),
    ...flavors(teas, (f) => `${f} Milk Tea 22oz`, 59),
    ...flavors(['Americano', 'Long Black', 'Coffee Latte', 'Spanish Latte'], (f) => `Iced ${f}`, 49),
    ...flavors(['Vanilla Latte', 'Caramel Latte', 'Mocha Latte', 'Hazelnut Latte'], (f) => `Iced ${f}`, 59),
    ['Biscoff Ice Blended', 95], ['Strawberry Ice Blended', 80], ['Oreo Ice Blended', 80], ['Matcha Ice Blended', 100]]],
  ['Add-ons', [['Takeout box', 10], ['Extra Rice', 20]]],
];

// Returns the number of items loaded, or 0 if a menu already exists.
async function seedMenu() {
  const { n } = await db('menu_items').count({ n: '*' }).first();
  if (Number(n) > 0) return 0;
  let count = 0;
  await db.transaction(async (trx) => {
    for (const [i, [name, items]] of MENU.entries()) {
      const [cat] = await trx('categories').insert({ name, sort_order: i + 1 }).returning('id');
      for (const [itemName, pesos] of items) {
        await trx('menu_items').insert({ category_id: cat.id, name: itemName, price: pesos * 100 });
        count += 1;
      }
    }
  });
  return count;
}


// ---------- Sample inventory + recipes (so stock tracking works out of the box) ----------
// [name, unit, opening stock, reorder level, cost per unit in centavos]
const FLAVOR_POWDERS = ['Cheese', 'Sour Cream & Onion', 'BBQ', 'Chili BBQ', 'Truffle', 'White Cheddar', 'Sweet Corn'];
const TEA_FLAVORS = ['Wintermelon', 'Okinawa', 'Brown Sugar', 'Dark Chocolate', 'Caramel', 'Cookies & Cream'];
const INGREDIENTS = [
  ['Fried Chicken Piece', 'pc', 150, 30, 2200], ['Chicken Lumpia', 'pc', 300, 60, 400], ['Siomai', 'pc', 400, 80, 350],
  ['Hotdog', 'pc', 120, 24, 800], ['Longganisa', 'pc', 100, 20, 1000], ['Corned Beef', 'g', 4000, 800, 30],
  ['Pork Chop', 'pc', 10, 12, 3000], ['Egg', 'pc', 28, 30, 900], ['Cooked Rice', 'g', 30000, 6000, 3],
  ['Sauce Cup', 'pc', 300, 60, 100],
  ['Shawarma Pork', 'g', 4000, 800, 35], ['Shawarma Chicken', 'g', 4000, 800, 30], ['Shawarma Beef', 'g', 3000, 600, 50],
  ['Pita Wrap', 'pc', 200, 40, 300], ['Shawarma Sauce', 'ml', 3000, 600, 20], ['Shawarma Veggies', 'g', 3000, 600, 8],
  ['Pizza Dough Medium', 'pc', 60, 12, 4500], ['Pizza Dough Large', 'pc', 40, 10, 6000], ['Pizza Sauce', 'ml', 4000, 800, 10],
  ['Mozzarella Cheese', 'g', 5000, 1000, 50], ['Ham', 'g', 3000, 600, 40], ['Pineapple Tidbits', 'g', 3000, 600, 10],
  ['Frozen Fries', 'g', 20000, 4000, 10], ['Fries Cup', 'pc', 300, 60, 200],
  ...FLAVOR_POWDERS.map((f) => [`${f} Fries Powder`, 'g', 800, 160, 20]),
  ['Milk Tea Base', 'g', 8000, 1500, 40],
  ...TEA_FLAVORS.map((f) => [`${f} Flavor Powder`, 'g', 1500, 300, 50]),
  ['Matcha Powder', 'g', 260, 200, 100],
  ['Cup 16oz', 'pc', 500, 100, 300], ['Cup 22oz', 'pc', 500, 100, 400], ['Straw', 'pc', 1000, 200, 50],
  ['Espresso Beans', 'g', 2500, 500, 90], ['Fresh Milk', 'ml', 20000, 4000, 9], ['Condensed Milk', 'ml', 5000, 1000, 15],
  ['Vanilla Syrup', 'ml', 1500, 300, 25], ['Caramel Syrup', 'ml', 1500, 300, 25],
  ['Mocha Sauce', 'ml', 1500, 300, 25], ['Hazelnut Syrup', 'ml', 1500, 300, 25],
  ['Blended Base Powder', 'g', 5000, 1000, 30], ['Biscoff Spread', 'g', 1500, 300, 80],
  ['Strawberry Puree', 'g', 2000, 400, 40], ['Oreo Crumbs', 'g', 2000, 400, 40],
  ['Takeout Box', 'pc', 400, 80, 400],
];

// menu item name -> [[ingredient, qty per serving], ...]
function sampleRecipes() {
  const R = {};
  const rice = ['Cooked Rice', 150];
  Object.assign(R, {
    'SM1 - 1pc Chicken': [['Fried Chicken Piece', 1], rice],
    'SM2 - 2pcs Chicken Lumpia': [['Chicken Lumpia', 2], rice],
    'SM3 - 3pcs Siomai': [['Siomai', 3], rice],
    'SM4 - 1pc Lumpia + 1pc Siomai': [['Chicken Lumpia', 1], ['Siomai', 1], rice],
    Hotsilog: [['Hotdog', 1], ['Egg', 1], rice],
    Longsilog: [['Longganisa', 1], ['Egg', 1], rice],
    Chiksilog: [['Fried Chicken Piece', 1], ['Egg', 1], rice],
    Cornsilog: [['Corned Beef', 50], ['Egg', 1], rice],
    'VM1 - 2pcs Chicken': [['Fried Chicken Piece', 2], rice, ['Sauce Cup', 1]],
    'VM2 - 1pc Chicken + 2pcs Lumpia': [['Fried Chicken Piece', 1], ['Chicken Lumpia', 2], rice, ['Sauce Cup', 1]],
    'VM3 - 1pc Pork Chop': [['Pork Chop', 1], rice, ['Sauce Cup', 1]],
    'VM4 - 5pcs Siomai': [['Siomai', 5], rice, ['Sauce Cup', 1]],
    'Extra Rice': [rice],
    'Takeout box': [['Takeout Box', 1]],
    'Biscoff Ice Blended': [['Blended Base Powder', 40], ['Biscoff Spread', 30], ['Fresh Milk', 100], ['Cup 22oz', 1], ['Straw', 1]],
    'Strawberry Ice Blended': [['Blended Base Powder', 40], ['Strawberry Puree', 60], ['Fresh Milk', 100], ['Cup 22oz', 1], ['Straw', 1]],
    'Oreo Ice Blended': [['Blended Base Powder', 40], ['Oreo Crumbs', 30], ['Fresh Milk', 100], ['Cup 22oz', 1], ['Straw', 1]],
    'Matcha Ice Blended': [['Blended Base Powder', 40], ['Matcha Powder', 15], ['Fresh Milk', 100], ['Cup 22oz', 1], ['Straw', 1]],
    'Iced Americano': [['Espresso Beans', 18], ['Cup 16oz', 1], ['Straw', 1]],
    'Iced Long Black': [['Espresso Beans', 20], ['Cup 16oz', 1], ['Straw', 1]],
    'Iced Coffee Latte': [['Espresso Beans', 18], ['Fresh Milk', 150], ['Cup 16oz', 1], ['Straw', 1]],
    'Iced Spanish Latte': [['Espresso Beans', 18], ['Fresh Milk', 150], ['Condensed Milk', 30], ['Cup 16oz', 1], ['Straw', 1]],
  });
  for (const [flavor, syrup] of [['Vanilla', 'Vanilla Syrup'], ['Caramel', 'Caramel Syrup'], ['Mocha', 'Mocha Sauce'], ['Hazelnut', 'Hazelnut Syrup']]) {
    R[`Iced ${flavor} Latte`] = [['Espresso Beans', 18], ['Fresh Milk', 150], [syrup, 20], ['Cup 16oz', 1], ['Straw', 1]];
  }
  for (const meat of ['Pork', 'Chicken', 'Beef']) {
    R[`Shawarma Wrap - ${meat} (B1T1)`] = [[`Shawarma ${meat}`, 100], ['Pita Wrap', 2], ['Shawarma Sauce', 40], ['Shawarma Veggies', 60]];
    R[`Shawarma Rice - ${meat} (B1T1)`] = [[`Shawarma ${meat}`, 100], rice, ['Shawarma Sauce', 40], ['Shawarma Veggies', 60]];
  }
  const size = {
    Medium: { dough: 'Pizza Dough Medium', sauce: 50, cheese: 80, ham: 40, pine: 40, hc: 70 },
    Large: { dough: 'Pizza Dough Large', sauce: 80, cheese: 120, ham: 60, pine: 60, hc: 100 },
  };
  for (const [label, z] of Object.entries(size)) {
    R[`Pizza Hawaiian - ${label}`] = [[z.dough, 1], ['Pizza Sauce', z.sauce], ['Mozzarella Cheese', z.cheese], ['Ham', z.ham], ['Pineapple Tidbits', z.pine]];
    R[`Pizza Ham & Cheese - ${label}`] = [[z.dough, 1], ['Pizza Sauce', z.sauce], ['Mozzarella Cheese', z.cheese], ['Ham', z.hc]];
  }
  for (const f of FLAVOR_POWDERS) R[`Fries - ${f}`] = [['Frozen Fries', 100], ['Fries Cup', 1], [`${f} Fries Powder`, 8]];
  for (const t of teas) {
    const powder = t === 'Classic' ? null : t === 'Matcha' ? 'Matcha Powder' : `${t} Flavor Powder`;
    R[`${t} Milk Tea 16oz`] = [['Milk Tea Base', 25], ...(powder ? [[powder, 15]] : []), ['Cup 16oz', 1], ['Straw', 1]];
    R[`${t} Milk Tea 22oz`] = [['Milk Tea Base', 35], ...(powder ? [[powder, 20]] : []), ['Cup 22oz', 1], ['Straw', 1]];
  }
  return R;
}

// Loads ingredients + recipes once, only when the shop has neither yet.
// Returns { ingredients, recipes } counts (0/0 if skipped).
async function seedSampleInventory() {
  const [{ n: ing }, { n: rec }] = await Promise.all([
    db('ingredients').count({ n: '*' }).first(), db('recipe_items').count({ n: '*' }).first(),
  ]);
  if (Number(ing) > 0 || Number(rec) > 0) return { ingredients: 0, recipes: 0 };
  const menu = new Map((await db('menu_items').select('id', 'name')).map((m) => [m.name, m.id]));
  if (menu.size === 0) return { ingredients: 0, recipes: 0 };

  const now = db.now();
  const ids = new Map();
  let recipes = 0;
  await db.transaction(async (trx) => {
    for (const [name, unit, stock, reorder, cost] of INGREDIENTS) {
      const [row] = await trx('ingredients').insert({ name, unit, stock, reorder_level: reorder, cost_per_unit: cost }).returning('id');
      ids.set(name, row.id);
      await trx('stock_movements').insert({
        ingredient_id: row.id, change_qty: stock, reason: 'restock', note: 'Opening stock (sample data)', created_at: now,
      });
    }
    for (const [itemName, lines] of Object.entries(sampleRecipes())) {
      const menuId = menu.get(itemName);
      if (!menuId) continue;
      for (const [ingName, qty] of lines) {
        if (!ids.has(ingName)) throw new Error(`Sample recipe for "${itemName}" uses unknown ingredient "${ingName}"`);
        await trx('recipe_items').insert({ menu_item_id: menuId, ingredient_id: ids.get(ingName), qty });
      }
      recipes += 1;
    }
  });
  return { ingredients: ids.size, recipes };
}

module.exports = { seedMenu, seedSampleInventory };

if (require.main === module) {
  (async () => {
    await db.ensureSchema();
    const n = await seedMenu();
    console.log(n
      ? `Yong's Food Hub menu loaded: ${n} items.`
      : 'Menu already exists. To reload it: stop the server, delete the "data" folder, run npm run setup.');
    const inv = await seedSampleInventory();
    if (inv.ingredients) console.log(`Sample inventory loaded: ${inv.ingredients} ingredients, ${inv.recipes} recipes.`);
    await db.destroy();
  })().catch((err) => { console.error(err); process.exit(1); });
}
