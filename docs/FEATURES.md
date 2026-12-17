# Yong's Food Hub POS: Feature Inventory

Prepared from a review of the source code on branch `react-business-redesign` (not yet committed), 27 November 2026.
"Complete" means there is a working screen for it and the server enforces it. Items marked **Needs confirmation** could not be confirmed from the code alone.

## Who uses the system

There are two kinds of user account:

| Role | What they can do |
|---|---|
| **Owner** | Everything: selling, orders, reports, menu, inventory, staff. |
| **Cashier** | Point of Sale only: take orders, take payment, print and reprint receipts, view and void the day's orders. The server blocks cashiers from everything else, even if they type a back-office address. |

There is **no kitchen role** and no kitchen screen.

The system is split into two areas:

- **Point of Sale**: a full-screen selling screen with a Sell tab and an Orders tab.
- **Back Office**: owners only, with Reports, Orders, Menu, Inventory and Staff.

Owners can switch between the two with one button.

---

## 1. Ordering & Checkout

| Feature | What it does for you | Status | Who |
|---|---|---|---|
| Menu screen | Shows every active menu item as a tap-to-add tile, grouped into category tabs, with a search box. | Complete | Owner, Cashier |
| Drink filters | For Refreshments, narrows tiles by Milk Tea / Iced Coffee / Ice Blended, and by 16 oz / 22 oz for milk tea. | Complete | Owner, Cashier |
| Value-meal sauce choice | Lets the cashier pick Sweet Chili, Gravy, BBQ or Buffalo; the sauce is written on the order line as a note. | Complete | Owner, Cashier |
| Stock shown on each item | Each tile shows how many servings are left (for example "28 in stock", "10 left", "Out of stock"), based on the recipe and ingredient stock. Selling is still allowed at zero. | Complete | Owner, Cashier |
| Order type and table | Marks each order as Dine-in, Takeout or Delivery, with an optional table number or customer name. | Complete | Owner, Cashier |
| Change quantities | + / − buttons on each order line; going below 1 removes the line. | Complete | Owner, Cashier |
| Notes per item | Free-text note per line (for example "no ice"). | Complete | Owner, Cashier |
| Hold an order | Saves an unpaid order so the cashier can start another one. Held orders appear as "Open orders" buttons at the top of the selling screen. | Complete | Owner, Cashier |
| Resume a held order | Tap an open order to bring it back, add or change items, then pay. | Complete | Owner, Cashier |
| Take payment: cash | Enter the cash received (or tap Exact / ₱500 / ₱1000); the system shows the change and refuses to accept less than the total. | Complete | Owner, Cashier |
| Take payment: GCash, Card, Other | Records which method the customer used. It does **not** connect to GCash, a bank or a card terminal; the payment itself happens outside the system. | Complete (recording only) | Owner, Cashier |
| Discount | Lets the cashier enter a peso amount off the order; it cannot exceed the subtotal. | Complete | Owner, Cashier |
| Void an order | Cancels an order with a written reason. If it was already paid, the ingredients go back into stock and it drops out of sales totals. | Complete | Owner, Cashier |
| Protection against double payment | The same order cannot be paid twice, even from two devices at once. | Complete | Owner, Cashier |
| Kitchen progress ("Preparing" / "Served") | The server can store these statuses, but **there is no button or screen** to set or see them. | Stub / unfinished | — |
| Change order type or table after holding | Not possible once an order is held; it has to be voided and re-entered. | Not available | — |

## 2. Orders

| Feature | What it does for you | Status | Who |
|---|---|---|---|
| Orders list | Shows all orders for a chosen date, filtered by All / Open / Paid / Void, with time, type, item count, payment method, total and status. | Complete | Owner, Cashier |
| Paid total | Shows the total of paid orders for the date and filter chosen. | Complete | Owner, Cashier |
| Reprint any receipt | Opens and reprints the receipt of any past order. Voided orders reprint with a "VOID" banner. | Complete | Owner, Cashier |
| Void from the list | Same as voiding from the selling screen. | Complete | Owner, Cashier |
| Page-by-page browsing | 10 / 25 / 50 / 100 rows per page. Up to 500 orders per day are loaded. | Complete | Owner, Cashier |

## 3. Printing

| Printout | When it prints | Status | Who |
|---|---|---|---|
| Customer receipt (80 mm thermal format) | Automatically after every payment (can be switched off per device), via **Last receipt** on the selling screen, or via **Receipt** on the Orders page. Printing goes through the device's normal print dialog. | Complete | Owner, Cashier |
| Kitchen ticket / order slip | Does not exist. | Not available | — |
| Bill before payment | Does not exist. | Not available | — |
| Printed reports | Not supported. Printing any screen other than a receipt produces a **blank page**. | Not available | — |

The exact wording on printouts is listed further below.

## 4. Inventory

