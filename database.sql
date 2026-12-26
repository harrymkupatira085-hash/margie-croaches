CREATE DATABASE IF NOT EXISTS margie_crochets
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE margie_crochets;

CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(100) NOT NULL,
  phone VARCHAR(30) NOT NULL DEFAULT '',
  email VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('customer', 'admin') NOT NULL DEFAULT 'customer',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS products (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  category VARCHAR(80) NOT NULL DEFAULT 'Beanies',
  price DECIMAL(10,2) NULL,
  available TINYINT(1) NOT NULL DEFAULT 1,
  image_url TEXT NULL,
  badge VARCHAR(40) NULL,
  description TEXT NULL,
  color_options TEXT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS orders (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_code VARCHAR(24) NOT NULL UNIQUE,
  user_id INT UNSIGNED NULL,
  customer_name VARCHAR(100) NOT NULL,
  contact VARCHAR(190) NOT NULL,
  payment_method ENUM('airtel', 'tnm') NOT NULL,
  delivery_location VARCHAR(500) NOT NULL,
  order_notes VARCHAR(500) NULL,
  estimated_total DECIMAL(10,2) NULL,
  has_unpriced_items TINYINT(1) NOT NULL DEFAULT 0,
  status ENUM('pending', 'confirmed', 'making', 'completed', 'unavailable', 'cancelled') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_orders_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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
  CONSTRAINT fk_order_items_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL,
  CONSTRAINT chk_order_item_qty CHECK (quantity BETWEEN 1 AND 50)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS store_settings (
  setting_key VARCHAR(64) PRIMARY KEY,
  setting_value TEXT NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO store_settings (setting_key, setting_value) VALUES
  ('store_name', 'Margie Crochets'),
  ('tagline', 'Handmade with Love by Margie'),
  ('location', 'Malawi'),
  ('currency', 'MK'),
  ('announcement', 'Handmade to order in Malawi · Custom colours & sizes welcome · Pay via Airtel Money or TNM Mpamba'),
  ('whatsapp_number', '265888864266'),
  ('display_phone', '+265 88 886 4266'),
  ('airtel_number', '0888864266'),
  ('tnm_number', '0998364366')
ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value);

INSERT INTO products (name, category, price, available, image_url, badge, description, color_options, sort_order) VALUES
  ('Striped Star Beanie', 'Beanies', NULL, 1, './images/IMG-20261216-WA0051.jpg', 'Bestseller', 'Chunky black and cream striped crochet beanie finished with a bold grey star applique. Cozy, soft, and made to stand out.', '["Black & Cream / Grey Star","Black & Pink / White Star","Custom Colours"]', 1),
  ('Striped Safety-Pin & Pearl Beanie', 'Beanies', NULL, 1, './images/IMG-20261216-WA0052.jpg', 'Trending', 'Edgy black and white striped beanie styled with decorative safety pins and delicate pearl accents for a playful streetwear look.', '["Black & White","Black & Red","Custom Colours"]', 2),
  ('Safety-Pin Beanies', 'Beanies', NULL, 1, './images/IMG-20261216-WA0053.jpg', 'Popular', 'Solid-colour ribbed crochet beanies accented with crossed silver safety pins. Available in bold shades or custom colours.', '["Emerald Green","Jet Black","Crimson Red","Custom Colour"]', 3),
  ('Brown & Cream Striped Beanie', 'Beanies', NULL, 1, './images/IMG-20261216-WA0055.jpg', NULL, 'Warm earthy brown and cream striped beanie with a relaxed, breathable fit that pairs effortlessly with everyday outfits.', '["Brown & Cream","Black & Cream","Custom Colours"]', 4),
  ('Cream Ruffle Cat-Ear Hat', 'Ruffle & Bucket Hats', NULL, 1, './images/IMG-20261216-WA0056.jpg', 'Bestseller', 'Soft cream cat-ear crochet hat finished with a full, wavy ruffle brim. Lightweight, photogenic, and handmade to order.', '["Cream / Off-White","Blush Pink","Jet Black","Custom Colour"]', 5),
  ('Pink & Black Cat-Ear Beanie', 'Beanies', NULL, 1, './images/IMG-20261216-WA0058.jpg', 'Cute Pick', 'Cozy cuffed cat-ear beanie crocheted in soft pink and black stripes. Snug, stretchy, and cute for any day out.', '["Pink & Black","White & Black","Custom Colours"]', 6),
  ('Purple & Black Cat-Ear Beanie', 'Beanies', NULL, 1, './images/IMG-20261216-WA0059.jpg', NULL, 'Bold violet-purple and black striped cat-ear beanie with a folded brim for extra warmth and a neat silhouette.', '["Purple & Black","Pink & Black","Custom Colours"]', 7),
  ('Pink & Black Ruffle Cat-Ear Hat', 'Ruffle & Bucket Hats', NULL, 1, './images/IMG-20261216-WA0060.jpg', 'Popular', 'Playful pink and black striped cat-ear hat topped off with a chunky pink ruffle edge. Easy to customize in your favourite shades.', '["Pink & Black","Purple & Black","Red & Black","Custom Colours"]', 8),
  ('Red Granny-Stitch Bucket Hat', 'Ruffle & Bucket Hats', NULL, 1, './images/IMG-20261217-WA0014.jpg', NULL, 'Breathable open-work granny-stitch bucket hat with a structured brim. Ideal for sunny days and bold statement outfits.', '["Ruby Red","Cream","Olive Green","Custom Colour"]', 9),
  ('Pink Crochet Scrunchie Set', 'Bags & Accessories', NULL, 1, './images/IMG-20261217-WA0015.jpg', 'Gift Idea', 'Plush, ruffled handmade crochet scrunchies that are gentle on hair and double as a cute wrist accessory.', '["Hot Pink","Baby Pink","Pink Two-Tone Set","Custom Colours"]', 10),
  ('Custom Crochet Mini Skirts', 'Skirts', NULL, 1, './images/IMG-20261217-WA0016.jpg', 'Made to Measure', 'Custom-fitted crochet skirts in ruffle, drawstring, slit, or fringe styles. Share your waist/hip measurement and colour choice when ordering.', '["Olive & Black","Pink & White","White","Burgundy","Custom Colours"]', 11),
  ('Custom Ruffle Hat Styles', 'Ruffle & Bucket Hats', NULL, 1, './images/IMG-20261217-WA0017.jpg', 'Custom', 'Pick your favourite ruffle hat inspiration—cat-ear with bow, earth-tone ombre, sage green, or sandy brown—made fresh in your size.', '["White w/ Pink Bow","Brown Ombre","Sage Green","Caramel Brown"]', 12),
  ('Custom Crochet Handbags', 'Bags & Accessories', NULL, 1, './images/IMG-20261217-WA0020.jpg', 'Custom', 'Statement crochet shoulder bags with ruffle straps, ribbon bows, or bold bow fronts. Tell us your preferred style and colour palette.', '["White & Blue Ruffle","Pink & White Bow","Black & Hot Pink","Pink & Black Bow"]', 13);
