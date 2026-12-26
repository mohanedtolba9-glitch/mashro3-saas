import sqlite3
from pathlib import Path

db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys=ON")
db.executescript("""
CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT,email TEXT);
CREATE TABLE stores(id TEXT PRIMARY KEY,owner_id TEXT NOT NULL REFERENCES users(id),status TEXT NOT NULL DEFAULT 'active',subscription_started_at INTEGER,subscription_ends_at INTEGER,subscription_cycle TEXT,subscription_amount_egp INTEGER,monthly_price_egp INTEGER);
CREATE TABLE support_agents(id TEXT PRIMARY KEY,name TEXT,email TEXT);
CREATE TABLE sessions(id TEXT PRIMARY KEY,user_id TEXT);
""")
db.executescript(Path("migrations/0037_support_owner_approvals_and_audit.sql").read_text())
db.execute("INSERT INTO users VALUES('u1','Owner','owner@example.test')")
db.execute("INSERT INTO stores(id,owner_id,status,subscription_ends_at,subscription_cycle,monthly_price_egp) VALUES('s1','u1','active',0,'monthly',99)")
db.execute("INSERT INTO support_agents VALUES('a1','Agent','agent@example.test')")
db.execute("""INSERT INTO support_owner_action_requests
(id,request_type,store_id,owner_id,reason,requested_by_agent_id,requested_by_email)
VALUES('r1','suspend_account','s1','u1','documented support reason','a1','agent@example.test')""")
try:
    db.execute("""INSERT INTO support_owner_action_requests
    (id,request_type,store_id,owner_id,reason,requested_by_agent_id,requested_by_email)
    VALUES('r2','suspend_account','s1','u1','duplicate pending reason','a1','agent@example.test')""")
    raise AssertionError("duplicate pending request was accepted")
except sqlite3.IntegrityError:
    pass

def approve_suspend(request_id, admin_email):
    with db:
        changed = db.execute("""UPDATE support_owner_action_requests
          SET status='approved',decided_by_email=?,decided_at=123
          WHERE id=? AND status='pending' AND applied_at IS NULL""",
          (admin_email, request_id)).rowcount
        if not changed:
            return False
        store_changed = db.execute("""UPDATE stores SET status='suspended'
          WHERE id='s1' AND EXISTS(SELECT 1 FROM support_owner_action_requests
          WHERE id=? AND status='approved' AND decided_by_email=? AND applied_at IS NULL)""",
          (request_id, admin_email)).rowcount
        db.execute("""UPDATE support_owner_action_requests SET applied_at=CURRENT_TIMESTAMP
          WHERE id=? AND status='approved' AND decided_by_email=? AND applied_at IS NULL""",
          (request_id, admin_email))
        return bool(store_changed)

assert approve_suspend("r1", "owner-admin@example.test")
assert db.execute("SELECT status FROM stores WHERE id='s1'").fetchone()[0] == "suspended"
assert db.execute("SELECT status,decided_by_email,applied_at FROM support_owner_action_requests WHERE id='r1'").fetchone()[0] == "approved"
assert not approve_suspend("r1", "owner-admin@example.test")
assert db.execute("SELECT COUNT(*) FROM support_agent_audit_logs").fetchone()[0] == 0
print("Support owner request schema, pending uniqueness and one-time approval transaction passed.")
