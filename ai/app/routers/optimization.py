from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.main import verify_internal_key

router = APIRouter(
    prefix="/optimize",
    tags=["optimization"],
    dependencies=[Depends(verify_internal_key)],
)


class PickingStop(BaseModel):
    task_id: str
    location_code: str
    rack: str
    shelf: str
    bin: str


class PickingRouteRequest(BaseModel):
    stops: list[PickingStop] = Field(min_length=1)


def _parse_coord(label: str) -> int:
    digits = "".join(ch for ch in label if ch.isdigit())
    if digits:
        return int(digits)
    return sum(ord(ch) for ch in label) % 50


def _manhattan_distance(a: PickingStop, b: PickingStop) -> int:
    ax, ay, az = _parse_coord(a.rack), _parse_coord(a.shelf), _parse_coord(a.bin)
    bx, by, bz = _parse_coord(b.rack), _parse_coord(b.shelf), _parse_coord(b.bin)
    return abs(ax - bx) * 10 + abs(ay - by) * 3 + abs(az - bz)


def _solve_nearest_neighbor_2opt(stops: list[PickingStop]) -> tuple[list[str], int]:
    depot = PickingStop(task_id="DEPOT", location_code="DEPOT", rack="0", shelf="0", bin="0")
    remaining = list(stops)
    route: list[PickingStop] = []
    current = depot

    while remaining:
        nearest = min(remaining, key=lambda s: _manhattan_distance(current, s))
        route.append(nearest)
        remaining.remove(nearest)
        current = nearest

    # 2-opt local improvement
    improved = True
    while improved and len(route) > 2:
        improved = False
        for i in range(len(route) - 1):
            for j in range(i + 2, len(route)):
                prev_a = depot if i == 0 else route[i - 1]
                next_b = route[j + 1] if j + 1 < len(route) else None
                before = _manhattan_distance(prev_a, route[i]) + (
                    _manhattan_distance(route[j], next_b) if next_b else 0
                )
                after = _manhattan_distance(prev_a, route[j]) + (
                    _manhattan_distance(route[i], next_b) if next_b else 0
                )
                if after < before:
                    route[i : j + 1] = reversed(route[i : j + 1])
                    improved = True

    total = _manhattan_distance(depot, route[0])
    for idx in range(len(route) - 1):
        total += _manhattan_distance(route[idx], route[idx + 1])
    return [s.task_id for s in route], total


@router.post("/picking-route")
def optimize_picking_route(payload: PickingRouteRequest) -> dict[str, object]:
    stops = payload.stops
    if len(stops) <= 1:
        return {
            "solver": "trivial",
            "ordered_task_ids": [s.task_id for s in stops],
            "total_distance_units": 0,
        }

    try:
        from ortools.constraint_solver import pywrapcp, routing_enums_pb2

        depot = PickingStop(task_id="DEPOT", location_code="DEPOT", rack="0", shelf="0", bin="0")
        nodes = [depot, *stops]
        n = len(nodes)
        dist_matrix = [[_manhattan_distance(nodes[i], nodes[j]) for j in range(n)] for i in range(n)]

        manager = pywrapcp.RoutingIndexManager(n, 1, 0)
        routing = pywrapcp.RoutingModel(manager)

        def distance_callback(from_index: int, to_index: int) -> int:
            return dist_matrix[manager.IndexToNode(from_index)][manager.IndexToNode(to_index)]

        transit_cb_idx = routing.RegisterTransitCallback(distance_callback)
        routing.SetArcCostEvaluatorOfAllVehicles(transit_cb_idx)

        search_params = pywrapcp.DefaultRoutingSearchParameters()
        search_params.first_solution_strategy = (
            routing_enums_pb2.FirstSolutionStrategy.PATH_CHEAPEST_ARC
        )
        solution = routing.SolveWithParameters(search_params)
        if solution:
            ordered_ids: list[str] = []
            index = routing.Start(0)
            total_distance = 0
            while not routing.IsEnd(index):
                node = manager.IndexToNode(index)
                if node > 0:
                    ordered_ids.append(nodes[node].task_id)
                next_index = solution.Value(routing.NextVar(index))
                total_distance += routing.GetArcCostForVehicle(index, next_index, 0)
                index = next_index
            return {
                "solver": "google-ortools-routing",
                "ordered_task_ids": ordered_ids,
                "total_distance_units": total_distance,
            }
    except ImportError:
        pass

    ordered_ids, total_distance = _solve_nearest_neighbor_2opt(stops)
    return {
        "solver": "lightweight-2opt-tsp",
        "ordered_task_ids": ordered_ids,
        "total_distance_units": total_distance,
    }
