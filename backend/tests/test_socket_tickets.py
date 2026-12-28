"""Single-use WebSocket tickets for Bearer (mobile) sessions, alongside the unchanged cookie sockets."""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from starlette.websockets import WebSocketDisconnect

from app.auth.config import get_settings
from app.main import app
from app.models import RoomMember
from app.services import room_study, socket_tickets
from app.services.socket_tickets import TicketLimit, TicketStore
from conftest import deck
from test_study_rooms import PASSWORD, answer_for, join, make_room, make_users, sign_in, wait_for_state

NOTIFICATIONS = '/api/rooms/notifications/live'


def mobile(name):
    """A native-style client: Bearer header, no cookies, no CSRF token."""
    response = TestClient(app).post('/api/auth/mobile/login', json={'email': f'{name}@example.com', 'password': PASSWORD})
    assert response.status_code == 200, response.text
    app_client = TestClient(app)
    app_client.headers['Authorization'] = 'Bearer ' + response.json()['session_token']
    return app_client


def ticket(client, room_path=None):
    body = {'room_id': room_path.rsplit('/', 1)[1]} if room_path else {}
    response = client.post('/api/rooms/live-ticket', json=body)
    assert response.status_code == 200, response.text
    assert response.json()['expires_in'] == 30
    return response.json()['ticket']


def rejected(client, url, headers=None):
    with pytest.raises(WebSocketDisconnect) as closed, client.websocket_connect(url, headers=headers or {}):
        pass
    return closed.value.code


def test_store_tickets_are_single_use_scoped_expiring_and_bounded():
    now = [100.0]
    store = TicketStore(clock=lambda: now[0])
    raw = store.issue('session-a', 'notifications')
    assert store.redeem(raw, 'room:x') is None  # wrong scope still consumes it
    assert store.redeem(raw, 'notifications') is None
    raw = store.issue('session-a', 'notifications')
    assert store.redeem(raw, 'notifications') == 'session-a'
    assert store.redeem(raw, 'notifications') is None  # replay
    raw = store.issue('session-a', 'notifications')
    now[0] += socket_tickets.TTL
    assert store.redeem(raw, 'notifications') is None  # expired
    for _ in range(socket_tickets.PER_SESSION):
        store.issue('session-b', 'notifications')
    with pytest.raises(TicketLimit):
        store.issue('session-b', 'notifications')
    store.issue('session-c', 'notifications')  # another session is unaffected
    assert store.redeem(None, 'notifications') is None and store.redeem('x' * 129, 'notifications') is None


def test_only_bearer_sessions_get_tickets_and_only_for_their_rooms(anonymous_client):
    make_users(anonymous_client, ('alice', 'bob', 'carol'), [('alice', 'bob')])
    alice_web, carol_app = sign_in('alice'), mobile('carol')
    path = make_room(alice_web)
    assert anonymous_client.post('/api/rooms/live-ticket', json={}).status_code == 401
    assert alice_web.post('/api/rooms/live-ticket', json={}).status_code == 403  # cookies keep using cookies
    assert carol_app.post('/api/rooms/live-ticket', json={'room_id': path.rsplit('/', 1)[1]}).status_code == 404
    assert carol_app.post('/api/rooms/live-ticket', json={'extra': 1}).status_code == 422
    ticket(carol_app)  # notifications are allowed for any signed-in app


def test_notification_socket_accepts_a_ticket_once_and_never_the_session_token(anonymous_client):
    make_users(anonymous_client, ('alice', 'bob'), [('alice', 'bob')])
    alice_web, bob_app = sign_in('alice'), mobile('bob')
    raw = ticket(bob_app)
    with anonymous_client.websocket_connect(f'{NOTIFICATIONS}?ticket={raw}') as live:  # native: no Origin
        assert live.receive_json() == {'invites': [], 'rooms': []}
        path = make_room(alice_web)
        assert live.receive_json()['invites'][0]['room_id'] == path.rsplit('/', 1)[1]
    assert rejected(anonymous_client, f'{NOTIFICATIONS}?ticket={raw}') == 1008  # replay
    session_token = bob_app.headers['Authorization'].split(' ', 1)[1]
    assert rejected(anonymous_client, f'{NOTIFICATIONS}?ticket={session_token}') == 1008
    assert rejected(anonymous_client, NOTIFICATIONS) == 1008
    untrusted = {'origin': 'https://invalid.example'}
    assert rejected(anonymous_client, f'{NOTIFICATIONS}?ticket={ticket(bob_app)}', untrusted) == 1008
    trusted = {'origin': 'http://testserver'}
    # More foreground cycles than the simultaneous per-user limit must still work.
    for _ in range(5):
        with anonymous_client.websocket_connect(f'{NOTIFICATIONS}?ticket={ticket(bob_app)}', headers=trusted) as live:
            assert live.receive_json()['invites']
        assert not app.state.room_engine.notification_subscribers


