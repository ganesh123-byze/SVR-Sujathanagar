"""DEVELOPMENT / DEMO ONLY: fake customers and back-dated orders so the dashboard has history.

Everything here is invented. Demo customers use the reserved domain ``@example.com`` so they can
be found and removed again (``seed-orders --reset``). Their passwords are random and unknown, so
nobody can log in as them.
"""

import random
import secrets
from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import select

from app.db import SessionLocal
from app.models import (
    Cart, CartItem, NewsletterSubscriber, Order, OrderItem, OrderStatus, OrderStatusHistory, Payment, PaymentStatus, Pincode, Product,
    ProductVariant, Review, Role, User,
)
from app.security import hash_password
from app.services import store_settings

IST = ZoneInfo("Asia/Kolkata")
DEMO_DOMAIN = "@example.com"

FIRST = ["Lakshmi", "Priya", "Anitha", "Sravani", "Divya", "Swathi", "Harika", "Keerthi", "Mounika", "Pooja",
         "Sneha", "Ramya", "Bhavana", "Navya", "Deepika", "Madhavi", "Sirisha", "Kavya", "Aishwarya", "Meena",
         "Srinidhi", "Padmaja", "Vasavi", "Rekha", "Jyothi", "Sandhya", "Manasa", "Tejaswini", "Uma", "Vani"]
LAST = ["Reddy", "Rao", "Naidu", "Sharma", "Gupta", "Varma", "Kumar", "Chowdary", "Goud", "Yadav", "Patel", "Singh"]
AREAS = [("Sujathnagar", "Hyderabad"), ("Kukatpally", "Hyderabad"), ("Madhapur", "Hyderabad"),
         ("Ameerpet", "Hyderabad"), ("Gachibowli", "Hyderabad"), ("Secunderabad", "Hyderabad"),
         ("Banjara Hills", "Hyderabad"), ("LB Nagar", "Hyderabad")]
COURIERS = ["Delhivery", "DTDC", "India Post", "Blue Dart"]

# Review wording, grouped by star rating. Bodies may be empty on purpose: many real reviews are just stars.
_JEWELLERY = ("earring", "jhumka", "bangle", "necklace", "haram", "mangalsutra", "tikka", "kada", "bracelet",
              "stud", "pendant", "chain", "set")
_REVIEWS = {
    5: {
        "title": ["Love it!", "Beautiful", "Worth every rupee", "Exactly as shown", "Gorgeous", "Highly recommend",
                  "Perfect for the festival", "Great quality", "Very happy", "Loved the packing"],
        "jewellery": ["Looks so rich and the finish is lovely. Got many compliments at the function.",
                      "Light to wear all day and the colour is just like the photo.",
                      "Packing was neat in a nice pouch. Perfect as a gift.",
                      "Very good quality for this price. Will order again.",
                      "Matches perfectly with my silk saree. Delivery was quick too."],
        "clothing": ["The fabric is soft and the colour is exactly like the photo. Fits perfectly.",
                     "Stitching is neat and the material feels premium. Very happy with it.",
                     "Wore it for a family function and got lots of compliments. Delivered on time.",
                     "Good quality for the price. Size chart was accurate.",
                     "Lovely colour and the drape is beautiful."],
        "other": ["Very good product, exactly as described. Delivery was quick.",
                  "Nicely packed and good quality. Will buy again.",
                  "Happy with the purchase. Great value for money."],
    },
    4: {
        "title": ["Good", "Nice product", "Pretty good", "Happy with it", "Good value"],
        "jewellery": ["Nice design and finish. The colour is slightly different from the photo but still pretty.",
                      "Good quality. The hook is a little tight but it looks great once worn.",
                      "Pretty and lightweight. Delivery took an extra day."],
        "clothing": ["Fabric is good and the fit is nice. Colour is a shade lighter than the photo.",
                     "Good product, stitching is fine. I would suggest ordering one size up.",
                     "Looks nice and feels comfortable. Delivery was a day late."],
        "other": ["Good product for the price. Packing could be a little better.",
                  "Nice, as described. Delivery was fast."],
    },
    3: {
        "title": ["Okay", "Average", "As expected"],
        "jewellery": ["Looks fine but the shine is less than the photo. Okay for the price.",
                      "Average quality. Good for occasional wear."],
        "clothing": ["Fabric is average and the colour is a bit different from the photo.",
                     "Fit was a little loose. Okay for the price."],
        "other": ["It is okay. Nothing special but does the job."],
    },
    2: {
        "title": ["Not great", "Disappointed"],
        "jewellery": ["The finish started fading after two wears. Expected better."],
        "clothing": ["The size is smaller than the chart says and the fabric is thin."],
        "other": ["Quality is below what I expected for the price."],
    },
    1: {
        "title": ["Poor", "Not as shown"],
        "jewellery": ["Arrived with a loose stone and the colour is very different from the photo."],
        "clothing": ["Colour and fabric are nothing like the photo. Very disappointed."],
        "other": ["Not as described. Would not recommend."],
    },
}


