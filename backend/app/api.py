# backend/app/api.py
from fastapi import APIRouter
from pydantic import BaseModel
from typing import Any, Dict, List

from services.data_service import get_bird_devices, get_summary

router = APIRouter()

# in-memory zones
ZONES: List[Dict[str, Any]] = [
    # ... your initial zones ...
]

class ZonesPayload(BaseModel):
    zones: List[Dict[str, Any]]

@router.get("/zones")
def get_zones():
    return {"zones": ZONES}

@router.post("/zones")
def save_zones(payload: ZonesPayload):
    global ZONES
    ZONES = payload.zones
    return {"zones": ZONES}

@router.get("/scooters")
def get_scooters():
    return {"scooters": get_bird_devices()}

@router.get("/summary")
def summary():
    return get_summary()
