"""Server-side cart. The browser holds only an opaque cart token (httpOnly cookie)."""

import secrets

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy.orm import Session, selectinload

from app.config import get_settings
from app.db import get_db
from app.models import Cart, CartItem, Product, ProductVariant, User
from app.schemas import CartAddIn, CartLineOut, CartOut, CartUpdateIn, CouponApplyIn
from app.security import CART_COOKIE, get_optional_user, verify_csrf
from app.services import coupons, pricing, serviceability

router = APIRouter(prefix="/cart", tags=["cart"], dependencies=[Depends(verify_csrf)])

MAX_LINES = 50


def _load(db: Session, cart_id: int) -> Cart:
    return (
        db.query(Cart)
        .options(
            selectinload(Cart.items)
            .selectinload(CartItem.variant)
            .selectinload(ProductVariant.product)
            .selectinload(Product.images)
        )
        .filter(Cart.id == cart_id)
        .one()
    )


def find_cart(db: Session, request: Request, user: User | None) -> Cart | None:
    cart = None
    if user is not None:
        cart = db.query(Cart).filter(Cart.user_id == user.id).order_by(Cart.updated_at.desc()).first()
    if cart is None:
        token = request.cookies.get(CART_COOKIE)
        if token:
            cart = db.query(Cart).filter(Cart.token == token).one_or_none()
            if cart is not None and cart.user_id is not None and (user is None or cart.user_id != user.id):
                cart = None  # never expose another account's cart
    return _load(db, cart.id) if cart else None


def get_or_create_cart(db: Session, request: Request, response: Response, user: User | None) -> Cart:
    cart = find_cart(db, request, user)
    if cart is None:
        cart = Cart(token=secrets.token_urlsafe(32), user_id=user.id if user else None)
        db.add(cart)
        db.flush()
        cart = _load(db, cart.id)
    if request.cookies.get(CART_COOKIE) != cart.token:
        response.set_cookie(CART_COOKIE, cart.token, httponly=True, samesite="lax",
                            secure=get_settings().cookie_secure, max_age=60 * 60 * 24 * 30, path="/")
    return cart


def serialize(db: Session, cart: Cart | None) -> CartOut:
    items = [(i.variant, i.quantity) for i in cart.items] if cart else []
    quote = pricing.build_quote(db, items, cart.coupon_code if cart else None)
    lines = [
        CartLineOut(
            variant_id=l.variant.id, product_id=l.variant.product_id, product_name=l.variant.product.name,
            product_slug=l.variant.product.slug, variant_label=l.variant.label, sku=l.variant.sku,
            image_url=l.variant.product.images[0].url if l.variant.product.images else None,
            unit_price=l.unit_price, regular_price=l.variant.regular_price, quantity=l.quantity,
            line_total=l.line_total, available=l.available, max_quantity=min(50, max(l.variant.stock, 0)),
            issue=l.issue,
        )
        for l in quote.lines
    ]
    return CartOut(
        lines=lines, item_count=sum(l.quantity for l in lines), subtotal=quote.subtotal, discount=quote.discount,
        delivery_fee=quote.delivery_fee, free_delivery=quote.free_delivery,
        free_delivery_threshold=quote.free_delivery_threshold,
        amount_to_free_delivery=quote.amount_to_free_delivery, total=quote.total,
        coupon_code=quote.coupon_code, coupon_error=quote.coupon_error, issues=quote.issues,
        can_checkout=quote.can_checkout, pincode=cart.pincode if cart else None,
    )


@router.get("", response_model=CartOut)
def get_cart(request: Request, db: Session = Depends(get_db), user: User | None = Depends(get_optional_user)):
    return serialize(db, find_cart(db, request, user))


@router.post("/items", response_model=CartOut)
def add_item(data: CartAddIn, request: Request, response: Response, db: Session = Depends(get_db),
             user: User | None = Depends(get_optional_user)):
    variant = db.get(ProductVariant, data.variant_id)
    if variant is None or not pricing.variant_purchasable(variant):
        raise HTTPException(404, "This product is not available.")
    cart = get_or_create_cart(db, request, response, user)
    item = next((i for i in cart.items if i.variant_id == variant.id), None)
    new_qty = (item.quantity if item else 0) + data.quantity
    if variant.stock <= 0:
        raise HTTPException(409, "Sorry, this item is out of stock.")
    if new_qty > variant.stock:
        raise HTTPException(409, f"Only {variant.stock} available. You already have {item.quantity if item else 0} in your cart.")
    if new_qty > 50:
        raise HTTPException(409, "Maximum 50 units per item.")
    if item:
        item.quantity = new_qty
    else:
        if len(cart.items) >= MAX_LINES:
            raise HTTPException(409, "Your cart is full.")
        cart.items.append(CartItem(variant_id=variant.id, quantity=data.quantity, variant=variant))
    db.commit()
    return serialize(db, _load(db, cart.id))


@router.patch("/items/{variant_id}", response_model=CartOut)
def update_item(variant_id: int, data: CartUpdateIn, request: Request, db: Session = Depends(get_db),
                user: User | None = Depends(get_optional_user)):
    cart = find_cart(db, request, user)
    item = next((i for i in cart.items if i.variant_id == variant_id), None) if cart else None
    if item is None:
        raise HTTPException(404, "Item not in cart")
    if data.quantity == 0:
        cart.items.remove(item)
    else:
        if data.quantity > item.variant.stock:
            raise HTTPException(409, f"Only {item.variant.stock} available.")
        item.quantity = data.quantity
    db.commit()
    return serialize(db, _load(db, cart.id))


@router.delete("/items/{variant_id}", response_model=CartOut)
def remove_item(variant_id: int, request: Request, db: Session = Depends(get_db),
                user: User | None = Depends(get_optional_user)):
    cart = find_cart(db, request, user)
    if cart:
        item = next((i for i in cart.items if i.variant_id == variant_id), None)
        if item:
            cart.items.remove(item)
            db.commit()
        cart = _load(db, cart.id)
    return serialize(db, cart)


@router.post("/coupon", response_model=CartOut)
def apply_coupon(data: CouponApplyIn, request: Request, db: Session = Depends(get_db),
                 user: User | None = Depends(get_optional_user)):
    cart = find_cart(db, request, user)
    if cart is None or not cart.items:
        raise HTTPException(400, "Add items to your cart first.")
    subtotal = sum(i.variant.price * i.quantity for i in cart.items)
    try:
        applied = coupons.validate(db, data.code, subtotal)
    except coupons.CouponError as exc:
        raise HTTPException(400, str(exc)) from exc
    cart.coupon_code = applied.code
    db.commit()
    return serialize(db, _load(db, cart.id))


@router.delete("/coupon", response_model=CartOut)
def remove_coupon(request: Request, db: Session = Depends(get_db), user: User | None = Depends(get_optional_user)):
    cart = find_cart(db, request, user)
    if cart:
        cart.coupon_code = None
        db.commit()
    return serialize(db, cart)


@router.put("/pincode/{pincode}", response_model=CartOut)
def set_pincode(pincode: str, request: Request, response: Response, db: Session = Depends(get_db),
                user: User | None = Depends(get_optional_user)):
    """Remember the customer's PIN code to pre-fill checkout (only if format is valid)."""
    if not serviceability.is_valid_format(pincode):
        raise HTTPException(400, "Please enter a valid 6-digit PIN code.")
    cart = get_or_create_cart(db, request, response, user)
    cart.pincode = pincode
    db.commit()
    return serialize(db, _load(db, cart.id))
