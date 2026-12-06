"""SCN01/SCN02 (plan 04 Task 5): PLY (ASCII, binary little-endian) and the parametric JSON are read, or refused with a named reason before the body is read."""
import numpy as np
import pytest

from venue_import import capture
from venue_import.capture import CaptureError, read_parametric, read_ply
from plyutil import write_ply

PTS = np.array([[0.0, 0.0, 0.0], [1.5, -2.25, 3.0], [1e-3, 2e3, -7.125]])


@pytest.mark.parametrize("kw", [dict(), dict(coord="double"), dict(extra=True, face=True), dict(fmt="ascii"), dict(fmt="ascii", crlf=True, extra=True)])
def test_scn02_ply_variants_give_the_same_points(tmp_path, kw):
    write_ply(tmp_path / "s.ply", PTS, **kw)
    pts, info = read_ply(tmp_path / "s.ply")
    assert pts.dtype == np.float64 and np.allclose(pts, PTS, atol=1e-4)
    assert info["format"] == kw.get("fmt", "binary_little_endian") and info["points"] == 3 and info["droppedNonFinite"] == 0 and info["generator"] is None


def test_non_finite_points_are_dropped_and_counted(tmp_path):
    write_ply(tmp_path / "s.ply", np.vstack([PTS, [np.nan, 0, 0], [0, np.inf, 0]]))
    pts, info = read_ply(tmp_path / "s.ply")
    assert len(pts) == 3 and info["droppedNonFinite"] == 2


def test_generator_comment_is_read_from_the_file_itself(tmp_path):
    write_ply(tmp_path / "s.ply", PTS, comment="generator mekoniq-venue-synth@1 seed=7")
    assert read_ply(tmp_path / "s.ply")[1]["generator"] == "mekoniq-venue-synth@1 seed=7"


@pytest.mark.parametrize("kw,code", [(dict(fmt="binary_big_endian"), "CAPTURE_PLY_UNSUPPORTED"), (dict(declared=10), "CAPTURE_PLY_INVALID")])
def test_refusals_name_the_reason(tmp_path, kw, code):
    write_ply(tmp_path / "s.ply", PTS, **kw)  # declared=10: the header says 10 points, the body has 3
    with pytest.raises(CaptureError) as e:
        read_ply(tmp_path / "s.ply")
    assert e.value.code == code


def test_scn01_ceiling_is_decided_from_the_header_before_the_body_is_read(tmp_path, monkeypatch):
    monkeypatch.setattr(capture, "MAX_POINTS_BINARY", 5)
    write_ply(tmp_path / "s.ply", PTS, declared=10)
    with pytest.raises(CaptureError) as e:
        read_ply(tmp_path / "s.ply")
    assert e.value.code == "CAPTURE_POINTS_ABOVE_LIMIT" and "giảm mẫu" in e.value.detail


def test_file_ceiling_and_header_shapes(tmp_path, monkeypatch):
    write_ply(tmp_path / "s.ply", PTS)
    monkeypatch.setattr(capture, "MAX_BYTES", 10)
    with pytest.raises(CaptureError) as e:
        read_ply(tmp_path / "s.ply")
    assert e.value.code == "CAPTURE_FILE_TOO_LARGE" and "giảm mẫu" in e.value.detail
    monkeypatch.undo()
    (tmp_path / "f.ply").write_bytes(b"ply\nformat ascii 1.0\nelement face 1\nproperty list uchar int vertex_indices\nelement vertex 1\nproperty float x\nproperty float y\nproperty float z\nend_header\n3 0 1 2\n0 0 0\n")
    (tmp_path / "l.ply").write_bytes(b"ply\nformat ascii 1.0\nelement vertex 1\nproperty float x\nproperty float y\nproperty float z\nproperty list uchar int idx\nend_header\n0 0 0 0\n")
    (tmp_path / "n.ply").write_bytes(b"ply\nformat ascii 1.0\nelement vertex 1\nproperty float x\nproperty float y\nend_header\n0 0\n")
    (tmp_path / "h.ply").write_bytes(b"ply\nformat ascii 1.0\n" + b"comment " + b"x" * 70000 + b"\n")
    for name, code in (("f", "CAPTURE_PLY_UNSUPPORTED"), ("l", "CAPTURE_PLY_UNSUPPORTED"), ("n", "CAPTURE_PLY_INVALID"), ("h", "CAPTURE_PLY_INVALID")):
        with pytest.raises(CaptureError) as e:
            read_ply(tmp_path / f"{name}.ply")
        assert e.value.code == code, name


def test_not_a_ply_and_empty(tmp_path):
    (tmp_path / "x.ply").write_bytes(b"solid ascii\n")
    with pytest.raises(CaptureError) as e:
        read_ply(tmp_path / "x.ply")
    assert e.value.code == "CAPTURE_PLY_INVALID"
    write_ply(tmp_path / "e.ply", np.array([[np.nan, 0, 0]]))
    with pytest.raises(CaptureError) as e:
        read_ply(tmp_path / "e.ply")
    assert e.value.code == "CAPTURE_PLY_EMPTY"


def test_scn02_parametric_json(tmp_path):
    (tmp_path / "p.json").write_text('{"schemaVersion":1,"documentType":"venue-capture-parametric","walls":[{"id":"w1","a":[0,0],"b":[4,0],"thickness":0.1,"heightBand":[0,2.7]}],"openings":[],"objects":[]}')
    assert read_parametric(tmp_path / "p.json")["walls"][0]["id"] == "w1"
    (tmp_path / "q.json").write_text('{"documentType":"something-else"}')
    with pytest.raises(CaptureError) as e:
        read_parametric(tmp_path / "q.json")
    assert e.value.code == "CAPTURE_PARAMETRIC_INVALID"
    (tmp_path / "r.json").write_text("not json")
    with pytest.raises(CaptureError) as e:
        read_parametric(tmp_path / "r.json")
    assert e.value.code == "CAPTURE_PARAMETRIC_INVALID"
