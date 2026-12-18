"""
FastAPI endpoints for the 3-Layer Misplaced-Inventory Module.
Stateless and pure-Python (Render free-tier friendly): Next.js handles auth &
PostgreSQL persistence via Prisma, and calls these endpoints for scoring,
Hungarian matching, and simulation.
"""

from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.main import verify_internal_key
from app.services.misplaced_engine import (
    ConfusionEdgeSnapshot,
    LockerSnapshot,
    SkuSnapshot,
    TxSnapshot,
    hungarian_min_cost,
    manhattan,
    run_simulation,
    score_heatmap,
)

router = APIRouter(
    prefix="/misplaced",
    tags=["misplaced"],
    dependencies=[Depends(verify_internal_key)],
)


class LockerIn(BaseModel):
    locker_id: str
    code: str
    row: int
    col: int
    zone: str = "STANDARD"
    assigned_sku_id: str | None = None
    held_sku_ids: list[str] = Field(default_factory=list)
    unverified_count: int = 0
    last_audited_at: datetime | None = None


class SkuIn(BaseModel):
    sku_id: str
    name: str
    brand: str = ""
    category: str = ""
    barcode: str = ""


class TxIn(BaseModel):
    timestamp: datetime
    worker_id: str
    worker_name: str = "Worker"
    action: str
    sku_id: str
    locker_id: str


class ConfusionEdgeIn(BaseModel):
    sku_a: str
    sku_b: str
    weight: float = 1.0


class HeatmapRequest(BaseModel):
    missing_sku_id: str
    expected_locker_id: str
    lockers: list[LockerIn] = Field(min_length=1)
    skus: list[SkuIn] = Field(default_factory=list)
    transactions: list[TxIn] = Field(default_factory=list)
    confusion_edges: list[ConfusionEdgeIn] = Field(default_factory=list)
    checked_locker_ids: list[str] = Field(default_factory=list)
    current_locker_id: str | None = None
    weights: dict[str, float] | None = None


@router.post("/heatmap")
def compute_heatmap(req: HeatmapRequest) -> dict[str, object]:
    lockers = [
        LockerSnapshot(
            locker_id=l.locker_id,
            code=l.code,
            row=l.row,
            col=l.col,
            zone=l.zone,
            assigned_sku_id=l.assigned_sku_id,
            held_sku_ids=l.held_sku_ids,
            unverified_count=l.unverified_count,
            last_audited_at=l.last_audited_at,
        )
        for l in req.lockers
    ]
    skus = {
        s.sku_id: SkuSnapshot(
            sku_id=s.sku_id, name=s.name, brand=s.brand, category=s.category, barcode=s.barcode
        )
        for s in req.skus
    }
    txs = [
        TxSnapshot(
            timestamp=t.timestamp if t.timestamp.tzinfo else t.timestamp.replace(tzinfo=timezone.utc),
            worker_id=t.worker_id,
            worker_name=t.worker_name,
            action=t.action,
            sku_id=t.sku_id,
            locker_id=t.locker_id,
        )
        for t in req.transactions
    ]
    edges = [
        ConfusionEdgeSnapshot(sku_a=e.sku_a, sku_b=e.sku_b, weight=e.weight)
        for e in req.confusion_edges
    ]

    try:
        return score_heatmap(
            missing_sku_id=req.missing_sku_id,
            expected_locker_id=req.expected_locker_id,
            lockers=lockers,
            skus=skus,
            transactions=txs,
            confusion_edges=edges,
            checked_locker_ids=set(req.checked_locker_ids),
            current_locker_id=req.current_locker_id,
            weights=req.weights,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


class StrayMatchCase(BaseModel):
    case_id: str
    sku_id: str
    expected_row: int
    expected_col: int


class StrayMatchReport(BaseModel):
    report_id: str
    sku_id: str
    found_row: int
    found_col: int


class MatchStrayRequest(BaseModel):
    stray_reports: list[StrayMatchReport] = Field(min_length=1)
    open_cases: list[StrayMatchCase] = Field(min_length=1)


@router.post("/match-stray")
def match_stray_reports(req: MatchStrayRequest) -> dict[str, object]:
    """Matches open stray reports to open missing cases using the Hungarian algorithm."""
    cost_matrix: list[list[float]] = []
    for rep in req.stray_reports:
        row_costs: list[float] = []
        for c in req.open_cases:
            dist = manhattan(rep.found_row, rep.found_col, c.expected_row, c.expected_col)
            sku_penalty = 0.0 if rep.sku_id == c.sku_id else 500.0
            row_costs.append(sku_penalty + dist)
        cost_matrix.append(row_costs)

    pairs = hungarian_min_cost(cost_matrix)
    matches = []
    for r_idx, c_idx in pairs:
        rep = req.stray_reports[r_idx]
        case = req.open_cases[c_idx]
        if rep.sku_id == case.sku_id:
            matches.append(
                {
                    "report_id": rep.report_id,
                    "case_id": case.case_id,
                    "sku_id": rep.sku_id,
                    "distance": manhattan(
                        rep.found_row, rep.found_col, case.expected_row, case.expected_col
                    ),
                }
            )
    return {"matches": matches}


class SimulateRequest(BaseModel):
    num_trials: int = Field(default=200, ge=10, le=500)
    seed: int = 42


@router.post("/simulate")
def simulate_benchmark(req: SimulateRequest) -> dict[str, object]:
    return run_simulation(num_trials=req.num_trials, seed=req.seed)
