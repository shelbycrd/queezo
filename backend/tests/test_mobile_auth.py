"""Bearer (mobile) session authentication alongside the existing cookie sessions."""
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.auth.config import get_settings
from app.auth.service import SESSION_SECONDS, create_user, hash_token
from app.gwa.main import app as gwa_app
from app.main import app
from app.models import AuthSession, User, utcnow

PASSWORD = 'An-example-password-42!'
EMAIL = 'learner@example.com'
OWNER = 'owner@example.com'
OWNER_PASSWORD = 'correct horse battery staple'
GWA = {'courses': [{'units': 3, 'grade': 1.5}]}


def provision(client, email=EMAIL, password=PASSWORD):
    with client.factory() as db:
        user = create_user(db, email, password)
        db.commit()
        return user.id


def mobile_login(client, email=EMAIL, password=PASSWORD, **kwargs):
    return client.post('/api/auth/mobile/login', json={'email': email, 'password': password}, **kwargs)


def bearer(token):
    return {'Authorization': f'Bearer {token}'}


def session_token(client, email=EMAIL, password=PASSWORD):
    response = mobile_login(client, email, password)
    assert response.status_code == 200, response.text
    return response.json()['session_token']


def web_client(client, email=EMAIL):
    """A separate browser-style client holding a cookie session and its CSRF header."""
    browser = TestClient(app)
    response = browser.post('/api/auth/login', json={'email': email, 'password': PASSWORD},
                            headers={'Origin': 'http://testserver'})
    assert response.status_code == 200, response.text
    browser.headers['X-CSRF-Token'] = response.json()['csrf_token']
    return browser


def session_count(client):
    with client.factory() as db:
        return db.scalar(select(func.count()).select_from(AuthSession))


# --- Existing web behaviour is unchanged ---------------------------------------------------------

def test_web_cookie_session_still_requires_csrf_and_ignores_client_header(client):
    del client.headers['X-CSRF-Token']
    assert client.post('/api/decks', json={'title': 'No token'}).status_code == 403
    # A client-identification header must never relax the cookie checks.
    assert client.post('/api/decks', json={'title': 'Spoof'}, headers={'X-Queezo-Client': 'mobile'}).status_code == 403
    client.headers['X-CSRF-Token'] = client.csrf_token
    assert client.post('/api/decks', json={'title': 'Fine'}).status_code == 201


def test_web_login_still_sets_cookie_and_csrf_token(anonymous_client):
    provision(anonymous_client)
    response = anonymous_client.post('/api/auth/login', json={'email': EMAIL, 'password': PASSWORD})
    assert response.status_code == 200
    assert 'HttpOnly' in response.headers['set-cookie']
    assert response.json()['csrf_token']
    assert 'session_token' not in response.json()


def test_cookie_requests_cannot_use_bearer_exemption_via_origin_or_fetch_metadata(client):
    del client.headers['X-CSRF-Token']
    response = client.post('/api/decks', json={'title': 'x'}, headers={'Origin': 'http://evil.example'})
    assert response.status_code == 403


# --- Mobile login, signup, validation, logout ----------------------------------------------------

def test_mobile_login_returns_token_without_cookie_and_stores_only_the_hash(anonymous_client):
    provision(anonymous_client)
    response = mobile_login(anonymous_client)
    assert response.status_code == 200, response.text
    body = response.json()
    assert set(body) == {'token_type', 'session_token', 'expires_at', 'expires_in', 'user'}
    assert body['token_type'] == 'Bearer' and body['expires_in'] == SESSION_SECONDS
    assert body['expires_at'].endswith('Z')
    assert 'csrf_token' not in body['user'] and 'password' not in response.text
    assert 'set-cookie' not in response.headers
    assert response.headers['cache-control'] == 'no-store'
    token = body['session_token']
    with anonymous_client.factory() as db:
        record = db.get(AuthSession, hash_token(token))
        assert record is not None and (record.expires_at - record.created_at).total_seconds() == SESSION_SECONDS
        assert token not in {row for row in db.scalars(select(AuthSession.token_hash))}


def test_mobile_login_rejects_bad_credentials_and_keeps_throttles(anonymous_client):
    provision(anonymous_client)
    for _ in range(5):
        assert mobile_login(anonymous_client, password='wrong-password-123').status_code == 401
    assert mobile_login(anonymous_client).status_code == 429
    # The shared limiter also blocks the web endpoint for this email and address.
    assert anonymous_client.post('/api/auth/login', json={'email': EMAIL, 'password': PASSWORD}).status_code == 429


def test_mobile_login_applies_origin_check_and_suspension(anonymous_client):
    user_id = provision(anonymous_client)
    assert mobile_login(anonymous_client, headers={'Origin': 'http://evil.example'}).status_code == 403
    with anonymous_client.factory() as db:
        db.get(User, user_id).suspended_at = utcnow()
        db.commit()
    assert mobile_login(anonymous_client).status_code == 401


