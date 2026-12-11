"""Public chat rate limits: per visitor per hour and day, and the whole site per day."""
from brewbuddy.ratelimit import DAY, HOUR, RateLimiter


def make(per_hour=2, per_day=3, site=4):
    now = [1_000_000.0]
    return RateLimiter(per_hour, per_day, site, clock=lambda: now[0]), now


def test_per_visitor_hour_then_day():
    rl, now = make()
    assert rl.allow("a") is None and rl.allow("a") is None
    assert "wait a few minutes" in rl.allow("a")          # 3rd in the same hour
    now[0] += HOUR + 1
    assert rl.allow("a") is None                          # new hour: 3rd of the day
    assert "today's question limit" in rl.allow("a")      # 4th of the day
    now[0] += DAY
    assert rl.allow("a") is None                          # next day: fresh


def test_site_cap_and_visitors_are_separate():
    rl, _ = make(per_hour=5, per_day=5, site=3)
    assert rl.allow("a") is None and rl.allow("b") is None and rl.allow("c") is None
    assert "a lot of questions today" in rl.allow("d")    # whole site capped


def test_refused_requests_are_not_counted():
    rl, _ = make(per_hour=1, per_day=5, site=10)
    assert rl.allow("a") is None
    assert rl.allow("a") is not None and rl.allow("a") is not None
    assert len(rl.site) == 1
