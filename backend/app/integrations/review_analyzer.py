from abc import ABC, abstractmethod
from dataclasses import dataclass
from decimal import Decimal, ROUND_HALF_UP
import re

from app.models.review import AIGrade

_TOKEN_RE = re.compile(r"[a-zA-Z]+")

_NEGATORS = {"tidak", "kurang", "gak", "ga", "gk", "bukan", "belum", "jangan"}

_POSITIVE_KEYWORDS = {
    "enak",
    "lezat",
    "mantap",
    "nikmat",
    "gurih",
    "segar",
    "cepat",
    "ramah",
    "bagus",
    "puas",
    "murah",
    "bersih",
    "rapi",
    "hangat",
    "porsi",
    "rekomendasi",
    "recommended",
    "terbaik",
    "suka",
    "juara",
}

_NEGATIVE_KEYWORDS = {
    "lambat",
    "lama",
    "mahal",
    "asin",
    "hambar",
    "dingin",
    "basi",
    "gosong",
    "kotor",
    "buruk",
    "jelek",
    "kecewa",
    "salah",
    "tumpah",
    "sedikit",
    "keras",
    "mentah",
    "amis",
    "pahit",
    "jutek",
}

_BASE_SCORE_BY_RATING: dict[int, Decimal] = {
    5: Decimal("0.85"),
    4: Decimal("0.72"),
    3: Decimal("0.52"),
    2: Decimal("0.32"),
    1: Decimal("0.15"),
}


@dataclass(frozen=True)
class ReviewAnalysisResult:
    grade: AIGrade
    score: Decimal
    notes: str


class ReviewAnalyzer(ABC):
    """Kontrak abstrak penilai kualitas & sentimen ulasan (DIP / OCP SOLID)."""

    @abstractmethod
    def analyze(self, rating: int, comment: str | None) -> ReviewAnalysisResult:
        """Menghasilkan ai_grade, ai_score (0.00-1.00), dan ai_notes."""


class RuleBasedReviewAnalyzer(ReviewAnalyzer):
    """Analyzer deterministik offline berbasis rating + leksikon Bahasa Indonesia."""

    @staticmethod
    def _grade_from_score(score: Decimal) -> AIGrade:
        if score >= Decimal("0.80"):
            return AIGrade.A
        if score >= Decimal("0.60"):
            return AIGrade.B
        if score >= Decimal("0.40"):
            return AIGrade.C
        return AIGrade.D

    def analyze(self, rating: int, comment: str | None) -> ReviewAnalysisResult:
        base_score = _BASE_SCORE_BY_RATING.get(rating, Decimal("0.50"))
        clean_comment = comment.strip() if comment else ""

        if not clean_comment:
            score = base_score.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
            grade = self._grade_from_score(score)
            return ReviewAnalysisResult(
                grade=grade,
                score=score,
                notes=(
                    f"Dinilai dari rating bintang {rating}/5 tanpa komentar tambahan "
                    f"(Grade {grade.value})."
                ),
            )

        tokens = [tok.lower() for tok in _TOKEN_RE.findall(clean_comment)]
        pos_cues: list[str] = []
        neg_cues: list[str] = []

        for idx, token in enumerate(tokens):
            prev_token = tokens[idx - 1] if idx > 0 else ""
            is_negated = prev_token in _NEGATORS

            if token in _POSITIVE_KEYWORDS:
                if is_negated:
                    phrase = f"{prev_token} {token}"
                    if phrase not in neg_cues:
                        neg_cues.append(phrase)
                elif token not in pos_cues:
                    pos_cues.append(token)
            elif token in _NEGATIVE_KEYWORDS:
                if is_negated:
                    phrase = f"{prev_token} {token}"
                    if phrase not in pos_cues:
                        pos_cues.append(phrase)
                elif token not in neg_cues:
                    neg_cues.append(token)

        pos_bonus = min(Decimal("0.05") * len(pos_cues), Decimal("0.15"))
        neg_penalty = min(Decimal("0.07") * len(neg_cues), Decimal("0.25"))

        raw_score = base_score + pos_bonus - neg_penalty
        clamped_score = max(Decimal("0.00"), min(Decimal("1.00"), raw_score))
        score = clamped_score.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        grade = self._grade_from_score(score)

        note_parts = [f"Rating {rating}/5"]
        if pos_cues:
            note_parts.append(f"sinyal positif: {', '.join(pos_cues[:5])}")
        if neg_cues:
            note_parts.append(f"perlu perbaikan: {', '.join(neg_cues[:5])}")
        if not pos_cues and not neg_cues:
            note_parts.append("komentar netral (tanpa kata kunci kuat)")

        return ReviewAnalysisResult(
            grade=grade,
            score=score,
            notes=f"{'; '.join(note_parts)}.",
        )


review_analyzer: ReviewAnalyzer = RuleBasedReviewAnalyzer()