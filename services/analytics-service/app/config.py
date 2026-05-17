import os
from dataclasses import dataclass

from dotenv import load_dotenv

load_dotenv()


@dataclass(frozen=True)
class Settings:
    mongodb_uri: str = os.getenv(
        "MONGODB_URI", "mongodb://localhost:27017/stock_market_platform"
    )
    jwt_access_secret: str = os.getenv("JWT_ACCESS_SECRET", "")
    database_name: str = os.getenv("MONGODB_DATABASE", "stock_market_platform")
    port: int = int(os.getenv("ANALYTICS_PORT", "3002"))


settings = Settings()
