// Loads Yong's Food Hub menu. Run once: npm run setup
// Prices below are in PESOS (converted to centavos when saved).
const db = require('./db');

if (db.prepare('SELECT COUNT(*) AS n FROM menu_items').get().n > 0) {
  console.log('Menu already exists. To reload it: stop the server, delete the "data" folder, run npm run setup.');
  process.exit(0);
}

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

db.transaction(() => {
  const cat = db.prepare('INSERT INTO categories (name, sort_order) VALUES (?, ?)');
  const item = db.prepare('INSERT INTO menu_items (category_id, name, price) VALUES (?, ?, ?)');
  MENU.forEach(([name, items], i) => {
    const id = cat.run(name, i + 1).lastInsertRowid;
    items.forEach(([n, pesos]) => item.run(id, n, pesos * 100));
  });
})();
console.log('Yong\'s Food Hub menu loaded:', db.prepare('SELECT COUNT(*) n FROM menu_items').get().n, 'items.');