def test_mobile_session_validation_and_bearer_writes_need_no_csrf(anonymous_client):
    provision(anonymous_client)
    token = session_token(anonymous_client)
    me = anonymous_client.get('/api/auth/me', headers=bearer(token))
    assert me.status_code == 200
    assert me.json()['email'] == EMAIL and 'csrf_token' not in me.json() and me.json()['expires_at'].endswith('Z')
    assert anonymous_client.cookies.get('queezo_session') is None
    created = anonymous_client.post('/api/decks', json={'title': 'Mobile deck'}, headers=bearer(token))
    assert created.status_code == 201, created.text
    # Bearer requests still honour the Origin allow-list when a browser-style Origin is present.
    blocked = anonymous_client.post('/api/decks', json={'title': 'x'},
                                    headers={**bearer(token), 'Origin': 'http://evil.example'})
    assert blocked.status_code == 403


def test_bearer_scheme_is_case_insensitive_and_other_schemes_are_ignored(anonymous_client):
    provision(anonymous_client)
    token = session_token(anonymous_client)
    assert anonymous_client.get('/api/auth/me', headers={'Authorization': f'bearer {token}'}).status_code == 200
    assert anonymous_client.get('/api/auth/me', headers={'Authorization': f'Basic {token}'}).status_code == 401


@pytest.mark.parametrize('header', ['Bearer', 'Bearer ', 'Bearer short', 'Bearer ' + 'a' * 200,
                                    'Bearer ' + 'a' * 43, 'Bearer a b', 'Token abc'])
def test_malformed_and_unknown_tokens_are_rejected(anonymous_client, header):
    provision(anonymous_client)
    assert anonymous_client.get('/api/auth/me', headers={'Authorization': header}).status_code == 401
    assert anonymous_client.post('/api/decks', json={'title': 'x'}, headers={'Authorization': header}).status_code == 401


def test_expired_revoked_and_suspended_tokens_are_rejected(anonymous_client):
    user_id = provision(anonymous_client)
    expired, revoked, suspended = (session_token(anonymous_client) for _ in range(3))
    # Each login above may be throttled by pair; re-enable by clearing buckets.
    with anonymous_client.factory() as db:
        db.get(AuthSession, hash_token(expired)).expires_at = utcnow() - timedelta(seconds=1)
        db.delete(db.get(AuthSession, hash_token(revoked)))
        db.commit()
    assert anonymous_client.get('/api/auth/me', headers=bearer(expired)).status_code == 401
    assert anonymous_client.get('/api/auth/me', headers=bearer(revoked)).status_code == 401
    assert anonymous_client.get('/api/auth/me', headers=bearer(suspended)).status_code == 200
    with anonymous_client.factory() as db:
        db.get(User, user_id).suspended_at = utcnow()
        db.commit()
    assert anonymous_client.get('/api/auth/me', headers=bearer(suspended)).status_code == 401


def test_bearer_logout_revokes_only_that_session_and_sets_no_cookie(anonymous_client):
    provision(anonymous_client)
    first, second = session_token(anonymous_client), session_token(anonymous_client)
    response = anonymous_client.post('/api/auth/logout', headers=bearer(first))
    assert response.status_code == 204 and 'set-cookie' not in response.headers
    assert anonymous_client.get('/api/auth/me', headers=bearer(first)).status_code == 401
    assert anonymous_client.get('/api/auth/me', headers=bearer(second)).status_code == 200
    assert anonymous_client.post('/api/auth/logout').status_code == 401


def test_mobile_login_with_previous_bearer_replaces_that_session(anonymous_client):
    provision(anonymous_client)
    first = session_token(anonymous_client)
    response = mobile_login(anonymous_client, headers=bearer(first))
    assert response.status_code == 200
    assert anonymous_client.get('/api/auth/me', headers=bearer(first)).status_code == 401
    assert anonymous_client.get('/api/auth/me', headers=bearer(response.json()['session_token'])).status_code == 200


# --- Mobile signup -------------------------------------------------------------------------------

SIGNUP = dict(display_name='Mobile Friend', username='mobile_friend', email='mobile@example.com',
              password='QuietCloud!73Maple', confirm_password='QuietCloud!73Maple')


def test_mobile_signup_returns_session_token_without_cookie(anonymous_client):
    response = anonymous_client.post('/api/auth/mobile/signup', json=SIGNUP)
    assert response.status_code == 201, response.text
    body = response.json()
    assert body['user']['username'] == 'mobile_friend' and 'set-cookie' not in response.headers
    assert anonymous_client.get('/api/auth/me', headers=bearer(body['session_token'])).status_code == 200
    duplicate = anonymous_client.post('/api/auth/mobile/signup', json=SIGNUP)
    assert duplicate.status_code == 409
    assert anonymous_client.post('/api/auth/mobile/signup', json={**SIGNUP, 'username': 'other_one',
        'email': 'other@example.com', 'confirm_password': 'different-password-1'}).status_code == 422


