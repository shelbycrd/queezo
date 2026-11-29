from datetime import timedelta

from sqlalchemy import select

from app.models import MultipleChoiceSession, User, utcnow
from tests.test_schedule import other_account


def deck_with_card(client, title='Biology'):
    deck = client.post('/api/decks', json={'title': title, 'visibility': 'private'}).json()
    assert client.post(f"/api/decks/{deck['id']}/cards", json={'front': 'Q', 'back': 'A'}).status_code == 201
    return deck


def items(client):
    response = client.get('/api/continue')
    assert response.status_code == 200, response.text
    return response.json()['items']


def test_empty_without_history(client):
    assert items(client) == []


def test_active_classic_session_is_resumable_with_real_progress(client):
    deck = deck_with_card(client)
    state = client.post(f"/api/decks/{deck['id']}/study").json()
    [entry] = items(client)
    assert entry['deck_id'] == deck['id'] and entry['mode'] == 'classic'
    assert entry['resume']['path'] == f"/study/{state['id']}"
    assert entry['resume']['progress']['done'] == 0
    assert entry['last_studied_at'].endswith('Z')


def test_exited_session_offers_study_again_only(client):
    deck = deck_with_card(client)
    state = client.post(f"/api/decks/{deck['id']}/study").json()
    assert client.post(f"/api/study/{state['id']}/exit").status_code == 200
    [entry] = items(client)
    assert entry['resume'] is None


def test_one_entry_per_deck_and_resumable_wins(client):
    deck = deck_with_card(client)
    first = client.post(f"/api/decks/{deck['id']}/study").json()
    client.post(f"/api/study/{first['id']}/exit")
    second = client.post(f"/api/decks/{deck['id']}/study").json()
    entries = items(client)
    assert len(entries) == 1 and entries[0]['resume']['path'] == f"/study/{second['id']}"


def test_expired_multiple_choice_session_is_not_resumable(client):
    deck = deck_with_card(client)
    with client.factory.begin() as db:
        owner = db.scalar(select(User.id))
        db.add_all([
            MultipleChoiceSession(id='expired-session', owner_id=owner, deck_id=deck['id'], deck_title='Biology',
                                  status='active', prepare_until=utcnow(), expires_at=utcnow() - timedelta(minutes=1)),
        ])
    [entry] = items(client)
    assert entry['mode'] == 'multiple-choice' and entry['resume'] is None
    with client.factory.begin() as db:
        db.add(MultipleChoiceSession(id='live-session', owner_id=owner, deck_id=deck['id'], deck_title='Biology',
                                     status='active', prepare_until=utcnow(), expires_at=utcnow() + timedelta(hours=1)))
    [entry] = items(client)
    assert entry['resume']['path'] == '/multiple-choice/live-session'


def test_other_accounts_and_deleted_decks_never_appear(client):
    other, _ = other_account(client)
    theirs = deck_with_card(other, 'Theirs')
    other.post(f"/api/decks/{theirs['id']}/study")
    assert items(client) == []
    mine = deck_with_card(client)
    client.post(f"/api/decks/{mine['id']}/study")
    assert len(items(client)) == 1
    client.delete(f"/api/decks/{mine['id']}")
    assert items(client) == []
    assert other.get('/api/continue').json()['items'][0]['deck_id'] == theirs['id']
