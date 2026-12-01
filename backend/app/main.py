from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI, Depends, HTTPException
from sqlalchemy.exc import SQLAlchemyError

from app.api.routes import devices, health, monitoring, statistics, auth, discovery
from app.core.auth import protect
from app.api.routes import topology
from app.services.discovery import recover


@asynccontextmanager
async def lifespan(app):
    try:
        recover()
    except (HTTPException, SQLAlchemyError):
        # The first authenticated discovery request retries after an outage.
        logging.getLogger(__name__).warning("Discovery recovery deferred")
    yield


app = FastAPI(
    lifespan=lifespan,
    title="NetControl API",
    description="Network & Security Management Platform",
    version="0.1.0",
)

app.include_router(health.router)
app.include_router(devices.router, prefix="/api/v1", dependencies=[Depends(protect)])
app.include_router(monitoring.router, prefix="/api/v1", dependencies=[Depends(protect)])
app.include_router(statistics.router, prefix="/api/v1", dependencies=[Depends(protect)])

app.include_router(auth.router, prefix="/api/v1")

app.include_router(discovery.router, prefix="/api/v1")
app.include_router(topology.router, prefix="/api/v1", dependencies=[Depends(protect)])

from app.api.routes import snmp
app.include_router(snmp.router, prefix='/api/v1', dependencies=[Depends(protect)])

from app.api.routes import ipam
app.include_router(ipam.router, prefix='/api/v1', dependencies=[Depends(protect)])