def _review_text(rng: random.Random, rating: int, product_name: str) -> tuple[str, str]:
    kind = "jewellery" if any(w in product_name.lower() for w in _JEWELLERY) else (
        "clothing" if any(w in product_name.lower() for w in ("saree", "kurti", "dress", "dupatta", "lehenga",
                                                              "leggings", "choli", "anarkali")) else "other")
    pool = _REVIEWS[rating]
    title = rng.choice(pool["title"]) if rng.random() < 0.75 else ""
    body = "" if rng.random() < 0.15 else rng.choice(pool[kind])
    if body and rng.random() < 0.25:  # some longer, two-sentence reviews
        extra = rng.choice(_REVIEWS[max(rating, 4)][kind]) if rating >= 4 else rng.choice(pool[kind])
        body = body if extra == body else f"{body} {extra}"
    return title, body


def _day_weight(d, n: int, i: int) -> float:
    """Relative order volume for a day: steady growth, busier weekends, a couple of sale spikes."""
    w = 1.0 + 1.2 * (i / max(n - 1, 1))
    if d.weekday() >= 5:
        w *= 1.5
    if i % 17 == 9:
        w *= 1.8
    return w


def reset_orders() -> None:
    with SessionLocal() as db:
        ids = [i for (i,) in db.execute(select(User.id).where(User.email.like(f"%{DEMO_DOMAIN}"), User.role == Role.customer.value))]
        order_ids = [i for (i,) in db.execute(select(Order.id).where(Order.user_id.in_(ids)))]
        db.query(Payment).filter(Payment.order_id.in_(order_ids)).delete(synchronize_session=False)
        for o in db.scalars(select(Order).where(Order.id.in_(order_ids))):
            db.delete(o)
        db.flush()
        db.query(Review).filter(Review.user_id.in_(ids)).delete(synchronize_session=False)
        db.query(NewsletterSubscriber).filter(NewsletterSubscriber.email.like(f"%{DEMO_DOMAIN}")).delete(
            synchronize_session=False)
        cart_ids = [i for (i,) in db.execute(select(Cart.id).where(Cart.token.like("demo-%")))]
        db.query(CartItem).filter(CartItem.cart_id.in_(cart_ids)).delete(synchronize_session=False)
        db.query(Cart).filter(Cart.id.in_(cart_ids)).delete(synchronize_session=False)
        for u in db.scalars(select(User).where(User.id.in_(ids))):
            db.delete(u)
        db.commit()
    print("Removed demo customers, their orders, reviews and newsletter signups.")


