"""Sitemap for search engines, built from the live catalogue."""

from xml.sax.saxutils import escape

from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db
from app.models import Category, Product
from app.services import catalog

router = APIRouter(tags=["seo"])


@router.get("/sitemap.xml")
def sitemap(db: Session = Depends(get_db)) -> Response:
    base = get_settings().site_url.rstrip("/")
    active = catalog.active_category_ids(db)
    paths = ["/", "/shop", "/pages/about", "/pages/contact"]
    paths += [f"/category/{c.slug}" for c in db.query(Category).order_by(Category.id) if c.id in active]
    products = db.execute(catalog.visible_products_query(db).order_by(Product.id)).scalars()
    paths += [f"/product/{p.slug}" for p in products]
    urls = "".join(f"<url><loc>{escape(base + p)}</loc></url>" for p in paths)
    xml = ('<?xml version="1.0" encoding="UTF-8"?>'
           f'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{urls}</urlset>')
    return Response(xml, media_type="application/xml")
