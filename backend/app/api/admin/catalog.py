"""Admin: products, variants, images, categories."""

import math

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from sqlalchemy import and_, exists, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.db import get_db
from app.models import Category, Product, ProductImage, ProductVariant
from app.schemas import (
    AdminProductOut,
    CategoryIn,
    CategoryOut,
    ImageAltIn,
    ImageOrderIn,
    Paginated,
    ProductIn,
    StockAdjustIn,
    VariantOut,
)
from app.services import catalog, media

router = APIRouter(tags=["admin-catalog"])
MAX_IMAGES = 12


def _product(db: Session, product_id: int) -> Product:
    p = db.query(Product).options(selectinload(Product.variants), selectinload(Product.images)).filter(
        Product.id == product_id).one_or_none()
    if p is None:
        raise HTTPException(404, "Product not found")
    return p


def _check_category(db: Session, category_id: int | None) -> None:
    if category_id is not None and db.get(Category, category_id) is None:
        raise HTTPException(400, "Selected category does not exist")


def _commit(db: Session) -> None:
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        msg = str(exc.orig)
        if "product_variants_sku_key" in msg or "sku" in msg:
            raise HTTPException(409, "That SKU is already used by another product.") from exc
        if "slug" in msg:
            raise HTTPException(409, "That URL slug is already in use.") from exc
        raise HTTPException(409, "Could not save — the data conflicts with an existing record.") from exc


# ---------------------------------------------------------------- products
@router.get("/products", response_model=Paginated)
def list_products(
    db: Session = Depends(get_db),
    q: str | None = Query(None, max_length=100),
    category_id: int | None = None,
    status: str | None = Query(None, pattern="^(active|inactive|low_stock|out_of_stock)$"),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
) -> Paginated:
    stmt = select(Product)
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(Product.name.ilike(like),
                              exists().where(and_(ProductVariant.product_id == Product.id, ProductVariant.sku.ilike(like)))))
    if category_id:
        stmt = stmt.where(Product.category_id.in_(catalog.descendant_ids(db, category_id)))
    if status == "active":
        stmt = stmt.where(Product.is_active.is_(True))
    elif status == "inactive":
        stmt = stmt.where(Product.is_active.is_(False))
    elif status == "low_stock":
        stmt = stmt.where(exists().where(and_(ProductVariant.product_id == Product.id,
                                              ProductVariant.stock <= ProductVariant.low_stock_threshold)))
    elif status == "out_of_stock":
        stmt = stmt.where(exists().where(and_(ProductVariant.product_id == Product.id, ProductVariant.stock == 0)))
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.execute(
        stmt.options(selectinload(Product.variants), selectinload(Product.images), selectinload(Product.category))
        .order_by(Product.created_at.desc(), Product.id.desc()).offset((page - 1) * page_size).limit(page_size)
    ).scalars().all()
    items = [
        {
            "id": p.id, "name": p.name, "slug": p.slug, "is_active": p.is_active, "is_featured": p.is_featured,
            "category": p.category.name if p.category else None,
            "image_url": p.images[0].url if p.images else None,
            "price_min": min((v.price for v in p.variants), default=0),
            "price_max": max((v.price for v in p.variants), default=0),
            "stock": sum(v.stock for v in p.variants),
            "variant_count": len(p.variants),
            "low_stock": any(v.stock <= v.low_stock_threshold for v in p.variants if v.is_active),
        }
        for p in rows
    ]
    return Paginated(items=items, total=total, page=page, page_size=page_size,
                     pages=math.ceil(total / page_size) if total else 0)


@router.get("/products/{product_id}", response_model=AdminProductOut)
def get_product(product_id: int, db: Session = Depends(get_db)) -> Product:
    return _product(db, product_id)


