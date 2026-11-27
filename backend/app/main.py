from fastapi import FastAPI

from app.api.routes import devices, health, monitoring

app = FastAPI(
    title="NetControl API",
    description="Network & Security Management Platform",
    version="0.1.0",
)

app.include_router(health.router)
app.include_router(devices.router, prefix="/api/v1")
app.include_router(monitoring.router, prefix="/api/v1")
