"""Request/response schemas. Input validation happens here, on the server."""

import re
from datetime import datetime

from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

PHONE_RE = re.compile(r"^[6-9][0-9]{9}$")
PIN_RE = re.compile(r"^[1-9][0-9]{5}$")
SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


def _clean_phone(v: str) -> str:
    v = re.sub(r"[\s\-]", "", v or "")
    if v.startswith("+91"):
        v = v[3:]
    elif len(v) == 11 and v.startswith("0"):
        v = v[1:]
    if not PHONE_RE.fullmatch(v):
        raise ValueError("Enter a valid 10-digit Indian mobile number")
    return v


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---------------------------------------------------------------- auth
class RegisterIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    phone: str
    password: str = Field(min_length=8, max_length=128)

    _phone = field_validator("phone")(_clean_phone)


class LoginIn(BaseModel):
    # Plain string on purpose: login only looks the address up. Strict validation happens at
    # registration, and rejecting here would lock out admin accounts created via the CLI.
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=1, max_length=128)


class UserOut(ORM):
    id: int
    email: str
    phone: str | None
    full_name: str
    role: str


class ProfileUpdate(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    phone: str

    _phone = field_validator("phone")(_clean_phone)


class PasswordChange(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


class AddressIn(BaseModel):
    customer_name: str = Field(min_length=2, max_length=120)
    phone: str
    address_line1: str = Field(min_length=3, max_length=200)
    address_line2: str = Field(default="", max_length=200)
    landmark: str = Field(default="", max_length=120)
    city: str = Field(min_length=2, max_length=80)
    state: str = Field(min_length=2, max_length=80)
    pincode: str = Field(pattern=r"^[1-9]\d{5}$")
    is_default: bool = False

    _phone = field_validator("phone")(_clean_phone)


class AddressOut(ORM):
    id: int
    customer_name: str
    phone: str
    address_line1: str
    address_line2: str
    landmark: str
    city: str
    state: str
    pincode: str
    is_default: bool


# ---------------------------------------------------------------- catalog
class CategoryOut(ORM):
    id: int
    parent_id: int | None
    name: str
    slug: str
    description: str
    image_url: str | None
    is_active: bool
    sort_order: int
    meta_title: str | None = None
    meta_description: str | None = None


class CategoryIn(BaseModel):
    parent_id: int | None = None
    name: str = Field(min_length=1, max_length=120)
    slug: str | None = Field(default=None, max_length=140)
    description: str = Field(default="", max_length=5000)
    is_active: bool = True
    sort_order: int = 0
    meta_title: str | None = Field(default=None, max_length=160)
    meta_description: str | None = Field(default=None, max_length=320)

    @field_validator("slug")
    @classmethod
    def _slug(cls, v: str | None) -> str | None:
        if v and not SLUG_RE.fullmatch(v):
            raise ValueError("Slug may contain only lowercase letters, numbers and hyphens")
        return v or None


class ImageOut(ORM):
    id: int
    url: str
    alt_text: str
    sort_order: int


class VariantOut(ORM):
    id: int
    sku: str
    label: str
    options: dict
    regular_price: int
    sale_price: int | None
    price: int
    stock: int
    low_stock_threshold: int
    is_active: bool


class PublicVariantOut(ORM):
    id: int
    sku: str
    label: str
    options: dict
    regular_price: int
    sale_price: int | None
    price: int
    in_stock: bool
    stock_left: int | None  # only revealed when low ("Only 3 left")


class ProductCard(BaseModel):
    id: int
    name: str
    slug: str
    image_url: str | None
    image_alt: str
    price: int
    regular_price: int
    discount_percent: int
    in_stock: bool
    has_variants: bool
    category_slug: str | None
    rating_avg: float | None = None
    rating_count: int = 0


class ProductDetail(BaseModel):
    id: int
    name: str
    slug: str
    description: str
    category: CategoryOut | None
    breadcrumbs: list[CategoryOut]
    images: list[ImageOut]
    variants: list[PublicVariantOut]
    meta_title: str | None
    meta_description: str | None
    related: list[ProductCard]
    rating_avg: float | None = None
    rating_count: int = 0


class Paginated(BaseModel):
    items: list
    total: int
    page: int
    page_size: int
    pages: int


class VariantIn(BaseModel):
    id: int | None = None
    sku: str = Field(min_length=1, max_length=64)
    label: str = Field(default="", max_length=120)
    options: dict[str, str] = {}
    regular_price: int = Field(gt=0, le=10_000_000_00)
    sale_price: int | None = Field(default=None, gt=0)
    stock: int = Field(ge=0, le=1_000_000)
    low_stock_threshold: int = Field(default=5, ge=0, le=10000)
    is_active: bool = True

    @model_validator(mode="after")
    def _sale_lt_regular(self) -> "VariantIn":
        if self.sale_price is not None and self.sale_price >= self.regular_price:
            raise ValueError(f"Sale price must be lower than the regular price (SKU {self.sku})")
        return self


class ProductIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    slug: str | None = Field(default=None, max_length=220)
    description: str = Field(default="", max_length=20000)
    category_id: int | None = None
    is_active: bool = True
    is_featured: bool = False
    meta_title: str | None = Field(default=None, max_length=160)
    meta_description: str | None = Field(default=None, max_length=320)
    variants: list[VariantIn] = Field(min_length=1)

    @field_validator("slug")
    @classmethod
    def _slug(cls, v: str | None) -> str | None:
        if v and not SLUG_RE.fullmatch(v):
            raise ValueError("Slug may contain only lowercase letters, numbers and hyphens")
        return v or None

    @model_validator(mode="after")
    def _unique_skus(self) -> "ProductIn":
        skus = [v.sku.strip().upper() for v in self.variants]
        if len(skus) != len(set(skus)):
            raise ValueError("Each variant must have a unique SKU")
        return self


class AdminProductOut(ORM):
    id: int
    name: str
    slug: str
    description: str
    category_id: int | None
    is_active: bool
    is_featured: bool
    meta_title: str | None
    meta_description: str | None
    created_at: datetime
    variants: list[VariantOut]
    images: list[ImageOut]


class ImageOrderIn(BaseModel):
    image_ids: list[int]


class ImageAltIn(BaseModel):
    alt_text: str = Field(max_length=200)


class StockAdjustIn(BaseModel):
    stock: int = Field(ge=0, le=1_000_000)


# ---------------------------------------------------------------- pincodes
class PincodeOut(ORM):
    pincode: str
    area: str
    is_active: bool
    min_days: int | None
    max_days: int | None
    cod_allowed: bool
    updated_at: datetime | None = None


class PincodeIn(BaseModel):
    pincode: str
    area: str = Field(default="", max_length=120)
    is_active: bool = True
    min_days: int | None = Field(default=None, ge=0, le=60)
    max_days: int | None = Field(default=None, ge=0, le=60)
    cod_allowed: bool = False

    @field_validator("pincode")
    @classmethod
    def _pin(cls, v: str) -> str:
        v = v.strip()
        if not PIN_RE.fullmatch(v):
            raise ValueError("PIN code must be 6 digits and cannot start with 0")
        return v

    @model_validator(mode="after")
    def _days(self) -> "PincodeIn":
        if self.min_days is not None and self.max_days is not None and self.min_days > self.max_days:
            raise ValueError("Minimum days cannot be more than maximum days")
        return self


class PincodeBulkIn(BaseModel):
    pincodes: list[str] = Field(min_length=1, max_length=5000)
    action: str = Field(pattern="^(enable|disable|delete)$")


class ServiceabilityOut(BaseModel):
    pincode: str
    valid_format: bool
    serviceable: bool
    message: str
    area: str = ""
    min_days: int | None = None
    max_days: int | None = None
    cod_available: bool = False


# ---------------------------------------------------------------- cart / checkout
class CartAddIn(BaseModel):
    variant_id: int
    quantity: int = Field(default=1, ge=1, le=50)


class CartUpdateIn(BaseModel):
    quantity: int = Field(ge=0, le=50)  # 0 removes the item


class CouponApplyIn(BaseModel):
    code: str = Field(min_length=1, max_length=40)


class CartLineOut(BaseModel):
    variant_id: int
    product_id: int
    product_name: str
    product_slug: str
    variant_label: str
    sku: str
    image_url: str | None
    unit_price: int
    regular_price: int
    quantity: int
    line_total: int
    available: bool
    max_quantity: int
    issue: str | None


class CartOut(BaseModel):
    lines: list[CartLineOut]
    item_count: int
    subtotal: int
    discount: int
    delivery_fee: int
    free_delivery: bool
    free_delivery_threshold: int
    amount_to_free_delivery: int
    total: int
    coupon_code: str | None
    coupon_error: str | None
    issues: list[str]
    can_checkout: bool
    pincode: str | None


class CheckoutIn(BaseModel):
    customer_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    phone: str
    address_line1: str = Field(min_length=3, max_length=200)
    address_line2: str = Field(default="", max_length=200)
    landmark: str = Field(default="", max_length=120)
    city: str = Field(min_length=2, max_length=80)
    state: str = Field(min_length=2, max_length=80)
    pincode: str
    payment_method: str = Field(pattern="^(online|cod)$")
    customer_note: str = Field(default="", max_length=500)
    # Totals the customer saw. If the server total differs (price/stock changed) the order is
    # refused and the cart reloaded, so the customer is never charged an amount they didn't see.
    expected_total: int = Field(ge=0)

    _phone = field_validator("phone")(_clean_phone)

    @field_validator("pincode")
    @classmethod
    def _pin(cls, v: str) -> str:
        v = v.strip()
        if not PIN_RE.fullmatch(v):
            raise ValueError("Enter a valid 6-digit PIN code")
        return v


class PaymentInit(BaseModel):
    provider: str
    key_id: str | None = None
    provider_order_id: str | None = None
    amount: int
    currency: str = "INR"
    name: str = "SVR Collections"
    prefill: dict


class CheckoutOut(BaseModel):
    order_number: str
    access_token: str
    status: str
    payment: PaymentInit | None


class RazorpayVerifyIn(BaseModel):
    order_number: str
    access_token: str
    razorpay_order_id: str = Field(max_length=64)
    razorpay_payment_id: str = Field(max_length=64)
    razorpay_signature: str = Field(max_length=256)


class PaymentFailIn(BaseModel):
    order_number: str
    access_token: str
    reason: str = Field(default="cancelled", max_length=200)
    razorpay_payment_id: str | None = Field(default=None, max_length=64)


class FakePaymentIn(BaseModel):
    order_number: str
    access_token: str
    outcome: str = Field(pattern="^(success|failure)$")


# ---------------------------------------------------------------- orders
class OrderItemOut(ORM):
    product_id: int | None
    product_name: str
    variant_label: str
    sku: str
    image_url: str | None
    unit_price: int
    quantity: int
    line_total: int


class HistoryOut(ORM):
    from_status: str | None
    to_status: str
    note: str
    actor: str
    created_at: datetime


class PaymentOut(ORM):
    id: int
    provider: str
    provider_order_id: str | None
    provider_payment_id: str | None
    amount: int
    status: str
    refunded_amount: int
    created_at: datetime


class OrderOut(ORM):
    order_number: str
    status: str
    payment_status: str
    payment_method: str
    customer_name: str
    email: str
    phone: str
    address_line1: str
    address_line2: str
    landmark: str
    city: str
    state: str
    pincode: str
    subtotal: int
    discount: int
    delivery_fee: int
    total: int
    coupon_code: str | None
    courier_name: str | None
    tracking_number: str | None
    tracking_url: str | None
    cancellation_requested: bool
    cancellation_reason: str | None
    customer_note: str
    payment_expires_at: datetime | None
    created_at: datetime
    items: list[OrderItemOut]
    history: list[HistoryOut]


class AdminOrderOut(OrderOut):
    id: int
    user_id: int | None
    payments: list[PaymentOut]
    allowed_transitions: list[str] = []
    customer_url: str = ""  # the customer's private order page, for sharing


class OrderSummaryOut(ORM):
    id: int
    order_number: str
    status: str
    payment_status: str
    payment_method: str
    customer_name: str
    email: str
    phone: str
    total: int
    item_count: int = 0
    cancellation_requested: bool
    created_at: datetime


class CancelRequestIn(BaseModel):
    reason: str = Field(min_length=3, max_length=300)


class ReturnRequestIn(BaseModel):
    # The reasons the published refund & return policy accepts.
    reason: Literal["Damaged", "Defective", "Wrong item", "Item missing", "Not as described"]
    details: str = Field(min_length=5, max_length=300)


class StatusChangeIn(BaseModel):
    status: str
    note: str = Field(default="", max_length=500)
    restock: bool = False


class NoteIn(BaseModel):
    note: str = Field(default="", max_length=500)


class ShippingInfoIn(BaseModel):
    courier_name: str = Field(default="", max_length=80)
    tracking_number: str = Field(default="", max_length=80)
    tracking_url: str = Field(default="", max_length=300)

    @field_validator("tracking_url")
    @classmethod
    def _url(cls, v: str) -> str:
        if v and not v.startswith(("https://", "http://")):
            raise ValueError("Tracking URL must start with https://")
        return v


class RefundIn(BaseModel):
    amount: int | None = Field(default=None, gt=0)  # paise; None = full remaining amount
    note: str = Field(default="", max_length=300)


# ---------------------------------------------------------------- coupons / settings / banners
class CouponIn(BaseModel):
    code: str = Field(min_length=3, max_length=40, pattern=r"^[A-Za-z0-9_-]+$")
    description: str = Field(default="", max_length=200)
    discount_type: str = Field(pattern="^(percent|fixed)$")
    value: int = Field(gt=0)
    min_order: int = Field(default=0, ge=0)
    max_discount: int | None = Field(default=None, gt=0)
    starts_at: datetime | None = None
    expires_at: datetime | None = None
    usage_limit: int | None = Field(default=None, gt=0)
    is_active: bool = True

    @model_validator(mode="after")
    def _check(self) -> "CouponIn":
        if self.discount_type == "percent" and not 1 <= self.value <= 100:
            raise ValueError("Percentage must be between 1 and 100")
        if self.starts_at and self.expires_at and self.starts_at >= self.expires_at:
            raise ValueError("Expiry must be after the start date")
        return self


class CouponOut(ORM):
    id: int
    code: str
    description: str
    discount_type: str
    value: int
    min_order: int
    max_discount: int | None
    starts_at: datetime | None
    expires_at: datetime | None
    usage_limit: int | None
    used_count: int
    is_active: bool


class SettingsIn(BaseModel):
    delivery_fee: int | None = Field(default=None, ge=0, le=100000)
    free_delivery_threshold: int | None = Field(default=None, ge=0, le=100_000_00)
    default_min_days: int | None = Field(default=None, ge=0, le=60)
    default_max_days: int | None = Field(default=None, ge=0, le=60)
    guest_checkout: bool | None = None
    cod_enabled: bool | None = None
    cod_max_order: int | None = Field(default=None, ge=0)
    store_name: str | None = Field(default=None, max_length=80)
    store_tagline: str | None = Field(default=None, max_length=160)
    store_phone: str | None = Field(default=None, max_length=20)
    store_whatsapp: str | None = Field(default=None, max_length=20)
    store_email: str | None = Field(default=None, max_length=120)
    store_address: str | None = Field(default=None, max_length=300)
    store_hours: str | None = Field(default=None, max_length=120)
    announcement: str | None = Field(default=None, max_length=160)
    instagram_url: str | None = Field(default=None, max_length=200)
    facebook_url: str | None = Field(default=None, max_length=200)
    youtube_url: str | None = Field(default=None, max_length=200)
    ga_measurement_id: str | None = Field(default=None, pattern=r"^(G-[A-Z0-9]{4,20})?$")


class BannerIn(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    subtitle: str = Field(default="", max_length=300)
    link_url: str = Field(default="/shop", max_length=300, pattern=r"^/[^\s]*$")
    button_text: str = Field(default="Shop now", max_length=40)
    is_active: bool = True
    sort_order: int = 0


class BannerOut(ORM):
    id: int
    title: str
    subtitle: str
    image_url: str | None
    link_url: str
    button_text: str
    is_active: bool
    sort_order: int


class CustomerOut(ORM):
    id: int
    full_name: str
    email: str
    phone: str | None
    is_active: bool
    created_at: datetime
    order_count: int = 0
    total_spent: int = 0


# ---------------------------------------------------------------- reviews / newsletter / password reset
class ReviewIn(BaseModel):
    rating: int = Field(ge=1, le=5)
    title: str = Field(default="", max_length=120)
    body: str = Field(default="", max_length=2000)


class ForgotPasswordIn(BaseModel):
    email: str = Field(min_length=3, max_length=255)


class ResetPasswordIn(BaseModel):
    token: str = Field(min_length=10, max_length=200)
    new_password: str = Field(min_length=8, max_length=128)


class NewsletterIn(BaseModel):
    email: EmailStr
    source: str = Field(default="", max_length=40)


class VisibilityIn(BaseModel):
    is_visible: bool
