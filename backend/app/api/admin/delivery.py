"""Admin: serviceable PIN codes and store/delivery settings."""

import csv
import io
import math

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import StreamingResponse
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Pincode
from app.schemas import Paginated, PincodeBulkIn, PincodeIn, PincodeOut, SettingsIn
from app.services import serviceability, store_settings

router = APIRouter(tags=["admin-delivery"])
MAX_CSV_BYTES = 2 * 1024 * 1024


@router.get("/pincodes", response_model=Paginated)
def list_pincodes(
    db: Session = Depends(get_db),
    q: str | None = Query(None, max_length=60),
    status: str | None = Query(None, pattern="^(active|inactive)$"),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
) -> Paginated:
    stmt = select(Pincode)
    if q:
        stmt = stmt.where(or_(Pincode.pincode.startswith(q.strip()), Pincode.area.ilike(f"%{q.strip()}%")))
    if status:
        stmt = stmt.where(Pincode.is_active.is_(status == "active"))
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.execute(stmt.order_by(Pincode.pincode).offset((page - 1) * page_size).limit(page_size)).scalars().all()
    return Paginated(items=[PincodeOut.model_validate(r) for r in rows], total=total, page=page,
                     page_size=page_size, pages=math.ceil(total / page_size) if total else 0)


@router.post("/pincodes", response_model=PincodeOut, status_code=201)
def create_pincode(data: PincodeIn, db: Session = Depends(get_db)) -> Pincode:
    if db.get(Pincode, data.pincode):
        raise HTTPException(409, f"PIN code {data.pincode} already exists. Edit it instead.")
    p = Pincode(**data.model_dump())
    db.add(p)
    db.commit()
    return p


@router.put("/pincodes/{pincode}", response_model=PincodeOut)
def update_pincode(pincode: str, data: PincodeIn, db: Session = Depends(get_db)) -> Pincode:
    p = db.get(Pincode, pincode)
    if p is None:
        raise HTTPException(404, "PIN code not found")
    if data.pincode != pincode:
        raise HTTPException(400, "The PIN code itself cannot be changed. Delete and re-add it.")
    for k, v in data.model_dump(exclude={"pincode"}).items():
        setattr(p, k, v)
    db.commit()
    return p


@router.delete("/pincodes/{pincode}", status_code=204)
def delete_pincode(pincode: str, db: Session = Depends(get_db)) -> None:
    p = db.get(Pincode, pincode)
    if p is None:
        raise HTTPException(404, "PIN code not found")
    db.delete(p)
    db.commit()


@router.post("/pincodes/bulk")
def bulk_pincodes(data: PincodeBulkIn, db: Session = Depends(get_db)) -> dict:
    q = db.query(Pincode).filter(Pincode.pincode.in_(data.pincodes))
    if data.action == "delete":
        n = q.delete(synchronize_session=False)
    else:
        n = q.update({Pincode.is_active: data.action == "enable"}, synchronize_session=False)
    db.commit()
    return {"affected": n}


@router.post("/pincodes/import")
async def import_pincodes(file: UploadFile = File(...), db: Session = Depends(get_db)) -> dict:
    if not (file.filename or "").lower().endswith(".csv"):
        raise HTTPException(400, "Please upload a .csv file.")
    content = await file.read(MAX_CSV_BYTES + 1)
    if len(content) > MAX_CSV_BYTES:
        raise HTTPException(400, "CSV file is larger than 2 MB. Split it into smaller files.")
    report = serviceability.import_csv(db, content)
    db.commit()
    return {"created": report.created, "updated": report.updated, "errors": report.errors[:200],
            "error_count": len(report.errors)}


@router.get("/pincodes/export.csv")
def export_pincodes(db: Session = Depends(get_db)) -> StreamingResponse:
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["pincode", "area", "is_active", "min_days", "max_days", "cod_allowed"])
    for p in db.query(Pincode).order_by(Pincode.pincode).yield_per(1000):
        area = p.area if p.area[:1] not in ("=", "+", "-", "@") else "'" + p.area
        w.writerow([p.pincode, area, "yes" if p.is_active else "no", p.min_days if p.min_days is not None else "",
                    p.max_days if p.max_days is not None else "", "yes" if p.cod_allowed else "no"])
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv",
                             headers={"Content-Disposition": "attachment; filename=pincodes.csv"})


@router.get("/settings")
def get_settings_(db: Session = Depends(get_db)) -> dict:
    return store_settings.get_all(db)


@router.put("/settings")
def update_settings(data: SettingsIn, db: Session = Depends(get_db)) -> dict:
    changes = data.model_dump(exclude_none=True)
    merged = {**store_settings.get_all(db), **changes}
    if merged["default_min_days"] > merged["default_max_days"]:
        raise HTTPException(400, "Default minimum days cannot be more than maximum days")
    result = store_settings.update(db, changes)
    db.commit()
    return result
