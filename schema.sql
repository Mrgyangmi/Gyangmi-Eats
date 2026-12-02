-- =====================================================
-- GYANGMI EATS - DATABASE SCHEMA + SAMPLE DATA
-- =====================================================
-- Local MySQL:   mysql -u root -p < schema.sql
-- Codespaces:    loaded automatically (see .devcontainer/)
-- =====================================================

SET NAMES utf8mb4;

CREATE DATABASE IF NOT EXISTS gyangmi_eats
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE gyangmi_eats;

CREATE TABLE IF NOT EXISTS Users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  password VARCHAR(255) NOT NULL,
  phone VARCHAR(20) DEFAULT NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS Addresses (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  address VARCHAR(255) NOT NULL,
  city VARCHAR(100) NOT NULL,
  postal_code VARCHAR(20) DEFAULT NULL,
  phone VARCHAR(20) DEFAULT NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES Users(id)
);

CREATE TABLE IF NOT EXISTS Restaurants (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  description TEXT,
  phone VARCHAR(20) DEFAULT NULL,
  owner_id INT DEFAULT NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (owner_id) REFERENCES Users(id)
);

CREATE TABLE IF NOT EXISTS RestaurantCategories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  restaurant_id INT NOT NULL,
  name VARCHAR(100) NOT NULL,
  FOREIGN KEY (restaurant_id) REFERENCES Restaurants(id)
);

CREATE TABLE IF NOT EXISTS FoodCategories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  restaurant_id INT NOT NULL,
  name VARCHAR(100) NOT NULL,
  FOREIGN KEY (restaurant_id) REFERENCES Restaurants(id)
);

CREATE TABLE IF NOT EXISTS Menus (
  id INT AUTO_INCREMENT PRIMARY KEY,
  restaurant_id INT NOT NULL,
  name VARCHAR(150) NOT NULL,
  description TEXT,
  price DECIMAL(10,2) NOT NULL,
  category_id INT DEFAULT NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (restaurant_id) REFERENCES Restaurants(id)
);

CREATE TABLE IF NOT EXISTS Foods (
  id INT AUTO_INCREMENT PRIMARY KEY,
  restaurant_id INT NOT NULL,
  name VARCHAR(150) NOT NULL,
  description TEXT,
  price DECIMAL(10,2) NOT NULL,
  category_id INT DEFAULT NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (restaurant_id) REFERENCES Restaurants(id)
);

CREATE TABLE IF NOT EXISTS Cart (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES Users(id)
);

CREATE TABLE IF NOT EXISTS CartItems (
  id INT AUTO_INCREMENT PRIMARY KEY,
  cart_id INT NOT NULL,
  menu_id INT NOT NULL,
  quantity INT NOT NULL,
  price DECIMAL(10,2) NOT NULL,
  FOREIGN KEY (cart_id) REFERENCES Cart(id),
  FOREIGN KEY (menu_id) REFERENCES Menus(id)
);

CREATE TABLE IF NOT EXISTS Orders (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  restaurant_id INT NOT NULL,
  total_amount DECIMAL(10,2) NOT NULL,
  status VARCHAR(50) DEFAULT 'Pending',
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES Users(id),
  FOREIGN KEY (restaurant_id) REFERENCES Restaurants(id)
);

CREATE TABLE IF NOT EXISTS OrderItems (
  id INT AUTO_INCREMENT PRIMARY KEY,
  order_id INT NOT NULL,
  menu_id INT NOT NULL,
  quantity INT NOT NULL,
  price DECIMAL(10,2) NOT NULL,
  FOREIGN KEY (order_id) REFERENCES Orders(id),
  FOREIGN KEY (menu_id) REFERENCES Menus(id)
);

CREATE TABLE IF NOT EXISTS Payments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  order_id INT NOT NULL,
  amount DECIMAL(10,2) NOT NULL,
  method VARCHAR(50) NOT NULL,
  status VARCHAR(50) DEFAULT 'Pending',
  paid_at TIMESTAMP NULL DEFAULT NULL,
  FOREIGN KEY (order_id) REFERENCES Orders(id)
);

CREATE TABLE IF NOT EXISTS DeliveryDrivers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  vehicle_type VARCHAR(50) DEFAULT NULL,
  vehicle_number VARCHAR(50) DEFAULT NULL,
  status VARCHAR(50) DEFAULT 'Available',
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS Deliveries (
  id INT AUTO_INCREMENT PRIMARY KEY,
  order_id INT NOT NULL,
  driver_id INT DEFAULT NULL,
  status VARCHAR(50) DEFAULT 'Assigned',
  pickup_time TIMESTAMP NULL DEFAULT NULL,
  delivery_time TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (order_id) REFERENCES Orders(id),
  FOREIGN KEY (driver_id) REFERENCES DeliveryDrivers(id)
);

