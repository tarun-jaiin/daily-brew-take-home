"""Part C: search, flags, suggested replies and data generation. Uses a fresh temp DB per test."""
import csv
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "support_tool/scripts"))

from generate_orders import SAMPLE_ORDERS, SAMPLE_TICKETS, generate  # noqa: E402

from support_tool import db  # noqa: E402
from support_tool.replies import suggest_reply  # noqa: E402

TODAY = "2026-11-28"
ORDER_HEADER = ["order_id", "customer_phone", "customer_name", "created_at", "status",
                "courier", "awb", "pincode", "items", "total", "shipped_at"]


def write(path: Path, header: list[str], rows: list[list[str]]) -> None:
    with path.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(header)
        w.writerows(rows)


@pytest.fixture
def conn(tmp_path):
    """Tiny hand-made dataset: every expected result below can be checked by eye."""
    orders = [list(r) for r in SAMPLE_ORDERS] + [
        # Shipped 10 days before TODAY, not delivered -> late.
        ["DB20001", "9000000001", "Late L", "2026-11-17T09:00:00", "shipped", "BlueDart", "BD000001", "400001", "Beans 250g x1", "399", "2026-11-18T09:00:00"],
        # Shipped exactly 7 days before TODAY's start -> NOT late (needs MORE than 7 days).
        ["DB20002", "9000000002", "Edge E", "2026-11-20T08:00:00", "shipped", "Ekart", "EK000002", "400001", "Beans 250g x1", "399", "2026-11-21T00:00:00"],
        # Shipped 10 days ago but delivered -> not late.
        ["DB20003", "9000000003", "Done D", "2026-11-17T09:00:00", "delivered", "DTDC", "DT000003", "400001", "Beans 250g x1", "399", "2026-11-18T09:00:00"],
    ]
    tickets = [list(t) for t in SAMPLE_TICKETS] + [
        ["T900", "9000000001", "2026-11-27T10:00:00", "whatsapp", "where??", "open"],
        ["T901", "9000000001", "2026-11-27T18:00:00", "email", "still nothing", "open"],
        ["T902", "9000000003", "2026-11-27T18:00:00", "email", "thanks", "closed"],
        ["T903", "9000000003", "2026-11-27T19:00:00", "email", "one more", "open"],
    ]
    write(tmp_path / "orders.csv", ORDER_HEADER, orders)
    write(tmp_path / "tickets.csv", ["ticket_id", "customer_phone", "created_at", "channel", "message", "status"], tickets)
    db.build(tmp_path / "t.db", tmp_path)
    c = db.connect(tmp_path / "t.db")
    yield c
    c.close()


# ---------------------------------------------------------------- search

@pytest.mark.parametrize("query", ["9876500011", "+91 98765 00011", "+91-98765-00011", "09876500011",
                                   "919876500011", "DB10231", "db10233", " DB10233 ", "DL883201", "dl883201"])
def test_search_finds_asha_newest_first(conn, query):
    result = db.search(conn, query)
    assert result["name"] == "Asha R"
    assert [o["order_id"] for o in result["orders"]] == ["DB10233", "DB10231"]   # 25 Nov before 20 Nov


def test_search_by_awb_returns_all_customer_orders(conn):
    assert db.search(conn, "DL883355")["phone"] == "9876500033"


@pytest.mark.parametrize("query", ["", "DB99999", "XX000000", "12345", "9999999999"])
def test_search_unknown_returns_none(conn, query):
    assert db.search(conn, query) is None


@pytest.mark.parametrize("raw,expected", [
    ("9876500011", "9876500011"), ("+91 98765 00011", "9876500011"), ("098765 00011", "9876500011"),
    ("12345", None), ("5876500011", None),   # Indian mobiles start with 6-9
])
def test_normalize_phone(raw, expected):
    assert db.normalize_phone(raw) == expected


def test_search_reports_open_ticket_count(conn):
    assert db.search(conn, "9000000001")["open_tickets"] == 2


# ---------------------------------------------------------------- flags

