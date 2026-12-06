"""SC-42/43, SCN06 (plan 04 Task 9): the final slice in metres in the design frame; coverage polygons never leave the observed cells; occupied runs."""
import json
import math

import numpy as np
import pytest
from shapely.geometry import Point, Polygon, box
from shapely.ops import unary_union

from venue_import.capture import FREE, OCCUPIED, UNKNOWN, CaptureError, coverage_regions, main, occupied_runs, run_final, run_preview
from venue_import.synth import scan_xyz, synth_scan
from sample_venue import VENUE
from plyutil import write_manifest


def poly(regions):
    return unary_union([Polygon(r["outer"], r["holes"]) for r in regions]) if regions else Polygon()


def test_rf3_simplified_coverage_never_leaves_the_observed_cells():
    rng = np.random.default_rng(3)
    s = np.full((120, 160), FREE, dtype=np.uint8)
    s[rng.random(s.shape) < 0.005] = UNKNOWN  # a sparse scan: lone unknown cells everywhere
    s[40:70, 90:130] = UNKNOWN
    s[10:14, 10:40] = OCCUPIED
    cov = poly(coverage_regions(s, 0.05))
    cells = unary_union([box(c * .05, r * .05, (c + 1) * .05, (r + 1) * .05) for r, c in zip(*np.nonzero(s != UNKNOWN))])
    assert cov.area > 0 and cov.difference(cells).area < 1e-9
    for r, c in zip(*np.nonzero(s == UNKNOWN)):
        assert not cov.contains(Point((c + .5) * .05, (r + .5) * .05))


def test_scn06_one_unknown_cell_in_the_middle_of_the_floor_is_a_hole():
    s = np.full((40, 40), FREE, dtype=np.uint8)
    s[20, 20] = UNKNOWN
    regions = coverage_regions(s, 0.05)
    assert len(regions) == 1 and len(regions[0]["holes"]) == 1 and not poly(regions).contains(Point(1.025, 1.025))
    assert abs(poly(coverage_regions(np.full((20, 20), FREE, dtype=np.uint8), 0.05)).area - 0.81) < 1e-6  # 1 m x 1 m shrunk by one cell on each side


def test_rings_are_open_and_counter_clockwise_outside():
    r = coverage_regions(np.full((20, 20), FREE, dtype=np.uint8), 0.05, origin=(1.0, 2.0))[0]
    assert r["outer"][0] != r["outer"][-1] and Polygon(r["outer"]).exterior.is_ccw and min(p[0] for p in r["outer"]) == pytest.approx(1.05)


def test_nothing_observed_and_too_fragmented():
    assert coverage_regions(np.zeros((10, 10), dtype=np.uint8), 0.05) == []
    s = np.zeros((200, 200), dtype=np.uint8)
    for r in range(0, 200, 8):
        for c in range(0, 200, 8):
            s[r:r + 5, c:c + 5] = FREE  # 625 separate patches
    with pytest.raises(CaptureError) as e:
        coverage_regions(s, 0.05)
    assert e.value.code == "CAPTURE_COVERAGE_TOO_FRAGMENTED" and "--cell-m" in e.value.detail


def test_occupied_runs():
    s = np.zeros((2, 6), dtype=np.uint8)
    s[0, 1:4] = OCCUPIED
    s[1, 5] = OCCUPIED
    assert occupied_runs(s) == [[0, 1, 3], [1, 5, 1]]


def frame_from_truth(truth, floor):
    """Plays the TypeScript fit: scale, rotation and translation that take floor-frame (u, v) to plan metres, from the known answer."""
    E, o = np.array([floor["e1"], floor["e2"]]), np.array(floor["point"])
    uv = lambda x, y: (scan_xyz(truth, [[x, y, 0.0]])[0] - o) @ E.T
    a, b = uv(0, 0), uv(10, 0)
    theta = -math.atan2(b[1] - a[1], b[0] - a[0])
    s = truth["metresPerUnit"]
    R = np.array([[math.cos(theta), -math.sin(theta)], [math.sin(theta), math.cos(theta)]])
    t = -s * (R @ a)
    return s, theta, (float(t[0]), float(t[1]))


