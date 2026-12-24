"""Owner-editable store settings with safe defaults.

The delivery fee and free-delivery threshold are business values that the owner can change
from the admin panel. ₹50 is a PROVISIONAL placeholder (SRS §5.3) until the client confirms it.
"""

from typing import Any

from sqlalchemy.orm import Session

from app.models import StoreSetting

DEFAULTS: dict[str, Any] = {
    # Delivery (paise)
    "delivery_fee": 5000,  # ₹50 — provisional, awaiting client confirmation
    "free_delivery_threshold": 100000,  # ₹1,000
    "default_min_days": 3,
    "default_max_days": 7,
    # Checkout
    "guest_checkout": True,
    "cod_enabled": False,  # COD not approved yet (SRS §7.3)
    "cod_max_order": 300000,  # ₹3,000 cap if COD is later enabled
    # Storefront content
    "store_name": "SVR Collections",
    "store_tagline": "Sarees, jewellery, bangles & women's wear for every occasion",
    "store_phone": "+91 88857 11638",
    "store_whatsapp": "918885711638",
    "store_email": "svrcollections888@gmail.com",
    "store_address": "Near Crown Bakery, Beside Gastro Hospital, Sujatha Nagar, Visakhapatnam, Andhra Pradesh 530051",
    "store_hours": "10:00 AM – 8:00 PM",
    "announcement": "Free delivery on orders of ₹1,000 or more",
    "instagram_url": "https://www.instagram.com/svrcollections_sujathanagar/",
    "facebook_url": "https://www.facebook.com/share/1JNDYBuUPn/",
    "youtube_url": "http://www.youtube.com/@SVRCollections",
    "ga_measurement_id": "",  # Google Analytics 4; empty = off
}

# Keys the public storefront may read (never expose internal settings here).
PUBLIC_KEYS = {
    "delivery_fee",
    "free_delivery_threshold",
    "guest_checkout",
    "cod_enabled",
    "store_name",
    "store_tagline",
    "store_phone",
    "store_whatsapp",
    "store_email",
    "store_address",
    "store_hours",
    "announcement",
    "instagram_url",
    "facebook_url",
    "youtube_url",
    "ga_measurement_id",
}


def get_all(db: Session) -> dict[str, Any]:
    values = dict(DEFAULTS)
    for row in db.query(StoreSetting).all():
        if row.key in DEFAULTS:
            values[row.key] = row.value
    return values


def get(db: Session, key: str) -> Any:
    row = db.get(StoreSetting, key)
    return row.value if row is not None else DEFAULTS[key]


def update(db: Session, changes: dict[str, Any]) -> dict[str, Any]:
    for key, value in changes.items():
        if key not in DEFAULTS:
            raise KeyError(key)
        row = db.get(StoreSetting, key)
        if row is None:
            db.add(StoreSetting(key=key, value=value))
        else:
            row.value = value
    db.flush()
    return get_all(db)


def public(db: Session) -> dict[str, Any]:
    return {k: v for k, v in get_all(db).items() if k in PUBLIC_KEYS}
