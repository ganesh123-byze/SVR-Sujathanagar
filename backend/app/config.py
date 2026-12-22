"""Application configuration, loaded from environment variables / backend/.env.

Secrets (JWT secret, Razorpay keys, SMTP password) must only ever come from the
environment. Never hard-code them and never commit a real .env file.
"""

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BASE_DIR / ".env", env_prefix="SVR_", extra="ignore")

    env: Literal["development", "test", "production"] = "development"
    database_url: str = "postgresql+psycopg://svr:svr_dev_password@localhost:5433/svr"

    # Auth
    secret_key: str = "dev-only-insecure-secret-change-me"
    session_hours: int = 24 * 7
    cookie_secure: bool = False  # must be True in production (HTTPS)

    # Public site URL (used in emails and CORS)
    site_url: str = "http://localhost:5173"

    # Media uploads
    media_dir: Path = BASE_DIR / "media"
    max_upload_mb: int = 5

    # Payments: "razorpay" for real gateway, "fake" ONLY for local development.
    payment_provider: Literal["razorpay", "fake"] = "fake"
    razorpay_key_id: str = ""
    razorpay_key_secret: str = ""
    razorpay_webhook_secret: str = ""

    # Email
    smtp_host: str = "localhost"
    smtp_port: int = 1025
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_starttls: bool = False
    mail_from: str = "SVR Collections <orders@svrcollections.local>"
    admin_notify_email: str = "owner@svrcollections.local"
    send_emails: bool = True

    # WhatsApp order updates through Meta's WhatsApp Cloud API (message templates must be approved).
    whatsapp_enabled: bool = False
    whatsapp_token: str = ""
    whatsapp_phone_number_id: str = ""
    whatsapp_api_version: str = "v21.0"
    whatsapp_language: str = "en"
    whatsapp_tpl_placed: str = "svr_order_placed"
    whatsapp_tpl_update: str = "svr_order_update"
    whatsapp_tpl_shipped: str = "svr_order_shipped"
    whatsapp_tpl_refund: str = "svr_refund_issued"
    whatsapp_tpl_payment_failed: str = "svr_payment_failed"

    # Unpaid online orders release their reserved stock after this many minutes.
    payment_hold_minutes: int = 30

    @model_validator(mode="after")
    def _production_guards(self) -> "Settings":
        if self.env == "production":
            if self.secret_key.startswith("dev-only") or len(self.secret_key) < 32:
                raise ValueError("SVR_SECRET_KEY must be a strong secret in production")
            if self.payment_provider != "razorpay":
                raise ValueError("The fake payment provider is not allowed in production")
            if not self.cookie_secure:
                raise ValueError("SVR_COOKIE_SECURE must be true in production")
        if self.whatsapp_enabled and not (self.whatsapp_token and self.whatsapp_phone_number_id):
            raise ValueError("SVR_WHATSAPP_TOKEN and SVR_WHATSAPP_PHONE_NUMBER_ID are required to enable WhatsApp")
        if self.payment_provider == "razorpay" and self.env != "test":
            if not (self.razorpay_key_id and self.razorpay_key_secret):
                raise ValueError("Razorpay keys are required when payment_provider=razorpay")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
