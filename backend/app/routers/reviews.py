from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.review import AIGrade
from app.schemas.review import (
    ReviewCreateRequest,
    ReviewResponse,
    ReviewSummaryResponse,
)
from app.services.review_service import ReviewService

router = APIRouter(prefix="/api/reviews", tags=["Reviews"])


@router.post("", response_model=ReviewResponse, status_code=status.HTTP_201_CREATED)
def create_review(
    payload: ReviewCreateRequest,
    db: Session = Depends(get_db),
):
    """Mengirim ulasan untuk pesanan SELESAI + penilaian AI otomatis (publik)."""
    return ReviewService(db).create_review(payload)


@router.get("", response_model=list[ReviewResponse])
def list_reviews(
    ai_grade: AIGrade | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
):
    """Daftar ulasan pembeli (publik, dapat difilter berdasarkan ai_grade)."""
    return ReviewService(db).list_reviews(ai_grade=ai_grade, limit=limit)


@router.get("/summary", response_model=ReviewSummaryResponse)
def get_review_summary(db: Session = Depends(get_db)):
    """Ringkasan rata-rata rating, skor AI, dan distribusi grade A/B/C/D."""
    return ReviewService(db).get_summary()


@router.get("/order/{order_uuid}", response_model=ReviewResponse)
def get_review_by_order(
    order_uuid: str,
    db: Session = Depends(get_db),
):
    """Melihat ulasan berdasarkan order_uuid pesanan."""
    return ReviewService(db).get_by_order_uuid(order_uuid)