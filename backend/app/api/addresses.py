"""A signed-in customer's saved delivery addresses."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Address, User
from app.schemas import AddressIn, AddressOut
from app.security import get_current_user, verify_csrf

router = APIRouter(prefix="/addresses", tags=["addresses"], dependencies=[Depends(verify_csrf)])

MAX_ADDRESSES = 10


def _mine(db: Session, user: User) -> list[Address]:
    return (db.query(Address).filter(Address.user_id == user.id)
            .order_by(Address.is_default.desc(), Address.id.desc()).all())


def _owned(db: Session, user: User, address_id: int) -> Address:
    row = db.get(Address, address_id)
    if row is None or row.user_id != user.id:
        raise HTTPException(404, "Address not found")
    return row


def _save(db: Session, user: User, row: Address, data: AddressIn) -> None:
    others = [a for a in _mine(db, user) if a is not row]
    make_default = data.is_default or not others
    for key, value in data.model_dump(exclude={"is_default"}).items():
        setattr(row, key, value)
    row.is_default = make_default
    if make_default:
        for other in others:
            other.is_default = False


@router.get("", response_model=list[AddressOut])
def list_addresses(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> list[Address]:
    return _mine(db, user)


@router.post("", response_model=list[AddressOut], status_code=201)
def add_address(data: AddressIn, user: User = Depends(get_current_user),
                db: Session = Depends(get_db)) -> list[Address]:
    if len(_mine(db, user)) >= MAX_ADDRESSES:
        raise HTTPException(409, f"You can save up to {MAX_ADDRESSES} addresses. Delete one first.")
    row = Address(user_id=user.id)
    _save(db, user, row, data)
    db.add(row)
    db.commit()
    return _mine(db, user)


@router.put("/{address_id}", response_model=list[AddressOut])
def update_address(address_id: int, data: AddressIn, user: User = Depends(get_current_user),
                   db: Session = Depends(get_db)) -> list[Address]:
    _save(db, user, _owned(db, user, address_id), data)
    db.commit()
    return _mine(db, user)


@router.delete("/{address_id}", response_model=list[AddressOut])
def delete_address(address_id: int, user: User = Depends(get_current_user),
                   db: Session = Depends(get_db)) -> list[Address]:
    row = _owned(db, user, address_id)
    was_default = row.is_default
    db.delete(row)
    db.flush()
    remaining = _mine(db, user)
    if was_default and remaining:
        remaining[0].is_default = True
    db.commit()
    return _mine(db, user)
