"""The Pinocchio side on the fixture's own files (no bundle needed): joint names, the mass block, the Jacobian."""
import json
from pathlib import Path

import numpy as np

from arm_analysis import pinocchio_side

FIXTURE = Path(__file__).resolve().parents[2] / "simulation-mujoco" / "fixtures" / "xarm6-g2-v1"
DOC = {"bundleDir": str(FIXTURE), "gravityMps2": 9.81, "toolM": [0.0, 0.0, 0.172], "payload": {"massKg": 0.32, "comInToolM": [0.0, 0.0, 0.0]}}
POSES = [p["q"] for p in json.loads((FIXTURE / "fk-golden.json").read_text())["poses"]]


def test_pinocchio_joint_names_match_component():
    component = json.loads((FIXTURE / "component.json").read_text())
    names = list(pinocchio_side.load(DOC).model.names)[1:]
    assert names == ["J1", "J2", "J3", "J4", "J5", "J6"]
    assert set(names) <= {j["id"] for j in component["joints"] if j["kind"] == "revolute"}


def test_mass_block_is_symmetric_positive_definite():
    side = pinocchio_side.load(DOC)
    for q in POSES:
        mass = side.evaluate(q)["mass"]
        assert mass.shape == (6, 6)
        assert np.array_equal(mass, mass.T)
        assert np.linalg.eigvalsh(mass).min() > 0


def test_jacobian_matches_finite_difference_of_flange_position():
    side, h = pinocchio_side.load(DOC), 1e-6
    for q in POSES[:5]:
        jacobian = side.evaluate(q)["jacobian"]
        for i in range(6):
            up, down = list(q), list(q)
            up[i] += h
            down[i] -= h
            numeric = (side.evaluate(up)["flange"][0] - side.evaluate(down)["flange"][0]) / (2 * h)
            assert np.abs(jacobian[:3, i] - numeric).max() <= 1e-6
