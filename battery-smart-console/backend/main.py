from datetime import datetime, timezone
from typing import Optional, Literal
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
import time

app = FastAPI(title="Battery Smart Swap Decision API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Restrict this to your deployed frontend URL in production.
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Seed data is intentionally in-memory so the hackathon demo runs without a database.
# estimated_range_km is always computed from the transparent formula below.
BATTERIES = [
    {"id": "B-1042", "soc": 92, "soh": 87, "cycles": 420, "age_months": 8, "rated_range_km": 90},
    {"id": "B-1088", "soc": 96, "soh": 94, "cycles": 280, "age_months": 5, "rated_range_km": 92},
    {"id": "B-1103", "soc": 88, "soh": 85, "cycles": 510, "age_months": 10, "rated_range_km": 88},
    {"id": "B-1007", "soc": 78, "soh": 76, "cycles": 980, "age_months": 18, "rated_range_km": 82},
    {"id": "B-1021", "soc": 84, "soh": 72, "cycles": 1120, "age_months": 20, "rated_range_km": 80},
    {"id": "B-1055", "soc": 71, "soh": 79, "cycles": 860, "age_months": 15, "rated_range_km": 84},
    {"id": "B-1074", "soc": 90, "soh": 70, "cycles": 1290, "age_months": 24, "rated_range_km": 78},
    {"id": "B-1112", "soc": 85, "soh": 63, "cycles": 1680, "age_months": 31, "rated_range_km": 100},
    {"id": "B-1129", "soc": 80, "soh": 58, "cycles": 1940, "age_months": 35, "rated_range_km": 100},
    {"id": "B-1140", "soc": 78, "soh": 55, "cycles": 2100, "age_months": 38, "rated_range_km": 100},
]
DRIVER_HISTORY = {
    "DRV-SHORT": {"p90_trip_km": 20, "trip_type": "Short urban"},
    "DRV-NORMAL": {"p90_trip_km": 40, "trip_type": "Daily commute"},
    "DRV-LONG": {"p90_trip_km": 75, "trip_type": "Long distance"},
}
STATIONS = [
    {"station_id": "ST-02", "name": "Hazratganj Central", "distance_km": 2.4, "best_battery_range_km": 96},
    {"station_id": "ST-07", "name": "Gomti Nagar Hub", "distance_km": 4.1, "best_battery_range_km": 91},
    {"station_id": "ST-11", "name": "Alambagh Exchange", "distance_km": 6.8, "best_battery_range_km": 94},
]
HANDOVERS = []
OPS_ALERTS = []


class RecommendRequest(BaseModel):
    driver_id: str = Field(min_length=2, max_length=40)
    vehicle_type: Literal["2W", "2W Cargo", "3W"] = "2W"
    trip_km: float = Field(gt=0, le=300)
    station_id: str = "ST-01"


class ConfirmSwapRequest(BaseModel):
    driver_id: str
    battery_id: str


class OpsAlertRequest(BaseModel):
    driver_id: str
    station_id: str = "ST-01"
    required_range_km: float
    best_available_range_km: float = 0


def battery_metrics(battery: dict) -> dict:
    age_factor = max(0.7, 1 - battery["cycles"] / 2500)
    estimated = (
        battery["rated_range_km"]
        * (battery["soc"] / 100)
        * (battery["soh"] / 100)
        * age_factor
    )
    return {
        **battery,
        "age_factor": round(age_factor, 3),
        "estimated_range_km": round(estimated, 1),
        "cycles_remaining": max(0, 2500 - battery["cycles"]),
    }


@app.get("/")
def root():
    return {"service": "Battery Smart Swap Decision API", "docs": "/docs", "status": "ok"}


@app.get("/api/inventory")
def inventory():
    return {"batteries": [battery_metrics(b) for b in BATTERIES]}


@app.post("/api/recommend")
def recommend(payload: RecommendRequest):
    started = time.perf_counter()
    history = DRIVER_HISTORY.get(payload.driver_id, {"p90_trip_km": payload.trip_km, "trip_type": "Custom trip"})
    # The operator's manual trip estimate overrides history; the submitted value is the P90 distance.
    p90_trip_km = payload.trip_km
    required_range_km = round(p90_trip_km * 1.2)
    eligibility_threshold_km = required_range_km * 1.1
    candidates = []

    for raw in BATTERIES:
        b = battery_metrics(raw)
        eligible = b["estimated_range_km"] >= eligibility_threshold_km
        margin = round(b["estimated_range_km"] - required_range_km, 1)
        # Score is for explainability and sorting: health is the primary signal,
        # then trip coverage margin, then remaining cycle life.
        score = round(
            b["soh"] * 0.70
            + max(-20, min(20, margin)) * 0.75
            + (b["cycles_remaining"] / 2500) * 10,
            2,
        )
        reason = None if eligible else (
            f"Range {b['estimated_range_km']:.1f} km is below the "
            f"{eligibility_threshold_km:.1f} km eligibility threshold "
            f"(required range {required_range_km} km + 10% reserve)."
        )
        candidates.append({
            **b,
            "eligible": eligible,
            "score": score,
            "margin_km": margin,
            "rejection_reason": reason,
            "score_breakdown": {
                "health_component": round(b["soh"] * 0.70, 2),
                "coverage_component": round(max(-20, min(20, margin)) * 0.75, 2),
                "cycle_component": round((b["cycles_remaining"] / 2500) * 10, 2),
            },
        })

    eligible_candidates = [c for c in candidates if c["eligible"]]
    # Short trips deliberately consume the weakest eligible packs first, preserving
    # high-health packs for longer routes. For normal/long eligible trips, follow
    # the health-first ranking: SOH descending, then cycles remaining ascending.
    if p90_trip_km <= 25:
        eligible_candidates.sort(key=lambda c: (c["soh"], c["cycles_remaining"]))
    else:
        eligible_candidates.sort(key=lambda c: (-c["soh"], c["cycles_remaining"]))
    candidates.sort(key=lambda c: (not c["eligible"], -c["score"]))

    recommended = None
    fallback = None
    if eligible_candidates:
        chosen = eligible_candidates[0]
        rejected = [c for c in candidates if not c["eligible"]]
        explanation = (
            f"Battery {chosen['id']} selected because: estimated range "
            f"{chosen['estimated_range_km']:.0f} km ≥ required {required_range_km} km "
            f"(your P90 trip {p90_trip_km:.0f} km + 20% buffer); health "
            f"{chosen['soh']}%; {chosen['cycles_remaining']} cycles remaining."
        )
        if rejected:
            weakest_rejected = min(rejected, key=lambda c: c["estimated_range_km"])
            explanation += (
                f" Rejected {weakest_rejected['id']}: range "
                f"{weakest_rejected['estimated_range_km']:.0f} km < required "
                f"{required_range_km} km — may interrupt trip."
            )
        recommended = {
            "battery_id": chosen["id"],
            "estimated_range_km": chosen["estimated_range_km"],
            "soh": chosen["soh"],
            "cycles_remaining": chosen["cycles_remaining"],
            "margin_km": chosen["margin_km"],
            "explanation": explanation,
        }
    else:
        best = max(candidates, key=lambda c: c["estimated_range_km"])
        fallback = {
            "options": [
                {
                    "type": "nearest_station",
                    "title": "Nearest station with a suitable battery",
                    **STATIONS[0],
                    "note": "A suitable pack is reported in nearby station inventory.",
                },
                {
                    "type": "split_trip",
                    "title": "Split the trip",
                    "first_leg_range_km": round(best["estimated_range_km"], 1),
                    "note": "Use the strongest local pack for the first leg, then swap at the recommended station.",
                },
                {
                    "type": "alert_ops",
                    "title": "Alert station operations",
                    "note": "Log a range-gap alert so the station team can rebalance inventory.",
                },
            ],
            "best_available_battery_id": best["id"],
            "best_available_range_km": best["estimated_range_km"],
        }

    latency_ms = round((time.perf_counter() - started) * 1000, 2)
    return {
        "driver_id": payload.driver_id,
        "vehicle_type": payload.vehicle_type,
        "p90_trip_km": p90_trip_km,
        "trip_type": history["trip_type"],
        "safety_buffer_percent": 20,
        "required_range_km": required_range_km,
        "eligibility_threshold_km": round(eligibility_threshold_km, 1),
        "formula": {
            "estimated_range": "rated_range_km × (soc/100) × (soh/100) × age_factor",
            "age_factor": "max(0.7, 1 - cycles/2500)",
            "eligibility": "estimated_range_km ≥ required_range_km × 1.1",
            "ranking": ("short trips ≤25 km P90: SOH ascending to consume weaker eligible packs; "
                        "otherwise SOH descending, then cycles remaining ascending"),
        },
        "candidates": candidates,
        "recommended": recommended,
        "fallback": fallback,
        "latency_ms": latency_ms,
    }


@app.post("/api/confirm-swap")
def confirm_swap(payload: ConfirmSwapRequest):
    if payload.battery_id not in {b["id"] for b in BATTERIES}:
        raise HTTPException(status_code=404, detail="Battery not found")
    handover = {
        "driver_id": payload.driver_id,
        "battery_id": payload.battery_id,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "status": "confirmed",
    }
    HANDOVERS.append(handover)
    return {"message": "Swap handover logged", "handover": handover, "total_handovers": len(HANDOVERS)}


@app.post("/api/ops-alert")
def ops_alert(payload: OpsAlertRequest):
    alert = {
        "driver_id": payload.driver_id,
        "station_id": payload.station_id,
        "required_range_km": payload.required_range_km,
        "best_available_range_km": payload.best_available_range_km,
        "gap_km": round(payload.required_range_km - payload.best_available_range_km, 1),
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "status": "open",
    }
    OPS_ALERTS.append(alert)
    return {"message": "Range-gap alert logged for station operations", "alert": alert, "total_alerts": len(OPS_ALERTS)}


@app.get("/api/metrics")
def metrics():
    return {"handover_count": len(HANDOVERS), "ops_alert_count": len(OPS_ALERTS)}
