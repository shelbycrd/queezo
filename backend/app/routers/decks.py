from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import ValidationError
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.auth.dependencies import require_user
from app.database import get_db, get_write_db
from app.models import Deck, Flashcard, FlashcardDistractorCache, StudySession, StudySessionCard, User, utcnow
from app.auth.service import reserve_account_action
from app.schemas import RowId, BulkCards, BulkMove, CardImport, CardInput, CardPatch, DeckInput, DeckPatch
from app.services import achievements
from app.services.content_policy import no_urls
from app.services.ownership import owned_flashcards
from app.services.limits import MAX_CARDS, media_bytes, require_card_media, require_deck_slot
import secrets
from app.services.presenters import card_view, deck_view, summary_view

router = APIRouter(prefix="/api", tags=["Decks and flashcards"])


def owned_query(model, user):
    """Scope every lookup in SQL; unassigned legacy records remain private."""
    if model is Deck:
        return select(Deck).where(Deck.owner_id == user.id)
    if model is Flashcard:
        return owned_flashcards(user.id)
    if model is StudySession:
        return select(StudySession).join(Deck, StudySession.deck_id == Deck.id).where(
            StudySession.owner_id == user.id, Deck.owner_id == user.id)
    if model is StudySessionCard:
        return select(StudySessionCard).join(StudySession, StudySessionCard.session_id == StudySession.id).join(
            Deck, StudySession.deck_id == Deck.id).where(
                StudySession.owner_id == user.id, Deck.owner_id == user.id)
    raise ValueError("Unsupported ownership-scoped resource")


def require(db, model, identity, user):
    value = db.scalar(owned_query(model, user).where(model.id == identity))
    if value is None:
        raise HTTPException(404, f"{model.__name__} not found.")
    return value


@router.get("/dashboard")
def dashboard(user: User = Depends(require_user), db: Session = Depends(get_db)):
    return {"deck_count": db.scalar(select(func.count()).select_from(Deck).where(Deck.owner_id == user.id)),
            "card_count": db.scalar(select(func.count()).select_from(Flashcard).join(
                Deck, Flashcard.deck_id == Deck.id).where(Deck.owner_id == user.id))}


@router.get("/decks")
def list_decks(user: User = Depends(require_user), db: Session = Depends(get_db)):
    return [deck_view(db, deck) for deck in db.scalars(owned_query(Deck, user).order_by(Deck.updated_at.desc(), Deck.id.desc()))]


@router.post("/decks", status_code=201)
def create_deck(data: DeckInput, user: User = Depends(require_user), db: Session = Depends(get_write_db, scope="function")):
    require_deck_slot(db, user.id)
    deck = Deck(title=data.title, visibility=data.visibility, owner_id=user.id)
    db.add(deck)
    db.flush()
    # Only original decks count; community copies use a separate route and do not.
    achievements.record(db, user.id, 'deck_created')
    return deck_view(db, deck)


@router.get("/decks/{deck_id}")
def get_deck(deck_id: RowId, user: User = Depends(require_user), db: Session = Depends(get_db)):
    return deck_view(db, require(db, Deck, deck_id, user))


@router.patch("/decks/{deck_id}")
def rename_deck(deck_id: RowId, data: DeckPatch, user: User = Depends(require_user), db: Session = Depends(get_write_db, scope="function")):
    deck = require(db, Deck, deck_id, user)
    changes = data.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(422, 'Choose a title or visibility to update.')
    if deck.unpublished_at is not None:
        if changes.get('visibility', deck.visibility) != deck.visibility:
            raise HTTPException(409, 'Only an administrator can restore sharing for this deck.')
        changes.pop('visibility', None)
    if changes.get('visibility') in {'public','unlisted'}:
        try:
            no_urls(changes.get('title', deck.title))
            for front, back in db.execute(select(Flashcard.front, Flashcard.back).where(Flashcard.deck_id == deck.id)):
                no_urls(front)
                no_urls(back)
        except ValueError as error:
            raise HTTPException(422, str(error)) from error
        if not deck.share_token:
            deck.share_token = secrets.token_urlsafe(32)
    visibility = changes.get('visibility', deck.visibility)
    if visibility != deck.visibility and (deck.visibility == 'private' or visibility != 'public'):
        deck.share_token = secrets.token_urlsafe(32)
    for key,value in changes.items():
        setattr(deck, key, value)
    deck.updated_at = utcnow()
    db.flush()
    return deck_view(db, deck)


