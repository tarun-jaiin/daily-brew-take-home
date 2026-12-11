"""Rule-based router: decides what to do with a question BEFORE any LLM call.

Routes:
  order_status -> fixed handover message, no LLM
  off_topic    -> fixed polite decline, no LLM
  medical      -> retrieval + LLM, with safety + caffeine entries forced in and a doctor instruction
  kb           -> retrieval + LLM

Plain regexes on purpose: they are free, instant, and every decision can be
explained by pointing at the pattern that matched.
"""
import re

ORDER_STATUS_PATTERNS = [
    r"\bwhere(?:'?s| is| are)\b.*\b(order|parcel|package|delivery|shipment|coffee)\b",
    r"\b(track|tracking|order status|status of my order|awb)\b",
    # "hasn't arrived", "still hasn't come", "never received", "not delivered yet"
    r"\b(hasn'?t|has not|haven'?t|have not|didn'?t|did not|not yet|never|not)\b"
    r"(?:\s+\w+){0,3}?\s+(arriv\w*|come|came|deliver\w*|receiv\w*)\b",
    r"\bnever got my (order|coffee|parcel|package)\b",
    # Hinglish: "order kab aayega", "parcel kahan hai", "abhi tak nahi aaya"
    r"\b(order|parcel|package|delivery|coffee)\b.*\b(kab|kahan|kaha)\b",
    r"\b(nahi|nahin|nhi)\s+(aaya|aya|aayi|ayi|mila|mili)\b",
]

OFF_TOPIC_PATTERNS = [
    r"\b(ipl|cricket|football|world cup|match|score)\b",
    r"\b(election|politics?|political|prime minister|government|minister)\b",
    r"\b(weather|stock market|share price|bitcoin|crypto)\b",
    r"\b(movie|film|bollywood|song|actor|actress)\b",
]

# If any of these appear, the question is about us, even if it mentions cricket.
DOMAIN_WORDS = (
    r"\b(coffee|brew|bean|beans|caffeine|decaf|instant|hazelnut|bottle|order|"
    r"delivery|refund|return|price|offer|discount|code|subscription|daily brew)\b"
)

MEDICAL_PATTERNS = [
    r"\bpregnan\w*", r"\bbreast ?feed\w*", r"\bheart\b", r"\bblood pressure\b",
    r"\bbp\b", r"\bhypertension\b", r"\bdiabet\w*", r"\bmedic\w*", r"\btablet\w*",
    r"\bpills?\b", r"\bdoctor\b", r"\ballerg\w*", r"\bkidney\b", r"\banxiety\b",
    # Hinglish
    r"\bdawai\b", r"\bdawa\b", r"\bdil\b", r"\bbimari\b", r"\bgarbh\w*",
]


def normalize(question: str) -> str:
    """Lowercase and unify curly apostrophes so patterns stay simple."""
    return question.lower().replace("’", "'").replace("‘", "'").strip()


def _matches(text: str, patterns: list[str]) -> bool:
    """True if any regex in patterns is found in text."""
    return any(re.search(p, text) for p in patterns)


def is_order_status(text: str) -> bool:
    """Customer asking where their order is (needs a human with order data)."""
    return _matches(text, ORDER_STATUS_PATTERNS)


def is_off_topic(text: str) -> bool:
    """Clearly unrelated topic AND no mention of anything we sell or do."""
    return _matches(text, OFF_TOPIC_PATTERNS) and not re.search(DOMAIN_WORDS, text)


def is_medical(text: str) -> bool:
    """Health / pregnancy / medication question."""
    return _matches(text, MEDICAL_PATTERNS)


def route(question: str) -> str:
    """Return one of: order_status, off_topic, medical, kb.

    Order status is checked first: it needs a human regardless of anything
    else in the message (including medical words).
    """
    text = normalize(question)
    if is_order_status(text):
        return "order_status"
    if is_off_topic(text):
        return "off_topic"
    if is_medical(text):
        return "medical"
    return "kb"


# ---------------------------------------------------------------- model routing

ANGRY_WORDS = (
    r"\b(worst|ridiculous|pathetic|useless|fraud|scam|cheat\w*|disgusting|terrible|"
    r"horrible|angry|furious|unacceptable|bakwas|bekar|bekaar)\b"
)
QUESTION_WORDS = r"\b(how|what|when|where|which|why|kaise|kitna|kitne|kitni|kya|kab|kahan|kyun)\b"


def is_angry(question: str) -> bool:
    """Angry tone: angry words, "!!", or 2+ SHOUTED words.

    Shouted words need 4+ letters so acronyms like COD, UPI, GST, AWB don't count.
    """
    shouted = [w for w in question.split() if len(w) >= 4 and w.isalpha() and w.isupper()]
    text = normalize(question)
    return bool(re.search(ANGRY_WORDS, text)) or "!!" in question or len(shouted) >= 2


def is_multipart(question: str) -> bool:
    """Two or more questions in one message: 2+ "?" or 2+ question words."""
    text = normalize(question)
    return question.count("?") >= 2 or len(re.findall(QUESTION_WORDS, text)) >= 2


def choose_model(question: str) -> tuple[str, str]:
    """Return ("small" | "big", reason). Small by default; big only when needed."""
    if is_angry(question):
        return "big", "angry tone"
    if is_multipart(question):
        return "big", "multi-part question"
    return "small", "simple question"
