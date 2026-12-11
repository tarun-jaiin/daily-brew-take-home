"""Groq chat call returning the answer plus REAL token counts from the API response.

Used by both brewbuddy and baseline.py, so the two differ only in what they send.
"""
import os
import time
from functools import lru_cache

import groq
from dotenv import load_dotenv

# Details of the most recent call, read by the eval:
#   retries       > 0 means latency includes rate-limit waiting (excluded from latency stats)
#   finish_reason "length" means the answer was cut off by max_tokens
#   reasoning_tokens  hidden reasoning tokens (already included in output_tokens)
LAST_CALL: dict = {}

MAX_RETRIES = 6


@lru_cache(maxsize=1)
def _client() -> groq.Groq:
    """Create the Groq client once. SDK retries are off: we retry ourselves to count them."""
    load_dotenv()
    return groq.Groq(api_key=os.environ["GROQ_API_KEY"], max_retries=0, timeout=60)


def _retry_wait(err: Exception, attempt: int) -> float:
    """Seconds to wait: the server's retry-after header if given, else exponential backoff."""
    headers = getattr(getattr(err, "response", None), "headers", {}) or {}
    try:
        return float(headers.get("retry-after")) + 0.5
    except (TypeError, ValueError):
        return 2.0 * (2 ** attempt)


def call_llm(model: str, system: str, user: str, max_tokens: int | None = None) -> tuple[str, int, int]:
    """Send one chat request. Returns (answer_text, input_tokens, output_tokens).

    output_tokens is usage.completion_tokens, which includes reasoning tokens
    (gpt-oss models reason before answering, and those tokens are billed).
    temperature=0 keeps answers stable across eval runs.
    """
    kwargs = {"max_tokens": max_tokens} if max_tokens else {}
    for attempt in range(MAX_RETRIES + 1):
        try:
            resp = _client().chat.completions.create(
                model=model,
                messages=[{"role": "system", "content": system}, {"role": "user", "content": user}],
                temperature=0, **kwargs)
            break
        except (groq.RateLimitError, groq.InternalServerError, groq.APIConnectionError) as err:
            if attempt == MAX_RETRIES:
                raise
            time.sleep(_retry_wait(err, attempt))

    usage = resp.usage
    details = getattr(usage, "completion_tokens_details", None)
    LAST_CALL.clear()
    LAST_CALL.update(retries=attempt, finish_reason=resp.choices[0].finish_reason,
                     reasoning_tokens=getattr(details, "reasoning_tokens", None))
    return resp.choices[0].message.content or "", usage.prompt_tokens, usage.completion_tokens