@router.delete("/decks/{deck_id}", status_code=204)
def delete_deck(deck_id: RowId, user: User = Depends(require_user), db: Session = Depends(get_write_db, scope="function")):
    db.delete(require(db, Deck, deck_id, user))
    db.flush()
    return Response(status_code=204)


@router.get("/decks/{deck_id}/cards")
def list_cards(deck_id: RowId, user: User = Depends(require_user), db: Session = Depends(get_db)):
    require(db, Deck, deck_id, user)
    return [card_view(card) for card in db.scalars(owned_query(Flashcard, user).where(Flashcard.deck_id == deck_id).order_by(Flashcard.id))]


@router.post("/decks/{deck_id}/cards", status_code=201)
def add_card(deck_id: RowId, data: CardInput, user: User = Depends(require_user), db: Session = Depends(get_write_db, scope="function")):
    deck = require(db, Deck, deck_id, user)
    count = db.scalar(select(func.count()).select_from(Flashcard).join(Deck, Flashcard.deck_id == Deck.id).where(
        Flashcard.deck_id == deck_id, Deck.owner_id == user.id))
    if count >= MAX_CARDS:
        raise HTTPException(409, "This deck has reached its limit of 150 flashcards.")
    require_card_media(db, user.id, deck_id, media_bytes(data.front_image, data.back_image))
    card = Flashcard(deck_id=deck_id, **data.model_dump())
    db.add(card)
    deck.updated_at = utcnow()
    db.flush()
    return card_view(card)


@router.post("/decks/{deck_id}/cards/import", status_code=201)
def import_cards(deck_id: RowId, data: CardImport, user: User = Depends(require_user),
                 db: Session = Depends(get_write_db, scope="function")):
    """Append validated text cards in order, all or nothing, in one write transaction.

    Pydantic has already validated every card before this runs. Nothing here calls Ollama;
    Multiple-Choice prepares distractors when the cards are first studied.
    """
    deck = require(db, Deck, deck_id, user)
    # The marker commits only with the cards, so a failed import can be retried with the same ID.
    if reserve_account_action(db, f"card-import:{user.id}:{data.import_id}", 1):
        raise HTTPException(409, "This import was already saved.")
    count = db.scalar(select(func.count()).select_from(Flashcard).join(Deck, Flashcard.deck_id == Deck.id).where(
        Flashcard.deck_id == deck_id, Deck.owner_id == user.id))
    room = MAX_CARDS - count
    if len(data.cards) > room:
        raise HTTPException(409, f"This deck has room for {room} more flashcard{'s' if room != 1 else ''}, "
                                 f"but the import has {len(data.cards)}. Remove some cards and try again.")
    created = [Flashcard(deck_id=deck_id, front=card.front, back=card.back) for card in data.cards]
    for card in created:
        db.add(card)
        db.flush()  # One insert at a time keeps IDs, and therefore card order, matching the file.
    deck.updated_at = utcnow()
    return {"imported": len(created), "cards": [card_view(card) for card in created]}


@router.get("/cards/recent")
def recent_cards(limit: int = Query(default=12, ge=1, le=30), user: User = Depends(require_user),
                 db: Session = Depends(get_db)):
    rows = db.execute(select(Flashcard, Deck.title).join(Deck, Flashcard.deck_id == Deck.id).where(
        Deck.owner_id == user.id).order_by(Flashcard.created_at.desc(), Flashcard.id.desc()).limit(limit))
    return [{**card_view(card), 'deck_title':title} for card, title in rows]


@router.get("/cards/{card_id}")
def get_card(card_id: RowId, user: User = Depends(require_user), db: Session = Depends(get_db)):
    return card_view(require(db, Flashcard, card_id, user))


