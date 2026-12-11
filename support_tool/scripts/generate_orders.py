"""Generate realistic orders.csv (~1,000 rows) and tickets.csv (~60 rows).

    python support_tool/scripts/generate_orders.py            # writes support_tool/data/*.csv
    python support_tool/scripts/generate_orders.py --orders 100000 --out /tmp/big   # benchmark size

Starts from the 4 sample orders and 2 sample tickets in the brief, copied exactly.
Fixed random seed, so the same command always produces the same files.

One column added to the brief's schema: shipped_at. The "shipped more than 7 days
ago" flag needs a ship date and the brief's data has none. For the 4 sample rows
it is an ASSUMPTION: created_at + 1 day (the KB says orders ship in 1-2 business days).
"""
import argparse
import csv
import itertools
import random
from datetime import datetime, timedelta
from pathlib import Path

SEED = 42
TODAY = datetime(2026, 11, 28)          # same "today" as support_tool/config.yaml
FIRST_DAY = datetime(2026, 8, 1)
DATA_DIR = Path(__file__).resolve().parent.parent / "data"

ORDER_FIELDS = ["order_id", "customer_phone", "customer_name", "created_at", "status",
                "courier", "awb", "pincode", "items", "total", "shipped_at"]
TICKET_FIELDS = ["ticket_id", "customer_phone", "created_at", "channel", "message", "status"]

# Exactly as given in the brief (+ shipped_at, see module docstring).
SAMPLE_ORDERS = [
    ["DB10231", "9876500011", "Asha R", "2026-11-20T10:12:00", "shipped", "Delhivery", "DL883201", "560034", "Cold Brew 6-pack x1", "540", "2026-11-21T10:12:00"],
    ["DB10232", "9876500022", "Rohit K", "2026-11-21T14:40:00", "delivered", "BlueDart", "BD772110", "400050", "Beans 250g x2", "798", "2026-11-22T14:40:00"],
    ["DB10233", "9876500011", "Asha R", "2026-11-25T09:05:00", "packed", "", "", "560034", "Instant Coffee x3", "747", ""],
    ["DB10234", "9876500033", "Meera S", "2026-11-18T18:22:00", "returned", "Delhivery", "DL883355", "110017", "Cold Brew 6-pack x1", "540", "2026-11-19T18:22:00"],
]
SAMPLE_TICKETS = [
    ["T501", "9876500011", "2026-11-26T11:00:00", "whatsapp", "where is my order??", "open"],
    ["T502", "9876500033", "2026-11-26T12:30:00", "email", "I never got my coffee, refund please", "open"],
]

# Prices match kb/kb-011.yaml. Names match the brief's item format ("Cold Brew 6-pack x1").
PRODUCTS = [("Cold Brew 6-pack", 540, 30), ("Hazelnut Cold Brew 6-pack", 600, 15),
            ("Beans 250g", 399, 25), ("Decaf Beans 250g", 449, 8), ("Instant Coffee", 249, 22)]
COURIERS = [("Delhivery", "DL", 40), ("BlueDart", "BD", 25), ("Ekart", "EK", 15),
            ("XpressBees", "XB", 12), ("DTDC", "DT", 8)]
# Real pin-code ranges per city (first, last).
PINCODES = [(560001, 560103), (400001, 400104), (110001, 110096), (411001, 411062),
            (500001, 500100), (600001, 600123), (700001, 700156), (380001, 380061),
            (302001, 302039), (226001, 226031), (122001, 122018), (201301, 201310)]
FIRST_NAMES = ["Aarav", "Vivaan", "Aditya", "Arjun", "Sai", "Reyansh", "Krishna", "Ishaan", "Rohan", "Kabir",
               "Ananya", "Diya", "Saanvi", "Aadhya", "Priya", "Isha", "Kavya", "Meera", "Asha", "Neha",
               "Rahul", "Vikram", "Karan", "Siddharth", "Nikhil", "Pooja", "Sneha", "Riya", "Tanvi", "Shreya",
               "Manish", "Deepak", "Suresh", "Lakshmi", "Divya", "Harsh", "Yash", "Tara", "Nisha", "Farhan",
               "Zoya", "Imran", "Gurpreet", "Simran", "Arnav", "Mihir", "Varun", "Anjali", "Rekha", "Joseph"]
