from typing import Annotated, Literal
from uuid import UUID

from fastapi import Path

from pydantic import BaseModel, ConfigDict, Field, field_validator
from app.services.card_images import MAX_IMAGE_DATA_URL_LENGTH, validate_card_image
from app.services.content_policy import no_urls

# Database row ids are 64-bit; larger path values must not reach SQLite.
RowId = Annotated[int, Path(ge=1, le=2**63 - 1)]
CardType = Literal["two_sided"]
Difficulty = Literal["easy", "normal", "hard"]


class InputModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class DeckInput(InputModel):
    title: str = Field(min_length=1, max_length=120)
    visibility: Literal['private', 'public', 'unlisted'] = 'private'

    _no_links = field_validator('title')(no_urls)


class DeckPatch(InputModel):
    title: str | None = Field(default=None, min_length=1, max_length=120)
    visibility: Literal['private', 'public', 'unlisted'] | None = None

    @field_validator('title', 'visibility')
    @classmethod
    def valid_value(cls, value, info):
        if value is None:
            raise ValueError('This field cannot be null.')
        return no_urls(value) if info.field_name == 'title' else value


class CardInput(InputModel):
    card_type: CardType = "two_sided"
    front: str = Field(min_length=1, max_length=10000)
    back: str = Field(min_length=1, max_length=10000)
    front_image: str | None = Field(default=None, max_length=MAX_IMAGE_DATA_URL_LENGTH)
    back_image: str | None = Field(default=None, max_length=MAX_IMAGE_DATA_URL_LENGTH)
    _no_links = field_validator('front', 'back')(no_urls)

    @field_validator("front_image", "back_image")
    @classmethod
    def valid_images(cls, value):
        return validate_card_image(value)


IMPORT_TEXT_LIMIT = 250  # Matches the deck editor, so imported cards stay editable there.


class ImportCard(InputModel):
    """One imported text card. Only ``front`` and ``back`` are accepted."""
    front: str = Field(min_length=1, max_length=IMPORT_TEXT_LIMIT, strict=True)
    back: str = Field(min_length=1, max_length=IMPORT_TEXT_LIMIT, strict=True)
    _no_links = field_validator('front', 'back')(no_urls)


class CardImport(InputModel):
    # Client-generated per import attempt; a repeated ID is refused so retries cannot duplicate cards.
    import_id: UUID
    cards: list[ImportCard] = Field(min_length=1, max_length=150)


class BulkCards(InputModel):
    # One request edits at most one deck's worth of cards; duplicates are refused rather than silently merged.
    card_ids: list[int] = Field(min_length=1, max_length=150)

    @field_validator("card_ids")
    @classmethod
    def distinct(cls, value):
        if len(set(value)) != len(value):
            raise ValueError("Each card can be selected once.")
        return value


class BulkMove(BulkCards):
    target_deck_id: int


class CardPatch(InputModel):
    card_type: CardType | None = None
    front: str | None = Field(default=None, min_length=1, max_length=10000)
    back: str | None = Field(default=None, min_length=1, max_length=10000)
    front_image: str | None = Field(default=None, max_length=MAX_IMAGE_DATA_URL_LENGTH)
    back_image: str | None = Field(default=None, max_length=MAX_IMAGE_DATA_URL_LENGTH)

    @field_validator('front', 'back')
    @classmethod
    def no_links(cls, value):
        return no_urls(value) if value is not None else value

    @field_validator("front_image", "back_image")
    @classmethod
    def valid_images(cls, value):
        return validate_card_image(value)

    @field_validator("card_type", "front", "back")
    @classmethod
    def reject_null(cls, value):
        if value is None:
            raise ValueError("This field cannot be null.")
        return value


class PresentationInput(InputModel):
    presentation_number: int = Field(ge=1, strict=True)
    presentation_token: str = Field(min_length=36, max_length=36)


class RatingInput(PresentationInput):
    difficulty: Difficulty


class MultipleChoiceTiming(InputModel):
    scope: Literal["question", "deck"]
    seconds: int = Field(strict=True, ge=1, le=10800)

    @field_validator("seconds")
    @classmethod
    def question_limit(cls, value, info):
        if info.data.get("scope") == "question" and value > 3600:
            raise ValueError("Per-question timing supports up to 3600 seconds.")
        return value


class MultipleChoiceAnswer(InputModel):
    question_id: str = Field(min_length=36, max_length=36)
    option_id: str = Field(min_length=36, max_length=36)
