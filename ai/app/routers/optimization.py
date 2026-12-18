from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from ortools.constraint_solver import pywrapcp, routing_enums_pb2

from app.main import verify_internal_key

router = APIRouter(prefix="/optimize", tags=["optimization"], dependencies=[Depends(verify_internal_key)])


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


@router.post("/picking-route")
def optimize_picking_route(payload: PickingRouteRequest) -> dict[str, object]:
    stops = payload.stops
    if len(stops) <= 2:
        return {
            "solver": "ortools-trivial",
            "ordered_task_ids": [s.task_id for s in stops],
            "total_distance_units": 0 if len(stops) < 2 else _manhattan_distance(stops[0], stops[1]),
        }

    # Build distance matrix with virtual depot at index 0 (rack=0, shelf=0, bin=0)
    depot = PickingStop(task_id="DEPOT", location_code="DEPOT", rack="0", shelf="0", bin="0")
    nodes = [depot, *stops]
    n = len(nodes)
    dist_matrix = [
        [_manhattan_distance(nodes[i], nodes[j]) for j in range(n)]
        for i in range(n)
    ]

    manager = pywrapcp.RoutingIndexManager(n, 1, 0)
    routing = pywrapcp.RoutingModel(manager)

    def distance_callback(from_index: int, to_index: int) -> int:
        from_node = manager.IndexToNode(from_index)
        to_node = manager.IndexToNode(to_index)
        return dist_matrix[from_node][to_node]

    transit_cb_idx = routing.RegisterTransitCallback(distance_callback)
    routing.SetArcCostEvaluatorOfAllVehicles(transit_cb_idx)

    search_params = pywrapcp.DefaultRoutingSearchParameters()
    search_params.first_solution_strategy = (
        routing_enums_pb2.FirstSolutionStrategy.PATH_CHEAPEST_ARC
    )

    solution = routing.SolveWithParameters(search_params)
    if not solution:
        return {
            "solver": "fallback-order",
            "ordered_task_ids": [s.task_id for s in stops],
            "total_distance_units": 0,
        }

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