def test_mobile_signup_respects_closed_public_signup(anonymous_client, monkeypatch):
    monkeypatch.setenv('AUTH_PUBLIC_SIGNUP', 'false')
    get_settings.cache_clear()
    response = anonymous_client.post('/api/auth/mobile/signup', json=SIGNUP)
    assert response.status_code == 403
    with anonymous_client.factory() as db:
        assert db.scalar(select(func.count()).select_from(User)) == 0


def test_signup_attempts_share_one_ip_limit_across_web_and_mobile(anonymous_client):
    for index in range(10):
        path = '/api/auth/signup' if index % 2 else '/api/auth/mobile/signup'
        assert anonymous_client.post(path, json={**SIGNUP, 'username': f'user_{index}',
                                                 'email': f'u{index}@example.com'}).status_code == 201
    assert anonymous_client.post('/api/auth/mobile/signup', json=SIGNUP).status_code == 429


# --- Mixed credentials ---------------------------------------------------------------------------

def test_requests_with_cookie_and_bearer_are_rejected_as_ambiguous(client):
    token = session_token(client, OWNER, OWNER_PASSWORD)
    client.cookies.set('queezo_session', client.cookies.get('queezo_session') or 'x' * 43)
    for response in (client.get('/api/auth/me', headers=bearer(token)),
                     client.post('/api/decks', json={'title': 'x'}, headers=bearer(token)),
                     client.post('/api/auth/logout', headers=bearer(token))):
        assert response.status_code == 400
        assert 'not both' in response.json()['error']['message']
    # Neither session was touched by the rejected requests.
    assert client.get('/api/auth/me').status_code == 200
    assert TestClient(app).get('/api/auth/me', headers=bearer(token)).status_code == 200


def test_cookie_plus_bearer_is_rejected_even_when_the_bearer_token_is_invalid(client):
    assert client.get('/api/auth/me', headers=bearer('x' * 43)).status_code == 400


def test_gwa_rejects_mixed_credentials(client):
    token = session_token(client, OWNER, OWNER_PASSWORD)
    with TestClient(gwa_app) as calculator:
        calculator.cookies.update(client.cookies)
        assert calculator.post('/api/gwa/calculate', json=GWA, headers=bearer(token)).status_code == 400


# --- Password change and revocation --------------------------------------------------------------

def test_bearer_password_change_revokes_every_session_and_sets_no_cookie(anonymous_client):
    provision(anonymous_client)
    mobile_a, mobile_b = session_token(anonymous_client), session_token(anonymous_client)
    browser = web_client(anonymous_client)
    new_password = 'A-brand-new-password-99'
    response = anonymous_client.post('/api/auth/password', headers=bearer(mobile_a), json={
        'current_password': PASSWORD, 'new_password': new_password, 'confirm_password': new_password})
    assert response.status_code == 200, response.text
    assert 'set-cookie' not in response.headers
    assert session_count(anonymous_client) == 0
    assert anonymous_client.get('/api/auth/me', headers=bearer(mobile_a)).status_code == 401
    assert anonymous_client.get('/api/auth/me', headers=bearer(mobile_b)).status_code == 401
    assert browser.get('/api/auth/me').status_code == 401
    assert mobile_login(anonymous_client, password=PASSWORD).status_code == 401
    assert mobile_login(anonymous_client, password=new_password).status_code == 200


def test_wrong_current_password_keeps_bearer_session(anonymous_client):
    provision(anonymous_client)
    token = session_token(anonymous_client)
    response = anonymous_client.post('/api/auth/password', headers=bearer(token), json={
        'current_password': 'wrong-password-123', 'new_password': 'A-brand-new-password-99',
        'confirm_password': 'A-brand-new-password-99'})
    assert response.status_code == 422
    assert anonymous_client.get('/api/auth/me', headers=bearer(token)).status_code == 200


def test_web_password_change_revokes_bearer_sessions_and_clears_cookie(anonymous_client):
    provision(anonymous_client)
    token = session_token(anonymous_client)
    browser = web_client(anonymous_client)
    new_password = 'A-brand-new-password-99'
    response = browser.post('/api/auth/password', json={
        'current_password': PASSWORD, 'new_password': new_password, 'confirm_password': new_password})
    assert response.status_code == 200 and 'queezo_session' in response.headers['set-cookie']
    assert anonymous_client.get('/api/auth/me', headers=bearer(token)).status_code == 401


