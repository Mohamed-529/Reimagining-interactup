"""Deterministic, multi-dimensional speech analysis engine for InteractUp Speaking Studio."""

from __future__ import annotations

import re
from dataclasses import dataclass

from app.schemas.passport import FluencyTier

FILLER_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("um", re.compile(r"\bum+\b", re.IGNORECASE)),
    ("uh", re.compile(r"\buh+\b", re.IGNORECASE)),
    ("like", re.compile(r"\blike\b", re.IGNORECASE)),
    ("basically", re.compile(r"\bbasically\b", re.IGNORECASE)),
    ("actually", re.compile(r"\bactually\b", re.IGNORECASE)),
    ("you know", re.compile(r"\byou\s+know\b", re.IGNORECASE)),
    ("sort of", re.compile(r"\bsort\s+of\b", re.IGNORECASE)),
    ("kind of", re.compile(r"\bkind\s+of\b", re.IGNORECASE)),
    ("literally", re.compile(r"\bliterally\b", re.IGNORECASE)),
)

TRANSITION_MARKERS: frozenset[str] = frozenset(
    {
        "first",
        "second",
        "finally",
        "because",
        "therefore",
        "however",
        "instead",
        "specifically",
        "while",
        "whereas",
        "today",
        "impact",
        "result",
        "solution",
        "focus",
        "proves",
        "example",
        "verify",
    }
)

STOP_WORDS: frozenset[str] = frozenset(
    {
        "a",
        "an",
        "the",
        "and",
        "or",
        "but",
        "to",
        "of",
        "in",
        "on",
        "at",
        "for",
        "is",
        "are",
        "was",
        "were",
        "be",
        "it",
        "this",
        "that",
        "with",
        "as",
        "by",
        "we",
        "our",
        "you",
        "your",
        "i",
        "my",
    }
)

_NUMBER_OR_METRIC_RE = re.compile(
    r"\b(\d+(?:\.\d+)?%?|thirty|sixty|eighty|fifty|hundred|thousand|million|first|second|third|half|twice)\b",
    re.IGNORECASE,
)


@dataclass(frozen=True, slots=True)
class SpeechAnalysisResult:
    """Structured diagnostic breakdown computed deterministically from speech transcript."""

    word_count: int
    wpm: float
    filler_words: list[str]
    filler_count: int
    clarity_score: int
    pacing_score: int
    structure_score: int
    vocabulary_diversity: float
    confidence_score: int
    confidence_tier: FluencyTier
    actionable_coach_tip: str
    feedback_strengths: list[str]
    feedback_improvements: list[str]


def classify_fluency_tier(wpm: float, filler_ratio: float) -> FluencyTier:
    """Map speaking cadence and filler density to canonical InteractUp FluencyTier."""
    if 120.0 <= wpm <= 168.0 and filler_ratio <= 0.025:
        return "Keynote"
    if 105.0 <= wpm <= 185.0 and filler_ratio <= 0.06:
        return "Persuasive"
    if 80.0 <= wpm <= 200.0 and filler_ratio <= 0.12:
        return "Articulate"
    return "Foundations"


def _compute_pacing_score(wpm: float) -> int:
    if wpm <= 0.0:
        return 0
    if 120.0 <= wpm <= 165.0:
        return 100
    distance = (120.0 - wpm) if wpm < 120.0 else (wpm - 165.0)
    return max(20, min(100, round(100 - distance * 0.9)))


def _compute_structure_score(
    transcript: str,
    words: list[str],
    vocabulary_diversity: float,
) -> int:
    """Score rhetorical structure: multi-sentence cadence, transitions, concrete proof & closing."""
    if not words:
        return 0

    raw_sentences = [s.strip() for s in re.split(r"[.!?]+", transcript) if s.strip()]
    sentence_count = len(raw_sentences)
    lower_words = {w.lower() for w in words}

    score = 25
    # 1. Multi-sentence framing (hook + body + takeaway)
    if sentence_count >= 3:
        score += 25
    elif sentence_count == 2:
        score += 18
    elif len(words) >= 20:
        score += 10

    # 2. Logical transitions & framing signposts
    transition_hits = len(lower_words & TRANSITION_MARKERS)
    score += min(20, transition_hits * 7)

    # 3. Concrete quantifiers, examples, or numeric proof points
    metric_hits = len(_NUMBER_OR_METRIC_RE.findall(transcript))
    score += min(15, metric_hits * 8)

    # 4. Lexical richness reward (avoids repetitive stalling)
    if vocabulary_diversity >= 0.55 and len(words) >= 18:
        score += 15
    elif vocabulary_diversity >= 0.42 and len(words) >= 12:
        score += 9

    return max(0, min(100, score))


