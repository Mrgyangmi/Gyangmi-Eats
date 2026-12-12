// =====================================================
// STAFF DASHBOARD API
// Owner and restaurant staff login, plus the data the
// dashboard (frontend/dashboard.html) reads and writes.
// Menu, restaurants, orders, drivers and coupons use the
// same tables as the website, so both stay in sync.
// =====================================================

const express = require("express");
const crypto = require("crypto");
const db = require("./db");

const pool = db.promise();
const router = express.Router();

const TZ = process.env.APP_TIMEZONE || "Asia/Tokyo";
const SECRET =
  process.env.STAFF_SECRET ||
  crypto
    .createHash("sha256")
    .update("gyangmi-staff:" + (process.env.DB_PASSWORD || "") + (process.env.DB_HOST || ""))
    .digest("hex");

if (!process.env.STAFF_SECRET) {
  console.log("STAFF_SECRET is not set. Set it on the hosting site to keep staff logins secure.");
}

const q = async (sql, params = []) => (await pool.query(sql, params))[0];


// -----------------------------------------------------
// One-time table changes (safe to run on every start)
// -----------------------------------------------------

async function addColumn(table, column, definition) {
  const rows = await q(
    "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?",
    [table, column]
  );
  if (!rows.length) {
    await q(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
    console.log(`Added ${table}.${column}`);
  }
}

async function migrate() {
  await addColumn("Users", "role", "VARCHAR(20) NOT NULL DEFAULT 'customer'");
  await addColumn("Users", "restaurant_id", "INT NULL");

  await addColumn("Menus", "cost", "DECIMAL(10,2) NULL");
  await addColumn("Menus", "kind", "VARCHAR(30) NULL");

  const orderCols = [
    ["order_type", "VARCHAR(20) NULL"],
    ["table_no", "VARCHAR(30) NULL"],
    ["customer_ref", "VARCHAR(60) NULL"],
    ["customer_name", "VARCHAR(100) NULL"],
    ["customer_phone", "VARCHAR(30) NULL"],
    ["subtotal", "DECIMAL(10,2) NULL"],
    ["discount", "DECIMAL(10,2) NULL"],
    ["coupon_code", "VARCHAR(50) NULL"],
    ["tax", "DECIMAL(10,2) NULL"],
    ["delivery_fee", "DECIMAL(10,2) NULL"],
    ["pay_method", "VARCHAR(50) NULL"],
    ["paid", "TINYINT(1) NOT NULL DEFAULT 0"],
    ["paid_at", "DATETIME NULL"],
    ["received", "DECIMAL(10,2) NULL"],
    ["note", "TEXT NULL"]
  ];
  for (const [c, d] of orderCols) await addColumn("Orders", c, d);

  await q(`CREATE TABLE IF NOT EXISTS DashboardDocs (
    col VARCHAR(30) NOT NULL,
    id VARCHAR(64) NOT NULL,
    restaurant_id INT NULL,
    data LONGTEXT NOT NULL,
    updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (col, id)
  )`);

  // The owner account gets full dashboard access. Change it with OWNER_EMAIL.
  const ownerEmail = process.env.OWNER_EMAIL || "owner@gyangmieats.com";
  await q("UPDATE Users SET role = 'owner' WHERE email = ? AND role <> 'owner'", [ownerEmail]);
  console.log("Staff dashboard tables ready");
}

migrate().catch(err => console.log("Staff dashboard setup failed:", err.message));


// -----------------------------------------------------
// Passwords and tokens
// -----------------------------------------------------

function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(pw, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

function checkPassword(pw, stored) {
  stored = String(stored || "");
  if (stored.startsWith("scrypt$")) {
    const [, salt, hash] = stored.split("$");
    const test = crypto.scryptSync(pw, salt, 64);
    const real = Buffer.from(hash, "hex");
    return real.length === test.length && crypto.timingSafeEqual(real, test);
  }
  // Older accounts keep plain passwords (website login works the same way)
  const a = Buffer.from(String(pw));
  const b = Buffer.from(stored);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const sign = body => crypto.createHmac("sha256", SECRET).update(body).digest("base64url");

function makeToken(user) {
  const body = Buffer.from(JSON.stringify({
    id: user.id,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 14
  })).toString("base64url");
  return body + "." + sign(body);
}

async function auth(req, res, next) {
  try {
    const raw = String(req.headers.authorization || "").replace(/^Bearer /, "");
    const [body, sig] = raw.split(".");
    if (!body || !sig || sign(body) !== sig) return res.status(401).json({ message: "Please log in" });
    const t = JSON.parse(Buffer.from(body, "base64url").toString());
    if (t.exp < Date.now()) return res.status(401).json({ message: "Login expired" });
    const rows = await q("SELECT id, name, email, role, restaurant_id FROM Users WHERE id = ?", [t.id]);
    const u = rows[0];
    if (!u || !["owner", "restaurant"].includes(u.role)) return res.status(401).json({ message: "No staff access" });
    req.staff = u;
    req.rid = u.role === "restaurant" ? Number(u.restaurant_id) : null;
    next();
  } catch (e) {
    res.status(401).json({ message: "Please log in" });
  }
}

const ownerOnly = (req, res, next) =>
  req.staff.role === "owner" ? next() : res.status(403).json({ message: "Only the owner can do this" });


// -----------------------------------------------------
// Helpers to turn rows into dashboard records
// -----------------------------------------------------

const num = v => (v === null || v === undefined ? 0 : Number(v));
const pid = s => Number(String(s || "").replace(/^[a-z]+/, "")) || null;

function stamp(d) {
  if (!d) return "";
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false
  }).formatToParts(new Date(d));
  const g = t => p.find(x => x.type === t)?.value;
  return `${g("year")}-${g("month")}-${g("day")} ${g("hour") === "24" ? "00" : g("hour")}:${g("minute")}`;
}

const dateOnly = d => (d ? stamp(d).slice(0, 10) : "");

// Dashboard status names <-> website status names
const toDash = s => ({ Confirmed: "Cooking", Preparing: "Cooking", Delivered: "Completed", Cancelled: "Canceled" }[s] || s || "Pending");
const toDb = s => ({ Cooking: "Preparing", Completed: "Delivered", Canceled: "Cancelled" }[s] || s);

const pasalDoc = r => ({ id: "p" + r.id, name: r.name, desc: r.description || "", phone: r.phone || "" });

const menuDoc = r => ({
  id: "m" + r.id, pasal: "p" + r.restaurant_id, name: r.name, desc: r.description || "",
  price: num(r.price), cost: num(r.cost), kind: r.kind || guessKind(r.name), available: !!r.available
});

function guessKind(name) {
  const n = String(name).toLowerCase();
  if (n.includes("momo")) return "momo";
  if (n.includes("puri")) return "puri";
  if (n.includes("chatpate")) return "chat";
  if (n.includes("thali") || n.includes("bhat")) return "thali";
  if (n.includes("tongba")) return "tongba";
  if (n.includes("raksi")) return "raksi";
  if (n.includes("drink")) return "soda";
  return "other";
}

const driverDoc = r => ({ id: "d" + r.id, name: r.name, phone: r.phone || "", vehicle: r.vehicle_type || "", number: r.vehicle_number || "", status: r.status || "Available" });

const couponDoc = r => ({
  id: "k" + r.id, code: r.code, type: r.discount_type === "fixed" ? "flat" : "%",
  value: num(r.discount_value), min: num(r.min_order_amount), expiry: r.expiry_date ? dateOnly(r.expiry_date) : ""
});

async function loadOrders(rid, onlyId) {
  const where = [];
  const params = [];
  if (rid) { where.push("o.restaurant_id = ?"); params.push(rid); }
  if (onlyId) { where.push("o.id = ?"); params.push(onlyId); }
  const orders = await q(
    `SELECT o.*, u.name AS u_name, u.phone AS u_phone, u.role AS u_role,
       d.driver_id, p.method AS p_method, p.status AS p_status
     FROM Orders o
     LEFT JOIN Users u ON u.id = o.user_id
     LEFT JOIN (SELECT order_id, MAX(id) AS last_id FROM Deliveries GROUP BY order_id) dl ON dl.order_id = o.id
     LEFT JOIN Deliveries d ON d.id = dl.last_id
     LEFT JOIN (SELECT order_id, MAX(id) AS last_id FROM Payments GROUP BY order_id) pl ON pl.order_id = o.id
     LEFT JOIN Payments p ON p.id = pl.last_id
     ${where.length ? "WHERE " + where.join(" AND ") : ""}
     ORDER BY o.id DESC`,
    params
  );
  if (!orders.length) return [];
  const items = await q(
    `SELECT oi.order_id, oi.menu_id, oi.quantity, oi.price, m.name
     FROM OrderItems oi LEFT JOIN Menus m ON m.id = oi.menu_id
     WHERE oi.order_id IN (?)`,
    [orders.map(o => o.id)]
  );
  return orders.map(o => {
    const staffMade = !!o.order_type;
    const its = items.filter(i => i.order_id === o.id).map(i => ({
      menuId: i.menu_id ? "m" + i.menu_id : "", name: i.name || "Deleted item", price: num(i.price), qty: i.quantity
    }));
    const sub = o.subtotal !== null && o.subtotal !== undefined ? num(o.subtotal) : its.reduce((a, i) => a + i.price * i.qty, 0);
    return {
      id: "o" + o.id, no: o.id, pasal: o.restaurant_id ? "p" + o.restaurant_id : "",
      items: its,
      customerId: o.customer_ref || (staffMade ? "" : "u" + o.user_id),
      customerName: o.customer_name || (staffMade ? "Walk-in" : o.u_name || ""),
      phone: o.customer_phone || (staffMade ? "" : o.u_phone || ""),
      address: o.address || "",
      mode: o.order_type || "Delivery",
      table: o.table_no || "",
      sub, discount: num(o.discount), coupon: o.coupon_code || "", tax: num(o.tax), delivery: num(o.delivery_fee),
      total: num(o.total_amount),
      payMethod: o.pay_method || o.p_method || "Cash on Delivery",
      paid: !!o.paid || o.p_status === "Paid" || o.p_status === "Completed",
      received: num(o.received),
      status: toDash(o.status),
      driverId: o.driver_id ? "d" + o.driver_id : "",
      note: o.note || "",
      at: stamp(o.created_at),
      createdAt: new Date(o.created_at).getTime() || 0
    };
  });
}

async function loadCustomers(rid) {
  const docs = await readDocs("customers", rid);
  const users = await q(
    `SELECT u.id, u.name, u.email, u.phone,
       (SELECT CONCAT_WS(', ', a.address, a.city, a.postal_code) FROM Addresses a WHERE a.user_id = u.id ORDER BY a.id DESC LIMIT 1) AS addr
     FROM Users u
     WHERE u.role = 'customer' ${rid ? "AND EXISTS (SELECT 1 FROM Orders o WHERE o.user_id = u.id AND o.restaurant_id = ?)" : ""}`,
    rid ? [rid] : []
  );
  return docs.concat(users.map(u => ({
    id: "u" + u.id, name: u.name, phone: u.phone || "", email: u.email || "", address: u.addr || "", note: "Website account", web: true
  })));
}

async function readDocs(col, rid) {
  const rows = await q(
    `SELECT id, data FROM DashboardDocs WHERE col = ? ${rid ? "AND (restaurant_id = ? OR restaurant_id IS NULL)" : ""}`,
    rid ? [col, rid] : [col]
  );
  return rows.map(r => { try { return { ...JSON.parse(r.data), id: r.id }; } catch (e) { return null; } }).filter(Boolean);
}

async function bootstrap(req) {
  const rid = req.rid;
  const [rest, menu, orders, customers, drivers, coupons, inventory, tables, spend, config] = await Promise.all([
    q(`SELECT * FROM Restaurants ${rid ? "WHERE id = ?" : ""} ORDER BY id`, rid ? [rid] : []),
    q(`SELECT * FROM Menus ${rid ? "WHERE restaurant_id = ?" : ""} ORDER BY id`, rid ? [rid] : []),
    loadOrders(rid),
    loadCustomers(rid),
    q("SELECT * FROM DeliveryDrivers ORDER BY id"),
    q("SELECT * FROM Coupons ORDER BY id"),
    readDocs("inventory", rid),
    readDocs("tables", rid),
    readDocs("spend", rid),
    readDocs("config", null)
  ]);
  return {
    me: { id: req.staff.id, name: req.staff.name, email: req.staff.email, role: req.staff.role, pasal: rid ? "p" + rid : "" },
    pasal: rest.map(pasalDoc), menu: menu.map(menuDoc), orders, customers,
    drivers: drivers.map(driverDoc), coupons: coupons.map(couponDoc),
    inventory, tables, spend, config
  };
}


// -----------------------------------------------------
// Routes
// -----------------------------------------------------

const wrap = fn => (req, res) =>
  fn(req, res).catch(err => {
    console.log("Staff API error:", err);
    res.status(err.status || 500).json({ message: err.status ? err.message : "Something went wrong on the server" });
  });

const fail = (status, message) => Object.assign(new Error(message), { status });

router.post("/login", wrap(async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) throw fail(400, "Email and password are required");
  const rows = await q("SELECT id, name, email, password, role, restaurant_id FROM Users WHERE email = ?", [email]);
  const u = rows[0];
  if (!u || !checkPassword(password, u.password)) throw fail(401, "Wrong email or password");
  if (!["owner", "restaurant"].includes(u.role)) throw fail(403, "This account has no dashboard access. Ask the owner to add you as staff.");
  res.json({ token: makeToken(u), me: { id: u.id, name: u.name, role: u.role } });
}));

