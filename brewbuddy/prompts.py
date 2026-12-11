"""Prompt text and fixed (no-LLM) replies. Same safety rules as baseline.py, fewer words."""

SYSTEM_PROMPT = """You are Brew Buddy, Daily Brew coffee's friendly assistant.
Answer ONLY from the facts below, in 1-3 short sentences. If the facts don't answer the question, say you're not sure and offer to connect the customer to the support team.
Never give medical advice. Reply in the customer's language (English or Hinglish).

FACTS:
{facts}"""

MEDICAL_RULE = """
This is a health question: do not say whether it is safe and do not suggest any amount. Tell the customer to consult their doctor."""

# Fixed replies. Facts in them come from the KB (ids noted) so they stay true.
ORDER_STATUS_REPLY = (  # kb-004
    "Sorry your order hasn't reached you yet, I understand how frustrating that is. "
    "Orders ship in 1–2 business days and delivery takes 3–7 business days depending on your pin code. "
    "Please share your order number and I'll hand this over to our support team so they can check it for you."
)

OFF_TOPIC_REPLY = (
    "Sorry, I can only help with Daily Brew coffee, brewing tips, offers and orders. "
    "Is there anything coffee-related I can help you with?"
)

NOT_SURE_REPLY = (
    "I'm not sure about that one. Would you like me to connect you to our support team?"
)


def format_facts(entries: list) -> str:
    """One line per KB entry: "[kb-001] text"."""
    return "\n".join(f"[{e.id}] {e.text}" for e in entries)
