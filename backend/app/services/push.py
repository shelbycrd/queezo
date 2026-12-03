"""Remote push notifications for app sessions through the Expo Push Service (room invitations only).

Off unless ``EXPO_PUSH_ENABLED=true``: sending contacts exp.host with the recipient's device token, the
sender's display name and the room code, so operators opt in. ``EXPO_ACCESS_TOKEN`` is sent when set
(required only if "enhanced push security" is enabled for the Expo project). Tokens are never logged.

Delivery is best effort and runs after the write commits (FastAPI background task). Tokens that Expo
reports as ``DeviceNotRegistered`` are deleted. Push receipts (the second, delayed delivery report) are
not polled; a later invitation simply retries the remaining tokens.
"""
import logging
import os
import re

import httpx
from sqlalchemy import delete, select

from app.database import write_transaction
from app.models import AuthSession, PushToken, utcnow

logger = logging.getLogger(__name__)
EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send'
TOKEN = re.compile(r'^Expo(?:nent)?PushToken\[[A-Za-z0-9_-]{10,180}\]$')
BATCH = 100


def enabled():
    return os.getenv('EXPO_PUSH_ENABLED', 'false').strip().lower() == 'true'


def valid_token(value):
    return isinstance(value, str) and TOKEN.fullmatch(value) is not None


def live_tokens(db, user_id):
    """Tokens of the user's unexpired sessions only."""
    return sorted(set(db.scalars(select(PushToken.token).join(AuthSession, AuthSession.token_hash == PushToken.session_hash)
                                 .where(PushToken.user_id == user_id, AuthSession.expires_at > utcnow()))))


async def post_messages(messages):
    """Send to Expo and return its per-message tickets. Replaced in tests."""
    headers = {'Accept': 'application/json', 'Content-Type': 'application/json'}
    if os.getenv('EXPO_ACCESS_TOKEN'):
        headers['Authorization'] = 'Bearer ' + os.environ['EXPO_ACCESS_TOKEN']
    async with httpx.AsyncClient(timeout=10.0, trust_env=False, follow_redirects=False) as client:
        response = await client.post(EXPO_PUSH_URL, json=messages, headers=headers)
        response.raise_for_status()
        return response.json().get('data', [])


async def notify_room_invite(factory, recipient_id, sender_name, room_id, code):
    if not enabled():
        return
    with factory() as db:
        tokens = live_tokens(db, recipient_id)
    if not tokens:
        return
    stale = []
    for start in range(0, len(tokens), BATCH):
        batch = tokens[start:start + BATCH]
        messages = [{
            'to': token, 'title': 'Study room invitation', 'body': f'{sender_name} invited you to study together.',
            'data': {'type': 'room_invite', 'room_id': room_id, 'code': code, 'url': f'queezo://room/{room_id}'},
            'sound': 'default', 'priority': 'high', 'channelId': 'room-invites',
        } for token in batch]
        try:
            tickets = await post_messages(messages)
        except (httpx.HTTPError, ValueError):
            logger.warning('Expo push delivery failed for %s message(s).', len(messages))
            continue
        for token, ticket in zip(batch, tickets):
            if ticket.get('status') == 'error' and (ticket.get('details') or {}).get('error') == 'DeviceNotRegistered':
                stale.append(token)
    if stale:
        with write_transaction(factory) as db:
            db.execute(delete(PushToken).where(PushToken.token.in_(stale)))
        logger.info('Removed %s unregistered push token(s).', len(stale))
