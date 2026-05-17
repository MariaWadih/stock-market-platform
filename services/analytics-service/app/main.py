from contextlib import asynccontextmanager

from fastapi import FastAPI

from .analytics import router as analytics_router
from .database import close_database, connect_database


@asynccontextmanager
async def lifespan(app: FastAPI):
    await connect_database()
    yield
    await close_database()


app = FastAPI(
    title="Stock Market Analytics Service",
    version="1.0.0",
    lifespan=lifespan,
)


@app.get("/")
async def health() -> dict[str, str]:
    return {"status": "ok", "service": "analytics-service"}


app.include_router(analytics_router)
