"""The three-sided comparison (TA-14 to TA-17). maxAbs is the largest absolute element difference over all configurations; a pose compares position and rotation matrix."""
import hashlib
import json
import platform
from pathlib import Path

import mujoco
import numpy as np
import pinocchio as pin

from . import VERSION, mujoco_side, pinocchio_side

TOLERANCE_ABS = 1e-9  # TA-16: fixed here, never taken from the caller
LIMITS = "Cả ba phía đọc khối lượng và quán tính từ cùng một fixture. Oracle bắt được lỗi tính; nó không bắt được khối lượng sai."
PAIRS = ("pinocchio_mujoco", "ts_pinocchio", "ts_mujoco")
ROOT = Path(__file__).resolve().parents[1]


class InputMismatch(Exception):
    pass


def _sha(data):
    return hashlib.sha256(data).hexdigest()


def check_input(doc):
    """The bundle that is compared is the fixture the input names; there is something to compare; the tolerance is the spec's."""
    fixture = Path(doc["workerRoot"]) / "fixtures" / "xarm6-g2-v1"
    bundle = Path(doc["bundleDir"])
    component, physics = (fixture / "component.json").read_bytes(), (fixture / "physics.json").read_bytes()
    if _sha(component) != doc["componentSha256"] or (bundle / "component.json").read_bytes() != component:
        raise InputMismatch("component.json")
    if _sha(physics) != doc["physicsSha256"] or json.loads((bundle / "physics.json").read_bytes()) != json.loads(physics):
        raise InputMismatch("physics.json")
    if json.loads((bundle / "arm-cell-scene.json").read_bytes())["sceneDigest"] != doc["sceneDigest"]:
        raise InputMismatch("arm-cell-scene.json")
    if not doc["configurations"]:
        raise InputMismatch("no configurations")
    if doc["toleranceAbs"] != TOLERANCE_ABS:
        raise InputMismatch("toleranceAbs")


def _difference(a, b):
    parts = (lambda v: np.concatenate([np.asarray(v[0], float), np.asarray(v[1], float).ravel()])) if isinstance(a, tuple) else (lambda v: np.asarray(v, float))
    x, y = parts(a), parts(b)
    if x.shape != y.shape:
        raise ValueError(f"shapes differ: {x.shape} and {y.shape}")
    return float(np.max(np.abs(x - y)))


def _angle(a, b):
    """The angle (rad) of aᵀ·b, from the antisymmetric part and the trace: exact near zero, where acos of the trace is not."""
    e = a.T @ b
    return float(np.arctan2(np.linalg.norm([e[2, 1] - e[1, 2], e[0, 2] - e[2, 0], e[1, 0] - e[0, 1]]) / 2, (np.trace(e) - 1) / 2))


def run(doc, mutate=None):
    sides = {"mujoco": mujoco_side.load(doc), "pinocchio": pinocchio_side.load(doc, mutate)}
    found = {}  # (id, pair) -> [(difference, configuration)]
    units = {}

    def put(quantity, pair, unit, tolerance, a, b, configuration):
        units[quantity, pair] = (unit, tolerance)
        found.setdefault((quantity, pair), []).append((_difference(a, b), configuration))

    gravity = sides["mujoco"].model.opt.gravity
    put("gravityConstant", "ts_mujoco", "m/s²", 0.0, [0.0, 0.0, -doc["gravityMps2"]], gravity, None)
    for c in doc["configurations"]:
        mj, pn = sides["mujoco"].evaluate(c["q"]), sides["pinocchio"].evaluate(c["q"])
        chain, dh = c["ts"]["chain"], c["ts"]["dh"]

        def pose(p):
            return (np.array(p["positionM"], float), np.array(p["rotation"], float).reshape(3, 3))

        ts = {"flangePose": pose(chain["flange"]), "tcpPose": pose(chain["tcp"]), "gravity": chain["gravityNm"], "gravityPayload": chain["gravityPayloadNm"]}
        for quantity, key, unit in (("flangePose", "flange", "m, 1"), ("tcpPose", "tcp", "m, 1"), ("gravity", "gravity", "N·m"), ("gravityPayload", "gravityPayload", "N·m")):
            values = {"pinocchio_mujoco": (pn[key], mj[key]), "ts_pinocchio": (ts[quantity], pn[key]), "ts_mujoco": (ts[quantity], mj[key])}
            for pair in PAIRS:
                put(quantity, pair, unit, TOLERANCE_ABS, *values[pair], c["id"])
        put("flangeJacobian", "pinocchio_mujoco", "m/rad, 1", TOLERANCE_ABS, pn["jacobian"], mj["jacobian"], c["id"])
        put("massMatrix", "pinocchio_mujoco", "kg·m²", TOLERANCE_ABS, pn["mass"], mj["mass"], c["id"])
        # the D-H table of arm-kinematics.ts is not the vendor chain (about 2 um apart), so it has the oracle profile's tolerance (plan choice P1)
        put("flangePositionDh", "tsdh_mujoco", "m", doc["dhToleranceM"], dh["flangePositionM"], mj["flange"][0], c["id"])
        put("tcpPositionDh", "tsdh_mujoco", "m", doc["dhToleranceM"], dh["tcpPositionM"], mj["tcp"][0], c["id"])
        # the TCP has the flange's orientation, so it has no row of its own
        put("flangeRotationDh", "tsdh_mujoco", "rad", doc["dhToleranceRad"], [_angle(np.array(dh["flangeRotation"], float).reshape(3, 3), mj["flange"][1])], [0.0], c["id"])
    rows = []
    for (quantity, pair), values in sorted(found.items()):
        unit, tolerance = units[quantity, pair]
        at = int(np.argmax([v for v, _ in values]))  # a NaN wins and fails
        worst, configuration = values[at]
        rows.append({"id": quantity, "pair": pair, "unit": unit, "maxAbs": worst, "configuration": configuration, "tolerance": tolerance, "ok": bool(worst <= tolerance)})
    return {
        "schemaVersion": 1,
        "documentType": "kinematic-oracle",
        "accepted": False,
        "calibration": "not_calibrated",
        "inputs": {
            "componentSha256": doc["componentSha256"],
            "physicsSha256": doc["physicsSha256"],
            "sceneDigest": doc["sceneDigest"],
            "mjcfSha256": _sha(sides["mujoco"].mjcf.encode()),
            "lockSha256": _sha((ROOT / "requirements.lock").read_bytes()),
        },
        "tool": {"name": "arm_analysis", "version": VERSION, "python": platform.python_version(), "pinocchio": pin.__version__, "mujoco": mujoco.__version__, "numpy": np.__version__},
        "toleranceAbs": TOLERANCE_ABS,
        "dhToleranceM": doc["dhToleranceM"],
        "dhToleranceRad": doc["dhToleranceRad"],
        "configurations": len(doc["configurations"]),
        # what was compared, verbatim: `verify` holds it against what the tree asks today, so a shortened list, a moved waypoint or new TypeScript numbers are stale
        "compared": {key: doc[key] for key in ("configurations", "payload", "toolM", "gravityMps2")},
        "mutation": mutate,
        "quantities": rows,
        "conclusion": "pass" if mutate is None and all(r["ok"] for r in rows) else "fail",  # a mutated run never passes
        "limits": LIMITS,
    }


def encode(document):
    """Keys in order, numbers as repr, no clock: the same run on the same machine gives the same bytes."""
    return (json.dumps(document, sort_keys=True, ensure_ascii=False, allow_nan=False, indent=1) + "\n").encode()
