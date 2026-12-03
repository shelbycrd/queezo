"""Short-lived, single-use WebSocket tickets for Bearer (mobile) sessions.

Browsers authenticate room sockets with the session cookie plus a trusted Origin. Native clients hold a
Bearer token instead, and the long-lived token must never travel in a URL. So a Bearer-authenticated HTTP
request obtains a ticket that:

* is random (256 bits) and stored only as its SHA-256 hash, in process memory;
* names one scope (``room:<id>`` or ``notifications``) and works only for that socket;
* expires after ``TTL`` seconds and is removed on the first redemption attempt, valid or not;
* resolves to the issuing session's token hash, so every check the socket already performs on that session
  (expiry, revocation, suspension, membership, connection limits) still applies on connect and afterwards.

Tickets live in memory because the API runs as a single process (the room engine and its connection
counters already do). A restart simply invalidates outstanding tickets; clients request a new one.
"""
import secrets
import threading
from dataclasses import dataclass
from time import monotonic

from app.auth.service import hash_token

TTL = 30  # seconds
PER_SESSION = 8  # outstanding tickets per session
TOTAL = 2048  # outstanding tickets per process


class TicketLimit(Exception):
    """Too many outstanding tickets; the caller should retry shortly."""


@dataclass(frozen=True)
class _Ticket:
    token_hash: str
    scope: str
    expires: float


class TicketStore:
    def __init__(self, clock=monotonic):
        self._clock = clock
        self._items: dict[str, _Ticket] = {}
        self._lock = threading.Lock()

    def _prune(self, now):
        for key in [key for key, item in self._items.items() if item.expires <= now]:
            del self._items[key]

    def issue(self, token_hash: str, scope: str) -> str:
        now = self._clock()
        with self._lock:
            self._prune(now)
            if (len(self._items) >= TOTAL or
                    sum(item.token_hash == token_hash for item in self._items.values()) >= PER_SESSION):
                raise TicketLimit()
            raw = secrets.token_urlsafe(32)
            self._items[hash_token(raw)] = _Ticket(token_hash, scope, now + TTL)
            return raw

    def redeem(self, raw: str | None, scope: str) -> str | None:
        """Return the session token hash for a valid ticket, consuming it. Any attempt consumes it."""
        if not raw or len(raw) > 128:
            return None
        now = self._clock()
        with self._lock:
            item = self._items.pop(hash_token(raw), None)
        if item is None or item.expires <= now or item.scope != scope:
            return None
        return item.token_hash

    def __len__(self):
        with self._lock:
            return len(self._items)
