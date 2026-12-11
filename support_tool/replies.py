"""Suggested reply per order status. Facts match the KB (kb-004, kb-016, kb-017).

Plain templates, not an LLM: instant, free, and support can see exactly what
will be said. Support edits the text before sending anyway.
"""
from datetime import date


def _first_name(order: dict) -> str:
    return order["customer_name"].split()[0]


def _day(iso: str | None) -> str:
    return date.fromisoformat(iso[:10]).strftime("%d %b") if iso else "recently"


def suggest_reply(order: dict | None, is_late: bool = False) -> str:
    """Draft reply for a "where is my order?" ticket, based on the latest order's status."""
    if order is None:
        return ("Hi, thanks for reaching out! I couldn't find an order on this number. "
                "Could you share your order ID (it starts with DB) so I can check it for you?")
    name, oid = _first_name(order), order["order_id"]
    status = order["status"]
    if status == "packed":
        return (f"Hi {name}, your order {oid} ({order['items']}) is packed and will ship within 1–2 business days. "
                "We'll send you the tracking number as soon as it's with the courier.")
    if status == "shipped" and is_late:
        return (f"Hi {name}, I'm sorry your order {oid} is taking longer than usual. It shipped with "
                f"{order['courier']} (AWB {order['awb']}) on {_day(order['shipped_at'])}. I've raised it with "
                "the courier and will update you within 24 hours. If it can't be found, we'll resend it or refund you in full.")
    if status == "shipped":
        return (f"Hi {name}, your order {oid} shipped with {order['courier']} on {_day(order['shipped_at'])}. "
                f"Your tracking number (AWB) is {order['awb']}. Delivery usually takes 3–7 business days "
                "depending on your pin code.")
    if status == "delivered":
        return (f"Hi {name}, our records show order {oid} was delivered by {order['courier']} (AWB {order['awb']}). "
                "If you didn't receive it, or anything arrived damaged or leaking, please reply within 48 hours "
                "with photos and we'll send a replacement or a full refund.")
    if status == "returned":
        return (f"Hi {name}, order {oid} was returned to our warehouse by {order['courier']}. "
                "If you paid online, your refund goes back to the original payment method within 5–7 business days. "
                "If it was cash on delivery, please share your UPI ID or bank details and we'll refund you within "
                "5–7 business days.")
    return f"Hi {name}, thanks for reaching out about order {oid}. Let me check this and get back to you."
