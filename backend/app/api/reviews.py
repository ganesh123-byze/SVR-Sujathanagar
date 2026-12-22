"""Product reviews, the home-page testimonials feed and the newsletter signup."""

import math
import re

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import NewsletterSubscriber, Order, OrderItem, Product, Review, User
from app.schemas import NewsletterIn, ReviewIn
from app.security import (
    get_current_user,
    get_optional_user,
    newsletter_limiter,
    review_limiter,
    throttle,
    verify_csrf,
)
from app.services import catalog
from app.services.orders import SALE_STATUSES

router = APIRouter(tags=["reviews"], dependencies=[Depends(verify_csrf)])


def _clean(text: str) -> str:
    """Collapse runs of spaces and blank lines; strip control characters."""
    text = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", text)
    text = re.sub(r"[ \t]+", " ", text)
    return re.sub(r"\n{3,}", "\n\n", text).strip()


def author_label(full_name: str) -> str:
    parts = _clean(full_name).split()
    if not parts:
        return "Customer"
    if len(parts) == 1:
        return parts[0][:60]
    return f"{parts[0][:60]} {parts[-1][0].upper()}."


def review_out(r: Review) -> dict:
    return {"id": r.id, "author_name": r.author_name, "rating": r.rating, "title": r.title, "body": r.body,
            "created_at": r.created_at, "verified_purchase": r.verified_purchase}


def _product(db: Session, slug: str) -> Product:
    product = db.execute(catalog.visible_products_query(db).where(Product.slug == slug)).scalars().first()
    if product is None:
        raise HTTPException(404, "Product not found")
    return product


@router.get("/products/{slug}/reviews")
def list_reviews(slug: str, page: int = Query(1, ge=1, le=1000), page_size: int = Query(10, ge=1, le=50),
                 db: Session = Depends(get_db), user: User | None = Depends(get_optional_user)) -> dict:
    product = _product(db, slug)
    visible = Review.product_id == product.id, Review.is_visible.is_(True)
    dist = {str(i): 0 for i in range(1, 6)}
    for rating, n in db.execute(select(Review.rating, func.count(Review.id)).where(*visible).group_by(Review.rating)):
        dist[str(rating)] = int(n)
    count = sum(dist.values())
    avg = round(sum(int(k) * v for k, v in dist.items()) / count, 1) if count else None
    rows = db.scalars(select(Review).where(*visible).order_by(Review.created_at.desc(), Review.id.desc())
                      .offset((page - 1) * page_size).limit(page_size)).all()
    mine = None
    if user:
        mine = db.scalars(select(Review).where(Review.product_id == product.id, Review.user_id == user.id)).first()
    return {
        "summary": {"avg": avg, "count": count, "distribution": dist},
        "items": [review_out(r) for r in rows],
        "total": count, "page": page, "pages": math.ceil(count / page_size) if count else 0,
        "can_review": user is not None and mine is None,
        "my_review": review_out(mine) if mine and mine.is_visible else None,
    }


@router.post("/products/{slug}/reviews", status_code=201)
def create_review(slug: str, data: ReviewIn, request: Request, db: Session = Depends(get_db),
                  user: User = Depends(get_current_user)) -> dict:
    throttle(review_limiter, f"user:{user.id}")
    product = _product(db, slug)
    if db.scalars(select(Review.id).where(Review.product_id == product.id, Review.user_id == user.id)).first():
        raise HTTPException(409, "You have already reviewed this product.")
    bought = db.scalar(
        select(func.count(OrderItem.id)).join(Order, Order.id == OrderItem.order_id)
        .where(OrderItem.product_id == product.id, Order.user_id == user.id,
               Order.status.in_([s.value for s in SALE_STATUSES]))) or 0
    review = Review(product_id=product.id, user_id=user.id, author_name=author_label(user.full_name),
                    rating=data.rating, title=_clean(data.title).replace("\n", " "), body=_clean(data.body),
                    verified_purchase=bought > 0)
    db.add(review)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "You have already reviewed this product.") from None
    db.refresh(review)
    return review_out(review)


@router.get("/reviews/featured")
def featured_reviews(db: Session = Depends(get_db)) -> list[dict]:
    stmt = (
        catalog.visible_products_query(db).with_only_columns(Product.id).order_by(None)
    )
    rows = db.execute(
        select(Review, Product.name, Product.slug).join(Product, Product.id == Review.product_id)
        .where(Review.is_visible.is_(True), Review.rating >= 4, func.length(Review.body) >= 20,
               Review.product_id.in_(stmt))
        .order_by(Review.rating.desc(), Review.created_at.desc(), Review.id.desc()).limit(6)
    ).all()
    return [{**review_out(r), "product_name": name, "product_slug": slug} for r, name, slug in rows]


@router.post("/newsletter")
def subscribe(data: NewsletterIn, request: Request, db: Session = Depends(get_db)) -> dict:
    throttle(newsletter_limiter, f"ip:{request.client.host if request.client else 'unknown'}")
    email = data.email.lower()
    if not db.scalars(select(NewsletterSubscriber.id).where(NewsletterSubscriber.email == email)).first():
        db.add(NewsletterSubscriber(email=email, source=data.source.strip()))
        try:
            db.commit()
        except IntegrityError:
            db.rollback()  # lost a race with a duplicate signup: still a success for the visitor
    return {"ok": True}
