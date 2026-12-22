"""DEVELOPMENT ONLY demo data.

Builds a realistic-looking demo catalogue so the storefront and admin can be reviewed with
real product photography. None of it is real SVR Collections stock: names, prices and stock
are invented. Replace everything from the admin panel before launch.

Photos live in app/demo_assets/. They are free stock photos from Pexels (pexels.com/license:
free to use, no attribution required); see app/demo_assets/CREDITS.md.
"""

from pathlib import Path

from app.db import SessionLocal
from app.models import Banner, CartItem, Category, Coupon, Pincode, Product, ProductImage, ProductVariant
from app.services import media
from app.services.catalog import slugify

ASSETS = Path(__file__).parent / "demo_assets"


SHARED_ASSETS = False  # True: point at the bundled /media/demo files instead of copying into media_dir


def _img(name: str, folder: str) -> str:
    if SHARED_ASSETS:
        return f"/media/demo/{name}.jpg"
    return media.save_image((ASSETS / f"{name}.jpg").read_bytes(), folder)


# name -> (image, description, children). Mirrors the category tree on the client's current
# site (svrcollections.com). "Ear Rings" and "Bangles" appear under both Jewellery and Fashion
# Accessories there; slugs must be unique, so the fashion versions are "Fancy Earrings/Bangles".
CATEGORIES: dict[str, tuple[str, str, list[tuple[str, str]]]] = {
    "Women's Clothing": ("saree-green-kanchi", "Sarees, kurtis, dresses, dupattas and leggings.", [
        ("Sarees", "saree-mango-pattu"),
        ("Kurtis", "kurti-ajrakh"),
        ("Dresses", "dress-mustard-anarkali"),
        ("Dupattas", "dupatta-floral"),
        ("Leggings", "leggings-magenta"),
    ]),
    "Jewellery": ("bridal-haram", "CZ and imitation jewellery: harams, earrings, bangles and more.", [
        ("Necklaces & Haram", "kundan-teal-set"),
        ("Earrings", "jhumka-on-ear"),
        ("Bangles & Bracelets", "antique-bangles"),
        ("Black Beads", "black-beads-mangalsutra"),
        ("Maang Tikka", "maang-tikka-kundan"),
    ]),
    "Fashion Accessories": ("crystal-clutch", "Hair accessories, fancy earrings, bangles, bags and more.", [
        ("Hair Accessories", "pastel-hair-clips"),
        ("Fancy Earrings", "oxidised-silver-jhumka"),
        ("Fancy Bangles", "glass-bangles"),
    ]),
    "Cosmetics": ("cosmetics-flatlay", "Lipsticks, palettes and everyday makeup.", []),
    "Gift Articles": ("gift-hamper", "Ready-to-gift boxes and festive hampers.", []),
    "Pooja Needs": ("pooja-kalash", "Diyas, pooja thalis and festival essentials.", []),
    "Combo Offers": ("jewellery-trunk", "Value combos put together by our team.", []),
}