def seed_orders(days: int = 60, customers: int = 30, seed: int = 7) -> None:
    rng = random.Random(seed)
    with SessionLocal() as db:
        if db.query(Order).filter(Order.email.like(f"%{DEMO_DOMAIN}")).count():
            print("Demo orders already exist; use --reset to replace them.")
            return
        variants = [v for v in db.scalars(select(ProductVariant).where(ProductVariant.is_active.is_(True)))]
        if not variants:
            print("No products found. Run seed-demo first.")
            return
        products = {p.id: p for p in db.scalars(select(Product))}
        pins = [p.pincode for p in db.scalars(select(Pincode).where(Pincode.is_active.is_(True)))] or ["500001"]
        cfg = store_settings.get_all(db)
        fee, threshold = int(cfg["delivery_fee"]), int(cfg["free_delivery_threshold"])

        pwd = hash_password(secrets.token_urlsafe(24))
        users = []
        for i in range(customers):
            name = f"{FIRST[i % len(FIRST)]} {rng.choice(LAST)}"
            u = User(email=f"{name.lower().replace(' ', '.')}{i}{DEMO_DOMAIN}", full_name=name,
                     phone=f"9{rng.randint(100000000, 999999999)}", password_hash=pwd, role=Role.customer.value)
            db.add(u)
            users.append(u)
        db.flush()

        today = datetime.now(IST).date()
        dates = [today - timedelta(days=days - 1 - i) for i in range(days)]
        weights = [_day_weight(d, days, i) for i, d in enumerate(dates)]
        total_orders = int(days * 5.5)
        per_day = [0] * days
        for _ in range(total_orders):
            per_day[rng.choices(range(days), weights)[0]] += 1

        # Customers join gradually, so the dashboard shows both new and returning buyers.
        join_day = [int(k * days * 0.85 / customers) for k in range(customers)]
        delivered: list[tuple[User, Product, datetime]] = []
        seq = 0
        for i, d in enumerate(dates):
            active = [u for k, u in enumerate(users) if join_day[k] <= i]
            for _ in range(per_day[i]):
                seq += 1
                created = datetime.combine(d, datetime.min.time(), IST).replace(
                    hour=rng.choices(range(8, 23), [1, 2, 3, 3, 3, 3, 3, 4, 4, 4, 5, 6, 6, 4, 2])[0],
                    minute=rng.randint(0, 59), second=rng.randint(0, 59)).astimezone(UTC)
                age = (datetime.now(UTC) - created).days
                user = rng.choice(active)
                area, city = rng.choice(AREAS)

                lines, subtotal = [], 0
                for v in rng.sample(variants, min(len(variants), rng.choices([1, 2, 3], [60, 30, 10])[0])):
                    qty = rng.choices([1, 2, 3], [75, 20, 5])[0]
                    prod = products[v.product_id]
                    img = prod.images[0].url if prod.images else None
                    lines.append((v, prod, qty, img))
                    subtotal += v.price * qty
                discount = min(20000, subtotal // 10) if rng.random() < 0.15 else 0
                delivery = 0 if subtotal - discount >= threshold else fee
                total = subtotal - discount + delivery

                cod = rng.random() < 0.35
                roll = rng.random()
                if age >= 8:
                    status = (OrderStatus.cancelled if roll < 0.05 else OrderStatus.returned if roll < 0.08
                              else OrderStatus.delivered)
                elif age >= 4:
                    status = OrderStatus.delivered if roll < 0.5 else OrderStatus.shipped if roll < 0.9 else OrderStatus.cancelled
                elif age >= 2:
                    status = OrderStatus.shipped if roll < 0.5 else OrderStatus.packed if roll < 0.8 else OrderStatus.processing
                else:
                    status = OrderStatus.placed if roll < 0.5 else OrderStatus.confirmed if roll < 0.8 else OrderStatus.processing

                if status in (OrderStatus.cancelled,):
                    pay = PaymentStatus.refunded if not cod else PaymentStatus.failed
                elif status == OrderStatus.returned:
                    pay = PaymentStatus.refunded
                elif cod:
                    pay = PaymentStatus.paid if status == OrderStatus.delivered else PaymentStatus.cod_pending
                else:
                    pay = PaymentStatus.paid

                shipped = status in (OrderStatus.shipped, OrderStatus.delivered, OrderStatus.returned)
                order = Order(
                    order_number=f"TMP{seq}", access_token=secrets.token_urlsafe(32), user_id=user.id,
                    status=status.value, payment_status=pay.value, payment_method="cod" if cod else "online",
                    customer_name=user.full_name, email=user.email, phone=user.phone or "9000000000",
                    address_line1=f"{rng.randint(1, 99)}-{rng.randint(1, 99)}/{rng.randint(1, 20)}, {area} Main Road",
                    city=city, state="Telangana", pincode=rng.choice(pins),
                    subtotal=subtotal, discount=discount, delivery_fee=delivery, total=total,
                    coupon_code="WELCOME10" if discount else None,
                    courier_name=rng.choice(COURIERS) if shipped else None,
                    tracking_number=f"{rng.randint(10**9, 10**10 - 1)}" if shipped else None,
                    stock_released=status == OrderStatus.cancelled,
                    created_at=created, updated_at=created + timedelta(hours=rng.randint(1, 48)),
                )
                for v, prod, qty, img in lines:
                    order.items.append(OrderItem(
                        variant_id=v.id, product_id=prod.id, product_name=prod.name, variant_label=v.label,
                        sku=v.sku, image_url=img, unit_price=v.price, quantity=qty, line_total=v.price * qty))
                if not cod and pay != PaymentStatus.failed:
                    order.payments.append(Payment(
                        provider="fake", provider_order_id=f"order_demo{seq}", provider_payment_id=f"pay_demo{seq}",
                        amount=total, status="refunded" if pay == PaymentStatus.refunded else "paid",
                        created_at=created))
                trail = [OrderStatus.placed]
                for s in (OrderStatus.confirmed, OrderStatus.processing, OrderStatus.packed, OrderStatus.shipped,
                          OrderStatus.delivered):
                    if status in (OrderStatus.cancelled, OrderStatus.returned):
                        break
                    trail.append(s)
                    if s == status:
                        break
                if status in (OrderStatus.cancelled, OrderStatus.returned):
                    trail.append(status)
                prev = None
                for k, s in enumerate(trail):
                    order.history.append(OrderStatusHistory(
                        from_status=prev, to_status=s.value, actor="demo",
                        created_at=created + timedelta(hours=6 * k)))
                    prev = s.value
                if status == OrderStatus.delivered:
                    delivered.extend((user, prod, created) for _, prod, _, _ in lines)
                db.add(order)
                db.flush()
                order.order_number = f"SVR{10000 + order.id}"
        # A few abandoned carts: some from logged-in customers, some guests.
        for k in range(14):
            owner = users[k] if k < min(9, len(users)) else None
            cart = Cart(token=f"demo-{secrets.token_hex(16)}", user_id=owner.id if owner else None,
                        updated_at=datetime.now(UTC) - timedelta(hours=rng.randint(2, 72)))
            for v in rng.sample(variants, min(len(variants), rng.choice([1, 1, 2, 3]))):
                cart.items.append(CartItem(variant_id=v.id, quantity=rng.choice([1, 1, 2])))
            db.add(cart)
        # Reviews: customers rate some of what they received; one per customer per product.
        rng.shuffle(delivered)
        taken: set[tuple[int, int]] = set()
        reviews = 0
        for user, prod, ordered_at in delivered:
            if reviews >= 120 or (user.id, prod.id) in taken or rng.random() > 0.45:
                continue
            taken.add((user.id, prod.id))
            rating = rng.choices([5, 4, 3, 2, 1], [55, 30, 10, 3, 2])[0]
            title, body = _review_text(rng, rating, prod.name)
            when = min(datetime.now(UTC) - timedelta(hours=1),
                       ordered_at + timedelta(days=rng.randint(3, 9), hours=rng.randint(0, 20)))
            db.add(Review(product_id=prod.id, user_id=user.id, author_name=user.full_name.split()[0] + " " +
                          user.full_name.split()[-1][0] + ".", rating=rating, title=title, body=body,
                          verified_purchase=True, created_at=when))
            reviews += 1
        for k in range(40):
            db.add(NewsletterSubscriber(email=f"subscriber{k + 1}{DEMO_DOMAIN}", source=rng.choice(["footer", "home", "checkout"]),
                                        created_at=datetime.now(UTC) - timedelta(days=rng.randint(0, days - 1),
                                                                                 hours=rng.randint(0, 23))))
        db.commit()
    print(f"Created {customers} demo customers and {seq} orders over the last {days} days, with {reviews} reviews.")
