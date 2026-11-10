"""MAC vendor lookup API endpoints."""
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel

from app.api.deps import CurrentAdmin, CurrentUser

from app.core.mac_vendor import (
    lookup_vendor,
    lookup_vendors_batch,
    download_oui_database,
    get_database_stats,
)

router = APIRouter(prefix="/mac-vendor", tags=["mac-vendor"])


class VendorResponse(BaseModel):
    mac: str
    vendor: str | None
    oui: str


class BatchVendorRequest(BaseModel):
    macs: list[str]


class BatchVendorResponse(BaseModel):
    results: dict[str, str | None]


class DatabaseStatsResponse(BaseModel):
    loaded: bool
    entries: int
    file_exists: bool
    file_path: str


@router.get("/lookup", response_model=VendorResponse)
async def lookup_mac_vendor(current_user: CurrentUser, mac: str = Query(..., description="MAC address to look up")):
    """Look up the vendor for a MAC address."""
    vendor = lookup_vendor(mac)

    # Extract OUI for response
    normalized = mac.upper().replace(":", "").replace("-", "").replace(".", "")
    oui = normalized[:6] if len(normalized) >= 6 else ""
    oui_formatted = ":".join([oui[i:i+2] for i in range(0, len(oui), 2)]) if oui else ""

    return VendorResponse(
        mac=mac,
        vendor=vendor,
        oui=oui_formatted,
    )


@router.post("/lookup/batch", response_model=BatchVendorResponse)
async def lookup_mac_vendors_batch(request: BatchVendorRequest, current_user: CurrentUser):
    """Look up vendors for multiple MAC addresses."""
    if len(request.macs) > 100:
        raise HTTPException(status_code=400, detail="Maximum 100 MAC addresses per request")

    results = lookup_vendors_batch(request.macs)
    return BatchVendorResponse(results=results)


@router.get("/stats", response_model=DatabaseStatsResponse)
async def get_oui_database_stats(current_user: CurrentUser):
    """Get statistics about the OUI database."""
    stats = get_database_stats()
    return DatabaseStatsResponse(**stats)


@router.post("/update")
async def update_oui_database(current_user: CurrentAdmin):
    """Download/update the OUI database from IEEE. Requires admin."""
    success = await download_oui_database()
    if not success:
        raise HTTPException(status_code=500, detail="Failed to download OUI database")

    stats = get_database_stats()
    return {
        "success": True,
        "message": f"OUI database updated with {stats['entries']} entries",
    }
