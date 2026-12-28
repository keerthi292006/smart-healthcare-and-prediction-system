import json
import os
import re
from difflib import SequenceMatcher
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session
from core.security import get_current_user_token
from database import get_db
from models import ChatMessageLog, User

router = APIRouter(tags=["chatbot"])

KB_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "data",
    "chatbot_kb.json",
)


def _load_kb() -> dict:
    with open(KB_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


class ChatMessage(BaseModel):
    role: str  # 'user' | 'assistant'
    content: str


class ChatRequest(BaseModel):
    messages: List[ChatMessage]


def _normalize(text: str) -> str:
    return re.sub(r"[^a-z0-9\s']", " ", text.lower()).strip()


def select_rule_based_response(user_text: str) -> tuple[str, str, float]:
    """
    1. Check urgent/emergency red-flag keywords first.
    2. Score each KB intent using keyword overlap + SequenceMatcher text similarity.
    3. Return best matching reply, or safe fallback if confidence is below threshold.
    """
    kb = _load_kb()
    clean = _normalize(user_text)
    words = set(clean.split())

    # 1. Emergency escalation check
    for kw in kb.get("emergency_keywords", []):
        if kw in clean:
            return kb["emergency_reply"], "Emergency Guidance", 1.0

    best_score = 0.0
    best_intent: Optional[dict] = None

    for intent in kb.get("intents", []):
        # Keyword matching score
        kw_hits = 0
        for kw in intent.get("keywords", []):
            if " " in kw:
                if kw in clean:
                    kw_hits += 1
            elif kw in words:
                kw_hits += 1
        kw_score = min(1.0, kw_hits / 2.0) if kw_hits > 0 else 0.0

        # Simple text similarity against sample patterns
        sim_score = 0.0
        for pat in intent.get("patterns", []):
            ratio = SequenceMatcher(None, clean, _normalize(pat)).ratio()
            if ratio > sim_score:
                sim_score = ratio

        combined = max(kw_score * 0.7 + sim_score * 0.3, sim_score)
        if combined > best_score:
            best_score = combined
            best_intent = intent

    if best_intent and best_score >= 0.38:
        return best_intent["reply"], best_intent["category"], round(best_score, 2)

    return kb["fallback_reply"], "General Guidance", round(best_score, 2)


def _get_user(current_user: dict, db: Session) -> User:
    user = db.query(User).filter(User.email == current_user["email"]).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return user


@router.get("/suggestions")
def get_suggested_questions(current_user: dict = Depends(get_current_user_token)):
    kb = _load_kb()
    return {"suggestions": kb.get("suggested_questions", [])}


@router.get("/history")
def get_chat_history(
    current_user: dict = Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    user = _get_user(current_user, db)
    rows = (
        db.query(ChatMessageLog)
        .filter(ChatMessageLog.user_id == user.user_id)
        .order_by(ChatMessageLog.created_at.asc())
        .limit(100)
        .all()
    )
    return {
        "messages": [
            {
                "id": str(r.id),
                "role": r.role,
                "content": r.content,
                "category": r.category or "",
                "timestamp": r.created_at.strftime("%H:%M") if r.created_at else "",
            }
            for r in rows
        ]
    }


@router.delete("/history")
def clear_chat_history(
    current_user: dict = Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    user = _get_user(current_user, db)
    db.query(ChatMessageLog).filter(ChatMessageLog.user_id == user.user_id).delete()
    db.commit()
    return {"message": "Chat history cleared"}


@router.post("/message")
def chat_with_assistant(
    payload: ChatRequest,
    current_user: dict = Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    if not payload.messages:
        raise HTTPException(status_code=400, detail="Empty conversation history.")

    user = _get_user(current_user, db)
    last_user_msg = next(
        (m.content.strip() for m in reversed(payload.messages) if m.role == "user"),
        "",
    )
    if not last_user_msg:
        raise HTTPException(status_code=400, detail="No user message provided.")

    reply, category, confidence = select_rule_based_response(last_user_msg)

    user_row = ChatMessageLog(user_id=user.user_id, role="user", content=last_user_msg)
    bot_row = ChatMessageLog(
        user_id=user.user_id,
        role="assistant",
        content=reply,
        category=category,
    )
    db.add(user_row)
    db.add(bot_row)
    db.commit()
    db.refresh(bot_row)

    kb = _load_kb()
    return {
        "reply": reply,
        "category": category,
        "confidence": confidence,
        "timestamp": bot_row.created_at.strftime("%H:%M") if bot_row.created_at else "",
        "suggested_questions": kb.get("suggested_questions", []),
    }