# (category, name, regular paise, sale paise | None, variants [(label, stock)] | None, stock, images, featured, blurb)
P = tuple[str, str, int, int | None, list[tuple[str, int]] | None, int | None, list[str], bool, str]
PRODUCTS: list[P] = [
    # Earrings
    ("Earrings", "Kundan Pearl Jhumka Earrings", 89900, 64900, None, 14, ["jhumka-on-ear", "jhumka-red"], True,
     "Gold-tone jhumkas with a kundan dome and a fringe of faux pearls. Light enough to wear all evening."),
    ("Earrings", "Ruby Stone Gold-Plated Jhumkas", 79900, None, None, 9, ["ruby-jhumka"], False,
     "Petite jhumkas with ruby-red stones on a gold-plated base, perfect with silk sarees."),
    ("Fancy Earrings", "Oxidised Silver Long Jhumkas", 54900, 44900, None, 22, ["oxidised-silver-jhumka"], True,
     "Antique-finish oxidised jhumkas with mirror work and ghungroo detailing. Pairs well with cotton and kurtis."),
    ("Earrings", "Pearl Drop Floral Earrings", 49900, None, None, 3, ["pearl-drop-ear", "pearl-drop-worn"], False,
     "A pink enamel flower stud with a single teardrop pearl. Office-to-evening easy."),
    ("Earrings", "Classic Pearl Stud Earrings", 34900, 29900, None, 40, ["pearl-studs", "pearl-studs-comb"], False,
     "Everyday faux-pearl studs with a secure push back."),
    ("Earrings", "Statement Pearl Chandbali Earrings", 119900, 94900, None, 6, ["pearl-chandbali"], True,
     "Crescent chandbalis with layered pearl strings, a showstopper for weddings."),
    ("Fancy Earrings", "Pearl Hook Earrings", 29900, None, None, 0, ["pearl-hooks"], False,
     "Minimal fish-hook earrings with a round pearl. Currently restocking."),
    ("Fancy Earrings", "Crystal Solitaire Studs (Set of 4)", 39900, 34900,
     [("Blue", 12), ("Green", 8), ("Clear", 15)], None, ["gem-studs"], False,
     "Four pairs of sparkling solitaire studs. Choose your colour."),
    # Necklaces
    ("Necklaces & Haram", "Temple Gold Choker Necklace", 189900, 159900, None, 5, ["temple-choker"], True,
     "A broad temple-style choker with intricate gold-tone filigree and bead drops."),
    ("Necklaces & Haram", "Bridal Lakshmi Long Haram Set", 349900, 299900, None, 2, ["bridal-haram"], True,
     "A layered long haram with matching jhumkas, inspired by South Indian temple jewellery."),
    ("Necklaces & Haram", "Kundan Necklace Set with Maang Tikka", 259900, 219900, None, 7, ["kundan-teal-set"], True,
     "Kundan necklace, earrings and maang tikka with teal drops and pearl accents."),
    ("Necklaces & Haram", "Polki Necklace Set — Emerald Green", 279900, None, None, 4, ["polki-green-set"], False,
     "Polki-style necklace set with emerald-green beads and matching earrings."),
    ("Necklaces & Haram", "Antique Gold Necklace & Jhumka Set", 199900, 169900, None, 8, ["antique-necklace-set"], False,
     "Antique-finish pendant necklace with green stones and coordinating jhumkas."),
    # Bangles & bracelets
    ("Fancy Bangles", "Glass Bangles Festive Set", 39900, 34900,
     [("2.4", 18), ("2.6", 12), ("2.8", 3)], None, ["glass-bangles", "glass-bangles-hands"], True,
     "A bright mix of glass bangles for festivals and mehendi. Pick your size."),
    ("Bangles & Bracelets", "Antique Gold Bangles (Set of 4)", 129900, 109900,
     [("2.4", 6), ("2.6", 9), ("2.8", 0)], None, ["antique-bangles"], False,
     "Four antique-finish bangles with pearl and stone detailing."),
    ("Bangles & Bracelets", "Gold-tone Kada Pair", 74900, None, None, 11, ["gold-kada"], False,
     "Textured gold-tone kadas with a single emerald-green stone."),
    ("Bangles & Bracelets", "Thin Gold Bangles Stack", 59900, 49900, None, 20, ["gold-bangles-hands"], False,
     "A stack of slim gold-tone bangles for everyday shine."),
    ("Bangles & Bracelets", "Delicate Charm Bracelet Stack", 44900, None, None, 15, ["bracelet-stack"], False,
     "Three dainty chain bracelets designed to be layered."),
    # Bags & accessories
    ("Fashion Accessories", "Crystal Embellished Party Clutch", 179900, 149900, None, 5, ["crystal-clutch"], True,
     "A gold box clutch covered in crystals, with a detachable chain strap."),
    ("Fashion Accessories", "Quilted Envelope Clutch", 99900, None,
     [("Bottle Green", 6), ("Black", 4)], None, ["quilted-clutch"], False,
     "Chevron-quilted faux-leather clutch with a gold-tone clasp."),
    ("Fashion Accessories", "Gold Shimmer Evening Clutch", 119900, 89900, None, 3, ["party-clutch-model"], False,
     "A slim shimmer clutch that fits your phone, keys and lipstick."),
    ("Fashion Accessories", "Blush Bucket Sling Bag", 139900, 114900,
     [("Blush Pink", 7), ("Black", 5), ("Beige", 0)], None, ["blush-bucket-sling"], True,
     "Drawstring bucket bag with tassels and an adjustable strap."),
    ("Fashion Accessories", "Structured Envelope Sling Bag", 109900, None, None, 8, ["envelope-bag"], False,
     "A structured envelope bag that works as a sling or a clutch."),
    # Hair accessories
    ("Hair Accessories", "Pastel Hair Clips & Bows (Set of 6)", 29900, 24900, None, 35, ["pastel-hair-clips"], True,
     "Resin snap clips and satin bows in soft pastels."),
    ("Hair Accessories", "Bridal Pearl Hair Comb", 79900, None, None, 6, ["pearl-studs-comb"], False,
     "A floral pearl-and-crystal comb for buns and braids."),
    ("Hair Accessories", "Satin Scrunchies (Pack of 5)", 34900, 27900, None, 50,
     ["satin-scrunchies", "satin-scrunchies-2", "satin-scrunchies-3"], True,
     "Silky satin scrunchies that are gentle on hair. Lilac, peach, ivory, chocolate and blush."),
    ("Hair Accessories", "Coral Satin Scrunchie", 14900, None, None, 60, ["coral-scrunchie"], False,
     "A single oversized scrunchie in bright coral."),
    ("Fashion Accessories", "Everyday Essentials Accessory Kit", 49900, 39900, None, 12, ["scrunchie-flatlay"], False,
     "Two scrunchies and a pouch: the little things you always need in your bag."),
    ("Fashion Accessories", "Vintage Cameo Brooch", 34900, None, None, 10, ["lace-brooch"], False,
     "A black-and-silver cameo brooch for sarees, dupattas and blazers."),
    # Gifts
    ("Gift Articles", "Festive Jewellery Gift Hamper", 249900, 219900, None, 4, ["gift-hamper"], True,
     "Earrings and a chain bracelet in a black gift box with a thank-you card."),
    ("Gift Articles", "Handpicked Jewellery Gift Box", 89900, None, None, 9, ["gift-box-jewellery"], False,
     "A curated set of stone earrings and a ring in a keepsake box."),
    ("Gift Articles", "Star Pendant in Red Gift Box", 69900, 59900, None, 14, ["pendant-red-box"], False,
     "A dainty gold-tone star pendant, ready to gift."),
    ("Gift Articles", "Bracelet Gift Box", 79900, None, None, 7, ["bracelet-white-box"], False,
     "A gold-tone bracelet presented on a cushion in a white box."),
    ("Gift Articles", "Pendant Necklace Gift Set", 59900, None, None, 0, ["necklace-gift-box"], False,
     "A minimalist pendant necklace in a gift box. Back soon."),
    # Sarees
    ("Sarees", "Kanchi Silk Saree, Green & Gold", 549900, 459900, None, 4, ["saree-green-kanchi"], True,
     "A rich green Kanchipuram-style silk saree with a silver-gold zari border and contrast pallu."),
    ("Sarees", "Pattu Saree, Mango Yellow", 489900, None, None, 3, ["saree-mango-pattu"], True,
     "Bright mango-yellow pattu with a pink border, made for festivals and family functions."),
    ("Sarees", "Soft Silk Saree, Burnt Orange", 329900, 279900, None, 6, ["saree-orange-silk"], False,
     "A lightweight soft-silk saree in burnt orange with a woven border. Easy to drape all day."),
    ("Sarees", "Block-print Cotton Saree, Teal", 149900, 119900, None, 10, ["saree-teal-cotton"], False,
     "Breathable cotton saree with a hand block-printed leaf motif. Everyday comfort."),
    ("Sarees", "Handloom Cotton Saree, Maroon Border", 169900, None, None, 8, ["saree-cotton-duo"], False,
     "A handloom cotton saree with a maroon zari border and a printed body."),
    # Kurtis
    ("Kurtis", "Ajrakh Print A-line Kurti", 129900, 99900, [("S", 4), ("M", 6), ("L", 5), ("XL", 2)], None,
     ["kurti-ajrakh"], True, "A mustard A-line kurti in traditional Ajrakh print with three-quarter sleeves."),
    ("Kurtis", "White Chikankari Kurti", 149900, None, [("S", 3), ("M", 5), ("L", 4), ("XL", 0)], None,
     ["kurti-white-chikankari"], False, "Classic white chikankari embroidery on soft cotton. Pairs with anything."),
    ("Kurtis", "Turquoise Cotton Kurti", 79900, 69900, [("S", 6), ("M", 8), ("L", 6), ("XL", 3)], None,
     ["kurti-turquoise"], False, "A simple straight-cut cotton kurti in turquoise for daily wear."),
    ("Kurtis", "Pink Chikankari Kurti", 139900, None, [("M", 4), ("L", 3), ("XL", 2)], None,
     ["kurti-pink-chikankari"], False, "Soft pink kurti with tonal chikankari work on the yoke."),
    ("Kurtis", "Yellow Floral Kurta Set", 189900, 159900, [("S", 2), ("M", 4), ("L", 3)], None,
     ["kurta-set-yellow"], True, "A breezy floral kurta with matching pants, ready for summer functions."),
    # Dresses
    ("Dresses", "Mustard Anarkali Dress", 219900, 179900, [("S", 3), ("M", 5), ("L", 4)], None,
     ["dress-mustard-anarkali", "dress-mustard-anarkali-2"], True,
     "A flared mustard anarkali with gold detailing at the neckline. Twirl-ready."),
    ("Dresses", "Embroidered Bridal Lehenga", 1299900, 1099900, None, 1, ["lehenga-bridal"], False,
     "A maroon bridal lehenga with dense zari and thread embroidery and a matching dupatta."),
    ("Dresses", "Yellow Lehenga Choli Set", 349900, None, [("S", 2), ("M", 3), ("L", 1)], None,
     ["lehenga-yellow"], False, "A yellow lehenga with a pink embroidered choli, made for haldi and mehendi."),
    # Dupattas
    ("Dupattas", "Printed Floral Dupatta", 59900, 49900, None, 15, ["dupatta-floral"], False,
     "A soft cotton-mul dupatta with a pink floral print."),
    ("Dupattas", "Bandhani Dupatta, Bottle Green", 89900, None, None, 9, ["dupatta-bandhani"], True,
     "Traditional bandhani tie-dye dupatta with a mirror-work border."),
    ("Dupattas", "Red Georgette Dupatta", 69900, None, None, 12, ["dupatta-red"], False,
     "A flowing red georgette dupatta with a fine lace edge."),
    # Leggings
    ("Leggings", "Cotton Stretch Leggings", 39900, 34900, [("S", 10), ("M", 14), ("L", 12), ("XL", 6)], None,
     ["leggings-magenta"], False, "Ankle-length bio-wash cotton leggings with a comfortable waistband."),
    # Jewellery: new sub-categories
    ("Black Beads", "Short Black Beads Chain", 49900, None, None, 18, ["black-beads-mangalsutra"], False,
     "A short black-beads chain with a gold-tone pendant for everyday wear."),
    ("Maang Tikka", "Kundan Maang Tikka", 39900, 32900, None, 14, ["maang-tikka-kundan"], True,
     "A kundan and pearl maang tikka with a mint-green drop."),
    ("Maang Tikka", "Pearl Bridal Maang Tikka", 69900, None, None, 6, ["maang-tikka-pearl"], False,
     "A statement bridal tikka with cascading pearls and stones."),
    # Cosmetics
    ("Cosmetics", "Matte Lipstick Collection (Set of 8)", 99900, 79900, None, 12, ["lipsticks-matte"], True,
     "Eight long-wear matte shades from nude to berry."),
    ("Cosmetics", "Nude Lipstick Trio", 49900, None, None, 20, ["lipsticks-nude"], False,
     "Three everyday nude shades in a satin finish."),
    ("Cosmetics", "Warm Eyeshadow Palette", 59900, 49900, None, 15, ["eyeshadow-palette"], False,
     "Twelve warm shimmer and matte shades for day-to-night looks."),
    ("Cosmetics", "Everyday Makeup Kit", 89900, None, None, 7, ["makeup-kit", "cosmetics-flatlay"], False,
     "Blush, lipstick and brushes: the basics in one kit."),
    # Pooja needs
    ("Pooja Needs", "Terracotta Diyas (Pack of 24)", 19900, None, None, 60, ["diyas-terracotta"], True,
     "Hand-made clay diyas for Deepavali, Karthika masam and everyday pooja."),
    ("Pooja Needs", "Decorative Clay Diya", 14900, None, None, 40, ["diya-lit"], False,
     "A carved, painted clay diya that looks beautiful lit."),
    ("Pooja Needs", "Pooja Kalash & Diya Set", 79900, 69900, None, 8, ["pooja-kalash"], False,
     "A brass-finish kalash with diya and accessories for festival pooja."),
    ("Pooja Needs", "Decorated Pooja Thali", 49900, None, None, 10, ["pooja-thali"], False,
     "A decorated thali for aarti and festivals."),
    # Combo offers
    ("Combo Offers", "Jhumka & Glass Bangles Combo", 89900, 69900, None, 10, ["jhumka-red", "glass-bangles"], True,
     "Our best-selling jhumkas with a festive glass-bangles set, at a combo price."),
    ("Combo Offers", "Lipstick & Palette Beauty Combo", 109900, 84900, None, 8, ["lipsticks-nude", "eyeshadow-palette"], False,
     "The nude lipstick trio with the warm eyeshadow palette."),
]