# --- Concurrent sessions, ownership, GWA ---------------------------------------------------------

def test_web_and_mobile_sessions_coexist_and_share_data(anonymous_client):
    provision(anonymous_client)
    first, second = session_token(anonymous_client), session_token(anonymous_client)
    browser = web_client(anonymous_client)
    assert session_count(anonymous_client) == 3
    created = anonymous_client.post('/api/decks', json={'title': 'Shared'}, headers=bearer(first)).json()
    assert [d['id'] for d in anonymous_client.get('/api/decks', headers=bearer(second)).json()] == [created['id']]
    assert [d['id'] for d in browser.get('/api/decks').json()] == [created['id']]
    assert browser.post('/api/auth/logout').status_code == 204
    assert anonymous_client.get('/api/auth/me', headers=bearer(first)).status_code == 200
    assert anonymous_client.get('/api/auth/me', headers=bearer(second)).status_code == 200


def test_bearer_users_cannot_reach_each_others_resources(anonymous_client):
    provision(anonymous_client)
    provision(anonymous_client, 'other@example.com')
    owner, other = session_token(anonymous_client), session_token(anonymous_client, 'other@example.com')
    deck_id = anonymous_client.post('/api/decks', json={'title': 'Private'}, headers=bearer(owner)).json()['id']
    assert anonymous_client.get('/api/decks', headers=bearer(other)).json() == []
    for method, path in (('get', f'/api/decks/{deck_id}'), ('delete', f'/api/decks/{deck_id}'),
                         ('get', f'/api/decks/{deck_id}/cards')):
        assert getattr(anonymous_client, method)(path, headers=bearer(other)).status_code == 404
    assert anonymous_client.get(f'/api/decks/{deck_id}', headers=bearer(owner)).status_code == 200
    assert anonymous_client.get('/api/decks').status_code == 401


def test_gwa_accepts_bearer_without_csrf_and_still_requires_authentication(anonymous_client):
    provision(anonymous_client)
    token = session_token(anonymous_client)
    with TestClient(gwa_app) as calculator:
        assert calculator.post('/api/gwa/calculate', json=GWA).status_code == 401
        assert calculator.post('/api/gwa/calculate', json=GWA, headers=bearer('x' * 43)).status_code == 401
        response = calculator.post('/api/gwa/calculate', json=GWA, headers=bearer(token))
        assert response.status_code == 200, response.text
        assert response.json()['gwa'] == 1.5


# --- Host validation and development networking --------------------------------------------------

TUNNEL = 'https://queezo-dev.example.com'


def configure(monkeypatch, environment, origins, secure):
    monkeypatch.setenv('AUTH_ENV', environment)
    monkeypatch.setenv('AUTH_COOKIE_SECURE', secure)
    monkeypatch.setenv('AUTH_TRUSTED_ORIGINS', origins)
    get_settings.cache_clear()


def test_production_still_rejects_untrusted_hosts_but_accepts_the_public_host(anonymous_client, monkeypatch):
    configure(monkeypatch, 'production', TUNNEL, 'true')
    assert anonymous_client.get('/api/auth/me', headers={'Host': 'attacker.example'}).status_code == 400
    assert anonymous_client.get('/api/auth/me', headers={'Host': 'queezo-dev.example.com'}).status_code == 401
    # Bearer headers do not change host validation.
    assert anonymous_client.get('/api/auth/me', headers={'Host': 'attacker.example', **bearer('x' * 43)}).status_code == 400
    assert anonymous_client.get('/api/health', headers={'Host': 'attacker.example'}).status_code == 200


def test_development_accepts_an_https_tunnel_origin_but_not_arbitrary_http_hosts(monkeypatch):
    configure(monkeypatch, 'development', f'http://localhost:8080,{TUNNEL}', 'false')
    assert TUNNEL in get_settings().trusted_origins
    configure(monkeypatch, 'development', 'http://192.168.1.20:8080', 'false')
    with pytest.raises(ValueError):
        get_settings()
    configure(monkeypatch, 'production', 'http://queezo-dev.example.com', 'true')
    with pytest.raises(ValueError):
        get_settings()
    configure(monkeypatch, 'development', 'https://*.trycloudflare.com', 'false')
    with pytest.raises(ValueError):
        get_settings()


def test_mobile_flow_works_through_a_tunnel_host_in_development(anonymous_client, monkeypatch):
    configure(monkeypatch, 'development', f'http://localhost:8080,{TUNNEL}', 'false')
    provision(anonymous_client)
    headers = {'Host': 'queezo-dev.example.com'}
    response = mobile_login(anonymous_client, headers=headers)
    assert response.status_code == 200
    token = response.json()['session_token']
    assert anonymous_client.get('/api/auth/me', headers={**headers, **bearer(token)}).status_code == 200
