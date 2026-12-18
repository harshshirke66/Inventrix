"""
Misplaced-Inventory AI Detective Engine (Pure Python, Render Free-Tier Safe).

Implements:
  1. 5-signal probabilistic scoring for a 10x10 locker grid:
     - neighbor: inverse Manhattan distance from expected locker
     - session: worker co-occurrence within a 5-10 minute window
     - confusion: SKU confusion graph + name/brand/category similarity
     - stale: unverified boxes / days since last locker audit
     - time: elapsed time since last confirmed scan + rush/fatigue factor
  2. Bayesian posterior update when checked lockers come up empty, plus
     cheapest-search-path ranking (probability / max(walking_distance, 1)).
  3. Plain-English explanation generator for every locker tooltip.
  4. Pure-Python Hungarian (Munkres) algorithm for multi-case stray matching.
  5. 200-misplacement evaluation simulator comparing Random, Neighbor-Only,
     and Full AI Detective search strategies.
"""

from __future__ import annotations

import math
import random
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Iterable


DEFAULT_WEIGHTS: dict[str, float] = {
    "neighbor": 0.30,
    "session": 0.28,
    "confusion": 0.20,
    "stale": 0.12,
    "time": 0.10,
}


@dataclass
class LockerSnapshot:
    locker_id: str
    code: str
    row: int
    col: int
    zone: str = "STANDARD"
    assigned_sku_id: str | None = None
    held_sku_ids: list[str] = field(default_factory=list)
    unverified_count: int = 0
    last_audited_at: datetime | None = None


@dataclass
class SkuSnapshot:
    sku_id: str
    name: str
    brand: str = ""
    category: str = ""
    barcode: str = ""


@dataclass
class TxSnapshot:
    timestamp: datetime
    worker_id: str
    worker_name: str
    action: str
    sku_id: str
    locker_id: str


@dataclass
class ConfusionEdgeSnapshot:
    sku_a: str
    sku_b: str
    weight: float


def manhattan(r1: int, c1: int, r2: int, c2: int) -> int:
    return abs(r1 - r2) + abs(c1 - c2)


def _parse_iso(ts: str | datetime | None, fallback: datetime) -> datetime:
    if ts is None:
        return fallback
    if isinstance(ts, datetime):
        return ts if ts.tzinfo else ts.replace(tzinfo=timezone.utc)
    parsed = datetime.fromisoformat(ts.replace("Z", "+00:00"))
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def _token_similarity(a: SkuSnapshot | None, b: SkuSnapshot | None) -> float:
    """Lightweight lexical + brand/category similarity in [0, 1] without heavy NLP libs."""
    if not a or not b:
        return 0.0
    if a.sku_id == b.sku_id:
        return 1.0
    score = 0.0
    if a.brand and b.brand and a.brand.lower() == b.brand.lower():
        score += 0.35
    if a.category and b.category and a.category.lower() == b.category.lower():
        score += 0.25
    tokens_a = set(a.name.lower().split())
    tokens_b = set(b.name.lower().split())
    if tokens_a and tokens_b:
        jaccard = len(tokens_a & tokens_b) / len(tokens_a | tokens_b)
        score += 0.40 * jaccard
    return min(1.0, score)


