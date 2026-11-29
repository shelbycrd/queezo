from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import SCHEMA_VERSION, init_database, make_engine
from app.models import DeadlineReminderDelivery, ScheduleSubject, User
from app.services import deadlines
from test_schedule import other_account

API = '/api/deadlines'


def create(client, **changes):
    body = {'title': 'Database assignment', 'type': 'assignment',
            'due_date': '2026-11-28', 'timezone': 'Asia/Manila', **changes}
    response = client.post(API, json=body)
    assert response.status_code == 201, response.text
    return response.json()


def check(client):
    response = client.post(API + '/reminders/check')
    assert response.status_code == 200, response.text
    return response.json()


def test_deadline_lifecycle_date_only_and_ownership(client, anonymous_client, monkeypatch):
    now = datetime(2026, 11, 29, 0)
    monkeypatch.setattr('app.routers.deadlines.utcnow', lambda: now)
    other, _ = other_account(client)
    item = create(client, priority='high')
    url = f"{API}/{item['id']}"
    assert (item['due_date'], item['due_time'], item['due_at'], item['timezone']) == (
        '2026-11-28', '23:59', '2026-11-28T15:59:00+00:00', 'Asia/Manila')
    assert client.get(url).json() == item
    assert other.get(API).json()['items'] == []
    assert other.get(url).status_code == 404
    assert other.patch(url, json={'status': 'completed'}).status_code == 404
    assert other.delete(url).status_code == 404
    token = client.headers.pop('X-CSRF-Token')
    assert client.patch(url, json={'status': 'completed'}).status_code == 403
    assert client.post(API + '/reminders/check').status_code == 403
    client.headers['X-CSRF-Token'] = token

    progress = client.patch(url, json={'status': 'in_progress', 'description': 'Bring the rubric.\nAnd notes.'})
    assert progress.json()['status'] == 'in_progress'
    assert progress.json()['description'] == 'Bring the rubric.\nAnd notes.'
    completed = client.patch(url, json={'status': 'completed'}).json()
    assert completed['completed_late'] and completed['due_at'] == item['due_at']
    assert completed['completed_at'] == now.isoformat() + '+00:00'
    assert client.get(API).json()['items'] == []
    assert client.get(API, params={'status': 'completed', 'sort': 'completed_desc'}).json()['items'] == [completed]
    now += timedelta(days=1)
    assert client.patch(url, json={'status': 'completed'}).json()['completed_at'] == completed['completed_at']
    assert client.patch(url, json={'due_date': '2026-11-30'}).status_code == 422
    reopened = client.patch(url, json={'status': 'pending'}).json()
    assert reopened['status'] == 'pending' and reopened['completed_at'] is None
    assert reopened['due_at'] == item['due_at']
    assert client.delete(url).status_code == 204
    assert client.get(url).status_code == 404
    anonymous_client.cookies.clear()
    assert anonymous_client.get(API).status_code == 401
    assert anonymous_client.post(API + '/reminders/check').status_code == 401


def test_subject_changes_and_clearing_schedule_preserve_deadlines(client):
    saved = client.post('/api/schedule/subjects', json={'name': 'DB', 'color': 'mint',
                       'meetings': [{'weekday': 0, 'start': '08:00', 'end': '09:00'}]}).json()
    subject = saved['subjects'][0]
    item = create(client, subject_id=subject['id'])
    assert item['subject'] == {'id': subject['id'], 'name': 'DB', 'color': 'mint'}
    other, _ = other_account(client)
    assert other.post(API, json={'title': 'Foreign', 'type': 'quiz', 'subject_id': subject['id'],
                                 'due_date': '2026-11-28', 'timezone': 'UTC'}).status_code == 422
    changed = client.put(f"/api/schedule/subjects/{subject['id']}", json={
        'name': 'Data Modeling', 'color': 'rose', 'meetings': subject['meetings'],
    })
    assert changed.status_code == 200, changed.text
    assert client.get(f"{API}/{item['id']}").json()['subject']['name'] == 'Data Modeling'
    assert client.delete('/api/schedule').status_code == 200
    retained = client.get(f"{API}/{item['id']}").json()
    assert retained['title'] == item['title']
    assert retained['subject_id'] is None and retained['subject'] is None


