USE margie_crochets;

-- 1. Upgrade products table with rich storefront fields
ALTER TABLE products
  ADD COLUMN IF NOT EXISTS category VARCHAR(80) NOT NULL DEFAULT 'Beanies' AFTER name,
  ADD COLUMN IF NOT EXISTS badge VARCHAR(40) NULL AFTER image_url,
  ADD COLUMN IF NOT EXISTS description TEXT NULL AFTER badge,
  ADD COLUMN IF NOT EXISTS color_options TEXT NULL AFTER description,
  ADD COLUMN IF NOT EXISTS sort_order INT NOT NULL DEFAULT 0 AFTER color_options,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;

-- 2. Upgrade orders table for multi-item orders and full workflow statuses
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS order_code VARCHAR(24) NULL AFTER id,
  ADD COLUMN IF NOT EXISTS order_notes VARCHAR(500) NULL AFTER delivery_location,
  ADD COLUMN IF NOT EXISTS estimated_total DECIMAL(10,2) NULL AFTER order_notes,
  ADD COLUMN IF NOT EXISTS has_unpriced_items TINYINT(1) NOT NULL DEFAULT 0 AFTER estimated_total,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;

ALTER TABLE orders
  MODIFY status ENUM('pending', 'confirmed', 'making', 'completed', 'available', 'unavailable', 'cancelled') NOT NULL DEFAULT 'pending';

UPDATE orders SET status = 'confirmed' WHERE status = 'available';

ALTER TABLE orders
  MODIFY status ENUM('pending', 'confirmed', 'making', 'completed', 'unavailable', 'cancelled') NOT NULL DEFAULT 'pending';

UPDATE orders SET order_code = CONCAT('MC-', LPAD(id, 4, '0')) WHERE order_code IS NULL OR order_code = '';

-- Allow legacy single-product columns to be nullable for new multi-item orders
ALTER TABLE orders
  MODIFY product_id INT UNSIGNED NULL,
  MODIFY quantity INT NULL;