def test_late_shipments_strictly_more_than_7_days(conn):
    late = {o["order_id"] for o in db.late_shipments(conn, TODAY, 7)}
    assert "DB20001" in late          # 10 days, still shipped
    assert "DB20002" not in late      # exactly 7 days
    assert "DB20003" not in late      # delivered
    assert "DB10231" not in late      # sample: shipped 21 Nov 10:12 -> under 7 full days before 28 Nov


def test_late_shipments_depend_on_today(conn):
    assert "DB10231" in {o["order_id"] for o in db.late_shipments(conn, "2026-12-05", 7)}


def test_customers_with_more_than_one_open_ticket(conn):
    multi = {c["phone"]: c["open_tickets"] for c in db.customers_with_multiple_open_tickets(conn)}
    assert multi == {"9000000001": 2}   # 9000000003 has 1 open + 1 closed -> not flagged


# ---------------------------------------------------------------- tickets + replies

def test_open_tickets_carry_latest_order(conn):
    by_id = {t["ticket_id"]: t for t in db.open_tickets(conn)}
    assert by_id["T501"]["latest_order"]["order_id"] == "DB10233"   # Asha's newest order (packed)
    assert by_id["T502"]["latest_order"]["status"] == "returned"
    assert "T902" not in by_id


@pytest.mark.parametrize("status,must_contain", [
    ("packed", "1–2 business days"), ("shipped", "3–7 business days"),
    ("delivered", "48 hours"), ("returned", "5–7 business days")])
def test_suggested_reply_per_status(status, must_contain):
    order = {"order_id": "DB1", "customer_name": "Asha R", "status": status, "items": "x", "courier": "Delhivery",
             "awb": "DL1", "shipped_at": "2026-11-21T10:00:00"}
    reply = suggest_reply(order)
    assert reply.startswith("Hi Asha") and must_contain in reply


def test_late_reply_apologises_and_no_order_asks_for_id():
    order = {"order_id": "DB1", "customer_name": "Asha R", "status": "shipped", "items": "x", "courier": "Delhivery",
             "awb": "DL1", "shipped_at": "2026-11-10T10:00:00"}
    assert "sorry" in suggest_reply(order, is_late=True).lower()
    assert "order ID" in suggest_reply(None)


def test_send_reply_closes_ticket_once(conn):
    assert db.send_reply(conn, "T501", "Hi Asha, edited by support") is True
    assert db.send_reply(conn, "T501", "again") is False
    sent = conn.execute("SELECT reply FROM sent_replies WHERE ticket_id='T501'").fetchall()
    assert [r["reply"] for r in sent] == ["Hi Asha, edited by support"]


# ---------------------------------------------------------------- generated data

def test_generator_keeps_samples_and_is_reproducible():
    orders, tickets = generate(1000)
    assert orders[:4] == [list(r) for r in SAMPLE_ORDERS]
    assert tickets[:2] == [list(t) for t in SAMPLE_TICKETS]
    assert generate(1000) == (orders, tickets)                     # fixed seed
    assert len(orders) == 1000 and 50 <= len(tickets) <= 70


def test_generated_orders_are_consistent():
    orders, _ = generate(1000)
    prefix = {"Delhivery": "DL", "BlueDart": "BD", "Ekart": "EK", "XpressBees": "XB", "DTDC": "DT"}
    awbs = [o[6] for o in orders if o[6]]
    assert len(awbs) == len(set(awbs))                               # AWBs unique
    for o in orders:
        assert len(o[7]) == 6 and o[7].isdigit()                     # 6-digit pin code
        if o[4] == "packed":
            assert o[5] == o[6] == o[10] == ""                       # no courier/AWB before shipping
        else:
            assert o[6].startswith(prefix[o[5]])                     # AWB matches courier


def test_generated_ticket_messages_match_the_latest_order():
    """A "where is my order?" message must never sit next to a delivered order (and so on)."""
    from generate_orders import MESSAGES_BY_STATUS
    orders, tickets = generate(1000)
    latest = {}
    for o in orders:
        if o[1] not in latest or o[3] > latest[o[1]][3]:
            latest[o[1]] = o
    for t in tickets[len(SAMPLE_TICKETS):]:
        status = latest[t[1]][4]
        allowed = MESSAGES_BY_STATUS[status] + (MESSAGES_BY_STATUS["shipped_late"] if status == "shipped" else [])
        assert t[4] in allowed, (t, status)