@pytest.fixture(scope="module")
def chain(tmp_path_factory):
    """Synthetic scan -> preview -> true transform (from truth) -> final slice with the robot band 0..1.105."""
    root = tmp_path_factory.mktemp("chain")
    truth = synth_scan(VENUE, root / "in")
    manifest = write_manifest(root / "in", "scan.ply", up=truth["upAxis"], generator=truth["generator"])
    preview = run_preview(manifest, root / "in", root / "preview", "0" * 64)
    s, theta, t = frame_from_truth(truth, preview["floor"])
    args = {"scale": s, "rotation_rad": theta, "translation": t, "outline_size": (10, 7), "band_m": (0, 1.105)}
    final = run_final(manifest, root / "in", root / "final", "0" * 64, preview=preview, **args)
    return {"truth": truth, "manifest": manifest, "dir": root / "in", "preview": preview, "final": final, "args": args, "root": root}


def test_scn06_final_slice_of_the_synthetic_scan(chain):
    doc = chain["final"]
    cov = poly(doc["coverage"]["regions"])
    assert doc["pass"] == "final" and doc["grid"] == {"unitsPerPx": 0.05, "unit": "m", "origin": [0, 0]} and (doc["image"]["widthPx"], doc["image"]["heightPx"]) == (200, 140)
    assert doc["band"] == {"low": 0.03, "high": 1.205, "unit": "m", "rule": "robot_band_plus_margin"} and doc["thresholds"] == {"occupiedMinPoints": 3, "floorMinPoints": 1}
    assert cov.contains(Point(2, 2)) and cov.contains(Point(5.5, 1.5))  # free floor; the top of table T1 (occupied is observed too)
    assert not cov.contains(Point(8.4, 3.5)) and not cov.contains(Point(2.475, 5.475))  # the large hole; the small hole in the middle of the floor
    assert 0.80 < doc["coverage"]["observedAreaM2"] / doc["coverage"]["outlineAreaM2"] < 0.95
    on_row = [r for r in doc["occupiedRuns"] if r[0] == 30]  # y = 1.5 m
    assert any(c0 <= 110 < c0 + n for _, c0, n in on_row) and not any(c0 <= 40 < c0 + n for _, c0, n in on_row)  # table T1 at x = 5.5 is occupied; x = 2.0 under the ceiling is not
    assert doc["generator"].startswith("mekoniq-venue-synth@1") and doc["transform"]["scale"] == 2.37 and doc["floor"] == chain["preview"]["floor"]


def test_final_refuses_a_preview_of_another_floor(chain, tmp_path):
    bad = json.loads(json.dumps(chain["preview"]))
    bad["floor"]["normal"][0] += 1e-3
    with pytest.raises(CaptureError) as e:
        run_final(chain["manifest"], chain["dir"], tmp_path / "o", "0" * 64, preview=bad, **chain["args"])
    assert e.value.code == "CAPTURE_FLOOR_FRAME_CHANGED"


def test_final_refuses_a_cell_out_of_range(chain, tmp_path):
    with pytest.raises(CaptureError) as e:
        run_final(chain["manifest"], chain["dir"], tmp_path / "o", "0" * 64, preview=chain["preview"], cell_m=0.3, **chain["args"])
    assert e.value.code == "CAPTURE_CELL_OUT_OF_RANGE"


def test_final_cli(chain, tmp_path, capsys):
    a = chain["args"]
    argv = ["final", "--manifest", str(chain["manifest"]), "--dir", str(chain["dir"]), "--preview", str(chain["root"] / "preview" / "slice-preview.json"),
            "--transform", f"{a['scale']},{a['rotation_rad']!r},{a['translation'][0]!r},{a['translation'][1]!r}", "--outline-size", "10,7", "--band-m", "0,1.105", "--cell-m", "0.1", "--out", str(tmp_path / "f")]
    assert main(argv) == 0
    doc = json.loads((tmp_path / "f" / "slice-final.json").read_text())
    assert doc["grid"]["unitsPerPx"] == 0.1 and (doc["image"]["widthPx"], doc["image"]["heightPx"]) == (100, 70) and json.loads(capsys.readouterr().out.strip())["digest"] == doc["digest"]
