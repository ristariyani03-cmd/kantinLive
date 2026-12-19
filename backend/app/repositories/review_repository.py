from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.models.order import Order
from app.models.review import AIGrade, Review


class ReviewRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def get_by_order_id(self, order_id: int) -> Review | None:
        stmt = select(Review).where(Review.order_id == order_id)
        return self.db.execute(stmt).scalar_one_or_none()

    def get_by_order_uuid(self, order_uuid: str) -> Review | None:
        stmt = (
            select(Review)
            .join(Order, Review.order_id == Order.id)
            .options(joinedload(Review.order))
            .where(Order.order_uuid == order_uuid)
        )
        return self.db.execute(stmt).scalar_one_or_none()

    def list_reviews(
        self,
        ai_grade: AIGrade | None = None,
        limit: int = 50,
    ) -> list[Review]:
        stmt = select(Review).options(joinedload(Review.order))
        if ai_grade is not None:
            stmt = stmt.where(Review.ai_grade == ai_grade)
        stmt = stmt.order_by(Review.id.desc()).limit(limit)
        return list(self.db.execute(stmt).scalars().all())

    def get_summary(self) -> dict[str, Any]:
        stats_stmt = select(
            func.count(Review.id),
            func.avg(Review.rating),
            func.avg(Review.ai_score),
        )
        total, avg_rating, avg_ai_score = self.db.execute(stats_stmt).one()

        grade_stmt = select(Review.ai_grade, func.count(Review.id)).group_by(
            Review.ai_grade
        )
        distribution = {grade.value: 0 for grade in AIGrade}
        for grade, count in self.db.execute(grade_stmt).all():
            key = grade.value if isinstance(grade, AIGrade) else str(grade)
            distribution[key] = int(count)

        return {
            "total_reviews": int(total or 0),
            "average_rating": round(float(avg_rating), 2)
            if avg_rating is not None
            else 0.0,
            "average_ai_score": round(float(avg_ai_score), 2)
            if avg_ai_score is not None
            else 0.0,
            "grade_distribution": distribution,
        }

    def add(self, review: Review) -> Review:
        self.db.add(review)
        self.db.flush()
        return review