"""Safe image uploads.

Uploaded files are never stored as-is. Each upload is size-checked, opened and verified by
Pillow (so a non-image renamed to .jpg is rejected), resized to a sensible maximum and
re-encoded as WebP with a random file name. This strips EXIF metadata and any embedded
payloads, and the browser-supplied file name and content type are ignored.
"""

import io
import uuid
from pathlib import Path

from PIL import Image, ImageOps, UnidentifiedImageError

from app.config import get_settings

MAX_DIMENSION = 1600
ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}
Image.MAX_IMAGE_PIXELS = 40_000_000  # guard against decompression bombs


class ImageError(ValueError):
    pass


def save_image(data: bytes, folder: str) -> str:
    """Validate and store an image. Returns its public URL path (e.g. /media/products/x.webp)."""
    settings = get_settings()
    if len(data) > settings.max_upload_mb * 1024 * 1024:
        raise ImageError(f"Image is larger than {settings.max_upload_mb} MB.")
    try:
        with Image.open(io.BytesIO(data)) as probe:
            fmt = probe.format
            probe.verify()
        if fmt not in ALLOWED_FORMATS:
            raise ImageError("Only JPG, PNG or WebP images are allowed.")
        img = Image.open(io.BytesIO(data))
        img = ImageOps.exif_transpose(img)
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise ImageError("The file is not a valid image.") from exc

    if img.mode not in ("RGB", "RGBA"):
        img = img.convert("RGBA" if "A" in img.getbands() else "RGB")
    img.thumbnail((MAX_DIMENSION, MAX_DIMENSION))

    target_dir: Path = settings.media_dir / folder
    target_dir.mkdir(parents=True, exist_ok=True)
    name = f"{uuid.uuid4().hex}.webp"
    img.save(target_dir / name, "WEBP", quality=82, method=6)
    return f"/media/{folder}/{name}"


def delete_image(url: str | None) -> None:
    """Delete a stored image. Only paths inside the media dir are ever touched."""
    if not url or not url.startswith("/media/"):
        return
    media_root = get_settings().media_dir.resolve()
    path = (media_root / url.removeprefix("/media/")).resolve()
    if media_root in path.parents and path.is_file():
        path.unlink()
