"""Home "Continue studying": derived from existing study sessions, with no extra history table."""
from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth.dependencies import require_user
from app.database import get_db
from app.models import Deck, MultipleChoiceSession, StudySession, User, utcnow

router = APIRouter(prefix='/api/continue', tags=['Continue studying'])

LIMIT = 4
SCAN = 60  # Newest sessions read per mode; older history cannot outrank them.


@router.get('')
def continue_studying(user: User = Depends(require_user), db: Session = Depends(get_db)):
    """Newest activity per owned deck. A session is resumable only while it is genuinely still open."""
    now = utcnow()
    candidates = []
    classic = db.execute(select(StudySession, Deck.title).join(Deck, StudySession.deck_id == Deck.id).where(
        StudySession.owner_id == user.id, Deck.owner_id == user.id).order_by(
        func.coalesce(StudySession.completed_at, StudySession.started_at).desc()).limit(SCAN))
    for session, title in classic:
        open_session = session.status == 'active'
        candidates.append({
            'deck_id': session.deck_id, 'title': title, 'mode': 'classic',
            'at': session.completed_at or session.started_at, 'resumable': open_session,
            'progress': {'done': session.total_reviews, 'total': session.total_cards} if open_session else None,
            'path': f'/study/{session.id}'})
    choice = db.execute(select(MultipleChoiceSession, Deck.title).join(Deck, MultipleChoiceSession.deck_id == Deck.id).where(
        MultipleChoiceSession.owner_id == user.id, Deck.owner_id == user.id,
        MultipleChoiceSession.shared_access.is_(None)).order_by(
        func.coalesce(MultipleChoiceSession.finished_at, MultipleChoiceSession.created_at).desc()).limit(SCAN))
    for session, title in choice:
        candidates.append({
            'deck_id': session.deck_id, 'title': title, 'mode': 'multiple-choice',
            'at': session.finished_at or session.created_at,
            'resumable': session.status in {'preparing', 'active'} and session.expires_at > now,
            'progress': None, 'path': f'/multiple-choice/{session.id}'})
    best = {}
    # A resumable session outranks newer finished ones for the same deck.
    for item in sorted(candidates, key=lambda c: (c['resumable'], c['at']), reverse=True):
        best.setdefault(item['deck_id'], item)
    items = sorted(best.values(), key=lambda c: c['at'], reverse=True)[:LIMIT]
    return {'items': [{
        'deck_id': i['deck_id'], 'title': i['title'], 'mode': i['mode'],
        'last_studied_at': i['at'].isoformat() + 'Z',
        'resume': {'path': i['path'], 'progress': i['progress']} if i['resumable'] else None,
    } for i in items]}