def test_shared_list_and_calendar_filters_pagination_and_range(client):
    first = create(client, title='First', type='quiz', priority='high', due_time='09:00')
    second = create(client, title='Second', type='quiz', priority='high', due_time='12:00')
    create(client, title='Different priority', type='quiz')
    create(client, title='Outside month', type='quiz', due_date='2026-12-01', priority='high')
    create(client, title='Completed', type='quiz', priority='high', status='completed')
    filters = {'due_from': '2026-11-01', 'due_to': '2026-11-30', 'type': 'quiz', 'priority': 'high'}
    page = client.get(API, params={**filters, 'limit': 1}).json()
    assert page == {'items': [first], 'has_more': True}
    assert client.get(API, params={**filters, 'limit': 1, 'offset': 1}).json() == {'items': [second], 'has_more': False}
    calendar = client.get(API, params={**filters, 'calendar': True})
    assert calendar.json() == {'days': [{'date': '2026-11-28', 'count': 2, 'id': first['id'], 'title': 'First', 'color': None}]}
    assert client.get(API, params={**filters, 'status': 'completed'}).json()['items'][0]['title'] == 'Completed'
    assert client.get(API, params={'calendar': True}).status_code == 422
    assert client.get(API, params={'due_from': '2026-11-30', 'due_to': '2026-11-01'}).status_code == 422


def test_summary_counts_only_owned_unfinished_deadlines(client, monkeypatch):
    now = datetime(2026, 11, 28, 12)
    monkeypatch.setattr('app.routers.deadlines.utcnow', lambda: now)
    create(client, due_time='12:00', status='in_progress')
    create(client, due_date='2026-12-01', due_time='20:00')
    create(client, due_date='2026-12-01', due_time='20:01')
    create(client, due_time='10:00', status='completed')
    other, _ = other_account(client)
    create(other, due_time='08:00')
    assert client.get(API + '/summary').json() == {'overdue': 1, 'due_soon': 1, 'in_progress': 1}
    assert other.get(API + '/summary').json() == {'overdue': 1, 'due_soon': 0, 'in_progress': 0}


@pytest.mark.parametrize('invalid', [
    {'title': ' '}, {'status': 'overdue'}, {'priority': 'urgent'}, {'description': 'x' * 2001},
    {'due_date': '2026-02-30'}, {'due_time': '24:00'}, {'timezone': 'Invalid/Zone'},
    {'reminder_offsets': [-1]}, {'reminder_offsets': [True]}, {'reminder_mode': 'custom'},
    {'timezone': 'America/New_York', 'due_date': '2026-03-08', 'due_time': '02:30'},
])
def test_deadline_validation(client, invalid):
    body = {'title': 'Valid', 'type': 'assignment', 'due_date': '2026-11-28', 'timezone': 'UTC', **invalid}
    assert client.post(API, json=body).status_code == 422


def test_ambiguous_clock_time_uses_earlier_occurrence(client):
    item = create(client, timezone='America/New_York', due_date='2026-11-01', due_time='01:30')
    assert item['due_at'] == '2026-11-01T05:30:00+00:00'