BANNERS = [
    ("The Festive Edit", "Temple jewellery, kundan sets and jhumkas to light up every celebration.",
     "/category/jewellery", "Shop jewellery", "hero-green-saree"),
    ("Sarees for every occasion", "Kanchi silks, pattu and soft cottons, from everyday drapes to festive favourites.",
     "/category/sarees", "Shop sarees", "saree-mango-pattu"),
    ("Wedding season, sorted", "Bridal harams, maang tikkas and chandbalis, handpicked for the big day.",
     "/category/necklaces-haram", "Explore bridal sets", "hero-orange-saree"),
]


def _description(name: str, blurb: str) -> str:
    return (f"{blurb}\n\n"
            "- Finish: gold-tone / plated (demo data)\n"
            "- Care: keep away from water and perfume; store in a dry pouch\n"
            "- Packaging: comes in an SVR Collections gift pouch\n\n"
            f"_Demo product: replace “{name}” with real details from the admin panel._")


def reset() -> None:
    """Delete the demo catalogue (products, categories, banners) and their image files.

    Orders, customers, admins, coupons and PIN codes are kept: order lines store their own
    copy of the product name and price, so past orders still display correctly.
    """
    with SessionLocal() as db:
        urls = [u for (u,) in db.query(ProductImage.url)] + \
               [u for (u,) in db.query(Category.image_url)] + [u for (u,) in db.query(Banner.image_url)]
        db.query(CartItem).delete()
        db.query(Product).delete()
        db.query(Category).update({Category.parent_id: None})
        db.query(Category).delete()
        db.query(Banner).delete()
        db.commit()
    for u in urls:
        media.delete_image(u)
    print("Removed the existing catalogue, categories and banners.")


