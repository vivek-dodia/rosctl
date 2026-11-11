"""Uplink throughput over time for a switch or router, from the collector in ``core/uplink_traffic.py``."""
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import func, select

from app.api.deps import DB, CurrentUser
from app.models import Device
from app.models.uplink_traffic import UplinkTrafficSample

router = APIRouter()

TrafficRange = Literal["24h", "7d", "30d"]
# range → (window seconds, bucket seconds): at most ~360 points per chart
TRAFFIC_RANGES: dict[str, tuple[int, int]] = {
    "24h": (24 * 3600, 5 * 60),
    "7d": (7 * 24 * 3600, 30 * 60),
    "30d": (30 * 24 * 3600, 2 * 3600),
}


class UplinkTrafficPoint(BaseModel):
    t: datetime
    rx_bps: int           # average over the bucket; rx on the uplink = download
    tx_bps: int
    rx_peak_bps: int      # highest single sample in the bucket
    tx_peak_bps: int


class UplinkTrafficResponse(BaseModel):
    range: str
    bucket_seconds: int
    since: datetime
    first_sample_at: datetime | None = None   # when collection started; None = no samples yet
    interface: str | None = None              # the uplink at the latest sample
    points: list[UplinkTrafficPoint] = []
    rx_bytes: int = 0                         # carried within the range
    tx_bytes: int = 0
    rx_peak_bps: int | None = None
    tx_peak_bps: int | None = None


def total_bytes(bps_seconds: int | float | None) -> int:
    """Bytes from a sum of (bits per second × seconds)."""
    return int((bps_seconds or 0) // 8)


@router.get("/devices/{device_id}/uplink-traffic", response_model=UplinkTrafficResponse)
async def get_uplink_traffic(
    device_id: int, db: DB, current_user: CurrentUser, range: TrafficRange = Query("24h"),
):
    """Download and upload rate of the device's uplink over time."""
    if (await db.execute(select(Device.id).where(Device.id == device_id))).scalar_one_or_none() is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Device not found")
    window, step = TRAFFIC_RANGES[range]
    since = datetime.now(timezone.utc) - timedelta(seconds=window)
    sample = UplinkTrafficSample

    first = (await db.execute(select(func.min(sample.sampled_at)).where(sample.device_id == device_id))).scalar_one_or_none()
    interface = (await db.execute(
        select(sample.interface).where(sample.device_id == device_id).order_by(sample.sampled_at.desc()).limit(1)
    )).scalar_one_or_none()

    measured = (sample.device_id == device_id) & (sample.sampled_at >= since) & sample.rx_bps.isnot(None)
    bucket = func.to_timestamp(func.floor(func.extract("epoch", sample.sampled_at) / step) * step).label("bucket")
    rows = (await db.execute(
        select(bucket, func.avg(sample.rx_bps), func.avg(sample.tx_bps), func.max(sample.rx_bps), func.max(sample.tx_bps))
        .where(measured).group_by(bucket).order_by(bucket)
    )).all()
    totals = (await db.execute(
        select(func.sum(sample.rx_bps * sample.seconds), func.sum(sample.tx_bps * sample.seconds),
               func.max(sample.rx_bps), func.max(sample.tx_bps)).where(measured)
    )).one()

    return UplinkTrafficResponse(
        range=range, bucket_seconds=step, since=since, first_sample_at=first, interface=interface,
        points=[
            UplinkTrafficPoint(t=t, rx_bps=int(rx or 0), tx_bps=int(tx or 0), rx_peak_bps=int(rx_peak or 0), tx_peak_bps=int(tx_peak or 0))
            for t, rx, tx, rx_peak, tx_peak in rows
        ],
        rx_bytes=total_bytes(totals[0]), tx_bytes=total_bytes(totals[1]),
        rx_peak_bps=int(totals[2]) if totals[2] is not None else None,
        tx_peak_bps=int(totals[3]) if totals[3] is not None else None,
    )
