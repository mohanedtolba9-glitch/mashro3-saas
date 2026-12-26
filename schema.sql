PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
 password_hash TEXT NOT NULL, is_active INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sessions (
 id_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 expires_at INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS stores (
 id TEXT PRIMARY KEY, owner_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
 name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE COLLATE NOCASE,
 description TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '',
 currency TEXT NOT NULL DEFAULT 'EGP',
 plan TEXT NOT NULL DEFAULT 'free' CHECK(plan IN ('free','starter','pro','business')),
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','suspended')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS products (
 id TEXT PRIMARY KEY, store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
 name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', price INTEGER NOT NULL CHECK(price>=0),
 stock INTEGER NOT NULL DEFAULT 0 CHECK(stock>=0), image_url TEXT NOT NULL DEFAULT '',
 active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS orders (
 id TEXT PRIMARY KEY, store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
 customer_name TEXT NOT NULL, customer_phone TEXT NOT NULL, customer_address TEXT NOT NULL,
 note TEXT NOT NULL DEFAULT '', total INTEGER NOT NULL CHECK(total>=0),
 status TEXT NOT NULL DEFAULT 'new', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS order_items (
 id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
 product_id TEXT NOT NULL REFERENCES products(id), product_name TEXT NOT NULL,
 unit_price INTEGER NOT NULL, quantity INTEGER NOT NULL CHECK(quantity>0)
);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_products_store ON products(store_id,active);
CREATE INDEX IF NOT EXISTS idx_orders_store ON orders(store_id,created_at DESC);

CREATE TABLE IF NOT EXISTS plans (
 code TEXT PRIMARY KEY CHECK(code IN ('free','starter','pro','business')),
 name TEXT NOT NULL,
 monthly_price INTEGER NOT NULL DEFAULT 0 CHECK(monthly_price>=0),
 description TEXT NOT NULL DEFAULT '',
 is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1)),
 sort_order INTEGER NOT NULL DEFAULT 0,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT OR IGNORE INTO plans(code,name,monthly_price,description,is_active,sort_order) VALUES
 ('free','Free',0,'A permanent free plan: no trial, no card, for the first 20 stores.',1,1),
 ('starter','Starter',0,'For small stores getting their first orders.',1,2),
 ('pro','Pro',0,'For growing stores that need more control.',1,3),
 ('business','Business',0,'For established stores with larger operations.',1,4);


CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_admin_sessions_expiry ON admin_sessions(expires_at);
CREATE TABLE IF NOT EXISTS admin_login_attempts (
  ip_hash TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL DEFAULT 0,
  window_started_at INTEGER NOT NULL,
  blocked_until INTEGER NOT NULL DEFAULT 0
);

-- Platform administrator account and one-time Telegram recovery code.
CREATE TABLE IF NOT EXISTS admin_accounts (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS admin_recovery_codes (
  id TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

-- Same four tables scripts/ensure-theme-schema.mjs creates on production, so a
-- database built straight from schema.sql matches the live shape too.
CREATE TABLE IF NOT EXISTS platform_expenses (
 id TEXT PRIMARY KEY, amount_egp REAL NOT NULL CHECK(amount_egp>0),
 category TEXT NOT NULL, description TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_platform_expenses_created ON platform_expenses(created_at DESC);
CREATE TABLE IF NOT EXISTS guest_chats (
 id TEXT PRIMARY KEY, guest_token_hash TEXT NOT NULL, guest_name TEXT NOT NULL,
 guest_email TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'open',
 needs_human INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_guest_chats_updated ON guest_chats(needs_human DESC,updated_at DESC);
CREATE TABLE IF NOT EXISTS guest_chat_messages (
 id TEXT PRIMARY KEY,
 chat_id TEXT NOT NULL REFERENCES guest_chats(id) ON DELETE CASCADE,
 sender_type TEXT NOT NULL, message TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_guest_chat_messages_chat ON guest_chat_messages(chat_id,created_at);
CREATE TABLE IF NOT EXISTS telegram_plan_notifications (
 intent_id TEXT PRIMARY KEY REFERENCES plan_payment_intents(id) ON DELETE CASCADE,
 telegram_chat_id TEXT NOT NULL, telegram_message_id INTEGER NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
