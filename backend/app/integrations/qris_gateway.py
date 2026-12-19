from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from decimal import Decimal
import logging
import time
import uuid

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class QRISGenerationResult:
    """Hasil pembuatan tagihan QRIS (sukses atau rekomendasi fallback)."""

    success: bool
    provider: str
    amount: Decimal
    attempts: int
    reference_id: str | None = None
    qr_string: str | None = None
    expires_at: datetime | None = None
    fallback_recommended: bool = False
    fallback_method: str | None = None
    error_message: str | None = None


@dataclass(frozen=True)
class PaymentVerificationResult:
    """Hasil pengecekan status pembayaran QRIS."""

    reference_id: str
    is_paid: bool
    provider_status: str
    checked_at: datetime


class PaymentGateway(ABC):
    """Kontrak abstrak payment gateway (prinsip DIP / OCP pada SOLID)."""

    @abstractmethod
    def generate_qris(
        self,
        order_code: str,
        amount: Decimal,
        *,
        simulate_transient_failures: int = 0,
        simulate_outage: bool = False,
    ) -> QRISGenerationResult:
        """Membuat payload QRIS dengan mekanisme retry dan fallback."""

    @abstractmethod
    def verify_payment(
        self,
        reference_id: str,
        *,
        mark_as_paid: bool = False,
    ) -> PaymentVerificationResult:
        """Memeriksa status pembayaran QRIS berdasarkan reference_id."""


class SimulatedQRISGateway(PaymentGateway):
    """Simulator QRIS untuk praktikum: mendukung retry backoff & fallback KASIR."""

    PROVIDER_NAME = "KantinLive-QRIS-Sim"

    def __init__(
        self,
        max_retries: int = 2,
        base_delay_seconds: float = 0.2,
        expiry_minutes: int = 15,
    ) -> None:
        self.max_retries = max_retries
        self.base_delay_seconds = base_delay_seconds
        self.expiry_minutes = expiry_minutes

    def _build_qris_payload(
        self, order_code: str, reference_id: str, amount: Decimal
    ) -> str:
        # Format string menyerupai EMVCo QRIS agar mudah di-render di Frontend
        clean_amount = f"{amount:.0f}"
        return (
            f"000201010212"
            f"26540014ID.KANTINLIVE.WWW0118{reference_id}"
            f"530336054{len(clean_amount):02d}{clean_amount}"
            f"5802ID5910KANTINLIVE6006KAMPUS"
            f"62{len(order_code) + 4:02d}01{len(order_code):02d}{order_code}"
        )

    def generate_qris(
        self,
        order_code: str,
        amount: Decimal,
        *,
        simulate_transient_failures: int = 0,
        simulate_outage: bool = False,
    ) -> QRISGenerationResult:
        max_attempts = 1 + self.max_retries
        last_error = "Gateway QRIS tidak merespons."

        for attempt in range(1, max_attempts + 1):
            try:
                if simulate_outage:
                    raise ConnectionError(
                        "Server penyedia QRIS sedang mengalami gangguan (timeout)."
                    )

                if attempt <= simulate_transient_failures:
                    raise ConnectionError(
                        f"Koneksi QRIS terputus sementara pada percobaan ke-{attempt}."
                    )

                reference_id = f"QR-{uuid.uuid4().hex[:12].upper()}"
                expires_at = datetime.now(timezone.utc) + timedelta(
                    minutes=self.expiry_minutes
                )
                qr_string = self._build_qris_payload(order_code, reference_id, amount)

                logger.info(
                    "QRIS berhasil dibuat untuk %s (ref=%s, attempt=%d)",
                    order_code,
                    reference_id,
                    attempt,
                )
                return QRISGenerationResult(
                    success=True,
                    provider=self.PROVIDER_NAME,
                    amount=amount,
                    attempts=attempt,
                    reference_id=reference_id,
                    qr_string=qr_string,
                    expires_at=expires_at,
                )
            except ConnectionError as exc:
                last_error = str(exc)
                logger.warning(
                    "Gagal membuat QRIS %s (attempt %d/%d): %s",
                    order_code,
                    attempt,
                    max_attempts,
                    last_error,
                )
                if attempt < max_attempts:
                    delay = self.base_delay_seconds * (2 ** (attempt - 1))
                    time.sleep(delay)

        # Semua percobaan gagal -> kembalikan rekomendasi fallback (bukan crash 500)
        return QRISGenerationResult(
            success=False,
            provider=self.PROVIDER_NAME,
            amount=amount,
            attempts=max_attempts,
            fallback_recommended=True,
            fallback_method="KASIR",
            error_message=last_error,
        )

    def verify_payment(
        self,
        reference_id: str,
        *,
        mark_as_paid: bool = False,
    ) -> PaymentVerificationResult:
        return PaymentVerificationResult(
            reference_id=reference_id,
            is_paid=mark_as_paid,
            provider_status="SETTLED" if mark_as_paid else "PENDING",
            checked_at=datetime.now(timezone.utc),
        )


qris_gateway: PaymentGateway = SimulatedQRISGateway()