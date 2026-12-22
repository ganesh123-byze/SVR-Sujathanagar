from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Cart, Role, User
from app.schemas import LoginIn, PasswordChange, ProfileUpdate, RegisterIn, UserOut
from app.security import (
    CART_COOKIE,
    clear_session,
    ensure_csrf_cookie,
    get_current_user,
    get_optional_user,
    hash_password,
    issue_session,
    login_limiter,
    verify_csrf,
    verify_password,
)

router = APIRouter(prefix="/auth", tags=["auth"], dependencies=[Depends(verify_csrf)])

# Pre-computed hash so failed logins for unknown emails take as long as for known ones.
_DUMMY_HASH = hash_password("timing-equaliser-not-a-real-password")


def _merge_guest_cart(db: Session, request: Request, user: User) -> None:
    """Attach the guest's cart to the account on login/registration."""
    token = request.cookies.get(CART_COOKIE)
    if not token:
        return
    guest = db.query(Cart).filter(Cart.token == token).one_or_none()
    if guest is None or guest.user_id == user.id:
        return
    existing = db.query(Cart).filter(Cart.user_id == user.id, Cart.id != guest.id).first()
    if existing is not None:
        by_variant = {i.variant_id: i for i in guest.items}
        for item in list(existing.items):
            if item.variant_id in by_variant:
                by_variant[item.variant_id].quantity = min(50, by_variant[item.variant_id].quantity + item.quantity)
            else:
                existing.items.remove(item)
                item.cart_id = guest.id
                guest.items.append(item)
        db.delete(existing)
        db.flush()
    guest.user_id = user.id


@router.get("/csrf")
def csrf(request: Request, response: Response) -> dict:
    """Ensure the CSRF cookie exists. The SPA calls this on start-up."""
    ensure_csrf_cookie(response, request)
    return {"ok": True}


@router.post("/register", response_model=UserOut, status_code=201)
def register(data: RegisterIn, request: Request, response: Response, db: Session = Depends(get_db)) -> User:
    email = data.email.lower()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status.HTTP_409_CONFLICT, "An account with this email already exists. Please sign in.")
    user = User(
        email=email, full_name=data.full_name.strip(), phone=data.phone,
        password_hash=hash_password(data.password), role=Role.customer.value,
    )
    db.add(user)
    db.flush()
    _merge_guest_cart(db, request, user)
    db.commit()
    issue_session(response, user)
    return user


@router.post("/login", response_model=UserOut)
def login(data: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)) -> User:
    email = data.email.lower()
    key = f"{request.client.host if request.client else 'unknown'}:{email}"
    login_limiter.check(key)
    user = db.query(User).filter(User.email == email).one_or_none()
    valid = verify_password(data.password, user.password_hash if user else _DUMMY_HASH)
    if not user or not valid or not user.is_active:
        login_limiter.fail(key)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Incorrect email or password.")
    login_limiter.reset(key)
    _merge_guest_cart(db, request, user)
    db.commit()
    issue_session(response, user)
    return user


@router.post("/logout")
def logout(response: Response) -> dict:
    clear_session(response)
    response.delete_cookie(CART_COOKIE, path="/")
    return {"ok": True}


@router.get("/me", response_model=UserOut | None)
def me(user: User | None = Depends(get_optional_user)) -> User | None:
    return user


@router.put("/me", response_model=UserOut)
def update_profile(data: ProfileUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> User:
    user = db.merge(user)
    user.full_name = data.full_name.strip()
    user.phone = data.phone
    db.commit()
    return user


@router.post("/change-password")
def change_password(data: PasswordChange, response: Response, user: User = Depends(get_current_user),
                    db: Session = Depends(get_db)) -> dict:
    user = db.merge(user)
    if not verify_password(data.current_password, user.password_hash):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Current password is incorrect.")
    user.password_hash = hash_password(data.new_password)
    db.commit()
    issue_session(response, user)
    return {"ok": True}
