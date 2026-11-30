from fastapi import FastAPI, Depends

from app.api.routes import devices, health, monitoring, statistics, auth
from app.core.auth import protect

app = FastAPI(
    title="NetControl API",
    description="Network & Security Management Platform",
    version="0.1.0",
)

app.include_router(health.router)
app.include_router(devices.router, prefix="/api/v1", dependencies=[Depends(protect)])
app.include_router(monitoring.router, prefix="/api/v1", dependencies=[Depends(protect)])
app.include_router(statistics.router, prefix="/api/v1", dependencies=[Depends(protect)])

app.include_router(auth.router, prefix="/api/v1")