router.use(auth);

router.get("/bootstrap", wrap(async (req, res) => res.json(await bootstrap(req))));

// Force a restaurant user's writes onto their own restaurant
function scopeRid(req, pasal) {
  if (req.rid) return req.rid;
  const r = pid(pasal);
  if (!r) throw fail(400, "Choose a restaurant");
  return r;
}

async function assertOwn(req, table, id, col = "restaurant_id") {
  if (!req.rid) return;
  const rows = await q(`SELECT ${col} AS r FROM \`${table}\` WHERE id = ?`, [id]);
  if (rows[0] && Number(rows[0].r) !== req.rid) throw fail(403, "This belongs to another restaurant");
}

const SAVE = {
  async pasal(req, id, b) {
    if (req.staff.role !== "owner") throw fail(403, "Only the owner can change restaurants");
    const n = pid(id);
    if (n && /^p\d+$/.test(id)) {
      await q("UPDATE Restaurants SET name = ?, description = ?, phone = ? WHERE id = ?", [b.name, b.desc || "", b.phone || "", n]);
      return pasalDoc((await q("SELECT * FROM Restaurants WHERE id = ?", [n]))[0]);
    }
    const r = await q("INSERT INTO Restaurants (name, description, phone) VALUES (?, ?, ?)", [b.name, b.desc || "", b.phone || ""]);
    return pasalDoc((await q("SELECT * FROM Restaurants WHERE id = ?", [r.insertId]))[0]);
  },

  async menu(req, id, b) {
    const rid = scopeRid(req, b.pasal);
    const vals = [rid, b.name, b.desc || "", num(b.price), b.available ? 1 : 0, b.cost ? num(b.cost) : null, b.kind || null];
    let n = /^m\d+$/.test(id) ? pid(id) : null;
    if (n && (await q("SELECT id FROM Menus WHERE id = ?", [n])).length) {
      await assertOwn(req, "Menus", n);
      await q("UPDATE Menus SET restaurant_id = ?, name = ?, description = ?, price = ?, available = ?, cost = ?, kind = ? WHERE id = ?", [...vals, n]);
    } else {
      n = (await q("INSERT INTO Menus (restaurant_id, name, description, price, available, cost, kind) VALUES (?, ?, ?, ?, ?, ?, ?)", vals)).insertId;
    }
    return menuDoc((await q("SELECT * FROM Menus WHERE id = ?", [n]))[0]);
  },

  async drivers(req, id, b) {
    const vals = [b.name, b.phone || "", b.vehicle || "", b.number || "", b.status || "Available"];
    let n = /^d\d+$/.test(id) ? pid(id) : null;
    if (n && (await q("SELECT id FROM DeliveryDrivers WHERE id = ?", [n])).length) {
      await q("UPDATE DeliveryDrivers SET name = ?, phone = ?, vehicle_type = ?, vehicle_number = ?, status = ? WHERE id = ?", [...vals, n]);
    } else {
      n = (await q("INSERT INTO DeliveryDrivers (name, phone, vehicle_type, vehicle_number, status) VALUES (?, ?, ?, ?, ?)", vals)).insertId;
    }
    return driverDoc((await q("SELECT * FROM DeliveryDrivers WHERE id = ?", [n]))[0]);
  },

  async coupons(req, id, b) {
    if (req.staff.role !== "owner") throw fail(403, "Only the owner can change promo codes");
    const vals = [String(b.code || "").toUpperCase(), b.type === "flat" ? "fixed" : "percent", num(b.value), num(b.min), b.expiry || null];
    let n = /^k\d+$/.test(id) ? pid(id) : null;
    if (n && (await q("SELECT id FROM Coupons WHERE id = ?", [n])).length) {
      await q("UPDATE Coupons SET code = ?, discount_type = ?, discount_value = ?, min_order_amount = ?, expiry_date = ? WHERE id = ?", [...vals, n]);
    } else {
      n = (await q("INSERT INTO Coupons (code, discount_type, discount_value, min_order_amount, expiry_date) VALUES (?, ?, ?, ?, ?)", vals)).insertId;
    }
    return couponDoc((await q("SELECT * FROM Coupons WHERE id = ?", [n]))[0]);
  },

  async orders(req, id, b) {
    const existing = /^o\d+$/.test(id) ? (await q("SELECT id FROM Orders WHERE id = ?", [pid(id)]))[0] : null;
    if (existing) {
      const n = existing.id;
      await assertOwn(req, "Orders", n);
      await q(
        "UPDATE Orders SET status = ?, pay_method = ?, paid = ?, paid_at = IF(? = 1 AND paid_at IS NULL, NOW(), paid_at), received = ? WHERE id = ?",
        [toDb(b.status), b.payMethod || null, b.paid ? 1 : 0, b.paid ? 1 : 0, b.received ? num(b.received) : null, n]
      );
      const did = pid(b.driverId);
      const del = (await q("SELECT id FROM Deliveries WHERE order_id = ? ORDER BY id DESC LIMIT 1", [n]))[0];
      const dStatus = { "Out for Delivery": "Out for Delivery", Completed: "Delivered", Canceled: "Cancelled" }[b.status];
      if (del) {
        await q("UPDATE Deliveries SET driver_id = ?, status = COALESCE(?, status) WHERE id = ?", [did, dStatus || null, del.id]);
      } else if (did) {
        await q("INSERT INTO Deliveries (order_id, driver_id, status) VALUES (?, ?, ?)", [n, did, dStatus || "Assigned"]);
      }
      return (await loadOrders(null, n))[0];
    }
    const rid = scopeRid(req, b.pasal);
    const items = Array.isArray(b.items) ? b.items : [];
    if (!items.length) throw fail(400, "The order has no items");
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [r] = await conn.query(
        `INSERT INTO Orders (user_id, restaurant_id, total_amount, address, status, order_type, table_no, customer_ref,
          customer_name, customer_phone, subtotal, discount, coupon_code, tax, delivery_fee, pay_method, paid, paid_at, received, note)
         VALUES (?, ?, ?, ?, 'Pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, IF(? = 1, NOW(), NULL), ?, ?)`,
        [req.staff.id, rid, num(b.total), b.address || null, b.mode || "Dine in", b.table || null, b.customerId || null,
          b.customerName || "Walk-in", b.phone || null, num(b.sub), num(b.discount), b.coupon || null, num(b.tax), num(b.delivery),
          b.payMethod || null, b.paid ? 1 : 0, b.paid ? 1 : 0, b.received ? num(b.received) : null, b.note || null]
      );
      for (const i of items) {
        await conn.query("INSERT INTO OrderItems (order_id, menu_id, quantity, price) VALUES (?, ?, ?, ?)",
          [r.insertId, pid(i.menuId), Number(i.qty) || 1, num(i.price)]);
      }
      if (b.mode === "Delivery") {
        await conn.query("INSERT INTO Deliveries (order_id, driver_id, status) VALUES (?, NULL, 'Assigned')", [r.insertId]);
      }
      await conn.commit();
      return (await loadOrders(null, r.insertId))[0];
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
  },

  async customers(req, id, b) {
    if (/^u\d+$/.test(id)) {
      await q("UPDATE Users SET name = ?, phone = ? WHERE id = ? AND role = 'customer'", [b.name, b.phone || null, pid(id)]);
      return (await loadCustomers(null)).find(c => c.id === id);
    }
    return saveDoc(req, "customers", id, b);
  }
};

