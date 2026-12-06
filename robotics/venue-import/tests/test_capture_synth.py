"""SC-60..63 (plan 04 Task 8): the synthetic scan has a hidden scale, two unobserved holes, an optional stretched axis or tilt, and carries its generator mark."""
import hashlib

import numpy as np
import pytest

from venue_import.capture import CaptureError, fit_floor, read_ply
from venue_import.synth import manifest_draft, scan_xyz, survey_draft, synth_scan
from sample_venue import VENUE


def test_sc63_same_seed_same_bytes_and_the_file_carries_the_generator_mark(tmp_path):
    a = synth_scan(VENUE, tmp_path / "a", spacing_m=0.1)
    synth_scan(VENUE, tmp_path / "b", spacing_m=0.1)
    synth_scan(VENUE, tmp_path / "c", spacing_m=0.1, seed=8)
    sha = lambda d: hashlib.sha256((tmp_path / d / "scan.ply").read_bytes()).hexdigest()
    assert sha("a") == sha("b") != sha("c") and a["generator"] == "mekoniq-venue-synth@1 seed=7"
    assert read_ply(tmp_path / "a" / "scan.ply")[1]["generator"] == a["generator"]
    assert manifest_draft(a)["generator"] == a["generator"]


def test_sc60_hidden_scale_and_the_two_holes(tmp_path):
    t = synth_scan(VENUE, tmp_path / "a", spacing_m=0.05)
    p, q = scan_xyz(t, [[0, 0, 0]])[0], scan_xyz(t, [[10, 0, 0]])[0]
    assert abs(np.linalg.norm(q - p) * 2.37 - 10) < 1e-9
    pts = read_ply(tmp_path / "a" / "scan.ply")[0]
    back = (pts - np.array(t["offset"])) @ np.linalg.inv(np.array(t["matrix"])).T  # back to metres
    for x, y, w, h in t["holes"]:
        inside = (back[:, 0] > x + 0.02) & (back[:, 0] < x + w - 0.02) & (back[:, 1] > y + 0.02) & (back[:, 1] < y + h - 0.02)
        assert not inside.any()


def test_sc62_a_stretched_axis_changes_one_direction_only(tmp_path):
    t = synth_scan(VENUE, tmp_path / "a", spacing_m=0.2, stretch=(1.0, 1.06))
    d = lambda a, b: np.linalg.norm(scan_xyz(t, [b])[0] - scan_xyz(t, [a])[0]) * 2.37
    assert abs(d([0, 0, 0], [10, 0, 0]) - 10) < 1e-9 and abs(d([0, 0, 0], [0, 7, 0]) - 7.42) < 1e-9


def test_scn01_a_tilted_synthetic_scan_is_refused_by_the_floor_fit(tmp_path):
    synth_scan(VENUE, tmp_path / "a", spacing_m=0.1, tilt_deg=8.0)
    with pytest.raises(CaptureError) as e:
        fit_floor(read_ply(tmp_path / "a" / "scan.ply")[0], "y")
    assert e.value.code == "CAPTURE_UP_AXIS_MISMATCH"


def test_an_untilted_synthetic_scan_finds_its_floor(tmp_path):
    t = synth_scan(VENUE, tmp_path / "a", spacing_m=0.1)
    f = fit_floor(read_ply(tmp_path / "a" / "scan.ply")[0], t["upAxis"])
    assert f["tiltDeg"] < 0.5


def test_survey_draft_roles(tmp_path):
    t = synth_scan(VENUE, tmp_path / "a", spacing_m=0.2)
    s = survey_draft(VENUE, t)
    assert [(d["id"], d["role"]) for d in s["distances"]] == [("d01", "calibration"), ("d02", "calibration"), ("c01", "check"), ("c02", "check"), ("c03", "check"), ("c04", "check")]
    assert s["distances"][0]["valueM"] == 10.0 and s["distances"][1]["valueM"] == 7.0 and s["distances"][3]["answers"] == "opening:D1" and s["distances"][3]["valueM"] == 1.2
    assert s["distances"][4]["valueM"] == 1.7 and "digest" not in s and s["revision"] == 1 and s["supersedes"] is None
