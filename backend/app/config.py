from pydantic_settings import BaseSettings
from functools import lru_cache


class Settings(BaseSettings):
    # Database
    database_url: str = "postgresql+asyncpg://rosctl:rosctl@localhost:5432/rosctl"

    # Security
    secret_key: str = "change-me-to-a-random-secret-key"
    access_token_expire_minutes: int = 60
    algorithm: str = "HS256"
    auth_disabled: bool = False  # Set to True to disable auth (for internal/dev use)

    # Initial admin password - if not set, a random password will be generated
    # IMPORTANT: Change this in production or use ROSCTL_ADMIN_PASSWORD env var
    admin_password: str = ""

    # Server
    host: str = "0.0.0.0"
    port: int = 8000
    log_level: str = "INFO"

    # CORS
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    # MQTT
    mqtt_broker_host: str = "localhost"
    mqtt_broker_port: int = 1883
    mqtt_client_id: str = "rosctl-controller"
    mqtt_base_topic: str = "rosctl"

    # Public MQTT address (what agents should connect to - external IP/hostname)
    mqtt_public_host: str = ""  # If empty, will need to be configured in UI

    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",")]

    model_config = {
        "env_file": ".env",
        "env_file_encoding": "utf-8",
        "extra": "ignore",
    }


@lru_cache
def get_settings() -> Settings:
    return Settings()
