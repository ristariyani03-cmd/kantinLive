from fastapi import status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import AppException, ErrorType
from app.core.socket_manager import STAFF_ROOM, emit_event_sync
from app.integrations.review_analyzer import review_analyzer
from app.models.order import OrderStatus
from app.models.review import AIGrade, Review
from app.repositories.order_repository import OrderRepository
from app.repositories.review_repository import ReviewRepository
from app.schemas.review import (
    ReviewCreateRequest,
    ReviewResponse,
    ReviewSummaryResponse,
)
from app.services.audit_service import AuditService


class ReviewService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.review_repo = ReviewRepository(db)
        self.order_repo = OrderRepository(db)
        self.audit = AuditService(db)

    @staticmethod
    def _to_response(
        review: Review,
        *,
        order_uuid: str,
        customer_name: str,
        table_number: str,
    ) -> ReviewResponse:
        return ReviewResponse(
            id=review.id,
            order_id=review.order_id,
            order_uuid=order_uuid,
            customer_name=customer_name,
            table_number=table_number,
            rating=review.rating,
            comment=review.comment,
            ai_grade=review.ai_grade,
            ai_score=review.ai_score,
            ai_notes=review.ai_notes,
            created_at=review.created_at,
        )

    def create_review(self, payload: ReviewCreateRequest) -> ReviewResponse:
        clean_uuid = payload.order_uuid.strip()
        clean_comment = (
            payload.comment.strip() or None if payload.comment is not None else None
        )

        order = self.order_repo.get_by_uuid(clean_uuid)
        if order is None:
            raise AppException(
                message="Pesanan dengan kode UUID tersebut tidak ditemukan.",
                status_code=status.HTTP_404_NOT_FOUND,
                error_type=ErrorType.BUSINESS_ERROR,
            )

        if order.status != OrderStatus.SELESAI:
            raise AppException(
                message=(
                    f"Ulasan hanya dapat dikirim untuk pesanan berstatus 'SELESAI' "
                    f"(status saat ini: '{order.status.value}')."
                ),
                status_code=status.HTTP_409_CONFLICT,
                error_type=ErrorType.BUSINESS_ERROR,
            )

        if self.review_repo.get_by_order_id(order.id) is not None:
            raise AppException(
                message="Pesanan ini sudah pernah diberi ulasan.",
                status_code=status.HTTP_409_CONFLICT,
                error_type=ErrorType.BUSINESS_ERROR,
            )

        order_id = order.id
        order_uuid = order.order_uuid
        customer_name = order.customer_name
        table_number = order.table_number

        analysis = review_analyzer.analyze(payload.rating, clean_comment)
        review = Review(
            order_id=order_id,
            rating=payload.rating,
            comment=clean_comment,
            ai_grade=analysis.grade,
            ai_score=analysis.score,
            ai_notes=analysis.notes,
        )

        try:
            self.review_repo.add(review)
            self.audit.record(
                action="REVIEW_CREATED",
                entity_type="review",
                entity_id=review.id,
                user_id=None,
                details={
                    "order_uuid": order_uuid,
                    "rating": payload.rating,
                    "ai_grade": analysis.grade.value,
                    "ai_score": str(analysis.score),
                },
            )
            self.db.commit()
            self.db.refresh(review)
        except IntegrityError:
            self.db.rollback()
            raise AppException(
                message="Pesanan ini sudah pernah diberi ulasan.",
                status_code=status.HTTP_409_CONFLICT,
                error_type=ErrorType.BUSINESS_ERROR,
            )
        except Exception:
            self.db.rollback()
            raise

        resp = self._to_response(
            review,
            order_uuid=order_uuid,
            customer_name=customer_name,
            table_number=table_number,
        )
        emit_event_sync("review:new", resp.model_dump(mode="json"), room=STAFF_ROOM)
        return resp

    def list_reviews(
        self,
        ai_grade: AIGrade | None = None,
        limit: int = 50,
    ) -> list[ReviewResponse]:
        reviews = self.review_repo.list_reviews(ai_grade=ai_grade, limit=limit)
        return [
            self._to_response(
                item,
                order_uuid=item.order.order_uuid if item.order else "",
                customer_name=item.order.customer_name if item.order else "",
                table_number=item.order.table_number if item.order else "",
            )
            for item in reviews
        ]

    def get_summary(self) -> ReviewSummaryResponse:
        return ReviewSummaryResponse(**self.review_repo.get_summary())

    def get_by_order_uuid(self, order_uuid: str) -> ReviewResponse:
        review = self.review_repo.get_by_order_uuid(order_uuid.strip())
        if review is None:
            raise AppException(
                message="Belum ada ulasan untuk pesanan tersebut.",
                status_code=status.HTTP_404_NOT_FOUND,
                error_type=ErrorType.BUSINESS_ERROR,
            )
        return self._to_response(
            review,
            order_uuid=review.order.order_uuid if review.order else "",
            customer_name=review.order.customer_name if review.order else "",
            table_number=review.order.table_number if review.order else "",
        )