def _apply(db: Session, product: Product, data: ProductIn) -> None:
    _check_category(db, data.category_id)
    product.name = data.name.strip()
    product.description = data.description
    product.category_id = data.category_id
    product.is_active = data.is_active
    product.is_featured = data.is_featured
    product.meta_title = data.meta_title
    product.meta_description = data.meta_description
    base = data.slug or catalog.slugify(data.name)
    product.slug = catalog.unique_slug(db, Product, base, exclude_id=product.id) if not data.slug else base

    existing = {v.id: v for v in product.variants}
    keep = set()
    for vin in data.variants:
        v = existing.get(vin.id) if vin.id else None
        if vin.id and v is None:
            raise HTTPException(400, f"Variant {vin.id} does not belong to this product")
        if v is None:
            v = ProductVariant()
            product.variants.append(v)
        v.sku = vin.sku.strip().upper()
        v.label = vin.label.strip()
        v.options = vin.options
        v.regular_price = vin.regular_price
        v.sale_price = vin.sale_price
        v.stock = vin.stock
        v.low_stock_threshold = vin.low_stock_threshold
        v.is_active = vin.is_active
        if v.id:
            keep.add(v.id)
    for vid, v in existing.items():
        if vid not in keep:
            product.variants.remove(v)  # past orders keep their snapshot (variant_id set NULL)


@router.post("/products", response_model=AdminProductOut, status_code=201)
def create_product(data: ProductIn, db: Session = Depends(get_db)) -> Product:
    product = Product(name=data.name, slug="tmp")
    db.add(product)
    _apply(db, product, data)
    _commit(db)
    return _product(db, product.id)


@router.put("/products/{product_id}", response_model=AdminProductOut)
def update_product(product_id: int, data: ProductIn, db: Session = Depends(get_db)) -> Product:
    product = _product(db, product_id)
    _apply(db, product, data)
    _commit(db)
    return _product(db, product.id)


@router.patch("/products/{product_id}/active", response_model=AdminProductOut)
def set_active(product_id: int, active: bool = Query(...), db: Session = Depends(get_db)) -> Product:
    product = _product(db, product_id)
    product.is_active = active
    db.commit()
    return product


@router.delete("/products/{product_id}", status_code=204)
def delete_product(product_id: int, db: Session = Depends(get_db)) -> None:
    product = _product(db, product_id)
    urls = [i.url for i in product.images]
    db.delete(product)
    db.commit()
    for url in urls:
        media.delete_image(url)


@router.patch("/variants/{variant_id}/stock", response_model=VariantOut)
def adjust_stock(variant_id: int, data: StockAdjustIn, db: Session = Depends(get_db)) -> ProductVariant:
    v = db.execute(select(ProductVariant).where(ProductVariant.id == variant_id).with_for_update()).scalar_one_or_none()
    if v is None:
        raise HTTPException(404, "Variant not found")
    v.stock = data.stock
    db.commit()
    return v


@router.post("/products/{product_id}/images", response_model=AdminProductOut)
async def upload_images(product_id: int, files: list[UploadFile] = File(...), db: Session = Depends(get_db)) -> Product:
    product = _product(db, product_id)
    if len(product.images) + len(files) > MAX_IMAGES:
        raise HTTPException(400, f"A product can have at most {MAX_IMAGES} images.")
    next_order = max((i.sort_order for i in product.images), default=-1) + 1
    saved: list[str] = []
    for f in files:
        try:
            saved.append(media.save_image(await f.read(), "products"))
        except media.ImageError as exc:
            for url in saved:  # all-or-nothing: don't leave files from this batch behind
                media.delete_image(url)
            raise HTTPException(400, f"{f.filename}: {exc}") from exc
    for k, url in enumerate(saved):
        product.images.append(ProductImage(url=url, alt_text=product.name, sort_order=next_order + k))
    db.commit()
    return _product(db, product_id)


@router.put("/products/{product_id}/images/order", response_model=AdminProductOut)
def reorder_images(product_id: int, data: ImageOrderIn, db: Session = Depends(get_db)) -> Product:
    product = _product(db, product_id)
    by_id = {i.id: i for i in product.images}
    if set(data.image_ids) != set(by_id):
        raise HTTPException(400, "Image list does not match this product")
    for pos, iid in enumerate(data.image_ids):
        by_id[iid].sort_order = pos
    db.commit()
    return _product(db, product_id)