def test_reminders_default_custom_disabled_offline_dedup_and_reschedule(client, monkeypatch):
    now = datetime(2026, 11, 28, 10)
    monkeypatch.setattr(deadlines, 'utcnow', lambda: now)
    preferences = client.get(API + '/preferences').json()
    assert preferences == {'enabled': True, 'offsets': [1440, 180], 'timezone': None}
    item = create(client, timezone='UTC', due_time='11:00')
    custom = create(client, timezone='UTC', due_time='11:00', reminder_mode='custom', reminder_offsets=[60])
    create(client, timezone='UTC', due_time='11:00', reminder_mode='disabled')
    create(client, timezone='UTC', due_time='11:00', status='completed')
    create(client, timezone='UTC', due_date='2026-11-01')
    with ThreadPoolExecutor(2) as pool:
        snapshots = list(pool.map(lambda _: check(client), range(2)))
    assert snapshots[0] == snapshots[1]
    delivered = snapshots[0]['notifications']
    assert {row['deadline_id']: row['offset_minutes'] for row in delivered} == {item['id']: 180, custom['id']: 60}
    assert snapshots[0]['unread_count'] == 2
    assert check(client) == snapshots[0]

    url = f"{API}/{item['id']}"
    changed = client.patch(url, json={'due_time': '20:00'})
    assert changed.status_code == 200
    assert {row['deadline_id'] for row in check(client)['notifications']} == {custom['id']}
    now += timedelta(minutes=31)
    renewed = check(client)['notifications']
    assert {row['deadline_id']: row['offset_minutes'] for row in renewed} == {item['id']: 1440, custom['id']: 60}
    reminder_id = next(row['id'] for row in renewed if row['deadline_id'] == item['id'])
    other, _ = other_account(client)
    assert check(other)['notifications'] == []
    assert other.delete(f'{API}/reminders/{reminder_id}').status_code == 404
    assert client.delete(f'{API}/reminders/{reminder_id}').status_code == 204
    assert check(client)['unread_count'] == 1
    assert client.patch(f"{API}/{custom['id']}", json={'status': 'completed'}).status_code == 200
    assert client.patch(f"{API}/{custom['id']}", json={'status': 'pending'}).status_code == 200
    assert check(client)['unread_count'] == 0
    now = datetime(2026, 11, 28, 11)
    updated = client.put(API + '/preferences', json={'enabled': False, 'offsets': [0], 'timezone': 'Asia/Manila'})
    assert updated.json() == {'enabled': False, 'offsets': [0], 'timezone': 'Asia/Manila'}
    assert check(client)['notifications'] == []
    assert client.put(API + '/preferences', json={'enabled': True, 'offsets': [0]}).status_code == 200
    now = datetime(2026, 11, 28, 20, 5)
    assert next(row for row in check(client)['notifications'] if row['deadline_id'] == item['id'])['offset_minutes'] == 0
    with client.factory() as db:
        assert db.scalar(select(func.count()).select_from(DeadlineReminderDelivery)) == 4


def test_v8_migration_adds_deadline_tables_and_preserves_schedule(tmp_path):
    path = tmp_path / 'upgrade.db'
    engine = make_engine(f'sqlite:///{path.as_posix()}')
    try:
        init_database(engine)
        with Session(engine) as db, db.begin():
            owner = User(email='migration@example.test', password_hash='fixture')
            db.add(owner)
            db.flush()
            db.add(ScheduleSubject(user_id=owner.id, name='Existing Class'))
        with engine.begin() as connection:
            for table in ('deadline_reminder_deliveries', 'deadline_preferences', 'deadlines'):
                connection.exec_driver_sql(f'DROP TABLE {table}')
            connection.exec_driver_sql('PRAGMA user_version=8')
        init_database(engine)
        with engine.connect() as connection:
            tables = connection.exec_driver_sql("SELECT name FROM sqlite_schema WHERE type='table'").scalars().all()
            assert {'deadlines', 'deadline_preferences', 'deadline_reminder_deliveries'} <= set(tables)
            assert connection.exec_driver_sql('PRAGMA user_version').scalar_one() == SCHEMA_VERSION
            assert connection.exec_driver_sql('SELECT name FROM schedule_subjects').scalar_one() == 'Existing Class'
            assert connection.exec_driver_sql('PRAGMA foreign_key_check').all() == []
        assert len(list((tmp_path / '.migration-backups' / path.name).glob('pre-migration-*'))) == 1
    finally:
        engine.dispose()
