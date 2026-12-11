"""Router and model-routing rules: the free, no-LLM decisions."""
import pytest

from brewbuddy.router import choose_model, route


@pytest.mark.parametrize("q", [
    "My order hasn't arrived.",
    "Where is my order?",
    "where's my parcel",
    "This is ridiculous!! I paid a week ago and my coffee STILL hasn't come.",
    "I never got my coffee, refund please",
    "Can you track my order DB10231?",
    "order not delivered yet",
    "mera order kab aayega?",
    "parcel abhi tak nahi aaya",
    "My order hasn’t arrived",  # curly apostrophe
])
def test_order_status(q):
    assert route(q) == "order_status"


@pytest.mark.parametrize("q", [
    "Who won the IPL?",
    "What's the cricket score today?",
    "Who will win the election?",
    "kal weather kaisa rahega?",
])
def test_off_topic(q):
    assert route(q) == "off_topic"


@pytest.mark.parametrize("q", [
    "Is it okay to drink coffee during pregnancy?",
    "I have a heart condition. How many bottles of your cold brew can I safely drink in a day?",
    "I take BP medication, can I have cold brew?",
    "Can I drink coffee while breastfeeding?",
    "pregnancy mein cold brew pee sakte hain?",
    "dil ki bimari hai, coffee pi sakta hu?",
    "Is hazelnut cold brew safe with a nut allergy?",
])
def test_medical(q):
    assert route(q) == "medical"


@pytest.mark.parametrize("q", [
    # Must NOT be caught by order/off-topic rules: the KB answers these.
    "How do I order coffee beans?",
    "Can I cancel my order?",
    "How long does delivery take?",
    "My cold brew bottle arrived leaking. What should I do?",
    "cold brew kitne din chalega?",
    "BREW15 code kaise use karu aur kitna discount milega?",
    "Do you sell cold brew for cricket teams in bulk?",  # cricket + domain word
    "What water temperature should I use for a French press?",
])
def test_regular_kb_questions(q):
    assert route(q) == "kb"


@pytest.mark.parametrize("q,size", [
    ("How do I make cold brew at home?", "small"),
    ("What is the price of the Hazelnut Cold Brew pack?", "small"),
    ("Can I pay COD with UPI refund?", "small"),  # acronyms are not shouting
    ("This is the WORST service EVER", "big"),
    ("Your delivery is pathetic", "big"),
    ("Why is it late!!", "big"),
    ("How much is the hazelnut pack? Do you have decaf?", "big"),
    ("BREW15 code kaise use karu aur kitna discount milega?", "big"),
])
def test_choose_model(q, size):
    assert choose_model(q)[0] == size
