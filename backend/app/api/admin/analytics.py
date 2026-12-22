"""Sales and customer analytics for the admin dashboard (read-only)."""

from collections import defaultdict
from datetime import UTC, datetime, time, timedelta
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Query
from sqlalchemy import Date, cast, func, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import (
    Cart, CartItem, Category, Order, OrderItem, OrderStatus, Product, ProductImage, ProductVariant, User,
)
from app.services.orders import SALE_STATUSES

router = APIRouter(tags=["admin-analytics"])
IST = ZoneInfo("Asia/Kolkata")
SALE = [s.value for s in SALE_STATUSES]
ABANDONED_AFTER = timedelta(hours=1)
WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]


def _pct_change(now: int, before: int) -> float | None:
    return None if before == 0 else round((now - before) * 100 / before, 1)


def _summary(orders: list) -> dict:
    sales = sum(o.total for o in orders)
    return {"orders": len(orders), "sales": sales, "aov": sales // len(orders) if orders else 0}


def _product_rows(db: Session, start: datetime, prev_start: datetime, days: int, today_start: datetime) -> list[dict]:
    """Per-product sales for the period, compared with the previous period, plus stock and a daily series."""
    def sold(lo, hi=None):
        q = (select(OrderItem.product_id, func.sum(OrderItem.quantity), func.sum(OrderItem.line_total),
                    func.count(func.distinct(OrderItem.order_id)))
             .join(Order, Order.id == OrderItem.order_id)
             .where(Order.status.in_(SALE), Order.created_at >= lo, OrderItem.product_id.is_not(None)))
        if hi is not None:
            q = q.where(Order.created_at < hi)
        return {r[0]: (int(r[1]), int(r[2]), int(r[3])) for r in db.execute(q.group_by(OrderItem.product_id)).all()}

    now_rows, prev_rows = sold(start), sold(prev_start, start)
    day = cast(func.timezone("Asia/Kolkata", Order.created_at), Date)
    series: dict[int, dict] = defaultdict(dict)
    for pid, d, qty in db.execute(
        select(OrderItem.product_id, day, func.sum(OrderItem.quantity))
        .join(Order, Order.id == OrderItem.order_id)
        .where(Order.status.in_(SALE), Order.created_at >= start, OrderItem.product_id.is_not(None))
        .group_by(OrderItem.product_id, day)
    ).all():
        series[pid][d] = int(qty)
    first_day = today_start.astimezone(IST).date() - timedelta(days=days - 1)
    stock = dict(db.execute(select(ProductVariant.product_id, func.sum(ProductVariant.stock))
                            .where(ProductVariant.is_active.is_(True)).group_by(ProductVariant.product_id)).all())
    cats = {c.id: c.name for c in db.scalars(select(Category))}
    image = {}
    for pid, url in db.execute(select(ProductImage.product_id, ProductImage.url).order_by(ProductImage.sort_order)).all():
        image.setdefault(pid, url)

    out = []
    for p in db.scalars(select(Product).where(Product.is_active.is_(True))):
        units, revenue, orders = now_rows.get(p.id, (0, 0, 0))
        prev_units = prev_rows.get(p.id, (0, 0, 0))[0]
        left = int(stock.get(p.id) or 0)
        per_day = units / days
        out.append({
            "product_id": p.id, "name": p.name, "category": cats.get(p.category_id, ""), "image_url": image.get(p.id),
            "units": units, "revenue": revenue, "orders": orders, "prev_units": prev_units,
            "units_change": _pct_change(units, prev_units), "stock": left,
            "avg_price": revenue // units if units else 0,
            "days_left": round(left / per_day) if per_day > 0 else None,
            "daily": [series[p.id].get(first_day + timedelta(days=i), 0) for i in range(days)] if units else [],
        })
    return sorted(out, key=lambda r: (-r["units"], -r["revenue"], r["name"]))


@router.get("/analytics/products")
def product_analytics(days: int = Query(30, ge=7, le=365), db: Session = Depends(get_db)) -> dict:
    today_start = datetime.combine(datetime.now(IST).date(), time.min, IST).astimezone(UTC)
    start = today_start - timedelta(days=days - 1)
    rows = _product_rows(db, start, start - timedelta(days=days), days, today_start)
    dates = [(today_start.astimezone(IST).date() - timedelta(days=days - 1 - i)).isoformat() for i in range(days)]
    return {"days": days, "dates": dates, "products": rows,
            "totals": {"units": sum(r["units"] for r in rows), "revenue": sum(r["revenue"] for r in rows),
                       "unsold": sum(1 for r in rows if r["units"] == 0)}}


def _insights(kpis: dict, products: list[dict], ab: dict, weekday: list[dict], days: int) -> list[dict]:
    out: list[dict] = []
    ch = kpis["sales_change"]
    if ch is not None:
        word = "up" if ch >= 0 else "down"
        out.append({"tone": "good" if ch >= 0 else "bad",
                    "text": f"Revenue is {word} {abs(ch)}% compared with the previous {days} days.", "link": "/admin/analytics"})
    sellers = [p for p in products if p["units"] > 0]
    if sellers:
        top = sellers[0]
        out.append({"tone": "good", "text": f"Best seller: {top['name']} — {top['units']} sold.",
                    "link": f"/admin/products/{top['product_id']}"})
    risky = [p for p in sellers[:10] if p["days_left"] is not None and p["days_left"] <= 7]
    if risky:
        names = ", ".join(p["name"] for p in risky[:2]) + (f" and {len(risky) - 2} more" if len(risky) > 2 else "")
        out.append({"tone": "bad", "text": f"{len(risky)} top {'seller' if len(risky) == 1 else 'sellers'} may sell out within a week: {names}.",
                    "link": "/admin/analytics/products"})
    rising = [p for p in sellers if p["units_change"] is not None and p["units_change"] >= 50 and p["units"] >= 5]
    if rising:
        r = max(rising, key=lambda p: p["units_change"])
        out.append({"tone": "good", "text": f"{r['name']} is trending: sales up {r['units_change']}%.",
                    "link": f"/admin/products/{r['product_id']}"})
    unsold = sum(1 for p in products if p["units"] == 0 and p["stock"] > 0)
    if unsold:
        out.append({"tone": "info", "text": f"{unsold} {'product' if unsold == 1 else 'products'} in stock had no sales in {days} days. Consider a discount or new photos.",
                    "link": "/admin/analytics/products"})
    if ab["count"]:
        out.append({"tone": "info", "text": f"{ab['count']} abandoned {'cart is' if ab['count'] == 1 else 'carts are'} holding ₹{ab['value'] // 100:,} of items.",
                    "link": "/admin/analytics"})
    best = max(weekday, key=lambda d: d["sales"])
    if best["sales"] > 0:
        out.append({"tone": "info", "text": f"{best['label']} is your strongest day. Schedule offers and posts for it.",
                    "link": "/admin/analytics"})
    return out


@router.get("/analytics")
def analytics(days: int = Query(30, ge=7, le=365), db: Session = Depends(get_db)) -> dict:
    now = datetime.now(UTC)
    today_start = datetime.combine(datetime.now(IST).date(), time.min, IST).astimezone(UTC)
    start = today_start - timedelta(days=days - 1)
    prev_start = start - timedelta(days=days)

    cols = (Order.id, Order.total, Order.discount, Order.created_at, Order.email, Order.customer_name,
            Order.payment_method, Order.city)
    rows = db.execute(select(*cols).where(Order.status.in_(SALE), Order.created_at >= prev_start)).all()
    current = [r for r in rows if r.created_at >= start]
    previous = [r for r in rows if r.created_at < start]
    cur, prev = _summary(current), _summary(previous)

    # New vs returning: a customer is "new" if their first ever sale falls inside the period.
    first_seen = dict(db.execute(
        select(Order.email, func.min(Order.created_at)).where(Order.status.in_(SALE)).group_by(Order.email)).all())
    emails = {r.email for r in current}
    new_customers = sum(1 for e in emails if first_seen.get(e, start) >= start)

    all_in_period = db.execute(
        select(Order.status, func.count(Order.id)).where(Order.created_at >= start,
                                                         Order.status != OrderStatus.pending_payment.value)
        .group_by(Order.status)).all()
    placed_total = sum(c for _, c in all_in_period)
    lost = sum(c for s, c in all_in_period
               if s in (OrderStatus.cancelled.value, OrderStatus.returned.value, OrderStatus.refunded.value))

    by_weekday, by_hour = defaultdict(lambda: [0, 0]), defaultdict(lambda: [0, 0])
    by_payment, by_city, by_customer = defaultdict(lambda: [0, 0]), defaultdict(lambda: [0, 0]), {}
    for r in current:
        t = r.created_at.astimezone(IST)
        for bucket, key in ((by_weekday, t.weekday()), (by_hour, t.hour), (by_payment, r.payment_method),
                            (by_city, r.city)):
            bucket[key][0] += 1
            bucket[key][1] += r.total
        c = by_customer.setdefault(r.email, {"name": r.customer_name, "email": r.email, "orders": 0, "spent": 0})
        c["orders"] += 1
        c["spent"] += r.total

    ids = [r.id for r in current]
    products, categories = [], defaultdict(int)
    if ids:
        for pid, name, units, revenue in db.execute(
            select(OrderItem.product_id, OrderItem.product_name, func.sum(OrderItem.quantity),
                   func.sum(OrderItem.line_total)).where(OrderItem.order_id.in_(ids))
            .group_by(OrderItem.product_id, OrderItem.product_name).order_by(func.sum(OrderItem.line_total).desc())
        ).all():
            products.append({"product_id": pid, "name": name, "units": int(units), "revenue": int(revenue)})
        cat_name = {c.id: c for c in db.scalars(select(Category))}
        for cid, revenue in db.execute(
            select(Product.category_id, func.sum(OrderItem.line_total))
            .join(Product, Product.id == OrderItem.product_id).where(OrderItem.order_id.in_(ids))
            .group_by(Product.category_id)
        ).all():
            c = cat_name.get(cid)
            top = cat_name.get(c.parent_id) if c and c.parent_id else c
            categories[top.name if top else "Uncategorised"] += int(revenue)

    # Abandoned carts: items sitting in a cart for over an hour. For a logged-in customer the cart
    # is skipped if they ordered after last touching it. Guest carts have no identity to show.
    cutoff = now - ABANDONED_AFTER
    carts = db.execute(
        select(Cart.id, Cart.user_id, Cart.updated_at, User.full_name, User.email,
               func.sum(CartItem.quantity), func.sum(CartItem.quantity * func.coalesce(
                   ProductVariant.sale_price, ProductVariant.regular_price)))
        .join(CartItem, CartItem.cart_id == Cart.id).join(ProductVariant, ProductVariant.id == CartItem.variant_id)
        .outerjoin(User, User.id == Cart.user_id).where(Cart.updated_at < cutoff)
        .group_by(Cart.id, User.id).order_by(Cart.updated_at.desc())
    ).all()
    last_order = dict(db.execute(
        select(Order.user_id, func.max(Order.created_at)).where(Order.user_id.is_not(None)).group_by(Order.user_id)
    ).all())
    abandoned = [c for c in carts if not (c.user_id and last_order.get(c.user_id, c.updated_at - timedelta(1)) > c.updated_at)]

    daily_rows = defaultdict(lambda: [0, 0])
    daily_customers: dict = defaultdict(set)
    for r in current:
        d = r.created_at.astimezone(IST).date()
        daily_rows[d][0] += 1
        daily_rows[d][1] += r.total
        daily_customers[d].add(r.email)
    daily = []
    for i in range(days):
        d = today_start.astimezone(IST).date() - timedelta(days=days - 1 - i)
        o, s = daily_rows.get(d, (0, 0))
        daily.append({"date": d.isoformat(), "orders": o, "sales": s, "customers": len(daily_customers.get(d, ()))})

    def ranked(bucket: dict, label) -> list[dict]:
        return [{"label": label(k), "orders": v[0], "sales": v[1]} for k, v in
                sorted(bucket.items(), key=lambda kv: -kv[1][1])]

    product_rows = _product_rows(db, start, prev_start, days, today_start)
    image_of = {p["product_id"]: p["image_url"] for p in product_rows}
    abandoned_out = {
        "count": len(abandoned),
        "value": int(sum(c[6] or 0 for c in abandoned)),
        "carts": [{"customer": c.full_name or "Guest", "email": c.email, "items": int(c[5]),
                   "value": int(c[6] or 0), "last_active": c.updated_at} for c in abandoned[:10]],
    }
    weekday_out = [{"label": WEEKDAYS[d], "orders": by_weekday[d][0], "sales": by_weekday[d][1]} for d in range(7)]
    kpis = {
        **cur,
        "sales_change": _pct_change(cur["sales"], prev["sales"]),
        "orders_change": _pct_change(cur["orders"], prev["orders"]),
        "aov_change": _pct_change(cur["aov"], prev["aov"]),
        "customers": len(emails),
        "new_customers": new_customers,
        "returning_customers": len(emails) - new_customers,
        "discount_given": sum(r.discount for r in current),
        "cancel_return_rate": round(lost * 100 / placed_total, 1) if placed_total else 0,
    }

    return {
        "days": days,
        "insights": _insights(kpis, product_rows, abandoned_out, weekday_out, days),
        "kpis": kpis,
        "daily": daily,
        "top_products": [{**p, "image_url": image_of.get(p["product_id"])} for p in products[:8]],
        "categories": [{"name": k, "sales": v} for k, v in sorted(categories.items(), key=lambda kv: -kv[1])],
        "weekday": weekday_out,
        "hours": [{"hour": h, "orders": by_hour[h][0], "sales": by_hour[h][1]} for h in range(24)],
        "payment": ranked(by_payment, lambda k: "Cash on delivery" if k == "cod" else "Online"),
        "cities": ranked(by_city, str)[:6],
        "top_customers": sorted(by_customer.values(), key=lambda c: -c["spent"])[:8],
        "abandoned": abandoned_out,
    }