def analyze_speech(transcript: str, elapsed_seconds: float) -> SpeechAnalysisResult:
    """Compute full Phase 2 speech analytics and structured actionable coaching feedback."""
    words = re.findall(r"[A-Za-z0-9']+", transcript)
    word_count = len(words)
    safe_duration = max(0.5, elapsed_seconds)
    wpm = round((word_count / safe_duration) * 60.0, 1) if word_count > 0 else 0.0

    detected_fillers: list[str] = []
    for label, pattern in FILLER_PATTERNS:
        matches = pattern.findall(transcript)
        detected_fillers.extend([label] * len(matches))

    filler_count = len(detected_fillers)
    filler_ratio = (filler_count / word_count) if word_count > 0 else 1.0

    clarity_penalty = min(55, filler_count * 9)
    clarity_score = max(25, min(100, 100 - clarity_penalty)) if word_count > 0 else 0

    pacing_score = _compute_pacing_score(wpm)

    content_words = [w.lower() for w in words if w.lower() not in STOP_WORDS]
    if content_words:
        vocabulary_diversity = round(len(set(content_words)) / len(content_words), 2)
    elif word_count > 0:
        vocabulary_diversity = round(len({w.lower() for w in words}) / word_count, 2)
    else:
        vocabulary_diversity = 0.0

    structure_score = _compute_structure_score(
        transcript=transcript,
        words=words,
        vocabulary_diversity=vocabulary_diversity,
    )

    pace_penalty = 0 if 115.0 <= wpm <= 170.0 else min(30, int(abs(wpm - 142.0) * 0.35))
    confidence_score = (
        max(15, min(100, 100 - pace_penalty - min(42, filler_count * 7))) if word_count > 0 else 0
    )
    tier = classify_fluency_tier(wpm=wpm, filler_ratio=filler_ratio)

    # Prioritized coaching guidance grounded strictly in observed metrics
    strengths: list[str] = []
    improvements: list[str] = []

    if filler_count == 0 and word_count >= 12:
        strengths.append("Zero filler words detected—clean executive articulation.")
    elif filler_count <= 2 and word_count >= 15:
        strengths.append(f"Low filler density ({filler_count} caught across {word_count} words).")

    if 120.0 <= wpm <= 165.0:
        strengths.append(f"Controlled podium cadence at {wpm:.1f} WPM (target 120-165 WPM).")

    if structure_score >= 70:
        strengths.append("Strong argument structure with clear transitions and concrete framing.")
    elif vocabulary_diversity >= 0.65 and word_count >= 15:
        strengths.append(
            f"High lexical clarity ({int(vocabulary_diversity * 100)}% unique phrasing)."
        )

    if not strengths:
        strengths.append(
            f"Completed {word_count}-word verbal rehearsal—keep building rhythm and structure."
        )

    if filler_count >= 3:
        top_filler = detected_fillers[0]
        coach_tip = (
            f"Replace '{top_filler}' pauses with a deliberate 0.5s silent breath "
            "to sharpen executive authority."
        )
        improvements.append(
            f"Eliminate repeated '{top_filler}' fillers ({filler_count} total) using silent beats."
        )
    elif wpm > 170.0:
        coach_tip = (
            "Pace ran hot above 170 WPM—anchor your key proof point with a slow deliberate beat."
        )
        improvements.append(
            f"Slow down from {wpm:.1f} WPM toward 145 WPM so listeners absorb each metric."
        )
    elif wpm < 110.0:
        coach_tip = (
            "Pick up opening momentum toward 135 WPM to hook listeners within the first 5 seconds."
        )
        improvements.append(
            f"Raise delivery energy from {wpm:.1f} WPM toward 130-150 WPM with crisp openings."
        )
    else:
        coach_tip = (
            "Crisp executive cadence and clean phrasing—ready to verify for your Growth Passport."
        )

    if structure_score < 60:
        improvements.append(
            "Add one concrete metric or signpost ('first', 'because') to sharpen structure."
        )
    if word_count < 20:
        improvements.append(
            f"Expand past 20 spoken words (recorded {word_count}) to meet evidence verification."
        )
    if not improvements:
        improvements.append(
            "Next challenge: deliver a rebuttal under 145 WPM with two concrete proof points."
        )

    return SpeechAnalysisResult(
        word_count=word_count,
        wpm=wpm,
        filler_words=detected_fillers,
        filler_count=filler_count,
        clarity_score=clarity_score,
        pacing_score=pacing_score,
        structure_score=structure_score,
        vocabulary_diversity=vocabulary_diversity,
        confidence_score=confidence_score,
        confidence_tier=tier,
        actionable_coach_tip=coach_tip,
        feedback_strengths=strengths[:3],
        feedback_improvements=improvements[:3],
    )