def test_room_ticket_is_scoped_to_its_room_and_marks_the_member_connected(anonymous_client):
    make_users(anonymous_client, ('alice', 'bob', 'carol'), [('alice', 'bob'), ('alice', 'carol')])
    alice_web, bob_app = sign_in('alice'), mobile('bob')
    first, second = make_room(alice_web), make_room(alice_web, 'carol')  # a pending lobby is reused per guest
    assert first != second
    assert join(bob_app, first).status_code == 204
    assert alice_web.post(second + '/invite', json={'username': 'bob'}).status_code == 204
    assert join(bob_app, second).status_code == 204
    assert rejected(anonymous_client, f'{second}/live?ticket={ticket(bob_app, first)}') == 1008
    assert rejected(anonymous_client, f'{first}/live?ticket={ticket(bob_app)}') == 1008  # notification ticket
    room_id = first.rsplit('/', 1)[1]
    with anonymous_client.factory.begin() as db:
        db.get(RoomMember, (room_id, bob_app.get('/api/auth/me').json()['id'])).disconnected_at = room_study.utcnow()
    with anonymous_client.websocket_connect(f'{first}/live?ticket={ticket(bob_app, first)}') as live:
        view = live.receive_json()
        assert [person['connected'] for person in view['participants'] if person['you']] == [True]
        assert bob_app.post(first + '/ready', json={'ready': True}).status_code == 204
    with anonymous_client.factory() as db:  # leaving the socket records the disconnect, as for browsers
        assert db.get(RoomMember, (room_id, bob_app.get('/api/auth/me').json()['id'])).disconnected_at is not None


def test_revoked_session_closes_an_open_ticket_socket_and_blocks_unused_tickets(anonymous_client):
    make_users(anonymous_client, ('alice', 'bob'), [('alice', 'bob')])
    alice_web, bob_app = sign_in('alice'), mobile('bob')
    path = make_room(alice_web)
    assert join(bob_app, path).status_code == 204
    spare = ticket(bob_app, path)
    with anonymous_client.websocket_connect(f'{path}/live?ticket={ticket(bob_app, path)}') as live:
        live.receive_json()
        assert bob_app.post('/api/auth/logout').status_code == 204
        with pytest.raises(WebSocketDisconnect) as closed:
            while True:
                live.receive_json()
        assert closed.value.code == 1008
    assert rejected(anonymous_client, f'{path}/live?ticket={spare}') == 1008  # session gone: ticket is useless


def test_web_and_app_players_share_one_room_session(anonymous_client, monkeypatch):
    async def generate(card_id, user, **kwargs):
        return ['Distractor one', 'Distractor two', 'Distractor three']
    monkeypatch.setattr(room_study, 'get_or_generate_distractors', generate)
    make_users(anonymous_client, ('alice', 'bob'), [('alice', 'bob')])
    alice_web, bob_app = sign_in('alice'), mobile('bob')
    path = make_room(alice_web)
    assert join(bob_app, path).status_code == 204
    cookie = get_settings().cookie_name
    browser = {'origin': 'http://testserver', 'cookie': cookie + '=' + alice_web.cookies[cookie]}
    with anonymous_client.websocket_connect(path + '/live', headers=browser) as web_live, \
            anonymous_client.websocket_connect(f'{path}/live?ticket={ticket(bob_app, path)}') as app_live:
        assert web_live.receive_json()['is_host'] and not app_live.receive_json()['is_host']
        assert alice_web.patch(path + '/settings', json={'deck_id': deck(alice_web, 1), 'mode': 'challenge', 'share_private': True}).status_code == 204
        assert bob_app.post(path + '/ready', json={'ready': True}).status_code == 204
        assert bob_app.post(path + '/start').status_code == 403  # host controls stay with the host
        assert alice_web.post(path + '/start').status_code == 204
        view = wait_for_state(bob_app, path, 'question')
        option = view['question']['options'][0]['id']
        assert bob_app.post(path + '/answer', json=answer_for(view, option)).status_code == 204
        assert alice_web.post(path + '/answer', json=answer_for(view, option)).status_code == 204
        results = wait_for_state(alice_web, path, 'results')
        assert {row['username'] for row in results['results']} == {'alice', 'bob'}
        assert bob_app.post(path + '/chat', json={'text': 'gg from the app'}).status_code == 204
        assert wait_for_state(alice_web, path, 'results')['chat'][-1]['text'] == 'gg from the app'
    with anonymous_client.factory() as db:
        assert len(list(db.scalars(select(RoomMember)))) == 2


def test_session_expiry_closes_an_open_ticket_socket(anonymous_client):
    from datetime import timedelta
    from app.auth.service import hash_token
    from app.models import AuthSession
    make_users(anonymous_client, ('alice', 'bob'), [('alice', 'bob')])
    alice_web, bob_app = sign_in('alice'), mobile('bob')
    path = make_room(alice_web)
    assert join(bob_app, path).status_code == 204
    token_hash = hash_token(bob_app.headers['Authorization'].split(' ', 1)[1])
    with anonymous_client.websocket_connect(f'{path}/live?ticket={ticket(bob_app, path)}') as live:
        live.receive_json()
        with anonymous_client.factory.begin() as db:
            db.get(AuthSession, token_hash).expires_at = room_study.utcnow() - timedelta(seconds=1)
        with pytest.raises(WebSocketDisconnect) as closed:
            while True:
                live.receive_json()
        assert closed.value.code == 1008


def test_ticket_sockets_respect_the_per_user_connection_limit(anonymous_client):
    from contextlib import ExitStack
    make_users(anonymous_client, ('alice', 'bob'), [('alice', 'bob')])
    alice_web, bob_app = sign_in('alice'), mobile('bob')
    path = make_room(alice_web)
    assert join(bob_app, path).status_code == 204
    with ExitStack() as stack:
        for _ in range(4):
            stack.enter_context(anonymous_client.websocket_connect(f'{path}/live?ticket={ticket(bob_app, path)}')).receive_json()
        assert rejected(anonymous_client, f'{path}/live?ticket={ticket(bob_app, path)}') == 1013
    with anonymous_client.websocket_connect(f'{path}/live?ticket={ticket(bob_app, path)}') as live:  # freed again
        assert live.receive_json()['code']