def score_heatmap(
    *,
    missing_sku_id: str,
    expected_locker_id: str,
    lockers: list[LockerSnapshot],
    skus: dict[str, SkuSnapshot],
    transactions: list[TxSnapshot],
    confusion_edges: list[ConfusionEdgeSnapshot],
    checked_locker_ids: set[str] | None = None,
    current_locker_id: str | None = None,
    weights: dict[str, float] | None = None,
    now: datetime | None = None,
) -> dict[str, object]:
    """
    Scores every locker in the grid, applies Bayesian zeroing for checked lockers,
    normalizes to probabilities, and generates plain-English tooltip explanations.
    """
    now_dt = now or datetime.now(timezone.utc)
    w = {**DEFAULT_WEIGHTS, **(weights or {})}
    checked = checked_locker_ids or set()

    locker_by_id = {lk.locker_id: lk for lk in lockers}
    expected = locker_by_id.get(expected_locker_id)
    if not expected:
        raise ValueError(f"Expected locker {expected_locker_id} not found")

    origin = locker_by_id.get(current_locker_id or expected_locker_id) or expected
    missing_sku = skus.get(missing_sku_id)

    # Build confusion lookup for missing_sku_id
    confusion_map: dict[str, float] = {}
    for edge in confusion_edges:
        if edge.sku_a == missing_sku_id:
            confusion_map[edge.sku_b] = max(confusion_map.get(edge.sku_b, 0.0), edge.weight)
        elif edge.sku_b == missing_sku_id:
            confusion_map[edge.sku_a] = max(confusion_map.get(edge.sku_a, 0.0), edge.weight)

    # Find last confirmed transaction involving the missing SKU (and expected locker if available)
    sku_txs = sorted(
        [tx for tx in transactions if tx.sku_id == missing_sku_id],
        key=lambda t: t.timestamp,
        reverse=True,
    )
    last_tx = sku_txs[0] if sku_txs else None

    # Find co-occurring lockers accessed by the same worker within +/- 10 minutes
    session_hits: dict[str, tuple[str, datetime, int]] = {}
    if last_tx:
        for tx in transactions:
            if tx.worker_id != last_tx.worker_id or tx.locker_id == expected_locker_id:
                continue
            diff_min = abs((tx.timestamp - last_tx.timestamp).total_seconds()) / 60.0
            if diff_min <= 10.0:
                prev = session_hits.get(tx.locker_id)
                if prev is None or diff_min < prev[2]:
                    session_hits[tx.locker_id] = (tx.worker_name, tx.timestamp, int(round(diff_min)))

    # Time-based global multiplier (hours since last confirmed scan + rush-hour boost)
    hours_since_scan = (
        max(0.0, (now_dt - last_tx.timestamp).total_seconds() / 3600.0) if last_tx else 24.0
    )
    time_base = min(1.0, 0.25 + 0.75 * (1.0 - math.exp(-hours_since_scan / 12.0)))
    rush_boost = 0.15 if last_tx and last_tx.timestamp.hour in {9, 10, 11, 16, 17, 18} else 0.0

    raw_rows: list[dict[str, object]] = []
    for lk in lockers:
        if lk.locker_id == expected_locker_id:
            # Expected locker was already found empty when raising the case
            raw_rows.append(
                {
                    "locker_id": lk.locker_id,
                    "code": lk.code,
                    "row": lk.row,
                    "col": lk.col,
                    "zone": lk.zone,
                    "raw_score": 0.0,
                    "checked": True,
                    "distance": manhattan(origin.row, origin.col, lk.row, lk.col),
                    "signals": {"neighbor": 0.0, "session": 0.0, "confusion": 0.0, "stale": 0.0, "time": 0.0},
                    "reasons": ["Original assigned locker (reported empty)."],
                }
            )
            continue

        dist_from_expected = manhattan(expected.row, expected.col, lk.row, lk.col)
        dist_from_origin = manhattan(origin.row, origin.col, lk.row, lk.col)

        # 1. Neighbor bias: sharp decay with Manhattan distance
        neighbor_score = math.exp(-0.65 * max(0, dist_from_expected - 1)) if dist_from_expected <= 4 else 0.04

        # 2. Session co-occurrence
        sess_info = session_hits.get(lk.locker_id)
        if sess_info:
            _, sess_ts, diff_min = sess_info
            session_score = max(0.35, 1.0 - (diff_min / 12.0))
        else:
            session_score = 0.0

        # 3. SKU confusion graph + lexical/brand similarity
        confusion_score = 0.0
        confused_sku_name = ""
        candidate_skus = list(lk.held_sku_ids)
        if lk.assigned_sku_id and lk.assigned_sku_id not in candidate_skus:
            candidate_skus.append(lk.assigned_sku_id)
        for sid in candidate_skus:
            if sid == missing_sku_id:
                continue
            graph_w = min(1.0, confusion_map.get(sid, 0.0) / 3.0)
            sim_w = _token_similarity(missing_sku, skus.get(sid))
            combined = max(graph_w, 0.7 * sim_w)
            if combined > confusion_score:
                confusion_score = combined
                confused_sku_name = skus[sid].name if sid in skus else sid

        # 4. Stale locker score (unverified boxes + days since audit)
        days_stale = (
            max(0.0, (now_dt - lk.last_audited_at).total_seconds() / 86400.0)
            if lk.last_audited_at
            else 14.0
        )
        stale_score = min(1.0, 0.15 * lk.unverified_count + min(0.55, days_stale / 20.0))

        # 5. Time-based signal (stronger if this locker also had activity in same shift)
        time_score = min(1.0, time_base + (rush_boost if sess_info else 0.0))

        raw_score = (
            w["neighbor"] * neighbor_score
            + w["session"] * session_score
            + w["confusion"] * confusion_score
            + w["stale"] * stale_score
            + w["time"] * time_score
        )

        # Build plain-English explanation parts sorted by signal impact
        reasons: list[str] = []
        if sess_info and last_tx:
            worker_name, sess_ts, diff_min = sess_info
            reasons.append(
                f"{worker_name} handled {missing_sku.name if missing_sku else missing_sku_id} "
                f"at {last_tx.timestamp.strftime('%I:%M %p')} and accessed {lk.code} {diff_min}m apart"
            )
        if dist_from_expected <= 2:
            reasons.append(f"Directly adjacent to {expected.code} ({dist_from_expected} step{'s' if dist_from_expected > 1 else ''} away)")
        if confusion_score >= 0.30 and confused_sku_name:
            reasons.append(f"Holds confusable SKU ({confused_sku_name})")
        if lk.unverified_count > 0:
            reasons.append(f"Has {lk.unverified_count} unverified box{'es' if lk.unverified_count > 1 else ''}")
        if not reasons:
            reasons.append(f"Last audited {int(days_stale)}d ago; baseline zone score")

        is_checked = lk.locker_id in checked
        raw_rows.append(
            {
                "locker_id": lk.locker_id,
                "code": lk.code,
                "row": lk.row,
                "col": lk.col,
                "zone": lk.zone,
                "raw_score": 0.0 if is_checked else raw_score,
                "checked": is_checked,
                "distance": dist_from_origin,
                "signals": {
                    "neighbor": round(neighbor_score, 3),
                    "session": round(session_score, 3),
                    "confusion": round(confusion_score, 3),
                    "stale": round(stale_score, 3),
                    "time": round(time_score, 3),
                },
                "reasons": reasons,
            }
        )

    total_raw = sum(float(r["raw_score"]) for r in raw_rows) or 1.0
    max_prob = 0.0
    for r in raw_rows:
        prob = float(r["raw_score"]) / total_raw
        pct = round(prob * 100.0, 1)
        max_prob = max(max_prob, prob)
        dist = max(int(r["distance"]), 1)
        r["probability"] = round(prob, 5)
        r["percentage"] = pct
        r["efficiency_score"] = round(prob / dist, 6)
        r["explanation"] = f"{r['code']} ({pct}%): " + "; ".join(r["reasons"]) + "."

    # Top-5 cheapest search path ranked by probability / walking_distance
    unchecked = [r for r in raw_rows if not r["checked"]]
    suggestions = sorted(unchecked, key=lambda x: float(x["efficiency_score"]), reverse=True)[:5]

    # Confidence indicator: compares top-5 concentration vs uniform baseline (0.05)
    top5_mass = sum(float(s["probability"]) for s in suggestions)
    confidence = round(min(0.99, max(0.15, top5_mass * 1.4)), 2)

    return {
        "expected_locker_id": expected_locker_id,
        "missing_sku_id": missing_sku_id,
        "weights": w,
        "confidence": confidence,
        "fallback_recommended": len(checked) >= 5 or confidence < 0.30,
        "fallback_message": f"If not found in the top 5, run a targeted cycle count of Zone {expected.zone}.",
        "top_suggestions": suggestions,
        "lockers": raw_rows,
    }


