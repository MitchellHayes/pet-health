"""Checking the secrets that let callers in without signing in."""

import hmac

from sqlalchemy.orm import Session, sessionmaker

from pet_health.models import CalendarFeed


def matches(candidate: str, expected: str) -> bool:
    """Compares in constant time. An empty value never matches, so unset secrets let nobody in."""
    if not candidate or not expected:
        return False
    return hmac.compare_digest(candidate.encode(), expected.encode())


def calendar_secret_ok(sessions: sessionmaker[Session], candidate: str) -> bool:
    with sessions() as session:
        feed = session.get(CalendarFeed, 1)
        return feed is not None and matches(candidate, feed.secret)
