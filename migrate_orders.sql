USE margie_crochets;

ALTER TABLE orders
  MODIFY user_id INT UNSIGNED NULL,
  ADD COLUMN customer_name VARCHAR(100) NULL AFTER user_id,
  ADD COLUMN contact VARCHAR(190) NULL AFTER customer_name,
  ADD COLUMN payment_method ENUM('airtel', 'tnm') NULL AFTER contact,
  ADD COLUMN delivery_location VARCHAR(500) NULL AFTER payment_method;

UPDATE orders o
LEFT JOIN users u ON u.id = o.user_id
SET o.customer_name = COALESCE(u.full_name, 'Existing customer'),
    o.contact = COALESCE(NULLIF(u.phone, ''), NULLIF(u.email, ''), 'Not provided'),
    o.payment_method = 'airtel',
    o.delivery_location = 'Not provided';

ALTER TABLE orders
  MODIFY customer_name VARCHAR(100) NOT NULL,
  MODIFY contact VARCHAR(190) NOT NULL,
  MODIFY payment_method ENUM('airtel', 'tnm') NOT NULL,
  MODIFY delivery_location VARCHAR(500) NOT NULL;
