"""Personal data export: the signed-in account's own data as JSON, or one table at a time as CSV.

Every query is filtered by the caller's id, so only data the account owns is exported. Password hashes,
session tokens, share tokens and other people's data are never selected. Rows are streamed in batches
from a read-only session so a large export never has to fit in memory. There is no import counterpart.
"""
import csv
import io
import json
from datetime import date, datetime

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select

from app.auth.dependencies import require_user
from app.database import get_db, get_db_factory
from app.models import (ActivityDay, Deadline, DeadlinePreference, Deck, Flashcard, ScheduleMeeting,
                        ScheduleSetting, ScheduleSubject, StudySession, User, UserAchievement, utcnow)

router = APIRouter(prefix='/api/export', tags=['Data export'])

SCHEMA_VERSION = 1
BATCH = 500
FORMULA_START = ('=', '+', '-', '@', '\t', '\r', '\n')


def stamp(value):
    if isinstance(value, datetime):
        return value.isoformat(timespec='seconds') + 'Z'
    return value.isoformat() if isinstance(value, date) else value


def pick(row, *names):
    return {name: stamp(getattr(row, name)) for name in names}


# Each category is (key, label, columns, statement(user), row(record)). `tabular` ones can also be CSV.
def deck_row(deck):
    return pick(deck, 'id', 'title', 'visibility', 'created_at', 'updated_at')


def card_row(card):
    # Photos are embedded images; the CSV only says whether one exists, the JSON export carries them.
    return {**pick(card, 'id', 'deck_id', 'front', 'back', 'created_at', 'updated_at'),
            'front_image': card.front_image, 'back_image': card.back_image}


def meeting_row(meeting):
    return pick(meeting, 'id', 'subject_id', 'weekday', 'start_minute', 'end_minute', 'location')


def subject_row(subject):
    return pick(subject, 'id', 'name', 'code', 'instructor', 'location', 'color', 'created_at', 'updated_at')


def deadline_row(item):
    return {**pick(item, 'id', 'subject_id', 'title', 'type', 'description', 'due_on', 'due_at', 'timezone', 'priority',
                   'status', 'completed_at', 'created_at', 'updated_at', 'reminder_mode'),
            'reminder_offsets': list(item.reminder_offsets or [])}


def session_row(item):
    return pick(item, 'id', 'deck_id', 'deck_title', 'status', 'started_at', 'completed_at', 'total_cards',
                'total_reviews', 'easy_count', 'normal_count', 'hard_count')


TABLES = {
    'decks': ('Decks', lambda u: select(Deck).where(Deck.owner_id == u).order_by(Deck.id), deck_row),
    'cards': ('Flashcards', lambda u: select(Flashcard).join(Deck, Flashcard.deck_id == Deck.id)
              .where(Deck.owner_id == u).order_by(Flashcard.id), card_row),
    'schedule-subjects': ('Class Schedule subjects', lambda u: select(ScheduleSubject)
                          .where(ScheduleSubject.user_id == u).order_by(ScheduleSubject.id), subject_row),
    'schedule-meetings': ('Class Schedule meetings', lambda u: select(ScheduleMeeting)
                          .join(ScheduleSubject, ScheduleMeeting.subject_id == ScheduleSubject.id)
                          .where(ScheduleSubject.user_id == u).order_by(ScheduleMeeting.id), meeting_row),
    'deadlines': ('Deadlines and completed history', lambda u: select(Deadline).where(Deadline.user_id == u)
                  .order_by(Deadline.id), deadline_row),
    'study-sessions': ('Study session history', lambda u: select(StudySession).where(StudySession.owner_id == u)
                       .order_by(StudySession.started_at, StudySession.id), session_row),
}
# Columns that hold large embedded images are left out of the CSV.
CSV_SKIP = ('front_image', 'back_image')


def csv_cell(value):
    """Neutralise spreadsheet formulas: a cell that starts like one is stored as text."""
    if isinstance(value, (list, dict)):
        value = json.dumps(value, ensure_ascii=False)
    if isinstance(value, str) and value.startswith(FORMULA_START):
        return "'" + value
    return value


def batches(db, statement, build):
    result = db.execute(statement.execution_options(yield_per=BATCH))
    for record in result.scalars():
        yield build(record)


