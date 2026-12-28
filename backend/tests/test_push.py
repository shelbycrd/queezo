"""App push tokens, room-invitation pushes, schema V11 and WebSocket ticket log redaction."""
import logging

from sqlalchemy import select

from app.logging_filters import TicketRedaction
from app.models import PushToken
from app.services import push
from test_socket_tickets import mobile
from test_study_rooms import make_room, make_users, sign_in

TOKEN = 'ExponentPushToken[abcdefghijklmnopqrstuv]'


def tokens(client):
    with client.factory() as db:
        return list(db.execute(select(PushToken.token, PushToken.platform)).all())


def test_tokens_are_per_app_session_validated_and_removed_with_the_session(anonymous_client):
    make_users(anonymous_client, ('alice', 'bob'))
    alice_web, alice_app, bob_app = sign_in('alice'), mobile('alice'), mobile('bob')
    assert anonymous_client.put('/api/push/token', json={'token': TOKEN, 'platform': 'ios'}).status_code == 401
    assert alice_web.put('/api/push/token', json={'token': TOKEN, 'platform': 'ios'}).status_code == 403
    assert alice_app.put('/api/push/token', json={'token': 'not-a-token-at-all-xx', 'platform': 'ios'}).status_code == 422
    assert alice_app.put('/api/push/token', json={'token': TOKEN, 'platform': 'web'}).status_code == 422
    assert alice_app.put('/api/push/token', json={'token': TOKEN, 'platform': 'ios'}).status_code == 204
    assert alice_app.put('/api/push/token', json={'token': TOKEN, 'platform': 'ios'}).status_code == 204  # idempotent
    assert tokens(anonymous_client) == [(TOKEN, 'ios')]
    # The same device signs in to another account: the token moves, so alice no longer receives pushes.
    assert bob_app.put('/api/push/token', json={'token': TOKEN, 'platform': 'android'}).status_code == 204
    assert tokens(anonymous_client) == [(TOKEN, 'android')]
    assert bob_app.delete('/api/push/token').status_code == 204
    assert tokens(anonymous_client) == []
    assert alice_app.put('/api/push/token', json={'token': TOKEN, 'platform': 'ios'}).status_code == 204
    assert alice_app.post('/api/auth/logout').status_code == 204  # Session row deleted: token cascades.
    assert tokens(anonymous_client) == []


def test_invitations_push_to_the_recipient_only_and_drop_unregistered_tokens(anonymous_client, monkeypatch):
    sent = []

    async def fake_post(messages):
        sent.extend(messages)
        return [{'status': 'error', 'details': {'error': 'DeviceNotRegistered'}} if 'stale' in message['to'] else {'status': 'ok', 'id': 'x'}
                for message in messages]
    monkeypatch.setattr(push, 'post_messages', fake_post)
    make_users(anonymous_client, ('alice', 'bob', 'carol'), [('alice', 'bob'), ('alice', 'carol')])
    alice_web, bob_app, bob_phone2, carol_app = sign_in('alice'), mobile('bob'), mobile('bob'), mobile('carol')
    stale = 'ExponentPushToken[stale_device_tokenxxxx]'
    assert bob_app.put('/api/push/token', json={'token': TOKEN, 'platform': 'ios'}).status_code == 204
    assert bob_phone2.put('/api/push/token', json={'token': stale, 'platform': 'android'}).status_code == 204
    assert carol_app.put('/api/push/token', json={'token': 'ExponentPushToken[carol_device_tokenxxx]', 'platform': 'ios'}).status_code == 204

    monkeypatch.setenv('EXPO_PUSH_ENABLED', 'false')
    path = make_room(alice_web, 'carol')  # Disabled by default: nothing leaves the server.
    assert sent == []

    monkeypatch.setenv('EXPO_PUSH_ENABLED', 'true')
    assert alice_web.post(path + '/invite', json={'username': 'bob'}).status_code == 204
    assert sorted(message['to'] for message in sent) == sorted([TOKEN, stale])  # Both of bob's devices, not carol's.
    for message in sent:
        assert message['data'] == {'type': 'room_invite'}
        assert message['title'] == 'Study room invitation'
        assert message['body'] == 'Open Queezo to check your invitations.'
        assert message['channelId'] == 'room-invites'
    # The token Expo reported as DeviceNotRegistered was removed; the others stay.
    assert sorted(tokens(anonymous_client)) == sorted([(TOKEN, 'ios'), ('ExponentPushToken[carol_device_tokenxxx]', 'ios')])


def test_failed_delivery_is_logged_without_tokens(anonymous_client, monkeypatch, caplog):
    import httpx

    async def broken(messages):
        raise httpx.ConnectError('offline')
    monkeypatch.setattr(push, 'post_messages', broken)
    monkeypatch.setenv('EXPO_PUSH_ENABLED', 'true')
    make_users(anonymous_client, ('alice', 'bob'), [('alice', 'bob')])
    alice_web, bob_app = sign_in('alice'), mobile('bob')
    assert bob_app.put('/api/push/token', json={'token': TOKEN, 'platform': 'ios'}).status_code == 204
    with caplog.at_level(logging.WARNING, logger='app.services.push'):
        assert alice_web.post('/api/rooms', json={'username': 'bob'}).status_code == 201
    assert 'delivery failed' in caplog.text and 'ExponentPushToken' not in caplog.text
    assert tokens(anonymous_client) == [(TOKEN, 'ios')]  # Kept: a network failure is not an unregistered device.


def test_schema_v10_databases_gain_push_tokens(tmp_path):
    from app.database import SCHEMA_VERSION, init_database, make_engine
    engine = make_engine(f"sqlite:///{(tmp_path / 'old.db').as_posix()}")
    init_database(engine)
    with engine.begin() as connection:
        connection.exec_driver_sql('DROP TABLE push_tokens')
        connection.exec_driver_sql('PRAGMA user_version=10')
    init_database(engine)
    with engine.connect() as connection:
        assert SCHEMA_VERSION == 11
        assert connection.exec_driver_sql('PRAGMA user_version').scalar_one() == 11
        assert connection.exec_driver_sql("SELECT 1 FROM sqlite_schema WHERE name='push_tokens'").first()
    engine.dispose()


def test_ticket_values_are_redacted_from_uvicorn_log_lines():
    record = logging.LogRecord('uvicorn.error', logging.INFO, __file__, 1, '%s - "WebSocket %s" [accepted]',
                               ('127.0.0.1:5000', '/api/rooms/abc/live?ticket=SECRET-value_123&x=1'), None)
    assert TicketRedaction().filter(record)
    assert record.getMessage() == '127.0.0.1:5000 - "WebSocket /api/rooms/abc/live?ticket=[redacted]&x=1" [accepted]'
    plain = logging.LogRecord('uvicorn.error', logging.INFO, __file__, 1, 'Started server process [%d]', (1,), None)
    assert TicketRedaction().filter(plain) and plain.getMessage() == 'Started server process [1]'
    from app.main import app  # noqa: F401  Importing the app installs the filter.
    assert any(isinstance(item, TicketRedaction) for item in logging.getLogger('uvicorn.error').filters)
