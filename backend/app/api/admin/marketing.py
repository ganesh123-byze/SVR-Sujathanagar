"""Admin: coupons and homepage banners."""

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Banner, Coupon
from app.schemas import BannerIn, BannerOut, CouponIn, CouponOut
from app.services import media
from app.services.coupons import normalise_code

router = APIRouter(tags=["admin-marketing"])


@router.get("/coupons", response_model=list[CouponOut])
def list_coupons(db: Session = Depends(get_db)) -> list[Coupon]:
    return db.query(Coupon).order_by(Coupon.created_at.desc()).all()


def _save_coupon(db: Session, coupon: Coupon, data: CouponIn) -> Coupon:
    for k, v in data.model_dump().items():
        setattr(coupon, k, v)
    coupon.code = normalise_code(data.code)
    if data.discount_type == "fixed":
        coupon.max_discount = None
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, "A coupon with this code already exists.") from exc
    return coupon


@router.post("/coupons", response_model=CouponOut, status_code=201)
def create_coupon(data: CouponIn, db: Session = Depends(get_db)) -> Coupon:
    coupon = Coupon()
    db.add(coupon)
    return _save_coupon(db, coupon, data)


@router.put("/coupons/{coupon_id}", response_model=CouponOut)
def update_coupon(coupon_id: int, data: CouponIn, db: Session = Depends(get_db)) -> Coupon:
    coupon = db.get(Coupon, coupon_id)
    if coupon is None:
        raise HTTPException(404, "Coupon not found")
    return _save_coupon(db, coupon, data)


@router.delete("/coupons/{coupon_id}", status_code=204)
def delete_coupon(coupon_id: int, db: Session = Depends(get_db)) -> None:
    coupon = db.get(Coupon, coupon_id)
    if coupon is None:
        raise HTTPException(404, "Coupon not found")
    db.delete(coupon)
    db.commit()


@router.get("/banners", response_model=list[BannerOut])
def list_banners(db: Session = Depends(get_db)) -> list[Banner]:
    return db.query(Banner).order_by(Banner.sort_order, Banner.id).all()


@router.post("/banners", response_model=BannerOut, status_code=201)
def create_banner(data: BannerIn, db: Session = Depends(get_db)) -> Banner:
    banner = Banner(**data.model_dump())
    db.add(banner)
    db.commit()
    return banner


@router.put("/banners/{banner_id}", response_model=BannerOut)
def update_banner(banner_id: int, data: BannerIn, db: Session = Depends(get_db)) -> Banner:
    banner = db.get(Banner, banner_id)
    if banner is None:
        raise HTTPException(404, "Banner not found")
    for k, v in data.model_dump().items():
        setattr(banner, k, v)
    db.commit()
    return banner


@router.post("/banners/{banner_id}/image", response_model=BannerOut)
async def upload_banner_image(banner_id: int, file: UploadFile = File(...), db: Session = Depends(get_db)) -> Banner:
    banner = db.get(Banner, banner_id)
    if banner is None:
        raise HTTPException(404, "Banner not found")
    try:
        url = media.save_image(await file.read(), "banners")
    except media.ImageError as exc:
        raise HTTPException(400, str(exc)) from exc
    old, banner.image_url = banner.image_url, url
    db.commit()
    media.delete_image(old)
    return banner


@router.delete("/banners/{banner_id}", status_code=204)
def delete_banner(banner_id: int, db: Session = Depends(get_db)) -> None:
    banner = db.get(Banner, banner_id)
    if banner is None:
        raise HTTPException(404, "Banner not found")
    url = banner.image_url
    db.delete(banner)
    db.commit()
    media.delete_image(url)