@router.patch("/cards/{card_id}")
def edit_card(card_id: RowId, data: CardPatch, user: User = Depends(require_user), db: Session = Depends(get_write_db, scope="function")):
    card = require(db, Flashcard, card_id, user)
    merged = {"card_type": card.card_type, "front": card.front, "back": card.back,
              "front_image":card.front_image, "back_image":card.back_image}
    merged.update(data.model_dump(exclude_unset=True))
    try:
        validated = CardInput(**merged)
    except ValidationError as exc:
        raise HTTPException(422, 'Check the card text and uploaded images.') from exc
    extra = media_bytes(validated.front_image, validated.back_image) - media_bytes(card.front_image, card.back_image)
    require_card_media(db, user.id, card.deck_id, extra)
    for key, value in validated.model_dump().items():
        setattr(card, key, value)
    card.updated_at = utcnow()
    require(db, Deck, card.deck_id, user).updated_at = utcnow()
    db.flush()
    return card_view(card)


@router.delete("/cards/{card_id}", status_code=204)
def delete_card(card_id: RowId, user: User = Depends(require_user), db: Session = Depends(get_write_db, scope="function")):
    card = require(db, Flashcard, card_id, user)
    require(db, Deck, card.deck_id, user).updated_at = utcnow()
    db.delete(card)
    db.flush()
    return Response(status_code=204)


def bulk_cards(db, user, card_ids):
    """Every selected card, or a 404 without revealing which ID failed (missing and foreign look the same)."""
    cards = list(db.scalars(owned_query(Flashcard, user).where(Flashcard.id.in_(card_ids))))
    if len(cards) != len(card_ids):
        raise HTTPException(404, "Some selected cards were not found.")
    return cards


def touch_decks(db, user, deck_ids):
    for deck in db.scalars(select(Deck).where(Deck.owner_id == user.id, Deck.id.in_(set(deck_ids)))):
        deck.updated_at = utcnow()


@router.post("/cards/bulk/delete")
def bulk_delete_cards(data: BulkCards, user: User = Depends(require_user),
                      db: Session = Depends(get_write_db, scope="function")):
    """Delete the selected cards in one transaction; any foreign or missing ID rejects the whole request."""
    cards = bulk_cards(db, user, data.card_ids)
    touch_decks(db, user, [card.deck_id for card in cards])
    for card in cards:
        db.delete(card)
    db.flush()
    return {"deleted": len(cards), "card_ids": sorted(data.card_ids)}


@router.post("/cards/bulk/move")
def bulk_move_cards(data: BulkMove, user: User = Depends(require_user),
                    db: Session = Depends(get_write_db, scope="function")):
    """Move cards into another deck the user owns. The 150-card and photo limits are checked before any change,
    so the move is all or nothing. The distractor triggers drop cached options for moved cards."""
    target = db.scalar(owned_query(Deck, user).where(Deck.id == data.target_deck_id))
    if target is None:
        raise HTTPException(404, "Deck not found.")
    cards = [card for card in bulk_cards(db, user, data.card_ids)]
    moving = [card for card in cards if card.deck_id != target.id]
    if moving:
        count = db.scalar(select(func.count()).select_from(Flashcard).where(Flashcard.deck_id == target.id))
        room = MAX_CARDS - count
        if len(moving) > room:
            raise HTTPException(409, f"The target deck has room for {max(room, 0)} more flashcard{'s' if room != 1 else ''}, "
                                     f"but {len(moving)} were selected.")
        require_card_media(db, user.id, target.id, sum(media_bytes(card.front_image, card.back_image) for card in moving))
        touch_decks(db, user, [card.deck_id for card in moving] + [target.id])
        for card in moving:
            card.deck_id = target.id
            card.updated_at = utcnow()
        db.flush()  # Triggers clear caches that used a moved card as a source; its own options came from the old deck.
        db.execute(delete(FlashcardDistractorCache).where(FlashcardDistractorCache.flashcard_id.in_([card.id for card in moving])))
    return {"moved": len(moving), "unchanged": len(cards) - len(moving), "target_deck_id": target.id}


@router.get("/decks/{deck_id}/sessions")
def session_history(deck_id: RowId, user: User = Depends(require_user), db: Session = Depends(get_db),
                    limit: int = Query(50, ge=1, le=50)):
    require(db, Deck, deck_id, user)
    sessions = db.scalars(owned_query(StudySession, user).where(StudySession.deck_id == deck_id).order_by(StudySession.started_at.desc(), StudySession.id.desc()).limit(limit))
    return [summary_view(db, session) for session in sessions]
