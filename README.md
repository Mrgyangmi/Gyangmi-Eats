# Gyangmi Eats

Nepali food delivery website.

**Live site:** https://gyangmi-eats.onrender.com
(free hosting: the first visit after a quiet period can take about 50 seconds)

## Run it in GitHub Codespaces

1. Click the green **Code** button → **Codespaces** → **⋯** → **New with options**.
2. Fill in **DB_USER** and **DB_PASSWORD** (your TiDB Cloud username and password) and click **Create codespace**.
3. Wait for setup. The website starts by itself and opens in a new tab (port 3000).

If it does not open, run `npm start` in the terminal and open the **Ports** tab → port 3000.

## Run it on your own computer

1. Copy `.env.example` to `.env` and fill in your MySQL details.
2. `npm install`
3. `npm start` → open http://localhost:3000

## Where things live

- **Code** (pages, design): this GitHub repo. Pushing to `main` updates the live site automatically.
- **Menu and restaurant data**: the online TiDB Cloud database. Add menu items from the website's admin page, not from GitHub.

## Staff dashboard

Open `/dashboard` (for example https://gyangmi-eats.onrender.com/dashboard). It uses the same database as the website.

- **Owner** sees all restaurants, reports, profit & loss and settings. The user whose email is in `OWNER_EMAIL` becomes the owner on start-up.
- **Restaurant staff** see only their own restaurant. The owner creates their logins in Settings → Staff logins.
- New columns and the `DashboardDocs` table are added automatically when the server starts.

Environment variables (set them on Render):

- `STAFF_SECRET`: a long random text used to sign logins. Required in production.
- `OWNER_EMAIL`: the owner's login email (default `owner@gyangmieats.com`).
- `APP_TIMEZONE`: time zone for order times (default `Asia/Tokyo`).