const DOC_COLS = ["inventory", "tables", "spend", "config", "customers"];

async function saveDoc(req, col, id, b) {
  if (col === "config" && req.staff.role !== "owner") throw fail(403, "Only the owner can change settings");
  const rid = col === "config" ? null : req.rid || pid(b.pasal);
  const old = (await q("SELECT restaurant_id FROM DashboardDocs WHERE col = ? AND id = ?", [col, id]))[0];
  if (old && req.rid && old.restaurant_id !== null && Number(old.restaurant_id) !== req.rid) throw fail(403, "This belongs to another restaurant");
  const data = { ...b, id };
  if (req.rid && col !== "config") data.pasal = "p" + req.rid;
  await q(
    "INSERT INTO DashboardDocs (col, id, restaurant_id, data) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE restaurant_id = VALUES(restaurant_id), data = VALUES(data)",
    [col, id, rid, JSON.stringify(data)]
  );
  return data;
}

// -----------------------------------------------------
// Staff accounts (owner only)
// -----------------------------------------------------

router.get("/accounts", ownerOnly, wrap(async (req, res) => {
  const rows = await q("SELECT id, name, email, role, restaurant_id FROM Users WHERE role IN ('owner', 'restaurant') ORDER BY role, name");
  res.json(rows.map(r => ({ id: r.id, name: r.name, email: r.email, role: r.role, pasal: r.restaurant_id ? "p" + r.restaurant_id : "" })));
}));

