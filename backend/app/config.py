from urllib.parse import urlsplit

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", hide_input_in_errors=True)
    database_url: SecretStr
    database_url_unpooled: SecretStr | None = None
    service_secret: SecretStr = Field(min_length=32)
    delegation_secret: SecretStr = Field(min_length=32)
    neon_auth_base_url: str = ""
    neon_auth_jwks_url: str = ""
    neon_jwks_url: str = ""
    neon_issuer: str = ""
    neon_audience: str = ""
    mcp_url: str = "http://127.0.0.1:8001/mcp"
    google_places_api_key: SecretStr = SecretStr("")
    groq_api_key: SecretStr = SecretStr("")
    groq_model: str = ""
    google_api_key: SecretStr = SecretStr("")
    google_model: str = ""
    sarvam_api_key: SecretStr = SecretStr("")
    sarvam_model: str = ""
    nvidia_api_key: SecretStr = SecretStr("")
    nvidia_model: str = ""
    simulation_scale: float = Field(default=60, gt=0)

    @field_validator("mcp_url", mode="after")
    @classmethod
    def normalize_mcp_url(cls, value: str) -> str:
        # Vercel service bindings inject a bare base URL without /mcp.
        base = value.rstrip("/")
        return base if base.endswith("/mcp") else f"{base}/mcp"

    @model_validator(mode="after")
    def neon_auth_defaults(self):
        # The CLI supplies a branch URL with /<database>/auth. JWT claims use
        # only its origin. Preserve explicit verifier settings for deployments.
        if self.neon_auth_base_url:
            base = self.neon_auth_base_url.rstrip("/")
            url = urlsplit(base)
            if url.scheme != "https" or not url.hostname or url.username or url.query or url.fragment:
                raise ValueError("NEON_AUTH_BASE_URL must be an HTTPS Neon Auth endpoint")
            origin = f"https://{url.netloc}"
            self.neon_issuer = self.neon_issuer or origin
            self.neon_audience = self.neon_audience or origin
            self.neon_jwks_url = (
                self.neon_jwks_url or self.neon_auth_jwks_url or f"{base}/.well-known/jwks.json"
            )
        return self


settings = Settings()
