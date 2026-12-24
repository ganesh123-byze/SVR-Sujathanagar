from datetime import UTC, datetime, time, timedelta
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Query
from sqlalchemy import cast, func, select
from sqlalchemy.orm import Session
from sqlalchemy.types import Date

from app.db import get_db
from app.models import Order, OrderItem, OrderStatus, Product, ProductVariant
from app.services.orders import SALE_STATUSES

router = APIRouter(tags=["admin-dashboard"])
IST = ZoneInfo("Asia/Kolkata")
SALE = [s.value for s in SALE_STATUSES]
OPEN = [OrderStatus.placed.value, OrderStatus.confirmed.value, OrderStatus.processing.value, OrderStatus.packed.value]


@router.get("/dashboard")
def dashboard(days: int = Query(30, ge=1, le=365), db: Session = Depends(get_db)) -> dict:
    now_ist = datetime.now(IST)
    today_start = datetime.combine(now_ist.date(), time.min, IST).astimezone(UTC)
    period_start = today_start - timedelta(days=days - 1)

    def sales_since(start):
        row = db.execute(
            select(func.count(Order.id), func.coalesce(func.sum(Order.total), 0))
            .where(Order.status.in_(SALE), Order.created_at >= start)
        ).one()
        return {"orders": row[0], "sales": int(row[1])}

    totals = db.execute(
        select(func.count(Order.id), func.coalesce(func.sum(Order.total), 0)).where(Order.status.in_(SALE))
    ).one()
    by_status = dict(db.execute(select(Order.status, func.count(Order.id)).group_by(Order.status)).all())

    day = cast(func.timezone("Asia/Kolkata", Order.created_at), Date)
    daily_rows = db.execute(
        select(day, func.count(Order.id), func.coalesce(func.sum(Order.total), 0))
        .where(Order.status.in_(SALE), Order.created_at >= period_start).group_by(day).order_by(day)
    ).all()
    daily_map = {d: (c, int(s)) for d, c, s in daily_rows}
    daily = []
    for i in range(days):
        d = (now_ist.date() - timedelta(days=days - 1 - i))
        c, s = daily_map.get(d, (0, 0))
        daily.append({"date": d.isoformat(), "orders": c, "sales": s})

    is_low = (ProductVariant.is_active.is_(True), Product.is_active.is_(True),
              ProductVariant.stock <= ProductVariant.low_stock_threshold)
    low_stock_count = db.scalar(
        select(func.count(ProductVariant.id)).join(Product, Product.id == ProductVariant.product_id).where(*is_low)) or 0
    low_stock = db.execute(
        select(ProductVariant.id, Product.id, Product.name, ProductVariant.label, ProductVariant.sku,
               ProductVariant.stock, ProductVariant.low_stock_threshold)
        .join(Product, Product.id == ProductVariant.product_id)
        .where(*is_low)
        .order_by(ProductVariant.stock.asc()).limit(20)
    ).all()

    recent = db.query(Order).order_by(Order.created_at.desc()).limit(10).all()
    first_item = {}
    for oid, name, img, n in db.execute(
        select(OrderItem.order_id, OrderItem.product_name, OrderItem.image_url, OrderItem.quantity)
        .where(OrderItem.order_id.in_([o.id for o in recent])).order_by(OrderItem.id)
    ).all():
        first_item.setdefault(oid, {"name": name, "image_url": img, "count": 0})["count"] += n
    return {
        "total": {"orders": totals[0], "sales": int(totals[1])},
        "today": sales_since(today_start),
        "period": {**sales_since(period_start), "days": days},
        "counts": {
            "pending": sum(by_status.get(s, 0) for s in OPEN),
            "awaiting_payment": by_status.get(OrderStatus.pending_payment.value, 0),
            "shipped": by_status.get(OrderStatus.shipped.value, 0) + by_status.get(OrderStatus.out_for_delivery.value, 0),
            "completed": by_status.get(OrderStatus.delivered.value, 0),
            "cancelled": by_status.get(OrderStatus.cancelled.value, 0),
            "cancellation_requests": db.scalar(
                select(func.count(Order.id)).where(Order.cancellation_requested.is_(True))) or 0,
            "low_stock": low_stock_count,
            "return_requests": by_status.get(OrderStatus.return_requested.value, 0),
            "by_status": by_status,
        },
        "daily": daily,
        "low_stock": [
            {"variant_id": r[0], "product_id": r[1], "product_name": r[2], "label": r[3], "sku": r[4],
             "stock": r[5], "threshold": r[6]}
            for r in low_stock
        ],
        "recent_orders": [
            {"id": o.id, "order_number": o.order_number, "customer_name": o.customer_name, "total": o.total,
             "status": o.status, "payment_status": o.payment_status, "created_at": o.created_at,
             "item_name": first_item.get(o.id, {}).get("name"), "image_url": first_item.get(o.id, {}).get("image_url"),
             "item_count": first_item.get(o.id, {}).get("count", 0)}
            for o in recent
        ],
    }
