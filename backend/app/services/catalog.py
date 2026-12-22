"""Storefront catalog queries.

Visibility rule: a product is shown only if the product is active, it has at least one active
variant, and its category (plus every parent category) is active. Deactivating a category
therefore hides its products and subcategories without deleting anything.
"""

import re
import unicodedata

from sqlalchemy import Select, and_, exists, func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.models import Category, Order, OrderItem, Product, ProductVariant, Review
from app.schemas import ProductCard
from app.services.orders import SALE_STATUSES

LOW_STOCK_REVEAL = 5  # show "Only N left" at or below this


def slugify(text: str) -> str:
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:200] or "item"


def unique_slug(db: Session, model, base: str, exclude_id: int | None = None) -> str:
    slug, n = base, 2
    while True:
        q = db.query(model.id).filter(model.slug == slug)
        if exclude_id:
            q = q.filter(model.id != exclude_id)
        if not db.query(q.exists()).scalar():
            return slug
        slug = f"{base}-{n}"
        n += 1


def active_category_ids(db: Session) -> set[int]:
    cats = {c.id: c for c in db.query(Category).all()}
    result = set()
    for cid, cat in cats.items():
        node, ok, seen = cat, True, set()
        while node is not None and node.id not in seen:
            seen.add(node.id)
            if not node.is_active:
                ok = False
                break
            node = cats.get(node.parent_id) if node.parent_id else None
        if ok:
            result.add(cid)
    return result


def descendant_ids(db: Session, root_id: int) -> set[int]:
    children: dict[int | None, list[int]] = {}
    for cid, pid in db.query(Category.id, Category.parent_id).all():
        children.setdefault(pid, []).append(cid)
    out, stack = set(), [root_id]
    while stack:
        cid = stack.pop()
        if cid in out:
            continue
        out.add(cid)
        stack.extend(children.get(cid, []))
    return out


def visible_products_query(db: Session) -> Select:
    active_cats = active_category_ids(db)
    has_active_variant = exists().where(
        and_(ProductVariant.product_id == Product.id, ProductVariant.is_active.is_(True))
    )
    return select(Product).where(
        Product.is_active.is_(True),
        has_active_variant,
        or_(Product.category_id.is_(None), Product.category_id.in_(active_cats or {-1})),
    )


def min_price_subquery():
    """Lowest selling price among active variants, per product."""
    price = func.coalesce(ProductVariant.sale_price, ProductVariant.regular_price)
    return (
        select(ProductVariant.product_id, func.min(price).label("min_price"))
        .where(ProductVariant.is_active.is_(True))
        .group_by(ProductVariant.product_id)
        .subquery()
    )


def sales_subquery():
    return (
        select(OrderItem.product_id, func.sum(OrderItem.quantity).label("sold"))
        .join(Order, Order.id == OrderItem.order_id)
        .where(Order.status.in_([s.value for s in SALE_STATUSES]))
        .group_by(OrderItem.product_id)
        .subquery()
    )


def rating_stats(db: Session, product_ids: list[int]) -> dict[int, tuple[float, int]]:
    """{product_id: (average rounded to 1 decimal, count)} over visible reviews, in one grouped query."""
    if not product_ids:
        return {}
    rows = db.execute(
        select(Review.product_id, func.avg(Review.rating), func.count(Review.id))
        .where(Review.product_id.in_(product_ids), Review.is_visible.is_(True))
        .group_by(Review.product_id)
    ).all()
    return {pid: (round(float(avg), 1), int(n)) for pid, avg, n in rows}


def to_card(product: Product, rating: tuple[float, int] | None = None) -> ProductCard:
    variants = [v for v in product.variants if v.is_active]
    in_stock = [v for v in variants if v.stock > 0]
    pick = min(in_stock or variants, key=lambda v: v.price)
    discount = round((pick.regular_price - pick.price) * 100 / pick.regular_price) if pick.sale_price else 0
    image = product.images[0] if product.images else None
    return ProductCard(
        id=product.id,
        name=product.name,
        slug=product.slug,
        image_url=image.url if image else None,
        image_alt=(image.alt_text or product.name) if image else product.name,
        price=pick.price,
        regular_price=pick.regular_price,
        discount_percent=discount,
        in_stock=bool(in_stock),
        has_variants=len(variants) > 1,
        category_slug=product.category.slug if product.category else None,
        rating_avg=rating[0] if rating else None,
        rating_count=rating[1] if rating else 0,
    )


def load_cards(db: Session, stmt: Select) -> list[ProductCard]:
    products = (
        db.execute(stmt.options(selectinload(Product.variants), selectinload(Product.images),
                                selectinload(Product.category)))
        .scalars()
        .unique()
        .all()
    )
    stats = rating_stats(db, [p.id for p in products])
    return [to_card(p, stats.get(p.id)) for p in products]


def search_condition(q: str):
    terms = [t for t in re.split(r"\s+", q.strip()) if t][:6]
    conds = []
    for t in terms:
        like = f"%{t.replace('%', '').replace('_', '')}%"
        sku_match = exists().where(and_(ProductVariant.product_id == Product.id, ProductVariant.sku.ilike(like)))
        cat_match = exists().where(and_(Category.id == Product.category_id, Category.name.ilike(like)))
        conds.append(or_(Product.name.ilike(like), Product.description.ilike(like), sku_match, cat_match))
    return and_(*conds) if conds else None