router.post("/accounts", ownerOnly, wrap(async (req, res) => {
  const { name, email, password, role, pasal } = req.body || {};
  if (!name || !email) throw fail(400, "Name and email are required");
  if (!["owner", "restaurant"].includes(role)) throw fail(400, "Choose a role");
  const rid = role === "restaurant" ? pid(pasal) : null;
  if (role === "restaurant" && !rid) throw fail(400, "Choose the restaurant");
  const found = (await q("SELECT id FROM Users WHERE email = ?", [email]))[0];
  if (found) {
    const sets = ["name = ?", "role = ?", "restaurant_id = ?"];
    const vals = [name, role, rid];
    if (password) { sets.push("password = ?"); vals.push(hashPassword(password)); }
    await q(`UPDATE Users SET ${sets.join(", ")} WHERE id = ?`, [...vals, found.id]);
  } else {
    if (!password || password.length < 6) throw fail(400, "Password must be at least 6 characters");
    await q("INSERT INTO Users (name, email, password, role, restaurant_id) VALUES (?, ?, ?, ?, ?)", [name, email, hashPassword(password), role, rid]);
  }
  res.json({ ok: true });
}));

// Removing staff keeps the user (their orders stay), it only takes away dashboard access
router.delete("/accounts/:id", ownerOnly, wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (id === req.staff.id) throw fail(400, "You can't remove your own access");
  await q("UPDATE Users SET role = 'customer', restaurant_id = NULL WHERE id = ?", [id]);
  res.json({ ok: true });
}));