@router.patch("/images/{image_id}", response_model=AdminProductOut)
def update_image(image_id: int, data: ImageAltIn, db: Session = Depends(get_db)) -> Product:
    img = db.get(ProductImage, image_id)
    if img is None:
        raise HTTPException(404, "Image not found")
    img.alt_text = data.alt_text
    db.commit()
    return _product(db, img.product_id)


@router.delete("/images/{image_id}", response_model=AdminProductOut)
def delete_image(image_id: int, db: Session = Depends(get_db)) -> Product:
    img = db.get(ProductImage, image_id)
    if img is None:
        raise HTTPException(404, "Image not found")
    product_id, url = img.product_id, img.url
    db.delete(img)
    db.commit()
    media.delete_image(url)
    return _product(db, product_id)


# ---------------------------------------------------------------- categories
@router.get("/categories")
def list_categories(db: Session = Depends(get_db)) -> list[dict]:
    counts = dict(db.execute(select(Product.category_id, func.count(Product.id)).group_by(Product.category_id)).all())
    return [
        {**CategoryOut.model_validate(c).model_dump(), "product_count": counts.get(c.id, 0)}
        for c in db.query(Category).order_by(Category.sort_order, Category.name).all()
    ]


def _validate_parent(db: Session, category_id: int | None, parent_id: int | None) -> None:
    if parent_id is None:
        return
    if db.get(Category, parent_id) is None:
        raise HTTPException(400, "Parent category does not exist")
    if category_id is not None and parent_id in catalog.descendant_ids(db, category_id):
        raise HTTPException(400, "A category cannot be placed inside itself or its subcategory")


@router.post("/categories", response_model=CategoryOut, status_code=201)
def create_category(data: CategoryIn, db: Session = Depends(get_db)) -> Category:
    _validate_parent(db, None, data.parent_id)
    cat = Category(**data.model_dump(exclude={"slug"}))
    cat.slug = data.slug or catalog.unique_slug(db, Category, catalog.slugify(data.name))
    db.add(cat)
    _commit(db)
    return cat


@router.put("/categories/{category_id}", response_model=CategoryOut)
def update_category(category_id: int, data: CategoryIn, db: Session = Depends(get_db)) -> Category:
    cat = db.get(Category, category_id)
    if cat is None:
        raise HTTPException(404, "Category not found")
    _validate_parent(db, category_id, data.parent_id)
    for k, v in data.model_dump(exclude={"slug"}).items():
        setattr(cat, k, v)
    if data.slug:
        cat.slug = data.slug
    _commit(db)
    return cat


@router.delete("/categories/{category_id}", status_code=204)
def delete_category(category_id: int, db: Session = Depends(get_db)) -> None:
    cat = db.get(Category, category_id)
    if cat is None:
        raise HTTPException(404, "Category not found")
    if db.query(Category).filter(Category.parent_id == category_id).count():
        raise HTTPException(409, "Move or delete its subcategories first.")
    if db.query(Product).filter(Product.category_id == category_id).count():
        raise HTTPException(409, "This category still has products. Move them or deactivate the category instead.")
    url = cat.image_url
    db.delete(cat)
    db.commit()
    media.delete_image(url)


@router.post("/categories/{category_id}/image", response_model=CategoryOut)
async def upload_category_image(category_id: int, file: UploadFile = File(...), db: Session = Depends(get_db)) -> Category:
    cat = db.get(Category, category_id)
    if cat is None:
        raise HTTPException(404, "Category not found")
    try:
        url = media.save_image(await file.read(), "categories")
    except media.ImageError as exc:
        raise HTTPException(400, str(exc)) from exc
    old, cat.image_url = cat.image_url, url
    db.commit()
    media.delete_image(old)
    return cat
