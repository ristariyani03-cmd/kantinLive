import json
from typing import Any

from sqlalchemy.orm import Session

from app.models.audit_log import AuditLog
from app.repositories.audit_log_repository import AuditLogRepository


class AuditService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = AuditLogRepository(db)

    def record(
        self,
        action: str,
        entity_type: str,
        entity_id: int | str | None = None,
        user_id: int | None = None,
        details: dict[str, Any] | None = None,
        commit: bool = False,
    ) -> AuditLog:
        """Mencatat jejak aktivitas ke tabel audit_logs."""
        details_json = (
            json.dumps(details, ensure_ascii=False, default=str)
            if details is not None
            else None
        )
        log = self.repo.create(
            user_id=user_id,
            action=action,
            entity_type=entity_type,
            entity_id=str(entity_id) if entity_id is not None else None,
            details=details_json,
        )
        if commit:
            self.db.commit()
            self.db.refresh(log)
        return log