LAST_INITIALS = "ABCDGIJKMNPRSTVY"

# Customer messages by the order's current status, so each ticket makes sense next to its order.
# English + Hinglish, as real WhatsApp/Instagram support messages are.
MESSAGES_BY_STATUS = {
    "packed": ["Why is my order still not shipped?", "my order kab aayega?", "Hi, order status please",
               "When will my cold brew arrive? Need it for a party", "Order placed 2 days ago, any update?"],
    "shipped": ["where is my order??", "Can you share tracking for my order?", "parcel abhi tak nahi aaya",
                "Order not received yet, please check", "delivery boy didn't come, please help"],
    "shipped_late": ["It's been over a week, still no delivery. What's going on?",
                     "WORST service, 10 days and nothing!!", "tracking hasn't moved for days, please check"],
    "delivered": ["Courier says delivered but I didn't get it", "Bottle arrived leaking, need replacement",
                  "Box was crushed and one bottle cap is broken"],
    "returned": ["I never got my coffee, refund please", "When will I get the refund for my return?",
                 "refund kab tak aayega?"],
}
CHANNELS = [("whatsapp", 50), ("email", 25), ("instagram", 15), ("phone", 10)]


def weighted(rng: random.Random, pairs: list) -> object:
    """Pick from [(value..., weight)] by the last element as weight."""
    return rng.choices(pairs, weights=[p[-1] for p in pairs])[0]


def make_customers(rng: random.Random, n: int) -> list[dict]:
    """Customers with unique 10-digit mobile numbers (start 6-9) and a home pin code."""
    phones, customers = set(), []
    while len(customers) < n:
        phone = str(rng.choice("6789")) + "".join(rng.choices("0123456789", k=9))
        if phone in phones or phone.startswith("98765000"):   # keep sample numbers unique
            continue
        phones.add(phone)
        lo, hi = rng.choice(PINCODES)
        customers.append({"phone": phone, "name": f"{rng.choice(FIRST_NAMES)} {rng.choice(LAST_INITIALS)}",
                          "pincode": str(rng.randint(lo, hi))})
    return customers


def make_items(rng: random.Random) -> tuple[str, int]:
    """1-3 different products, qty 1-3 each. Returns ("Cold Brew 6-pack x1; Beans 250g x2", total)."""
    picks = rng.sample(PRODUCTS, k=rng.choices([1, 2, 3], weights=[70, 24, 6])[0])
    parts, total = [], 0
    for name, price, _w in picks:
        qty = rng.choices([1, 2, 3], weights=[70, 22, 8])[0]
        parts.append(f"{name} x{qty}")
        total += price * qty
    return "; ".join(parts), total


def status_for_age(rng: random.Random, age_days: float) -> str:
    """Realistic status given order age: ship in 1-2 days, deliver 3-7 days later."""
    if age_days < 1:
        return weighted(rng, [("packed", 85), ("shipped", 15)])[0]
    if age_days < 2:
        return weighted(rng, [("packed", 35), ("shipped", 65)])[0]
    if age_days < 8:
        return weighted(rng, [("shipped", 60), ("delivered", 38), ("returned", 2)])[0]
    if age_days < 21:
        # A few stuck in transit: these trigger the "shipped > 7 days ago" flag.
        return weighted(rng, [("delivered", 86), ("returned", 4), ("shipped", 10)])[0]
    # Older orders are settled: a parcel isn't "in transit" for months.
    return weighted(rng, [("delivered", 94), ("returned", 6)])[0]