def singles(db, user):
    """Small per-account records: profile, preferences, progress."""
    prefs = db.get(DeadlinePreference, user.id)
    setting = db.get(ScheduleSetting, user.id)
    return {
        'profile': {**pick(user, 'username', 'display_name', 'email', 'bio', 'avatar', 'profile_visibility', 'created_at'),
                    'interest_tags': list(user.interest_tags or [])},
        'preferences': {
            'schedule_time_format': setting.time_format if setting else '12h',
            'deadline_reminders': {'enabled': prefs.enabled, 'offsets': list(prefs.offsets or []), 'timezone': prefs.timezone}
            if prefs else None,
        },
        'study_progress': {
            'active_days': [stamp(d) for d in db.scalars(select(ActivityDay.day).where(ActivityDay.user_id == user.id).order_by(ActivityDay.day))],
            'achievements': [{'key': a.achievement_key, 'progress': a.progress, 'unlocked_at': stamp(a.unlocked_at)}
                             for a in db.scalars(select(UserAchievement).where(UserAchievement.user_id == user.id)
                                                 .order_by(UserAchievement.achievement_key))],
        },
    }


def json_stream(factory, user_id):
    with factory() as db:
        user = db.get(User, user_id)
        single = singles(db, user)
        yield '{"schema_version":%d,"exported_at":%s,"account":%s,"preferences":%s,"study_progress":%s' % (
            SCHEMA_VERSION, json.dumps(stamp(utcnow())), json.dumps(single['profile']),
            json.dumps(single['preferences']), json.dumps(single['study_progress']))
        for key, (_, statement, build) in TABLES.items():
            yield ',%s:[' % json.dumps(key.replace('-', '_'))
            first = True
            for row in batches(db, statement(user_id), build):
                yield ('' if first else ',') + json.dumps(row, ensure_ascii=False)
                first = False
            yield ']'
        yield '}'


def csv_stream(factory, user_id, key):
    _, statement, build = TABLES[key]
    with factory() as db:
        buffer = io.StringIO()
        writer = csv.writer(buffer, lineterminator='\r\n')
        columns = None
        for row in batches(db, statement(user_id), build):
            if columns is None:
                columns = [name for name in row if name not in CSV_SKIP]
                extra = [name.replace('_image', '_has_image') for name in row if name in CSV_SKIP]
                writer.writerow(columns + extra)
            writer.writerow([csv_cell(row[c]) for c in columns] + [bool(row[c]) for c in CSV_SKIP if c in row])
            if buffer.tell() > 64_000:
                yield buffer.getvalue()
                buffer.seek(0)
                buffer.truncate()
        if columns is None:  # An empty table still gets a header row.
            writer.writerow([name for name in build_header(key)])
        yield buffer.getvalue()


def build_header(key):
    return {'decks': ['id', 'title', 'visibility', 'created_at', 'updated_at'],
            'cards': ['id', 'deck_id', 'front', 'back', 'created_at', 'updated_at', 'front_has_image', 'back_has_image'],
            'schedule-subjects': ['id', 'name', 'code', 'instructor', 'location', 'color', 'created_at', 'updated_at'],
            'schedule-meetings': ['id', 'subject_id', 'weekday', 'start_minute', 'end_minute', 'location'],
            'deadlines': ['id', 'subject_id', 'title', 'type', 'description', 'due_on', 'due_at', 'timezone', 'priority',
                          'status', 'completed_at', 'created_at', 'updated_at', 'reminder_mode', 'reminder_offsets'],
            'study-sessions': ['id', 'deck_id', 'deck_title', 'status', 'started_at', 'completed_at', 'total_cards',
                               'total_reviews', 'easy_count', 'normal_count', 'hard_count']}[key]


def download(stream, media_type, filename):
    return StreamingResponse(stream, media_type=media_type, headers={
        'Content-Disposition': f'attachment; filename="{filename}"', 'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'})


@router.get('/summary')
def summary(user: User = Depends(require_user), db=Depends(get_db)):
    """What an export contains, with a count for each table, so the page can describe it before download."""
    tables = []
    for key, (label, statement, _) in TABLES.items():
        count = db.scalar(select(func.count()).select_from(statement(user.id).order_by(None).subquery()))
        tables.append({'key': key, 'label': label, 'count': count, 'csv': True})
    return {'schema_version': SCHEMA_VERSION, 'tables': tables,
            'also_in_json': ['Profile (without password or sign-in data)', 'Schedule and reminder preferences', 'Study activity days and achievements']}


@router.get('/data.json')
def export_json(user: User = Depends(require_user), factory=Depends(get_db_factory)):
    return download(json_stream(factory, user.id), 'application/json; charset=utf-8',
                    f'queezo-export-{utcnow():%Y%m%d}.json')


@router.get('/{key}.csv')
def export_csv(key: str, user: User = Depends(require_user), factory=Depends(get_db_factory)):
    if key not in TABLES:
        raise HTTPException(404, 'Unknown export.')
    return download(csv_stream(factory, user.id, key), 'text/csv; charset=utf-8',
                    f'queezo-{key}-{utcnow():%Y%m%d}.csv')