| Feature | What it does for you | Status | Who |
|---|---|---|---|
| Ingredient list | Every ingredient with an OK / Low / Out status, amount on hand, reorder level and cost per unit; searchable and paged. | Complete | Owner |
| Add ingredient | Name, unit (g, ml, pc…), opening stock, reorder level and cost per unit. | Complete | Owner |
| Edit ingredient | Change name, unit, reorder level and cost. Stock can only be changed through restock or adjust, so every change is recorded. | Complete | Owner |
| Restock | Adds stock, optionally with a new purchase cost and a note. | Complete | Owner |
| Waste / count correction | Records spoilage (always reduces stock) or a correction (+ or −), with a reason. | Complete | Owner |
| Stock history | Shows the last 100 movements for an ingredient: sales, restocks, waste, corrections and voided sales. | Complete | Owner |
| Automatic deduction | Paying for an order deducts each ingredient by its recipe. Voiding a paid order puts the ingredients back. | Complete | Automatic |
| Low-stock warnings | Shown after a sale that leaves an ingredient at or below its reorder level, on the Inventory page and on Reports. | Complete | Owner, Cashier (after-sale warning) |
| Remove / deactivate an ingredient | The server supports it, but **there is no button** for it. | Partially working | — |
| Sample inventory | 54 example ingredients with made-up stock levels and costs, and a recipe for every menu item, are loaded automatically on a new installation. **These are examples, not the restaurant's real figures.** | Needs confirmation | — |

## 5. Menu & Recipes

| Feature | What it does for you | Status | Who |
|---|---|---|---|
| Product list | All products with category, servings in stock, price, cost per serving and profit per serving; search, category filter, show archived items, paged. | Complete | Owner |
| Add / edit product | Name, category and selling price. | Complete | Owner |
| Recipe per product | Lists the ingredients and amounts used for one serving; this drives stock deduction and cost. | Complete | Owner |
| Manual cost override | Lets the owner type a cost per serving instead of using the recipe cost. | Complete | Owner |
| Archive / restore product | Hides a product from the selling screen without losing past sales. | Complete | Owner |
| Price history protection | Each order keeps the name and price it was sold at, so changing a price later does not change past sales or receipts. | Complete | Automatic |
| Add category | Creates a new menu category. | Complete | Owner |
| Rename, reorder or delete categories | No screen for this. | Not available | — |
| Starter menu | 59 Yong's Food Hub items in 7 categories with prices, loaded on first start. | Complete (prices need confirmation) | — |

## 6. Reports

| Feature | What it does for you | Status | Who |
|---|---|---|---|
| Summary figures | Net sales (after discounts), estimated net profit, raw material cost, number of paid orders and average order value. | Complete | Owner |
| Choose the period | Day, Week (7 days), Month or Year, ending on any chosen date. | Complete | Owner |
| Sales / profit chart | Bar chart per hour, day or month, switchable between sales and profit. | Complete | Owner |
| Top sellers | Best-selling items by quantity for the period. | Complete | Owner |
| Payment methods | Split of cash, GCash, card and other, by amount and number of orders. | Complete | Owner |
| Needs attention | Open (unpaid) orders, orders voided on the chosen date, and ingredients that are running low. | Complete | Owner |
| Auto-refresh | Report figures update every 30 seconds while the page is open. | Complete | Owner |
| Missing-cost warning | Warns when some sold items have no cost, so profit is incomplete. | Complete | Owner |
| Export to Excel / PDF, or print | Not available. | Not available | — |

"Profit" means selling price minus raw-material cost only. It does **not** subtract rent, salaries, utilities, tax or other expenses.

## 7. Users, Sign-in & Permissions

| Feature | What it does for you | Status | Who |
|---|---|---|---|
| First-time owner setup | On a brand-new installation, the first person to open the site creates the owner account. | Complete | First user |
| Sign in with name and PIN | Pick your name from the list and enter a 4–8 digit PIN. PINs are stored scrambled, never as plain numbers. | Complete | All |
| Two roles | Owner and Cashier, as described above. | Complete | — |
| Add staff | Create cashier or owner accounts. | Complete | Owner |
| Reset a staff PIN | Set a new PIN for any staff member. | Complete | Owner |
| Deactivate / reactivate staff | Blocks sign-in immediately, including on devices already signed in. The last active owner cannot be deactivated. | Complete | Owner |
| Change own PIN | Any user can change their own PIN. | Complete | Owner, Cashier |
| Wrong-PIN lockout | After 5 wrong PINs, that name is locked for 1 minute on that device or network. | Complete | Automatic |
| Automatic sign-out | Sessions end after 12 hours. | Complete | Automatic |
| Rename or delete staff | Not available. | Not available | — |
| Record of who did what | The receipt and order record show **who took the payment**. The system does not record who voided an order, who changed a price or who adjusted stock. | Partially working | — |

## 8. Settings

| Feature | What it does for you | Status | Who |
|---|---|---|---|
| Auto-print on/off | Checkbox in the receipt window; remembered per device. | Complete | Owner, Cashier |
| Business details on receipts | Name, tagline, address, contact number and thank-you message. These are changed **by the developers in a settings file**, not from a screen. Address and contact are currently blank. | Partially working | Developers |
| Tax / VAT, service charge, Senior Citizen / PWD settings | Not available. | Not available | — |

## 9. Data & Backups