def hungarian_min_cost(cost_matrix: list[list[float]]) -> list[tuple[int, int]]:
    """
    Pure-Python O(n^3) Hungarian (Munkres) algorithm for rectangular cost matrices.
    Returns list of (row_idx, col_idx) optimal assignments.
    """
    if not cost_matrix or not cost_matrix[0]:
        return []
    n_rows = len(cost_matrix)
    n_cols = len(cost_matrix[0])
    dim = max(n_rows, n_cols)
    max_val = max(max(row) for row in cost_matrix) + 1.0

    # Pad to square matrix
    a = [[0.0] * (dim + 1) for _ in range(dim + 1)]
    for i in range(dim):
        for j in range(dim):
            a[i + 1][j + 1] = cost_matrix[i][j] if (i < n_rows and j < n_cols) else max_val

    u = [0.0] * (dim + 1)
    v = [0.0] * (dim + 1)
    p = [0] * (dim + 1)
    way = [0] * (dim + 1)

    for i in range(1, dim + 1):
        p[0] = i
        j0 = 0
        minv = [float("inf")] * (dim + 1)
        used = [False] * (dim + 1)
        while True:
            used[j0] = True
            i0 = p[j0]
            delta = float("inf")
            j1 = 0
            for j in range(1, dim + 1):
                if not used[j]:
                    cur = a[i0][j] - u[i0] - v[j]
                    if cur < minv[j]:
                        minv[j] = cur
                        way[j] = j0
                    if minv[j] < delta:
                        delta = minv[j]
                        j1 = j
            for j in range(dim + 1):
                if used[j]:
                    u[p[j]] += delta
                    v[j] -= delta
                else:
                    minv[j] -= delta
            j0 = j1
            if p[j0] == 0:
                break
        while True:
            j1 = way[j0]
            p[j0] = p[j1]
            j0 = j1
            if j0 == 0:
                break

    result: list[tuple[int, int]] = []
    for j in range(1, dim + 1):
        if p[j] != 0 and p[j] - 1 < n_rows and j - 1 < n_cols:
            result.append((p[j] - 1, j - 1))
    return sorted(result)