def generate(n_orders: int, seed: int = SEED) -> tuple[list[list[str]], list[list[str]]]:
    """Return (orders, tickets) rows including the samples."""
    rng = random.Random(seed)
    customers = make_customers(rng, max(50, n_orders // 2))
    # Repeat customers: a skewed pick so some people order many times.
    # Exponent 0.35 -> most customers order 1-4 times, the most loyal ~10-15 times.
    # cum_weights computed once: passing plain weights would re-sum them on every pick (slow at 1 lakh).
    cum_weights = list(itertools.accumulate(1 / (i + 1) ** 0.35 for i in range(len(customers))))
    used_awbs = {r[6] for r in SAMPLE_ORDERS if r[6]}
    span = (TODAY - FIRST_DAY).total_seconds()

    # Pick each order's day and time first, THEN sort, so order IDs increase with time.
    created = []
    for _ in range(n_orders - len(SAMPLE_ORDERS)):
        day = FIRST_DAY + timedelta(days=int(rng.uniform(0, span) // 86400))
        ts = day.replace(hour=rng.randint(7, 23), minute=rng.randint(0, 59))
        created.append(min(ts, TODAY - timedelta(hours=1)))
    created.sort()
    orders = [list(r) for r in SAMPLE_ORDERS]
    for i, ts in enumerate(created):
        c = rng.choices(customers, cum_weights=cum_weights)[0]
        items, total = make_items(rng)
        status = status_for_age(rng, (TODAY - ts).total_seconds() / 86400)
        courier = awb = shipped_at = ""
        if status != "packed":
            courier, prefix, _w = weighted(rng, COURIERS)
            while not awb or awb in used_awbs:
                awb = f"{prefix}{rng.randint(100000, 999999)}"
            used_awbs.add(awb)
            ship = ts + timedelta(hours=rng.uniform(12, 48))
            shipped_at = min(ship, TODAY - timedelta(hours=1)).replace(second=0, microsecond=0).strftime("%Y-%m-%dT%H:%M:%S")
        orders.append([f"DB{10235 + i}", c["phone"], c["name"], ts.strftime("%Y-%m-%dT%H:%M:%S"), status,
                       courier, awb, c["pincode"], items, str(total), shipped_at])

    tickets = [list(t) for t in SAMPLE_TICKETS] + make_tickets(rng, orders, n=max(0, round(n_orders * 0.06) - 2))
    return orders, tickets


def make_tickets(rng: random.Random, orders: list[list[str]], n: int) -> list[list[str]]:
    """Tickets from customers with recent orders; some customers get 2-3 open tickets (flag)."""
    latest = {}                                    # phone -> that customer's newest order
    for o in orders:
        if o[1] not in latest or o[3] > latest[o[1]][3]:
            latest[o[1]] = o
    sample_phones = {o[1] for o in SAMPLE_ORDERS}
    cutoff = (TODAY - timedelta(days=21)).strftime("%Y-%m-%d")
    recent = [o for o in latest.values() if o[3] >= cutoff and o[1] not in sample_phones]
    recent.sort(key=lambda o: o[0])                # fixed order -> same output for the same seed
    tickets, num = [], 503
    while len(tickets) < n and recent:
        o = rng.choice(recent)
        repeats = rng.choices([1, 2, 3], weights=[80, 15, 5])[0]       # chasing customers
        start = datetime.fromisoformat(o[3]) + timedelta(days=rng.uniform(1, 6))
        key = o[4]
        if key == "shipped" and o[10] and o[10] < (TODAY - timedelta(days=7)).strftime("%Y-%m-%d"):
            key = "shipped_late"
        for k in range(repeats):
            ts = min(start + timedelta(hours=k * rng.uniform(4, 30)), TODAY - timedelta(minutes=30)).replace(second=0, microsecond=0)
            status = "open" if repeats > 1 else weighted(rng, [("open", 65), ("closed", 35)])[0]
            tickets.append([f"T{num}", o[1], ts.strftime("%Y-%m-%dT%H:%M:%S"),
                            weighted(rng, CHANNELS)[0], rng.choice(MESSAGES_BY_STATUS[key]), status])
            num += 1
    return tickets[:n]


def write_csv(path: Path, header: list[str], rows: list[list[str]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(header)
        w.writerows(rows)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--orders", type=int, default=1000)
    ap.add_argument("--out", type=Path, default=DATA_DIR)
    args = ap.parse_args()
    orders, tickets = generate(args.orders)
    write_csv(args.out / "orders.csv", ORDER_FIELDS, orders)
    write_csv(args.out / "tickets.csv", TICKET_FIELDS, tickets)
    print(f"wrote {len(orders)} orders, {len(tickets)} tickets to {args.out}")


if __name__ == "__main__":
    main()
