from sqlalchemy import func, select

from app.models import Flashcard, FlashcardDistractorCache
from tests.test_schedule import other_account


def make_deck(client, title='Biology'):
    response = client.post('/api/decks', json={'title': title, 'visibility': 'private'})
    assert response.status_code == 201, response.text
    return response.json()


def add_cards(client, deck, count, prefix='Q'):
    ids = []
    for number in range(count):
        response = client.post(f"/api/decks/{deck['id']}/cards", json={'front': f'{prefix}{number}', 'back': f'A{number}'})
        assert response.status_code == 201, response.text
        ids.append(response.json()['id'])
    return ids


def deck_ids(client, deck):
    return [card['id'] for card in client.get(f"/api/decks/{deck['id']}/cards").json()]


def test_bulk_delete_removes_only_the_selection(client):
    deck = make_deck(client)
    ids = add_cards(client, deck, 4)
    response = client.post('/api/cards/bulk/delete', json={'card_ids': ids[:2]})
    assert response.status_code == 200 and response.json()['deleted'] == 2
    assert deck_ids(client, deck) == ids[2:]


def test_bulk_delete_is_all_or_nothing(client):
    deck = make_deck(client)
    ids = add_cards(client, deck, 3)
    other, _ = other_account(client)
    foreign = add_cards(other, make_deck(other, 'Theirs'), 1)
    assert client.post('/api/cards/bulk/delete', json={'card_ids': [ids[0], foreign[0]]}).status_code == 404
    assert client.post('/api/cards/bulk/delete', json={'card_ids': [ids[0], 999999]}).status_code == 404
    assert deck_ids(client, deck) == ids
    assert deck_ids(other, {'id': other.get('/api/decks').json()[0]['id']}) == foreign


def test_bulk_requests_validate_the_selection(client):
    assert client.post('/api/cards/bulk/delete', json={'card_ids': []}).status_code == 422
    assert client.post('/api/cards/bulk/delete', json={'card_ids': [1, 1]}).status_code == 422
    assert client.post('/api/cards/bulk/delete', json={'card_ids': list(range(1, 152))}).status_code == 422
    assert client.post('/api/cards/bulk/delete', json={'card_ids': [1], 'extra': True}).status_code == 422


def test_bulk_move_keeps_content_and_clears_cached_distractors(client):
    source, target = make_deck(client, 'Source'), make_deck(client, 'Target')
    ids = add_cards(client, source, 3)
    with client.factory.begin() as db:
        db.add(FlashcardDistractorCache(flashcard_id=ids[0], distractors=['x', 'y', 'z'], content_fingerprint='f' * 64,
                                        ollama_model='m', generation_version=1))
    response = client.post('/api/cards/bulk/move', json={'card_ids': ids[:2], 'target_deck_id': target['id']})
    assert response.status_code == 200 and response.json()['moved'] == 2
    assert deck_ids(client, source) == ids[2:]
    moved = client.get(f"/api/decks/{target['id']}/cards").json()
    assert [(c['id'], c['front'], c['back']) for c in moved] == [(ids[0], 'Q0', 'A0'), (ids[1], 'Q1', 'A1')]
    with client.factory() as db:
        assert db.scalar(select(func.count()).select_from(FlashcardDistractorCache)) == 0


def test_bulk_move_rejects_foreign_decks_and_cards(client):
    mine, theirs = make_deck(client), None
    ids = add_cards(client, mine, 2)
    other, _ = other_account(client)
    theirs = make_deck(other, 'Theirs')
    foreign = add_cards(other, theirs, 1)
    assert client.post('/api/cards/bulk/move', json={'card_ids': ids, 'target_deck_id': theirs['id']}).status_code == 404
    spare = make_deck(client, 'Spare')
    assert client.post('/api/cards/bulk/move', json={'card_ids': [ids[0], foreign[0]], 'target_deck_id': spare['id']}).status_code == 404
    assert client.post('/api/cards/bulk/move', json={'card_ids': ids, 'target_deck_id': 999999}).status_code == 404
    assert deck_ids(client, mine) == ids and deck_ids(client, spare) == []


def test_bulk_move_enforces_the_150_card_limit_without_partial_moves(client):
    source, target = make_deck(client, 'Source'), make_deck(client, 'Full')
    ids = add_cards(client, source, 3)
    with client.factory.begin() as db:
        db.add_all([Flashcard(deck_id=target['id'], front=f'F{n}', back='B') for n in range(149)])
    response = client.post('/api/cards/bulk/move', json={'card_ids': ids, 'target_deck_id': target['id']})
    assert response.status_code == 409
    assert deck_ids(client, source) == ids
    assert len(client.get(f"/api/decks/{target['id']}/cards").json()) == 149
    assert client.post('/api/cards/bulk/move', json={'card_ids': ids[:1], 'target_deck_id': target['id']}).status_code == 200


def test_bulk_move_to_the_same_deck_changes_nothing(client):
    deck = make_deck(client)
    ids = add_cards(client, deck, 2)
    body = client.post('/api/cards/bulk/move', json={'card_ids': ids, 'target_deck_id': deck['id']}).json()
    assert body['moved'] == 0 and body['unchanged'] == 2
    assert deck_ids(client, deck) == ids
