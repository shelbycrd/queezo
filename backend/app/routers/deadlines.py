"""Private deadline and reminder API."""
from datetime import date, timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BeforeValidator, Field, field_validator
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth.dependencies import require_user
from app.database import get_db, get_write_db
from app.models import Deadline, DeadlinePreference, DeadlineReminderDelivery, ScheduleSubject, User, utcnow
from app.schemas import RowId, InputModel
from app.services import deadlines as service

router = APIRouter(prefix='/api/deadlines', tags=['Deadline tracker'])


def parse_date(value):
    if not isinstance(value, str) or len(value) != 10 or value[4] != '-' or value[7] != '-':
        raise ValueError('Enter a date in YYYY-MM-DD format.')
    parsed = date.fromisoformat(value)
    if not 1900 <= parsed.year <= 9998:
        raise ValueError('Enter a year from 1900 to 9998.')
    return parsed


DueDate = Annotated[date, BeforeValidator(parse_date)]
Clock = Annotated[str, Field(pattern=r'^([01][0-9]|2[0-3]):[0-5][0-9]$')]
TimeZone = Annotated[str, Field(min_length=1, max_length=80, pattern=r'^[A-Za-z0-9_+/-]+$')]
Title = Annotated[str, Field(min_length=1, max_length=120)]
Offsets = Annotated[list[Annotated[int, Field(strict=True, ge=0, le=service.MAX_OFFSET)]], Field(max_length=5)]
ListStatus = service.Status | Literal['active', 'all']


class DeadlinePatch(InputModel):
    title: Title | None = None
    type: service.Kind | None = None
    subject_id: int | None = Field(default=None, ge=1, strict=True)
    description: str | None = Field(default=None, max_length=2000)
    due_date: DueDate | None = None
    due_time: Clock | None = None
    timezone: TimeZone | None = None
    priority: service.Priority | None = None
    status: service.Status | None = None
    reminder_mode: service.ReminderMode | None = None
    reminder_offsets: Offsets | None = None

    @field_validator('title', 'type', 'due_date', 'timezone', 'priority', 'status', 'reminder_mode', 'reminder_offsets')
    @classmethod
    def reject_null(cls, value):
        if value is None:
            raise ValueError('This field cannot be empty.')
        return value

    @field_validator('title')
    @classmethod
    def plain_title(cls, value):
        if not value.isprintable():
            raise ValueError('Use plain text without control characters.')
        return value


class DeadlineCreate(DeadlinePatch):
    title: Title
    type: service.Kind
    due_date: DueDate
    timezone: TimeZone
    priority: service.Priority = 'medium'
    status: service.Status = 'pending'
    reminder_mode: service.ReminderMode = 'default'
    reminder_offsets: Offsets = Field(default_factory=list)


class Preferences(InputModel):
    enabled: bool = Field(strict=True)
    offsets: Offsets
    timezone: TimeZone | None = None


def owned_subject(db, user_id, subject_id):
    if subject_id is None:
        return None
    subject = db.scalar(select(ScheduleSubject).where(ScheduleSubject.id == subject_id, ScheduleSubject.user_id == user_id))
    if subject is None:
        raise HTTPException(422, 'Choose one of your current Class Schedule subjects.')
    return subject


def owned_deadline(db, user_id, deadline_id):
    row = db.execute(service.account_rows(user_id, Deadline, ScheduleSubject).where(Deadline.id == deadline_id)).first()
    if row is None:
        raise HTTPException(404, 'Deadline not found.')
    return row


def set_fields(db, item, changes, creating=False):
    now = utcnow()
    status = changes.pop('status', item.status)
    subject = owned_subject(db, item.user_id, changes.pop('subject_id', item.subject_id))
    item.subject_id = subject.id if subject else None
    mode = changes.pop('reminder_mode', item.reminder_mode)
    offsets = sorted(set(changes.pop('reminder_offsets', item.reminder_offsets or [])), reverse=True)
    if mode == 'custom' and not offsets:
        raise HTTPException(422, 'Add at least one custom reminder offset.')
    offsets = offsets if mode == 'custom' else []
    schedule_changed = (mode, offsets) != (item.reminder_mode, item.reminder_offsets)
    item.reminder_mode, item.reminder_offsets = mode, offsets
    if {'due_date', 'due_time', 'timezone'} & changes.keys():
        day = changes.pop('due_date', item.due_on)
        clock = changes.pop('due_time', service.display_time(item) if item.due_at is not None else None)
        timezone_name = changes.pop('timezone', item.timezone)
        try:
            instant = service.due_in_utc(day, clock, timezone_name)
        except ValueError as error:
            raise HTTPException(422, str(error)) from None
        if item.status == 'completed' and status == 'completed' and (
            day, instant, timezone_name
        ) != (item.due_on, item.due_at, item.timezone):
            raise HTTPException(422, 'Reopen the deadline before changing its original due date or time.')
        schedule_changed |= (instant, timezone_name) != (item.due_at, item.timezone)
        item.due_on, item.due_at, item.timezone = day, instant, timezone_name
    if schedule_changed and not creating:
        item.reminder_version += 1
    for field, value in changes.items():
        setattr(item, field, value)
    service.apply_completion(db, item, status, now)
    item.updated_at = now
    return subject


