# Yong's Food Hub POS

Point-of-sale, order tracking and inventory for Yong's Food Hub. React front end, Node/Express API, and a database layer that runs on **SQLite locally** and **PostgreSQL in production**.

## Quick start

Requires Node.js 20 or newer.

```sh
npm install
npm run dev        # API on :3000, app on http://localhost:5173
```

On first launch the starter menu **and a sample inventory (54 ingredients, a recipe for every product)** are loaded automatically, and the sign-in page asks you to create the owner account (name + 4–8 digit PIN). The same starter menu can be loaded by hand with `npm run setup`.

## Running for real (one process)

```sh
npm run build      # builds the React app into dist/
npm start          # serves the API and the built app on http://localhost:3000
```

## Modules

| Module | Address | Who | Contains |
| --- | --- | --- | --- |
| **Point of Sale** | `/pos` | Cashiers and owners | Sell screen and the day's Orders (reprint receipt, void). Full-screen, no admin menus. |
| **Back Office** | `/admin` | Owners only | Reports, Orders, Menu, Inventory, Staff. |

Owners switch with **Open POS** (Back Office) and **Back Office** (POS). Cashiers only ever see the POS module.

## Workflow

| Step | Where | What happens |
| --- | --- | --- |
| 1. Sign in | Login | Pick your name, enter your PIN. Owners land on Reports, cashiers on Point of Sale. |
| 2. Take an order | Point of Sale | Tap items (milk tea size, iced coffee, value-meal sauce are handled), choose dine-in / takeout / delivery, add a table or customer name and per-item notes. |
| 3. Hold or pay | Point of Sale | **Hold** saves it as an open order to finish later. **Pay** takes cash / GCash / card / other, applies an optional discount and works out change. |
| 4. Stock + cost | automatic | Paying deducts ingredients by recipe, logs every movement, snapshots cost per item and warns about low stock. |
| 5. Receipt | automatic | An 80 mm thermal receipt with the logo header opens and **prints automatically after every sale** (turn this off with the checkbox in the receipt window). **Last receipt** on the POS and **Receipt** on the Orders page reprint any time. |
| 6. Void | Orders / POS | Needs a reason. A paid order is reversed and its ingredients go back into stock. |
| 7. Review | Reports | Net sales, profit, top sellers, payment mix, open orders and low-stock alerts. |

Owner-only pages: Reports, Menu (products, categories, recipes, cost), Inventory (restock, waste/adjust, history), Staff.

## Database

| Environment | How |
| --- | --- |
| Local / single shop | Nothing to do. SQLite file is created at `data/resto.db`. |
| Deployment | Set `DATABASE_URL=postgres://user:pass@host:5432/dbname`. Tables are created on first start. Set `PGSSL=true` if your host requires SSL. |

### Hosting on Render + Neon

1. Create a free PostgreSQL project on [Neon](https://neon.tech) (region: Singapore) and copy its connection string.
2. On [Render](https://render.com), choose **New > Blueprint**, pick this repository and branch; Render reads `render.yaml`.
3. Paste the Neon connection string into `DATABASE_URL` when asked, then deploy. Tables, the starter menu and sample inventory are created on first start.

Render's free plan sleeps after 15 minutes without traffic (the next visit takes about a minute to wake). Upgrade the service to a paid plan to keep it always on.

Money is stored as integer centavos. Timestamps are stored as local-time text so reports behave identically on both databases. Back up `data/resto.db` (SQLite) or use your host's Postgres backups.

### Environment variables

See [.env.example](.env.example). Highlights: `PORT`, `SAMPLE_DATA=false` (skip the sample inventory), `DATABASE_URL`, `TZ` (defaults to `Asia/Manila`), `TRUST_PROXY=true` behind a reverse proxy, `ALLOWED_ORIGINS` if the app is served from a different origin than the API.

## Receipt details

Edit [client/src/config.js](client/src/config.js) to set the address, contact number and footer message printed on receipts (empty fields are hidden). The logo comes from `client/public/logo.png`. For thermal printers, choose the 80 mm paper size and turn off browser headers/footers in the print dialog.

## Project layout

```text
client/            React app (Vite)
  src/pages/       Login, Pos, Orders, Dashboard, Menu, Inventory, Staff
  src/components/  PosShell (POS module), AdminLayout (Back Office module), Receipt, shared UI
server/            Express API
  db.js            Knex connection + schema (SQLite / PostgreSQL)
  auth.js          PIN login, sessions, roles
  routes/          orders, menu, ingredients
  reports.js       sales / profit reports
  seed.js          starter menu
```

## Security notes

PINs are scrypt-hashed, sessions live in the database and end immediately when an account is deactivated, repeated wrong PINs are throttled, cross-site writes are rejected, and cashiers are limited to the order endpoints on the server. It is built for a trusted shop network; put it behind HTTPS (and `TRUST_PROXY=true`) before exposing it to the internet.

## License

No license is currently included.
