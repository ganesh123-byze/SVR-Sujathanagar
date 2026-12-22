import math
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import and_, exists, func, select
from sqlalchemy.orm import Session, selectinload

from app.db import get_db
from app.models import Banner, Category, Product, ProductVariant
from app.schemas import (
    BannerOut,
    CategoryOut,
    ImageOut,
    Paginated,
    ProductDetail,
    PublicVariantOut,
    ServiceabilityOut,
)
from app.services import catalog, serviceability, store_settings

router = APIRouter(tags=["catalog"])


@router.get("/settings/public")
def public_settings(db: Session = Depends(get_db)) -> dict:
    return store_settings.public(db)


@router.get("/categories", response_model=list[CategoryOut])
def list_categories(db: Session = Depends(get_db)) -> list[Category]:
    active = catalog.active_category_ids(db)
    return (
        db.query(Category).filter(Category.id.in_(active or {-1}))
        .order_by(Category.sort_order, Category.name).all()
    )


@router.get("/categories/{slug}", response_model=CategoryOut)
def get_category(slug: str, db: Session = Depends(get_db)) -> Category:
    cat = db.query(Category).filter(Category.slug == slug).one_or_none()
    if cat is None or cat.id not in catalog.active_category_ids(db):
        raise HTTPException(404, "Category not found")
    return cat


@router.get("/banners", response_model=list[BannerOut])
def list_banners(db: Session = Depends(get_db)) -> list[Banner]:
    return db.query(Banner).filter(Banner.is_active.is_(True)).order_by(Banner.sort_order, Banner.id).all()


@router.get("/products", response_model=Paginated)
def list_products(
    db: Session = Depends(get_db),
    q: str | None = Query(None, max_length=100),
    category: str | None = Query(None, max_length=140),
    min_price: int | None = Query(None, ge=0),
    max_price: int | None = Query(None, ge=0),
    in_stock: bool = False,
    featured: bool = False,
    sort: Literal["newest", "price_asc", "price_desc", "popular"] = "newest",
    page: int = Query(1, ge=1, le=1000),
    page_size: int = Query(24, ge=1, le=60),
) -> Paginated:
    stmt = catalog.visible_products_query(db)
    prices = catalog.min_price_subquery()
    stmt = stmt.join(prices, prices.c.product_id == Product.id)

    if category:
        cat = db.query(Category).filter(Category.slug == category).one_or_none()
        if cat is None:
            return Paginated(items=[], total=0, page=page, page_size=page_size, pages=0)
        stmt = stmt.where(Product.category_id.in_(catalog.descendant_ids(db, cat.id)))
    if q:
        cond = catalog.search_condition(q)
        if cond is not None:
            stmt = stmt.where(cond)
    if min_price is not None:
        stmt = stmt.where(prices.c.min_price >= min_price)
    if max_price is not None:
        stmt = stmt.where(prices.c.min_price <= max_price)
    if featured:
        stmt = stmt.where(Product.is_featured.is_(True))
    if in_stock:
        stmt = stmt.where(exists().where(and_(
            ProductVariant.product_id == Product.id, ProductVariant.is_active.is_(True), ProductVariant.stock > 0)))

    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0

    if sort == "price_asc":
        stmt = stmt.order_by(prices.c.min_price.asc(), Product.id.desc())
    elif sort == "price_desc":
        stmt = stmt.order_by(prices.c.min_price.desc(), Product.id.desc())
    elif sort == "popular":
        sales = catalog.sales_subquery()
        stmt = stmt.outerjoin(sales, sales.c.product_id == Product.id).order_by(
            func.coalesce(sales.c.sold, 0).desc(), Product.created_at.desc())
    else:
        stmt = stmt.order_by(Product.created_at.desc(), Product.id.desc())

    stmt = stmt.offset((page - 1) * page_size).limit(page_size)
    return Paginated(
        items=catalog.load_cards(db, stmt), total=total, page=page, page_size=page_size,
        pages=math.ceil(total / page_size) if total else 0,
    )


@router.get("/products/{slug}", response_model=ProductDetail)
def product_detail(slug: str, db: Session = Depends(get_db)) -> ProductDetail:
    stmt = catalog.visible_products_query(db).where(Product.slug == slug).options(
        selectinload(Product.variants), selectinload(Product.images), selectinload(Product.category)
    )
    product = db.execute(stmt).scalars().first()
    if product is None:
        raise HTTPException(404, "Product not found")

    breadcrumbs: list[Category] = []
    node = product.category
    while node is not None and len(breadcrumbs) < 6:
        breadcrumbs.insert(0, node)
        node = node.parent

    related_stmt = catalog.visible_products_query(db).where(Product.id != product.id)
    if product.category_id:
        related_stmt = related_stmt.where(Product.category_id == product.category_id)
    related = catalog.load_cards(db, related_stmt.order_by(Product.created_at.desc()).limit(8))

    rating = catalog.rating_stats(db, [product.id]).get(product.id)
    variants = [
        PublicVariantOut(
            id=v.id, sku=v.sku, label=v.label, options=v.options or {}, regular_price=v.regular_price,
            sale_price=v.sale_price, price=v.price, in_stock=v.stock > 0,
            stock_left=v.stock if 0 < v.stock <= catalog.LOW_STOCK_REVEAL else None,
        )
        for v in product.variants if v.is_active
    ]
    return ProductDetail(
        id=product.id, name=product.name, slug=product.slug, description=product.description,
        category=CategoryOut.model_validate(product.category) if product.category else None,
        breadcrumbs=[CategoryOut.model_validate(c) for c in breadcrumbs],
        images=[ImageOut.model_validate(i) for i in product.images],
        variants=variants, meta_title=product.meta_title, meta_description=product.meta_description,
        related=related,
        rating_avg=rating[0] if rating else None, rating_count=rating[1] if rating else 0,
    )


@router.get("/collections/{name}")
def collection(name: Literal["new-arrivals", "best-sellers", "featured"], limit: int = Query(8, ge=1, le=24),
               db: Session = Depends(get_db)) -> list:
    stmt = catalog.visible_products_query(db)
    if name == "featured":
        stmt = stmt.where(Product.is_featured.is_(True)).order_by(Product.created_at.desc())
    elif name == "best-sellers":
        sales = catalog.sales_subquery()
        stmt = stmt.join(sales, sales.c.product_id == Product.id).order_by(sales.c.sold.desc())
    else:
        stmt = stmt.order_by(Product.created_at.desc())
    return catalog.load_cards(db, stmt.limit(limit))


@router.get("/serviceability/{pincode}", response_model=ServiceabilityOut)
def check_pincode(pincode: str, db: Session = Depends(get_db)) -> ServiceabilityOut:
    r = serviceability.check(db, pincode[:10])
    cod = r.cod_allowed and bool(store_settings.get(db, "cod_enabled"))
    return ServiceabilityOut(
        pincode=r.pincode, valid_format=r.valid_format, serviceable=r.serviceable, message=r.message,
        area=r.area, min_days=r.min_days, max_days=r.max_days, cod_available=cod,
    )
