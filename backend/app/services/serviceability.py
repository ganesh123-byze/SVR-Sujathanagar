"""PIN-code serviceability — one reusable check used by the product page, cart and checkout.

An unknown PIN code is never treated as serviceable (SRS §5.2).
"""

import csv
import io
import re
from dataclasses import dataclass

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models import Pincode
from app.services import store_settings

PIN_RE = re.compile(r"^[1-9][0-9]{5}$")


def is_valid_format(pincode: str | None) -> bool:
    return bool(pincode) and bool(PIN_RE.fullmatch(pincode))


@dataclass(frozen=True)
class ServiceabilityResult:
    pincode: str
    valid_format: bool
    serviceable: bool
    message: str
    area: str = ""
    min_days: int | None = None
    max_days: int | None = None
    cod_allowed: bool = False


def check(db: Session, pincode: str | None) -> ServiceabilityResult:
    pincode = (pincode or "").strip()
    if not is_valid_format(pincode):
        return ServiceabilityResult(
            pincode=pincode,
            valid_format=False,
            serviceable=False,
            message="Please enter a valid 6-digit PIN code.",
        )
    record = db.get(Pincode, pincode)
    if record is None or not record.is_active:
        return ServiceabilityResult(
            pincode=pincode,
            valid_format=True,
            serviceable=False,
            message="Sorry, we do not deliver to this PIN code yet.",
        )
    min_days = record.min_days if record.min_days is not None else store_settings.get(db, "default_min_days")
    max_days = record.max_days if record.max_days is not None else store_settings.get(db, "default_max_days")
    if min_days and max_days and min_days != max_days:
        eta = f"Delivery in {min_days}-{max_days} days."
    elif max_days or min_days:
        eta = f"Delivery in {max_days or min_days} days."
    else:
        eta = ""
    return ServiceabilityResult(
        pincode=pincode,
        valid_format=True,
        serviceable=True,
        message=f"Delivery available{' to ' + record.area if record.area else ''}. {eta}".strip(),
        area=record.area,
        min_days=min_days,
        max_days=max_days,
        cod_allowed=record.cod_allowed,
    )


# ---------------------------------------------------------------- CSV import


@dataclass
class ImportReport:
    created: int = 0
    updated: int = 0
    errors: list[dict] = None  # type: ignore[assignment]

    def __post_init__(self) -> None:
        if self.errors is None:
            self.errors = []


_TRUE = {"1", "true", "yes", "y", "active", "enabled"}
_FALSE = {"0", "false", "no", "n", "inactive", "disabled"}
REQUIRED_COLUMNS = {"pincode"}
KNOWN_COLUMNS = {"pincode", "area", "is_active", "min_days", "max_days", "cod_allowed"}
MAX_ROWS = 50000


def _parse_bool(value: str, default: bool) -> bool:
    v = (value or "").strip().lower()
    if v == "":
        return default
    if v in _TRUE:
        return True
    if v in _FALSE:
        return False
    raise ValueError(f"'{value}' is not yes/no")


def _parse_days(value: str) -> int | None:
    v = (value or "").strip()
    if v == "":
        return None
    n = int(v)
    if not 0 <= n <= 60:
        raise ValueError("days must be between 0 and 60")
    return n


def import_csv(db: Session, content: bytes) -> ImportReport:
    """Upsert PIN codes from CSV. Columns: pincode, area, is_active, min_days, max_days, cod_allowed.

    Invalid rows are reported and skipped; valid rows are saved.
    """
    report = ImportReport()
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        report.errors.append({"row": 0, "error": "File must be UTF-8 encoded CSV"})
        return report

    reader = csv.DictReader(io.StringIO(text))
    headers = {h.strip().lower() for h in (reader.fieldnames or [])}
    if not REQUIRED_COLUMNS <= headers:
        report.errors.append({"row": 1, "error": "CSV must have a 'pincode' header column"})
        return report

    rows: dict[str, dict] = {}
    for line_no, raw in enumerate(reader, start=2):
        if line_no - 1 > MAX_ROWS:
            report.errors.append({"row": line_no, "error": f"Too many rows (max {MAX_ROWS})"})
            break
        row = {(k or "").strip().lower(): (v or "").strip() for k, v in raw.items() if k}
        pin = row.get("pincode", "")
        try:
            if not is_valid_format(pin):
                raise ValueError(f"'{pin}' is not a valid 6-digit PIN code")
            min_days = _parse_days(row.get("min_days", ""))
            max_days = _parse_days(row.get("max_days", ""))
            if min_days is not None and max_days is not None and min_days > max_days:
                raise ValueError("min_days cannot be greater than max_days")
            rows[pin] = {
                "pincode": pin,
                "area": row.get("area", "")[:120],
                "is_active": _parse_bool(row.get("is_active", ""), True),
                "min_days": min_days,
                "max_days": max_days,
                "cod_allowed": _parse_bool(row.get("cod_allowed", ""), False),
            }
        except ValueError as exc:
            report.errors.append({"row": line_no, "pincode": pin, "error": str(exc)})

    if rows:
        existing = {
            p for (p,) in db.query(Pincode.pincode).filter(Pincode.pincode.in_(list(rows))).all()
        }
        report.updated = len(existing)
        report.created = len(rows) - len(existing)
        stmt = insert(Pincode).values(list(rows.values()))
        stmt = stmt.on_conflict_do_update(
            index_elements=[Pincode.pincode],
            set_={c: stmt.excluded[c] for c in ("area", "is_active", "min_days", "max_days", "cod_allowed")},
        )
        db.execute(stmt)
        db.flush()
    return report
