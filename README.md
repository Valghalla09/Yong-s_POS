# Resto POS

A browser-based point-of-sale app for Yong's Food Hub. It includes order taking, menu and staff management, ingredient inventory, and sales reporting. The app runs on Node.js and stores its data in a local SQLite database.

## Requirements

- Node.js 22.13 or newer
- npm

The app uses Node.js's built-in `node:sqlite` module; no separate database server is needed.

## Getting started

From the project directory, install dependencies and initialize the starter menu:

```sh
npm ci
npm run setup
npm start
```

Open [http://localhost:3000](http://localhost:3000). On the first visit, create the owner account and choose a PIN of 4 to 8 digits. The starter menu is loaded by `npm run setup`; it does not overwrite an existing menu.

To use a different port:

```powershell
$env:PORT = "3001"
npm start
```

On macOS or Linux, use `PORT=3001 npm start`.

## Features

- Point-of-sale ordering for dine-in, takeout, and delivery
- Menu categories, items, and recipe management
- Ingredient stock, restocking, adjustments, and movement history
- Owner and cashier accounts with PIN-based sign-in
- Sales summaries and trends

## Project layout

```text
public/          Browser UI
src/             Express server, database setup, and API routes
  schema.sql     SQLite schema
data/            Local SQLite database created automatically (not tracked by Git)
```

## Data and operation

The database is created in `data/resto.db` the first time the app starts. Orders, menu changes, staff accounts, and inventory are stored locally in that database. Back it up separately; it is intentionally excluded from Git and is not included when cloning the repository.

This project is intended to run on a local machine or trusted network. Do not expose it directly to the public internet without first reviewing and hardening its deployment and security.

## License

No license is currently included. Add a license if you intend to grant others permission to use, modify, or distribute this project.
