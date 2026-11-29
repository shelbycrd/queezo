"""Deadline timestamps, account-scoped queries, and in-app reminder deliveries."""
from datetime import datetime, time, timedelta, timezone
from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import and_, func, or_, select, update
from sqlalchemy.dialects.sqlite import insert

from app.models import Deadline, DeadlinePreference, DeadlineReminderDelivery, ScheduleSubject, utcnow

Kind = Literal['assignment', 'quiz', 'examination', 'project', 'presentation', 'other']
Priority = Literal['low', 'medium', 'high']
Status = Literal['pending', 'in_progress', 'completed']
ReminderMode = Literal['default', 'custom', 'disabled']
DEFAULT_OFFSETS = (1440, 180)
MAX_OFFSET = 7 * 24 * 60
MISSED_WINDOW = timedelta(days=7)
CHECK_INTERVAL = timedelta(seconds=30)


def zone(name):
    try:
        return ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError):
        raise ValueError('Enter a valid time zone, such as Asia/Manila.') from None


def due_in_utc(day, clock, timezone_name):
    wall = datetime.combine(day, time.fromisoformat(clock or '23:59'))
    local_zone = zone(timezone_name)
    # The earlier occurrence is deterministic when clocks go back.
    instant = wall.replace(tzinfo=local_zone, fold=0).astimezone(timezone.utc)
    if instant.astimezone(local_zone).replace(tzinfo=None) != wall:
        raise ValueError('That local time is skipped when clocks change. Choose another time.')
    return instant.replace(tzinfo=None)


def iso_utc(value):
    return value.replace(tzinfo=timezone.utc).isoformat() if value is not None else None


def display_time(item):
    return item.due_at.replace(tzinfo=timezone.utc).astimezone(zone(item.timezone)).strftime('%H:%M')


def view(item, subject):
    return {
        'id': item.id, 'subject_id': item.subject_id,
        'subject': {'id': subject.id, 'name': subject.name, 'color': subject.color} if subject else None,
        'title': item.title, 'type': item.type, 'description': item.description,
        'due_date': item.due_on.isoformat(), 'due_time': display_time(item), 'due_at': iso_utc(item.due_at),
        'timezone': item.timezone, 'priority': item.priority, 'status': item.status,
        'completed_at': iso_utc(item.completed_at),
        'completed_late': item.completed_at is not None and item.completed_at > item.due_at,
        'created_at': iso_utc(item.created_at), 'updated_at': iso_utc(item.updated_at),
        'reminder_mode': item.reminder_mode, 'reminder_offsets': item.reminder_offsets,
    }


def preference_view(preference):
    if preference is None:
        return {'enabled': True, 'offsets': list(DEFAULT_OFFSETS), 'timezone': None}
    return {'enabled': preference.enabled, 'offsets': preference.offsets, 'timezone': preference.timezone}


def account_rows(owner_id, *columns):
    return (select(*columns).select_from(Deadline)
            .outerjoin(ScheduleSubject, and_(ScheduleSubject.id == Deadline.subject_id,
                                            ScheduleSubject.user_id == Deadline.user_id))
            .where(Deadline.user_id == owner_id))


def filter_rows(query, subject_id, kind, status, priority, due_from, due_to):
    for column, value in ((Deadline.subject_id, subject_id), (Deadline.type, kind),
                          (Deadline.priority, priority)):
        if value is not None:
            query = query.where(column == value)
    if status == 'active':
        query = query.where(Deadline.status.in_(['pending', 'in_progress']))
    elif status != 'all':
        query = query.where(Deadline.status == status)
    if due_from is not None:
        query = query.where(Deadline.due_on >= due_from)
    if due_to is not None:
        query = query.where(Deadline.due_on <= due_to)
    return query


def apply_completion(db, item, status, now):
    item.status = status
    if status == 'completed':
        if item.completed_at is None:
            item.completed_at = now
            if item.id is not None:
                db.execute(update(DeadlineReminderDelivery)
                           .where(DeadlineReminderDelivery.deadline_id == item.id,
                                  DeadlineReminderDelivery.dismissed_at.is_(None))
                           .values(dismissed_at=now))
    else:
        item.completed_at = None


def due_offset(due_at, offsets, now):
    # When several reminders were missed, only the most recent phase is useful.
    return next((offset for offset in sorted(offsets)
                 if now - MISSED_WINDOW <= due_at - timedelta(minutes=offset) <= now), None)


def reminder_notifications(db, user_id, preference):
    if not preference.enabled:
        return {'notifications': [], 'unread_count': 0}
    delivery = DeadlineReminderDelivery
    eligible = (delivery.deadline_id == Deadline.id, Deadline.user_id == user_id,
                Deadline.status.in_(['pending', 'in_progress']),
                delivery.reminder_version == Deadline.reminder_version, delivery.dismissed_at.is_(None),
                or_(Deadline.reminder_mode == 'custom',
                    and_(Deadline.reminder_mode == 'default', delivery.offset_minutes.in_(preference.offsets))))
    query = select(delivery, Deadline).join(Deadline, eligible[0]).where(*eligible[1:])
    count = db.scalar(select(func.count()).select_from(query.subquery()))
    rows = db.execute(query.order_by(delivery.delivered_at.desc(), delivery.id.desc()).limit(20))
    return {'notifications': [
        {'id': sent.id, 'deadline_id': item.id, 'title': item.title, 'due_at': iso_utc(sent.due_at),
         'delivered_at': iso_utc(sent.delivered_at), 'offset_minutes': sent.offset_minutes}
        for sent, item in rows
    ], 'unread_count': count}


def check_reminders(db, user_id):
    now = utcnow()
    preference = db.get(DeadlinePreference, user_id)
    if preference is None:
        preference = DeadlinePreference(user_id=user_id)
        db.add(preference)
        db.flush()
    if preference.last_checked_at is not None and now - preference.last_checked_at < CHECK_INTERVAL:
        return reminder_notifications(db, user_id, preference)
    preference.last_checked_at = now
    if preference.enabled:
        items = db.scalars(select(Deadline).where(
            Deadline.user_id == user_id, Deadline.status.in_(['pending', 'in_progress']),
            Deadline.reminder_mode.in_(['default', 'custom']),
            Deadline.due_at.between(now - MISSED_WINDOW, now + timedelta(minutes=MAX_OFFSET))))
        deliveries = []
        for item in items:
            offsets = item.reminder_offsets if item.reminder_mode == 'custom' else preference.offsets
            offset = due_offset(item.due_at, offsets, now)
            if offset is not None:
                deliveries.append({
                    'deadline_id': item.id, 'offset_minutes': offset, 'reminder_version': item.reminder_version,
                    'due_at': item.due_at, 'delivered_at': now,
                })
        if deliveries:
            statement = insert(DeadlineReminderDelivery).on_conflict_do_nothing(
                index_elements=['deadline_id', 'reminder_version', 'offset_minutes'])
            db.execute(statement, deliveries)
    return reminder_notifications(db, user_id, preference)