CREATE TABLE IF NOT EXISTS Reviews (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  restaurant_id INT NOT NULL,
  rating INT NOT NULL,
  comment TEXT,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES Users(id),
  FOREIGN KEY (restaurant_id) REFERENCES Restaurants(id)
);

CREATE TABLE IF NOT EXISTS Favorites (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  restaurant_id INT NOT NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY user_restaurant (user_id, restaurant_id),
  FOREIGN KEY (user_id) REFERENCES Users(id),
  FOREIGN KEY (restaurant_id) REFERENCES Restaurants(id)
);

CREATE TABLE IF NOT EXISTS Coupons (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(50) NOT NULL UNIQUE,
  discount_type VARCHAR(20) NOT NULL,
  discount_value DECIMAL(10,2) NOT NULL,
  min_order_amount DECIMAL(10,2) DEFAULT 0.00,
  expiry_date DATE DEFAULT NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP
);

-- =====================================================
-- SAMPLE DATA
-- Demo login: owner@gyangmi.eats.com / owner123
-- =====================================================

INSERT IGNORE INTO Users (id, name, email, password, phone) VALUES
(1, 'Demo User', 'owner@gyangmi.eats.com', 'owner123', '09000000000');

INSERT IGNORE INTO Restaurants (id, name, description, phone, owner_id) VALUES
(1, 'Mero Mitho Khaza Ghar', 'Veg and Nonveg', '09012345678', 1),
(2, 'Chatpate Pasal', 'Khatrai Mitho Chatpate', '09012345678', 1),
(3, 'Momo Pasal', 'Momo mero Khaza', '09012345678', 1),
(4, 'Sauniko Raksi Pasal', 'Tungba sukuti', '09012345678', 1);

INSERT IGNORE INTO RestaurantCategories (id, restaurant_id, name) VALUES
(1, 1, 'Japanese'), (2, 1, 'Nepali'), (3, 1, 'Fast Food'),
(4, 2, 'Chatpate'), (5, 3, 'Momo'), (6, 4, 'Tungba');

INSERT IGNORE INTO FoodCategories (id, restaurant_id, name) VALUES
(1, 1, 'Momo'), (2, 1, 'Chowmein'), (3, 1, 'Khaja'),
(4, 2, 'Chatpate'), (5, 2, 'Snacks'),
(6, 3, 'Momo'), (7, 3, 'Jhol Momo'), (8, 3, 'Fried Momo'),
(9, 4, 'Tungba'), (10, 4, 'Sukuti'), (11, 4, 'Khaja');

INSERT IGNORE INTO Menus (id, restaurant_id, name, description, price, category_id) VALUES
(1, 1, 'Chicken Momo', 'Delicious chicken momo', 1500.00, 2),
(2, 1, 'Chicken Chowmein', 'Delicious chicken chowmein', 1000.00, 2),
(3, 1, 'Veg Momo', 'Delicious veg momo', 1200.00, 1),
(4, 1, 'Thukpa', 'Hot and tasty thukpa', 1300.00, 3),
(5, 2, 'Chatpate', 'Khatrai mitho chatpate', 500.00, 4),
(6, 2, 'Pani Puri', 'Fresh and tasty pani puri', 500.00, 4),
(7, 2, 'Samosa', 'Crispy samosa', 400.00, 5),
(8, 2, 'Aloo Chop', 'Crispy potato chop', 400.00, 5),
(9, 3, 'Buff Momo', 'Juicy and tasty buff momo', 1200.00, 6),
(10, 3, 'Chicken Momo', 'Delicious chicken momo', 1300.00, 6),
(11, 3, 'Jhol Momo', 'Momo with spicy jhol', 1400.00, 7),
(12, 3, 'Fried Momo', 'Crispy fried momo', 1300.00, 8),
(13, 4, 'Tungba', 'Traditional Nepali fermented millet drink', 1000.00, 9),
(14, 4, 'Sukuti', 'Tasty dried meat', 1200.00, 10),
(15, 4, 'Buff Sukuti', 'Spicy buff sukuti', 1300.00, 10),
(16, 4, 'Sekuwa', 'Juicy grilled meat', 1400.00, 11);

INSERT IGNORE INTO Foods (id, restaurant_id, name, description, price, category_id) VALUES
(1, 1, 'Chicken Curry', 'Delicious chicken curry', 1200.00, 1),
(2, 1, 'Chicken Momo', 'Delicious chicken momo', 800.00, 1);

INSERT IGNORE INTO DeliveryDrivers (id, name, phone, vehicle_type, vehicle_number, status) VALUES
(1, 'Test Driver', '08012345678', 'Bike', 'TOKYO123', 'Available');

INSERT IGNORE INTO Coupons (id, code, discount_type, discount_value, min_order_amount, expiry_date) VALUES
(1, 'FOOD10', 'percentage', 10.00, 500.00, NULL);
