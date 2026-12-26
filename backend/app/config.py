from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", hide_input_in_errors=True)
    database_url: SecretStr
    database_url_unpooled: SecretStr | None = None
    service_secret: SecretStr = Field(min_length=32)
    delegation_secret: SecretStr = Field(min_length=32)
    neon_jwks_url: str = ""
    neon_issuer: str = ""
    neon_audience: str = ""
    mcp_url: str = "http://127.0.0.1:8001/mcp"
    google_places_api_key: SecretStr = SecretStr("")
    groq_api_key: SecretStr = SecretStr("")
    groq_model: str = ""
    nvidia_api_key: SecretStr = SecretStr("")
    nvidia_model: str = ""
    simulation_scale: float = Field(default=60, gt=0)


settings = Settings()
