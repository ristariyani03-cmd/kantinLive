from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field

from app.models.review import AIGrade


class ReviewCreateRequest(BaseModel):
    order_uuid: str = Field(min_length=1, max_length=36)
    rating: int = Field(ge=1, le=5)
    comment: str | None = Field(default=None, max_length=1000)


class ReviewResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    order_id: int
    order_uuid: str
    customer_name: str
    table_number: str
    rating: int
    comment: str | None = None
    ai_grade: AIGrade
    ai_score: Decimal
    ai_notes: str | None = None
    created_at: datetime


class ReviewSummaryResponse(BaseModel):
    total_reviews: int
    average_rating: float
    average_ai_score: float
    grade_distribution: dict[str, int]