def seed() -> None:
    with SessionLocal() as db:
        if db.query(Product).count():
            print("Catalogue already has products; skipping product seed. Use --reset to replace it.")
        else:
            cats: dict[str, Category] = {}
            for i, (parent, (image, desc, children)) in enumerate(CATEGORIES.items()):
                p = Category(name=parent, slug=slugify(parent), sort_order=i, description=desc,
                             image_url=_img(image, "categories"))
                db.add(p)
                db.flush()
                cats[parent] = p
                for j, (child, child_img) in enumerate(children):
                    c = Category(name=child, slug=slugify(child), parent_id=p.id, sort_order=j,
                                 description=f"{child} from our {parent.lower()} collection.",
                                 image_url=_img(child_img, "categories"))
                    db.add(c)
                    db.flush()
                    cats[child] = c

            for n, (cat, name, mrp, sale, variants, stock, images, featured, blurb) in enumerate(PRODUCTS):
                prod = Product(name=name, slug=slugify(name), category_id=cats[cat].id, is_featured=featured,
                               description=_description(name, blurb),
                               meta_description=blurb[:300])
                base_sku = "SVR-" + "".join(w[0] for w in name.split()[:4] if w[0].isalnum()).upper() + f"{n + 1:02d}"
                if variants:
                    opt = "Size" if variants[0][0][0].isdigit() or variants[0][0] in ("S", "M", "L", "XL") else "Colour"
                    for label, qty in variants:
                        prod.variants.append(ProductVariant(
                            sku=f"{base_sku}-{slugify(label).upper()}", label=label, options={opt: label},
                            regular_price=mrp, sale_price=sale, stock=qty))
                else:
                    prod.variants.append(ProductVariant(sku=base_sku, regular_price=mrp, sale_price=sale, stock=stock))
                for k, image in enumerate(images):
                    prod.images.append(ProductImage(url=_img(image, "products"), alt_text=name, sort_order=k))
                db.add(prod)

        if not db.query(Pincode).count():
            # Sample Hyderabad PIN codes for development only. Replace with the client's list.
            for pin in range(500001, 500100):
                db.add(Pincode(pincode=str(pin), area="Hyderabad (sample)", min_days=2, max_days=4,
                               cod_allowed=pin % 2 == 0))
            db.add(Pincode(pincode="560001", area="Bengaluru (sample)", min_days=4, max_days=7))
            db.add(Pincode(pincode="110001", area="New Delhi (sample, disabled)", is_active=False))

        if not db.query(Banner).count():
            for i, (title, subtitle, link, button, image) in enumerate(BANNERS):
                db.add(Banner(title=title, subtitle=subtitle, link_url=link, button_text=button, sort_order=i,
                              image_url=_img(image, "banners")))

        if not db.query(Coupon).count():
            db.add(Coupon(code="WELCOME10", description="10% off, up to ₹200 (sample coupon)",
                          discount_type="percent", value=10, min_order=49900, max_discount=20000))
            db.add(Coupon(code="FLAT100", description="₹100 off on orders above ₹1,499 (sample)",
                          discount_type="fixed", value=10000, min_order=149900))
        db.commit()
    print("Demo data ready.")
