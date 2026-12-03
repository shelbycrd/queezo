"""Register or remove this app session's push token. Bearer (app) sessions only."""
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.orm import Session

from app.auth.dependencies import require_user
from app.database import get_write_db
from app.models import AuthSession, PushToken, User, utcnow
from app.services import push

router = APIRouter(prefix='/api/push', tags=['Push notifications'])


class TokenInput(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    token: str = Field(min_length=20, max_length=200)
    platform: Literal['android', 'ios']


def app_session(request):
    if request.state.auth_source != 'bearer':
        raise HTTPException(403, 'Push notifications are for app sessions.')
    return request.state.auth_session.token_hash


@router.put('/token', status_code=204)
def register(body: TokenInput, request: Request, user: User = Depends(require_user),
             db: Session = Depends(get_write_db, scope='function')):
    session_hash = app_session(request)
    if not push.valid_token(body.token):
        raise HTTPException(422, 'Send an Expo push token.')
    if db.get(AuthSession, session_hash) is None:  # Revoked between authentication and the write lock.
        raise HTTPException(401, 'Please log in to continue.')
    # A token moves with the device: drop it from any other session (e.g. a previous account) first.
    db.execute(delete(PushToken).where(PushToken.token == body.token, PushToken.session_hash != session_hash))
    statement = insert(PushToken).values(session_hash=session_hash, user_id=user.id, token=body.token,
                                         platform=body.platform, updated_at=utcnow())
    db.execute(statement.on_conflict_do_update(index_elements=[PushToken.session_hash], set_={
        'token': body.token, 'platform': body.platform, 'user_id': user.id, 'updated_at': utcnow()}))
    return Response(status_code=204)


@router.delete('/token', status_code=204)
def unregister(request: Request, user: User = Depends(require_user), db: Session = Depends(get_write_db, scope='function')):
    db.execute(delete(PushToken).where(PushToken.session_hash == app_session(request)))
    return Response(status_code=204)
