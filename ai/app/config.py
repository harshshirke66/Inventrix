from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    database_url: str = "postgresql://inventrix:inventrix_dev@localhost:5432/inventrix"
    redis_url: str = "redis://localhost:6379/0"
    ai_service_api_key: str = "inventrix-internal-ai-key"
    groq_api_key: str = ""
    gemini_api_key: str = ""
    voice_provider: str = "simulator"
    twilio_account_sid: str = ""
    twilio_auth_token: str = ""
    twilio_phone_number: str = ""
    public_ai_url: str = ""

    model_config = {"env_file": ".env", "extra": "ignore"}


settings = Settings()