router.put("/:col/:id", wrap(async (req, res) => {
  const { col, id } = req.params;
  if (!/^[\w-]{1,64}$/.test(id)) throw fail(400, "Bad id");
  const b = req.body || {};
  if (SAVE[col]) return res.json(await SAVE[col](req, id, b));
  if (DOC_COLS.includes(col)) return res.json(await saveDoc(req, col, id, b));
  throw fail(404, "Unknown list");
}));

router.delete("/:col/:id", wrap(async (req, res) => {
  const { col, id } = req.params;
  const n = pid(id);
  if (col === "pasal") {
    if (req.staff.role !== "owner") throw fail(403, "Only the owner can delete restaurants");
    await q("DELETE FROM Restaurants WHERE id = ?", [n]);
  } else if (col === "menu") {
    await assertOwn(req, "Menus", n);
    await q("DELETE FROM Menus WHERE id = ?", [n]);
  } else if (col === "orders") {
    await assertOwn(req, "Orders", n);
    await q("DELETE FROM Deliveries WHERE order_id = ?", [n]);
    await q("DELETE FROM Orders WHERE id = ?", [n]);
  } else if (col === "drivers") {
    if (req.staff.role !== "owner") throw fail(403, "Only the owner can delete drivers");
    await q("UPDATE Deliveries SET driver_id = NULL WHERE driver_id = ?", [n]);
    await q("DELETE FROM DeliveryDrivers WHERE id = ?", [n]);
  } else if (col === "coupons") {
    if (req.staff.role !== "owner") throw fail(403, "Only the owner can delete promo codes");
    await q("DELETE FROM Coupons WHERE id = ?", [n]);
  } else if (col === "customers" && /^u\d+$/.test(id)) {
    throw fail(400, "Website accounts can't be deleted from the dashboard");
  } else if (DOC_COLS.includes(col)) {
    const old = (await q("SELECT restaurant_id FROM DashboardDocs WHERE col = ? AND id = ?", [col, id]))[0];
    if (old && req.rid && Number(old.restaurant_id) !== req.rid) throw fail(403, "This belongs to another restaurant");
    await q("DELETE FROM DashboardDocs WHERE col = ? AND id = ?", [col, id]);
  } else {
    throw fail(404, "Unknown list");
  }
  res.json({ ok: true });
}));


module.exports = router;
