"""Sliding-window rate limits for the public chat: per visitor per hour/day, and for the whole site per day.

In memory on purpose: one small server process, and a restart forgetting the counts is harmless.
"""
import threading
import time
from collections import deque

HOUR, DAY = 3600, 86400


class RateLimiter:
    """allow(visitor) -> None if the request may go ahead, else a short message for the customer."""

    def __init__(self, per_hour: int, per_day: int, site_per_day: int, clock=time.time) -> None:
        self.per_hour, self.per_day, self.site_per_day, self.clock = per_hour, per_day, site_per_day, clock
        self.visitors: dict[str, deque] = {}
        self.site: deque = deque()
        self.lock = threading.Lock()

    @staticmethod
    def _trim(times: deque, now: float) -> None:
        while times and times[0] <= now - DAY:
            times.popleft()

    def allow(self, visitor: str) -> str | None:
        now = self.clock()
        with self.lock:
            self._trim(self.site, now)
            mine = self.visitors.setdefault(visitor, deque())
            self._trim(mine, now)
            if len(self.site) >= self.site_per_day:
                return "Brew Buddy has answered a lot of questions today. Please try again tomorrow."
            if len(mine) >= self.per_day:
                return "You've reached today's question limit. Please try again tomorrow."
            if sum(1 for t in mine if t > now - HOUR) >= self.per_hour:
                return "You're asking quickly! Please wait a few minutes and try again."
            mine.append(now)
            self.site.append(now)
            return None
