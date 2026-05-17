from contextlib import asynccontextmanager
import asyncio

from fastapi import FastAPI

from .analytics import (
    router as analytics_router,
    run_negative_wallet_refresh_scheduler,
)
from .database import close_database, connect_database, get_database


@asynccontextmanager
async def lifespan(app: FastAPI):
    await connect_database()
    refresh_task = asyncio.create_task(
        run_negative_wallet_refresh_scheduler(get_database())
    )
    try:
        yield
    finally:
        refresh_task.cancel()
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
