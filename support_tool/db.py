"""SQLite storage and queries for the "Where is my order?" tool.

Indexes (each one matches a query this tool runs):
- orders.order_id PRIMARY KEY            -> lookup by order ID is a B-tree search, not a scan.
- idx_orders_phone_created (customer_phone, created_at)
                                         -> "all orders of this customer, newest first": finds the
                                            customer's rows AND returns them already sorted, so no sort step.
                                            Also serves "latest order" (first row, LIMIT 1).
- idx_orders_awb (awb)                   -> lookup by courier AWB.
- idx_orders_status_shipped (status, shipped_at)
                                         -> late-shipment flag: jumps to status='shipped' and range-scans
                                            shipped_at < cutoff. (The brief suggested (status, created_at);
                                            the flag is about ship date, so the index follows the query.)
- idx_tickets_status_phone (status, customer_phone)
                                         -> open tickets, and "customers with >1 open ticket" grouped by phone.
"""
import csv
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

SCHEMA = """
CREATE TABLE orders (
    order_id       TEXT PRIMARY KEY,
    customer_phone TEXT NOT NULL,
    customer_name  TEXT NOT NULL,
    created_at     TEXT NOT NULL,      -- ISO 8601, sorts correctly as text
    status         TEXT NOT NULL CHECK (status IN ('packed','shipped','delivered','returned')),
    courier        TEXT,
    awb            TEXT,
    pincode        TEXT NOT NULL,
    items          TEXT NOT NULL,
    total          INTEGER NOT NULL,
    shipped_at     TEXT
);
CREATE TABLE tickets (
    ticket_id      TEXT PRIMARY KEY,
    customer_phone TEXT NOT NULL,
    created_at     TEXT NOT NULL,
    channel        TEXT NOT NULL,
    message        TEXT NOT NULL,
    status         TEXT NOT NULL CHECK (status IN ('open','closed'))
);
CREATE TABLE sent_replies (            -- what support actually sent (after editing)
    ticket_id TEXT NOT NULL REFERENCES tickets(ticket_id),
    sent_at   TEXT NOT NULL DEFAULT (datetime('now')),
    reply     TEXT NOT NULL
);
"""

INDEXES = """
CREATE INDEX idx_orders_phone_created  ON orders (customer_phone, created_at);
CREATE INDEX idx_orders_awb            ON orders (awb);
CREATE INDEX idx_orders_status_shipped ON orders (status, shipped_at);
CREATE INDEX idx_tickets_status_phone  ON tickets (status, customer_phone);
"""


def connect(db_path: str | Path) -> sqlite3.Connection:
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    return conn


def build(db_path: str | Path, data_dir: str | Path, with_indexes: bool = True) -> None:
    """(Re)create the database from orders.csv and tickets.csv."""
    db_path, data_dir = Path(db_path), Path(data_dir)
    db_path.unlink(missing_ok=True)
    conn = connect(db_path)
    conn.executescript(SCHEMA)
    with (data_dir / "orders.csv").open(encoding="utf-8") as f:
        conn.executemany(
            "INSERT INTO orders VALUES (:order_id,:customer_phone,:customer_name,:created_at,:status,"
            ":courier,:awb,:pincode,:items,:total,:shipped_at)",
            ({**r, "courier": r["courier"] or None, "awb": r["awb"] or None,
              "shipped_at": r["shipped_at"] or None, "total": int(r["total"])} for r in csv.DictReader(f)))
    with (data_dir / "tickets.csv").open(encoding="utf-8") as f:
        conn.executemany("INSERT INTO tickets VALUES (:ticket_id,:customer_phone,:created_at,:channel,:message,:status)",
                         csv.DictReader(f))
    if with_indexes:
        conn.executescript(INDEXES)
    conn.commit()
    conn.close()


# ------------------------------------------------------------------ search

def normalize_phone(text: str) -> str | None:
    """'+91 98765 00011', '098765-00011', '919876500011' -> '9876500011'. None if not a mobile number."""
    digits = "".join(ch for ch in text if ch.isdigit())
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    return digits if len(digits) == 10 and digits[0] in "6789" else None


