import csv
import io
import json

from sqlalchemy import select

from app.models import Deadline, ScheduleSubject, User
from tests.test_bulk_cards import add_cards, make_deck
from tests.test_schedule import other_account


def parse_csv(response):
    return list(csv.reader(io.StringIO(response.text)))


def test_export_requires_a_signed_in_account(anonymous_client):
    assert anonymous_client.get('/api/export/data.json').status_code == 401
    assert anonymous_client.get('/api/export/cards.csv').status_code == 401
    assert anonymous_client.get('/api/export/summary').status_code == 401


def test_json_export_has_version_timestamp_and_only_own_data(client):
    deck = make_deck(client, 'Mine')
    add_cards(client, deck, 2)
    other, _ = other_account(client)
    add_cards(other, make_deck(other, 'Theirs'), 3)
    response = client.get('/api/export/data.json')
    assert response.status_code == 200
    assert response.headers['content-type'].startswith('application/json')
    assert 'attachment' in response.headers['content-disposition'] and '.json' in response.headers['content-disposition']
    body = response.json()
    assert body['schema_version'] == 1 and body['exported_at'].endswith('Z')
    assert [d['title'] for d in body['decks']] == ['Mine']
    assert [c['front'] for c in body['cards']] == ['Q0', 'Q1']
    assert 'Theirs' not in response.text


def test_export_never_contains_secrets(client):
    make_deck(client, 'Shared')
    text = client.get('/api/export/data.json').text
    with client.factory() as db:
        user = db.scalars(select(User).limit(1)).first()
        secrets = [user.password_hash, user.uid]
    for secret in secrets:
        assert secret not in text
    lowered = text.lower()
    for word in ('password', 'share_token', 'csrf', 'session_token'):
        assert word not in lowered
    assert 'email' in lowered  # the account's own email is part of the profile


def test_export_covers_schedule_deadlines_and_pins(client):
    subject = client.post('/api/schedule/subjects', json={'name': 'Physics', 'color': 'blue', 'meetings': [
        {'weekday': 1, 'start': '09:00', 'end': '10:00'}]})
    assert subject.status_code in (200, 201), subject.text
    body = client.get('/api/export/data.json').json()
    assert [s['name'] for s in body['schedule_subjects']] == ['Physics']
    assert len(body['schedule_meetings']) == 1
    assert 'deadlines' in body and 'study_sessions' in body


def test_csv_neutralises_spreadsheet_formulas(client):
    deck = make_deck(client)
    for front in ('=1+1', '+SUM(A1)', '-2', '@cmd', 'plain, with "quotes"'):
        assert client.post(f"/api/decks/{deck['id']}/cards", json={'front': front, 'back': 'x'}).status_code == 201
    response = client.get('/api/export/cards.csv')
    assert response.status_code == 200
    assert response.headers['content-type'].startswith('text/csv')
    rows = parse_csv(response)
    assert rows[0][:4] == ['id', 'deck_id', 'front', 'back']
    assert rows[0][-2:] == ['front_has_image', 'back_has_image']
    fronts = [row[2] for row in rows[1:]]
    assert fronts == ["'=1+1", "'+SUM(A1)", "'-2", "'@cmd", 'plain, with "quotes"']


def test_empty_csv_still_has_a_header_and_unknown_tables_404(client):
    rows = parse_csv(client.get('/api/export/deadlines.csv'))
    assert len(rows) == 1 and 'due_at' in rows[0]
    assert client.get('/api/export/users.csv').status_code == 404
    assert client.get('/api/export/..%2Fusers.csv').status_code in (404, 422)


def test_csv_export_is_scoped_to_the_account(client):
    other, _ = other_account(client)
    add_cards(other, make_deck(other, 'Theirs'), 2, prefix='SECRET')
    add_cards(client, make_deck(client, 'Mine'), 1)
    for key in ('cards', 'decks', 'schedule-subjects', 'schedule-meetings', 'deadlines', 'study-sessions'):
        assert 'SECRET' not in client.get(f'/api/export/{key}.csv').text and 'Theirs' not in client.get(f'/api/export/{key}.csv').text


def test_summary_lists_every_category_with_counts(client):
    add_cards(client, make_deck(client), 3)
    body = client.get('/api/export/summary').json()
    counts = {table['key']: table['count'] for table in body['tables']}
    assert counts['decks'] == 1 and counts['cards'] == 3 and counts['deadlines'] == 0
    assert set(counts) == {'decks', 'cards', 'schedule-subjects', 'schedule-meetings', 'deadlines', 'study-sessions'}