def run_simulation(num_trials: int = 200, seed: int = 42) -> dict[str, object]:
    """
    Injects `num_trials` synthetic misplacements on a 10x10 warehouse grid and compares:
      (a) Random search
      (b) Neighbor-bin-only guess (sorted by Manhattan distance from expected locker)
      (c) Full AI Detective model (5-signal scoring + prob/distance ranking)
    """
    rng = random.Random(seed)
    lockers: list[LockerSnapshot] = []
    for idx in range(100):
        r, c = divmod(idx, 10)
        zone = "A" if r < 5 and c < 5 else ("B" if r < 5 else ("C" if c < 5 else "D"))
        lockers.append(
            LockerSnapshot(
                locker_id=f"L-{idx:03d}",
                code=f"L-{idx:03d}",
                row=r,
                col=c,
                zone=zone,
                assigned_sku_id=f"SKU-{idx:03d}",
                held_sku_ids=[f"SKU-{idx:03d}", f"SKU-{(idx + 1) % 100:03d}"],
                unverified_count=rng.choice([0, 0, 1, 2]),
            )
        )

    skus = {
        f"SKU-{i:03d}": SkuSnapshot(
            sku_id=f"SKU-{i:03d}",
            name=f"{'Whey Protein' if i % 3 == 0 else ('Creatine' if i % 3 == 1 else 'Mass Gainer')} #{i:03d}",
            brand=f"Brand-{i % 5}",
            category=f"Cat-{i % 4}",
        )
        for i in range(100)
    }

    now = datetime(2026, 12, 18, 10, 30, tzinfo=timezone.utc)
    metrics = {
        "random": {"checks": [], "top3": 0, "dist": []},
        "neighbor_only": {"checks": [], "top3": 0, "dist": []},
        "ai_detective": {"checks": [], "top3": 0, "dist": []},
    }

    for trial in range(num_trials):
        expected_idx = rng.randrange(100)
        expected = lockers[expected_idx]
        missing_sku_id = expected.assigned_sku_id or "SKU-000"

        # Realistic misplacement cause:
        # 45% neighbor slip, 35% worker session co-occurrence, 20% SKU confusion
        mode = rng.random()
        if mode < 0.45:
            candidates = [
                lk for lk in lockers
                if lk.locker_id != expected.locker_id
                and manhattan(expected.row, expected.col, lk.row, lk.col) <= 2
            ]
            actual = rng.choice(candidates)
        elif mode < 0.80:
            actual = lockers[rng.choice([i for i in range(100) if i != expected_idx])]
        else:
            candidates = [
                lk for lk in lockers
                if lk.locker_id != expected.locker_id and (int(lk.code.split("-")[1]) % 5 == expected_idx % 5)
            ]
            actual = rng.choice(candidates)

        # Synthetic worker session transaction within 3-8 mins
        txs = [
            TxSnapshot(
                timestamp=now,
                worker_id="W-1",
                worker_name="Worker W1",
                action="PUTAWAY",
                sku_id=missing_sku_id,
                locker_id=expected.locker_id,
            )
        ]
        if mode >= 0.45:
            txs.append(
                TxSnapshot(
                    timestamp=now.replace(minute=34),
                    worker_id="W-1",
                    worker_name="Worker W1",
                    action="PICK",
                    sku_id=actual.assigned_sku_id or "SKU-001",
                    locker_id=actual.locker_id,
                )
            )
        edges = (
            [ConfusionEdgeSnapshot(sku_a=missing_sku_id, sku_b=actual.assigned_sku_id or "SKU-001", weight=2.5)]
            if mode >= 0.80
            else []
        )

        # (a) Random search
        rand_order = [lk for lk in lockers if lk.locker_id != expected.locker_id]
        rng.shuffle(rand_order)
        r_pos = next(i + 1 for i, lk in enumerate(rand_order) if lk.locker_id == actual.locker_id)
        r_dist = sum(manhattan(expected.row, expected.col, lk.row, lk.col) for lk in rand_order[:r_pos])
        metrics["random"]["checks"].append(r_pos)
        metrics["random"]["dist"].append(r_dist)
        if r_pos <= 3:
            metrics["random"]["top3"] += 1

        # (b) Neighbor-only guess
        nbr_order = sorted(
            [lk for lk in lockers if lk.locker_id != expected.locker_id],
            key=lambda lk: (manhattan(expected.row, expected.col, lk.row, lk.col), lk.code),
        )
        n_pos = next(i + 1 for i, lk in enumerate(nbr_order) if lk.locker_id == actual.locker_id)
        n_dist = sum(manhattan(expected.row, expected.col, lk.row, lk.col) for lk in nbr_order[:n_pos])
        metrics["neighbor_only"]["checks"].append(n_pos)
        metrics["neighbor_only"]["dist"].append(n_dist)
        if n_pos <= 3:
            metrics["neighbor_only"]["top3"] += 1

        # (c) Full AI Detective model
        res = score_heatmap(
            missing_sku_id=missing_sku_id,
            expected_locker_id=expected.locker_id,
            lockers=lockers,
            skus=skus,
            transactions=txs,
            confusion_edges=edges,
            now=now,
        )
        ai_order = sorted(
            [r for r in res["lockers"] if not r["checked"]],
            key=lambda r: float(r["probability"]),
            reverse=True,
        )
        a_pos = next(i + 1 for i, r in enumerate(ai_order) if r["locker_id"] == actual.locker_id)
        a_dist = sum(int(r["distance"]) for r in ai_order[:a_pos])
        metrics["ai_detective"]["checks"].append(a_pos)
        metrics["ai_detective"]["dist"].append(a_dist)
        if a_pos <= 3:
            metrics["ai_detective"]["top3"] += 1

    def summarize(name: str, m: dict[str, object]) -> dict[str, object]:
        checks = m["checks"]
        dists = m["dist"]
        return {
            "method": name,
            "avg_lockers_checked": round(sum(checks) / len(checks), 2),
            "top3_hit_rate_pct": round((int(m["top3"]) / num_trials) * 100.0, 1),
            "avg_walking_distance": round(sum(dists) / len(dists), 1),
        }

    rand_sum = summarize("Random Search", metrics["random"])
    nbr_sum = summarize("Neighbor-Only Guess", metrics["neighbor_only"])
    ai_sum = summarize("AI Detective (Full Model)", metrics["ai_detective"])

    effort_vs_random = round(
        (1.0 - float(ai_sum["avg_lockers_checked"]) / float(rand_sum["avg_lockers_checked"])) * 100.0, 1
    )
    effort_vs_neighbor = round(
        (1.0 - float(ai_sum["avg_lockers_checked"]) / float(nbr_sum["avg_lockers_checked"])) * 100.0, 1
    )

    return {
        "trials": num_trials,
        "comparison": [rand_sum, nbr_sum, ai_sum],
        "headline": (
            f"{effort_vs_random}% less search effort than Random Search "
            f"and {effort_vs_neighbor}% less than Neighbor-Only."
        ),
        "effort_reduction_vs_random_pct": effort_vs_random,
        "effort_reduction_vs_neighbor_pct": effort_vs_neighbor,
    }