def find_phone(conn: sqlite3.Connection, query: str) -> str | None:
    """Resolve an order ID, AWB or phone number to the customer's phone."""
    q = query.strip()
    if not q:
        return None
    row = conn.execute("SELECT customer_phone FROM orders WHERE order_id = ?", (q.upper(),)).fetchone()
    if row:
        return row["customer_phone"]
    row = conn.execute("SELECT customer_phone FROM orders WHERE awb = ?", (q.upper().replace(" ", ""),)).fetchone()
    if row:
        return row["customer_phone"]
    phone = normalize_phone(q)
    if phone and conn.execute("SELECT 1 FROM orders WHERE customer_phone = ? LIMIT 1", (phone,)).fetchone():
        return phone
    return None


def customer_orders(conn: sqlite3.Connection, phone: str) -> list[dict]:
    """All of a customer's orders, newest first (served by idx_orders_phone_created)."""
    rows = conn.execute("SELECT * FROM orders WHERE customer_phone = ? ORDER BY created_at DESC", (phone,))
    return [dict(r) for r in rows]


def search(conn: sqlite3.Connection, query: str) -> dict | None:
    """Search by phone / order ID / AWB. Returns the customer and all their orders, newest first."""
    phone = find_phone(conn, query)
    if not phone:
        return None
    orders = customer_orders(conn, phone)
    open_tickets = conn.execute("SELECT COUNT(*) FROM tickets WHERE status='open' AND customer_phone=?",
                                (phone,)).fetchone()[0]
    return {"phone": phone, "name": orders[0]["customer_name"], "orders": orders, "open_tickets": open_tickets}


# ------------------------------------------------------------------ flags

def late_cutoff(today: str, days: int) -> str:
    """ISO timestamp `days` days before the start of `today`."""
    from datetime import date, timedelta
    return (date.fromisoformat(today) - timedelta(days=days)).isoformat() + "T00:00:00"


def late_shipments(conn: sqlite3.Connection, today: str, days: int = 7) -> list[dict]:
    """Shipped more than `days` days ago and still not delivered (status still 'shipped')."""
    rows = conn.execute("SELECT * FROM orders WHERE status = 'shipped' AND shipped_at < ? ORDER BY shipped_at",
                        (late_cutoff(today, days),))
    return [dict(r) for r in rows]


def customers_with_multiple_open_tickets(conn: sqlite3.Connection) -> list[dict]:
    rows = conn.execute("""
        SELECT t.customer_phone AS phone, COUNT(*) AS open_tickets,
               (SELECT customer_name FROM orders o WHERE o.customer_phone = t.customer_phone LIMIT 1) AS name
        FROM tickets t WHERE t.status = 'open'
        GROUP BY t.customer_phone HAVING COUNT(*) > 1 ORDER BY open_tickets DESC, phone""")
    return [dict(r) for r in rows]


# ------------------------------------------------------------------ tickets

def open_tickets(conn: sqlite3.Connection) -> list[dict]:
    """Open tickets, oldest first (longest-waiting customer first), each with the customer's latest order."""
    tickets = [dict(r) for r in conn.execute("SELECT * FROM tickets WHERE status='open' ORDER BY created_at")]
    for t in tickets:
        row = conn.execute("SELECT * FROM orders WHERE customer_phone = ? ORDER BY created_at DESC LIMIT 1",
                           (t["customer_phone"],)).fetchone()
        t["latest_order"] = dict(row) if row else None
    return tickets


def send_reply(conn: sqlite3.Connection, ticket_id: str, reply: str) -> bool:
    """Record the (possibly edited) reply and close the ticket. False if the ticket isn't open."""
    cur = conn.execute("UPDATE tickets SET status='closed' WHERE ticket_id=? AND status='open'", (ticket_id,))
    if cur.rowcount == 0:
        return False
    conn.execute("INSERT INTO sent_replies (ticket_id, reply) VALUES (?, ?)", (ticket_id, reply))
    conn.commit()
    return True
