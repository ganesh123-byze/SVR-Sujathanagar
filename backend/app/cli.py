"""Management commands.

    uv run python -m app.cli create-admin --email owner@example.com --name "Store Owner"
    uv run python -m app.cli seed-demo           # development only: demo catalogue
    uv run python -m app.cli seed-demo --reset   # replace the catalogue with the demo catalogue
"""

import argparse
import getpass
import sys

from app.config import get_settings
from app.db import SessionLocal
from app.models import Role, User
from app.security import hash_password


def create_admin(email: str, name: str, password: str | None) -> None:
    password = password or getpass.getpass("Password (min 12 chars): ")
    if len(password) < 12:
        sys.exit("Admin password must be at least 12 characters.")
    with SessionLocal() as db:
        user = db.query(User).filter(User.email == email.lower()).one_or_none()
        if user:
            user.role = Role.admin.value
            user.password_hash = hash_password(password)
            print(f"Updated existing user {email} to admin.")
        else:
            db.add(User(email=email.lower(), full_name=name, password_hash=hash_password(password),
                        role=Role.admin.value))
            print(f"Created admin {email}.")
        db.commit()


def main() -> None:
    parser = argparse.ArgumentParser(prog="app.cli")
    sub = parser.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("create-admin")
    a.add_argument("--email", required=True)
    a.add_argument("--name", default="Store Owner")
    a.add_argument("--password", help="omit to be prompted (recommended)")
    s = sub.add_parser("seed-demo")
    s.add_argument("--reset", action="store_true",
                   help="delete existing products, categories and banners first (orders are kept)")
    s.add_argument("--shared-images", action="store_true",
                   help="reference the bundled /media/demo photos (use for hosts with ephemeral disks)")
    o = sub.add_parser("seed-orders")
    o.add_argument("--days", type=int, default=60)
    o.add_argument("--customers", type=int, default=30)
    o.add_argument("--reset", action="store_true", help="delete previously seeded demo customers and orders")
    args = parser.parse_args()

    if args.cmd == "create-admin":
        create_admin(args.email, args.name, args.password)
    elif args.cmd == "seed-demo":
        if get_settings().env == "production":
            sys.exit("Refusing to seed demo data in production.")
        import app.seed as seed_module
        from app.seed import reset, seed

        seed_module.SHARED_ASSETS = args.shared_images
        if args.reset:
            reset()
        seed()
    elif args.cmd == "seed-orders":
        if get_settings().env == "production":
            sys.exit("Refusing to seed demo orders in production.")
        from app.seed_orders import reset_orders, seed_orders

        if args.reset:
            reset_orders()
        seed_orders(days=args.days, customers=args.customers)


if __name__ == "__main__":
    main()