@router.get('')
def list_deadlines(
    user: User = Depends(require_user), db: Session = Depends(get_db),
    subject_id: int | None = Query(default=None, ge=1), type: service.Kind | None = None,
    status: ListStatus = 'active', priority: service.Priority | None = None,
    due_from: DueDate | None = None, due_to: DueDate | None = None,
    sort: Literal['due', 'completed_desc', 'completed_asc'] = 'due',
    limit: int = Query(default=25, ge=1, le=100), offset: int = Query(default=0, ge=0, le=2_147_483_647),
    calendar: bool = False,
):
    if due_from and due_to and due_to < due_from:
        raise HTTPException(422, 'End date must follow the start date.')
    if calendar:
        if due_from is None or due_to is None or (due_to - due_from).days >= 62:
            raise HTTPException(422, 'Calendar results require a date range of up to 62 days.')
        query = service.account_rows(
            user.id, Deadline.due_on, Deadline.id, Deadline.title, ScheduleSubject.color,
            func.count().over(partition_by=Deadline.due_on).label('total'),
            func.row_number().over(partition_by=Deadline.due_on, order_by=(Deadline.due_at, Deadline.id)).label('position'),
        )
        matching = service.filter_rows(query, subject_id, type, status, priority, due_from, due_to).subquery()
        rows = db.execute(select(matching.c.due_on, matching.c.total, matching.c.id, matching.c.title, matching.c.color)
                          .where(matching.c.position == 1).order_by(matching.c.due_on))
        return {'days': [{'date': day.isoformat(), 'count': count, 'id': item_id, 'title': title, 'color': color}
                         for day, count, item_id, title, color in rows]}
    query = service.account_rows(user.id, Deadline, ScheduleSubject)
    query = service.filter_rows(query, subject_id, type, status, priority, due_from, due_to)
    if sort == 'completed_desc':
        query = query.order_by(Deadline.completed_at.desc().nulls_last())
    elif sort == 'completed_asc':
        query = query.order_by(Deadline.completed_at.asc().nulls_last())
    rows = db.execute(query.order_by(Deadline.due_at, Deadline.id).offset(offset).limit(limit + 1)).all()
    return {'items': [service.view(item, subject) for item, subject in rows[:limit]],
            'has_more': len(rows) > limit}


@router.get('/summary')
def deadline_summary(user: User = Depends(require_user), db: Session = Depends(get_db)):
    now = utcnow()
    overdue, due_soon, in_progress = db.execute(
        select(func.count().filter(Deadline.due_at < now),
               func.count().filter(Deadline.due_at.between(now, now + timedelta(hours=72))),
               func.count().filter(Deadline.status == 'in_progress'))
        .where(Deadline.user_id == user.id, Deadline.status.in_(('pending', 'in_progress')))
    ).one()
    return {'overdue': overdue, 'due_soon': due_soon, 'in_progress': in_progress}


@router.post('', status_code=201)
def create_deadline(body: DeadlineCreate, user: User = Depends(require_user),
                    db: Session = Depends(get_write_db, scope='function')):
    item = Deadline(user_id=user.id)
    subject = set_fields(db, item, body.model_dump(), creating=True)
    db.add(item)
    db.flush()
    return service.view(item, subject)


@router.get('/preferences')
def get_preferences(user: User = Depends(require_user), db: Session = Depends(get_db)):
    return service.preference_view(db.get(DeadlinePreference, user.id))


@router.put('/preferences')
def update_preferences(body: Preferences, user: User = Depends(require_user),
                       db: Session = Depends(get_write_db, scope='function')):
    if body.timezone is not None:
        try:
            service.zone(body.timezone)
        except ValueError as error:
            raise HTTPException(422, str(error)) from None
    preference = db.get(DeadlinePreference, user.id)
    if preference is None:
        preference = DeadlinePreference(user_id=user.id)
        db.add(preference)
    preference.enabled = body.enabled
    preference.offsets = sorted(set(body.offsets), reverse=True)
    preference.timezone = body.timezone
    return service.preference_view(preference)


@router.post('/reminders/check')
def check_reminders(user: User = Depends(require_user), db: Session = Depends(get_write_db, scope='function')):
    return service.check_reminders(db, user.id)


@router.delete('/reminders/{notification_id}', status_code=204)
def dismiss_reminder(notification_id: RowId, user: User = Depends(require_user),
                     db: Session = Depends(get_write_db, scope='function')):
    delivery = db.scalar(select(DeadlineReminderDelivery).join(Deadline)
                         .where(DeadlineReminderDelivery.id == notification_id, Deadline.user_id == user.id))
    if delivery is None:
        raise HTTPException(404, 'Reminder not found.')
    if delivery.dismissed_at is None:
        delivery.dismissed_at = utcnow()
    return Response(status_code=204)


@router.get('/{deadline_id}')
def get_deadline(deadline_id: RowId, user: User = Depends(require_user), db: Session = Depends(get_db)):
    return service.view(*owned_deadline(db, user.id, deadline_id))


@router.patch('/{deadline_id}')
def update_deadline(deadline_id: RowId, body: DeadlinePatch, user: User = Depends(require_user),
                    db: Session = Depends(get_write_db, scope='function')):
    item, _ = owned_deadline(db, user.id, deadline_id)
    subject = set_fields(db, item, body.model_dump(exclude_unset=True))
    db.flush()
    return service.view(item, subject)


@router.delete('/{deadline_id}', status_code=204)
def delete_deadline(deadline_id: RowId, user: User = Depends(require_user),
                    db: Session = Depends(get_write_db, scope='function')):
    item, _ = owned_deadline(db, user.id, deadline_id)
    db.delete(item)
    return Response(status_code=204)
