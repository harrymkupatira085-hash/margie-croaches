# Margie Crochets — Full-Stack Storefront & Admin System

A full-stack handmade crochet shop built with **React + Vite** on the frontend and **PHP 8 + MySQL (XAMPP)** on the backend.

## Features
- **Customer Storefront (`/`):** Responsive boutique design, categories, search, sorting, quick-view colour/size selector, shopping bag (`localStorage`), **Track Order** lookup (`MC-xxxx`), Airtel Money & TNM Mpamba checkout with Google Maps delivery search, database-saved orders, and one-click WhatsApp confirmation receipts.
- **Admin Dashboard (`/#admin`):**
  - Secure login with first-time admin account setup built right into the page (automatically locks after the first admin is created)
  - Dashboard KPIs (pending orders, total orders, stock counts, estimated revenue)
  - **Orders manager:** filter/search orders, view all items/notes/payment/map links, update status (`pending` → `confirmed` → `making` → `completed` / `unavailable` / `cancelled`), message customers on WhatsApp with pre-filled status updates, and delete test/cancelled orders
  - **Products manager:** add/edit/delete products, set prices in `MK` (or leave blank for *Ask for price*), toggle In Stock / Sold Out, and **upload real product photos** (JPG/PNG/WebP up to 5 MB)
  - **Store settings:** edit store name, tagline, banner text, WhatsApp number, display phone, Airtel Money number, TNM Mpamba number, and change admin password

## 1. Set up XAMPP & MySQL
1. Open **XAMPP Control Panel** and start **Apache** and **MySQL**.
2. Open `http://localhost/phpmyadmin`.
   - **Fresh database:** import [`database.sql`](database.sql).
   - **Upgrading your existing `margie_crochets` database:** run [`migrate_full_stack.sql`](migrate_full_stack.sql) once.
3. Build the frontend and copy both `api/` and `frontend/dist/` into `C:\xampp\htdocs\margie-crochets\`:
   ```powershell
   cd frontend
   npm install
   npm run build
   ```
   Copy:
   - `frontend\dist\*` → `C:\xampp\htdocs\margie-crochets\`
   - `api\*` → `C:\xampp\htdocs\margie-crochets\api\`

## 2. Open the site
- **Storefront (XAMPP):** `http://localhost/margie-crochets/`
- **Admin Dashboard (XAMPP):** `http://localhost/margie-crochets/#admin`
- **Dev mode (optional):**
  ```powershell
  cd frontend
  npm run dev
  ```
  Vite proxies `/api` directly to `http://127.0.0.1/margie-crochets/api` (no CORS or cookie issues).

## 3. First-time Admin setup
Open `#admin`. If no admin account exists yet in MySQL, you'll see the **Create Your Admin Account** form right on the page. After creating the first admin, the setup form locks automatically and only the login screen is shown.

## 4. Database settings
Defaults match XAMPP: host `127.0.0.1`, database `margie_crochets`, user `root`, empty password. Override with Apache environment variables `MARGIE_DB_HOST`, `MARGIE_DB_NAME`, `MARGIE_DB_USER`, or `MARGIE_DB_PASS`.

## Security notes
- Prepared statements everywhere (PDO).
- Passwords hashed with `password_hash(..., PASSWORD_DEFAULT)`.
- Sessions use `HttpOnly` + `SameSite=Lax` cookies with `session_regenerate_id(true)`.
- Uploaded images validate actual MIME type (`finfo`), enforce a 5 MB limit, use random filenames, and disable script execution via [`api/uploads/.htaccess`](api/uploads/.htaccess).
