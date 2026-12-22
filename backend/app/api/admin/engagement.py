"""Admin moderation of customer reviews and the newsletter subscriber list."""

import math
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import NewsletterSubscriber, Product, Review, User
from app.schemas import VisibilityIn

router = APIRouter(tags=["admin-engagement"])


def _review_row(r: Review, product_name: str, email: str | None) -> dict:
    return {"id": r.id, "product_id": r.product_id, "product_name": product_name, "author_name": r.author_name,
            "user_email": email, "rating": r.rating, "title": r.title, "body": r.body,
            "verified_purchase": r.verified_purchase, "is_visible": r.is_visible, "created_at": r.created_at}


def _one(db: Session, review_id: int) -> dict:
    row = db.execute(
        select(Review, Product.name, User.email).join(Product, Product.id == Review.product_id)
        .outerjoin(User, User.id == Review.user_id).where(Review.id == review_id)).first()
    if row is None:
        raise HTTPException(404, "Review not found")
    return _review_row(*row)


@router.get("/reviews")
def list_reviews(status: Literal["all", "visible", "hidden"] = "all", page: int = Query(1, ge=1, le=10000),
                 page_size: int = Query(20, ge=1, le=100), db: Session = Depends(get_db)) -> dict:
    cond = []
    if status == "visible":
        cond.append(Review.is_visible.is_(True))
    elif status == "hidden":
        cond.append(Review.is_visible.is_(False))
    total = db.scalar(select(func.count(Review.id)).where(*cond)) or 0
    rows = db.execute(
        select(Review, Product.name, User.email).join(Product, Product.id == Review.product_id)
        .outerjoin(User, User.id == Review.user_id).where(*cond)
        .order_by(Review.created_at.desc(), Review.id.desc()).offset((page - 1) * page_size).limit(page_size)
    ).all()
    return {"items": [_review_row(*r) for r in rows], "total": total, "page": page,
            "pages": math.ceil(total / page_size) if total else 0}


@router.post("/reviews/{review_id}/visibility")
def set_visibility(review_id: int, data: VisibilityIn, db: Session = Depends(get_db)) -> dict:
    review = db.get(Review, review_id)
    if review is None:
        raise HTTPException(404, "Review not found")
    review.is_visible = data.is_visible
    db.commit()
    return _one(db, review_id)


@router.delete("/reviews/{review_id}", status_code=204)
def delete_review(review_id: int, db: Session = Depends(get_db)) -> Response:
    review = db.get(Review, review_id)
    if review is None:
        raise HTTPException(404, "Review not found")
    db.delete(review)
    db.commit()
    return Response(status_code=204)


@router.get("/subscribers")
def list_subscribers(page: int = Query(1, ge=1, le=10000), page_size: int = Query(50, ge=1, le=200),
                     db: Session = Depends(get_db)) -> dict:
    total = db.scalar(select(func.count(NewsletterSubscriber.id))) or 0
    rows = db.scalars(select(NewsletterSubscriber).order_by(NewsletterSubscriber.created_at.desc(),
                                                            NewsletterSubscriber.id.desc())
                      .offset((page - 1) * page_size).limit(page_size)).all()
    return {"items": [{"id": s.id, "email": s.email, "source": s.source, "created_at": s.created_at} for s in rows],
            "total": total, "page": page, "pages": math.ceil(total / page_size) if total else 0}


@router.delete("/subscribers/{subscriber_id}", status_code=204)
def delete_subscriber(subscriber_id: int, db: Session = Depends(get_db)) -> Response:
    sub = db.get(NewsletterSubscriber, subscriber_id)
    if sub is None:
        raise HTTPException(404, "Subscriber not found")
    db.delete(sub)
    db.commit()
    return Response(status_code=204)