-- 3. Create order_items table
CREATE TABLE IF NOT EXISTS order_items (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id INT UNSIGNED NOT NULL,
  product_id INT UNSIGNED NULL,
  product_name VARCHAR(150) NOT NULL,
  unit_price DECIMAL(10,2) NULL,
  quantity INT NOT NULL,
  color VARCHAR(120) NULL,
  note VARCHAR(250) NULL,
  CONSTRAINT fk_order_items_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
  CONSTRAINT fk_order_items_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Backfill any legacy orders into order_items if not already present
INSERT INTO order_items (order_id, product_id, product_name, unit_price, quantity, color, note)
SELECT o.id, o.product_id, COALESCE(p.name, 'Crochet item'), p.price, COALESCE(o.quantity, 1), NULL, o.note
FROM orders o
LEFT JOIN products p ON p.id = o.product_id
LEFT JOIN order_items oi ON oi.order_id = o.id
WHERE oi.id IS NULL AND o.product_id IS NOT NULL;

-- 4. Store settings table
CREATE TABLE IF NOT EXISTS store_settings (
  setting_key VARCHAR(64) PRIMARY KEY,
  setting_value TEXT NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO store_settings (setting_key, setting_value) VALUES
  ('store_name', 'Margie Crochets'),
  ('tagline', 'Handmade with Love by Margie'),
  ('location', 'Malawi'),
  ('currency', 'MK'),
  ('announcement', 'Handmade to order in Malawi · Custom colours & sizes welcome · Pay via Airtel Money or TNM Mpamba'),
  ('whatsapp_number', '265888864266'),
  ('display_phone', '+265 88 886 4266'),
  ('airtel_number', '0888864266'),
  ('tnm_number', '0998364366');

-- 5. Fix existing product metadata and image paths to match storefront
UPDATE products SET name='Striped Star Beanie', category='Beanies', image_url='./images/IMG-20261216-WA0051.jpg', badge='Bestseller', description='Chunky black and cream striped crochet beanie finished with a bold grey star applique. Cozy, soft, and made to stand out.', color_options='["Black & Cream / Grey Star","Black & Pink / White Star","Custom Colours"]', sort_order=1 WHERE image_url LIKE '%WA0051%';
UPDATE products SET name='Striped Safety-Pin & Pearl Beanie', category='Beanies', image_url='./images/IMG-20261216-WA0052.jpg', badge='Trending', description='Edgy black and white striped beanie styled with decorative safety pins and delicate pearl accents for a playful streetwear look.', color_options='["Black & White","Black & Red","Custom Colours"]', sort_order=2 WHERE image_url LIKE '%WA0052%';
UPDATE products SET name='Safety-Pin Beanies', category='Beanies', image_url='./images/IMG-20261216-WA0053.jpg', badge='Popular', description='Solid-colour ribbed crochet beanies accented with crossed silver safety pins. Available in bold shades or custom colours.', color_options='["Emerald Green","Jet Black","Crimson Red","Custom Colour"]', sort_order=3 WHERE image_url LIKE '%WA0053%';
UPDATE products SET name='Brown & Cream Striped Beanie', category='Beanies', image_url='./images/IMG-20261216-WA0055.jpg', description='Warm earthy brown and cream striped beanie with a relaxed, breathable fit that pairs effortlessly with everyday outfits.', color_options='["Brown & Cream","Black & Cream","Custom Colours"]', sort_order=4 WHERE image_url LIKE '%WA0055%';
UPDATE products SET name='Cream Ruffle Cat-Ear Hat', category='Ruffle & Bucket Hats', image_url='./images/IMG-20261216-WA0056.jpg', badge='Bestseller', description='Soft cream cat-ear crochet hat finished with a full, wavy ruffle brim. Lightweight, photogenic, and handmade to order.', color_options='["Cream / Off-White","Blush Pink","Jet Black","Custom Colour"]', sort_order=5 WHERE image_url LIKE '%WA0056%';
UPDATE products SET name='Pink & Black Cat-Ear Beanie', category='Beanies', image_url='./images/IMG-20261216-WA0058.jpg', badge='Cute Pick', description='Cozy cuffed cat-ear beanie crocheted in soft pink and black stripes. Snug, stretchy, and cute for any day out.', color_options='["Pink & Black","White & Black","Custom Colours"]', sort_order=6 WHERE image_url LIKE '%WA0058%';
UPDATE products SET name='Purple & Black Cat-Ear Beanie', category='Beanies', image_url='./images/IMG-20261216-WA0059.jpg', description='Bold violet-purple and black striped cat-ear beanie with a folded brim for extra warmth and a neat silhouette.', color_options='["Purple & Black","Pink & Black","Custom Colours"]', sort_order=7 WHERE image_url LIKE '%WA0059%';
UPDATE products SET name='Pink & Black Ruffle Cat-Ear Hat', category='Ruffle & Bucket Hats', image_url='./images/IMG-20261216-WA0060.jpg', badge='Popular', description='Playful pink and black striped cat-ear hat topped off with a chunky pink ruffle edge. Easy to customize in your favourite shades.', color_options='["Pink & Black","Purple & Black","Red & Black","Custom Colours"]', sort_order=8 WHERE image_url LIKE '%WA0060%';
UPDATE products SET name='Red Granny-Stitch Bucket Hat', category='Ruffle & Bucket Hats', image_url='./images/IMG-20261217-WA0014.jpg', description='Breathable open-work granny-stitch bucket hat with a structured brim. Ideal for sunny days and bold statement outfits.', color_options='["Ruby Red","Cream","Olive Green","Custom Colour"]', sort_order=9 WHERE image_url LIKE '%WA0014%';
UPDATE products SET name='Pink Crochet Scrunchie Set', category='Bags & Accessories', image_url='./images/IMG-20261217-WA0015.jpg', badge='Gift Idea', description='Plush, ruffled handmade crochet scrunchies that are gentle on hair and double as a cute wrist accessory.', color_options='["Hot Pink","Baby Pink","Pink Two-Tone Set","Custom Colours"]', sort_order=10 WHERE image_url LIKE '%WA0015%';
UPDATE products SET name='Custom Crochet Mini Skirts', category='Skirts', image_url='./images/IMG-20261217-WA0016.jpg', badge='Made to Measure', description='Custom-fitted crochet skirts in ruffle, drawstring, slit, or fringe styles. Share your waist/hip measurement and colour choice when ordering.', color_options='["Olive & Black","Pink & White","White","Burgundy","Custom Colours"]', sort_order=11 WHERE image_url LIKE '%WA0016%';
UPDATE products SET name='Custom Ruffle Hat Styles', category='Ruffle & Bucket Hats', image_url='./images/IMG-20261217-WA0017.jpg', badge='Custom', description='Pick your favourite ruffle hat inspiration—cat-ear with bow, earth-tone ombre, sage green, or sandy brown—made fresh in your size.', color_options='["White w/ Pink Bow","Brown Ombre","Sage Green","Caramel Brown"]', sort_order=12 WHERE image_url LIKE '%WA0017%';
UPDATE products SET name='Custom Crochet Handbags', category='Bags & Accessories', image_url='./images/IMG-20261217-WA0020.jpg', badge='Custom', description='Statement crochet shoulder bags with ruffle straps, ribbon bows, or bold bow fronts. Tell us your preferred style and colour palette.', color_options='["White & Blue Ruffle","Pink & White Bow","Black & Hot Pink","Pink & Black Bow"]', sort_order=13 WHERE image_url LIKE '%WA0020%';