| Feature | What it does for you | Status | Who |
|---|---|---|---|
| Data storage | All data is kept in a database: PostgreSQL when hosted online, or a single file on one computer when run locally. | Complete | — |
| History kept | Archived products, voided orders and stock movements are kept, not deleted. | Complete | — |
| Built-in backup, export or restore | Not available inside the system. Backups depend entirely on the hosting provider's database backup settings. | Not available | — |
| Current hosting | A copy was deployed on 29 Oct 2026 to Railway (cloud hosting) at `https://yongs-pos-production.up.railway.app`, under the developers' Railway account. Whether it is still running, who pays for it and whether backups are on: **Needs confirmation**. | Needs confirmation | — |

---

## Known limitations

- **Not BIR-accredited.** The system does not produce BIR-compliant invoices: no TIN, no VAT breakdown, no permit or serial numbers, no accredited sequence, no Z-reading or X-reading.
- **No VAT, service charge or Senior Citizen / PWD discount handling.** Discounts are a plain peso amount, with no ID number recorded and no VAT exemption computed.
- **No payment integration.** GCash, card and other payments are only recorded; money is not processed by the system.
- **One payment per order.** No split bills, no part-cash part-GCash payments, no tips.
- **No partial refunds.** An order can only be voided as a whole.
- **No kitchen tickets or kitchen display**, and the "Preparing / Served" status has no screen.
- **No table map or table management.** The table is just a text field.
- **Only receipts can be printed**; printing reports or other screens gives a blank page. No Excel or PDF export.
- **No direct printer control.** It prints through the browser's print dialog, does not open a cash drawer, and paper size and margins depend on the printer settings.
- **Single branch / single business.** There is no multi-branch support.
- **Needs a connection.** The hosted version needs internet on every device and there is no offline mode. The local version works only on the computer it runs on (or the same local network if set up for that).
- **No customer records, loyalty or delivery-platform integration** (for example Grab or Foodpanda).
- **Limited audit trail.** It does not record who voided, edited or adjusted.
- **Categories can only be added.** Ingredients cannot be removed from the screen.
- **No built-in backup or export.**
- **Sample data.** Example inventory and recipes load automatically and must be replaced with real figures before go-live.
- **Fixed to Philippine time.** All times are in Philippine time (Asia/Manila), even if viewed from abroad.
- **Lockout can be abused.** Anyone who can reach the sign-in page can temporarily lock a user out by entering wrong PINs. The list of staff names is visible on the sign-in page without logging in.

## Technical requirements

| Item | Requirement |
|---|---|
| Devices | Any computer, tablet or phone with a modern web browser. The screens are designed for laptop or tablet size; phones work but are cramped. |
| Browser | Current Google Chrome, Microsoft Edge, Mozilla Firefox or Safari. Older browsers: **Needs confirmation** (not tested). |
| Operating system | Any (Windows, macOS, Android, iPadOS…), since it runs in the browser. |
| Receipt printer | Any printer the device can print to. For receipts, an 80 mm thermal printer installed on the device. Set paper to 80 mm and turn off the browser's headers/footers in the print dialog. |
| Internet | Required on every device for the hosted (online) version. |
| Hosting (online) | A server running Node.js 20 or newer plus a PostgreSQL database. Currently set up on Railway (cloud), which charges monthly by usage. |
| Hosting (local alternative) | One computer running Node.js 20 or newer; data stored in a single file on that computer. |
| Accounts | One owner account is created on first use; staff accounts are added by the owner. |

## Everything the system prints

There is **only one printout**: the customer receipt. It is 80 mm wide, and every line reads exactly as follows (things in *italics* are filled in per order):

```
[Yong's Food Hub logo, printed in black and white]
YONG'S FOOD HUB
One bite. One sip. One vibe.
[address — currently blank, not printed]
[contact number — currently blank, not printed]
--------------------------------
VOID                      (only on a voided order)
SALES RECEIPT
Order #                  *00012*
Date      *Nov 27, 2026, 3:15 PM*
Type             *Dine-in · T3*
Cashier                   *Ana*
--------------------------------
*2* × *Hotsilog*         *₱140.00*
   @ *₱70.00*            (when quantity is more than 1)
   *Sauce: Gravy*        (item note, if any)
--------------------------------
Subtotal                *₱140.00*
Discount                *-₱10.00*   (only if a discount was given)
TOTAL                   *₱130.00*
--------------------------------
Paid by                    *Cash*
Cash received           *₱200.00*   (cash only)
Change                   *₱70.00*   (cash only)
--------------------------------
Thank you! Please come again.
This serves as your sales receipt.
```

> ⚠️ **FLAG: the printout uses the word "receipt".** The title is **"SALES RECEIPT"** and the last line says **"This serves as your sales receipt."** No printout says "Official Receipt" or "Invoice".
> Because the system is **not BIR-accredited**, this wording can make a customer (or an examiner) think it is a valid receipt. Before go-live, we recommend changing the title to something like **"ORDER SLIP"** or **"ACKNOWLEDGMENT"**, removing "This serves as your sales receipt", and adding a line such as **"THIS IS NOT AN OFFICIAL RECEIPT / INVOICE"**. Confirm the exact required wording with the client's accountant or BIR office. [REVIEW]
