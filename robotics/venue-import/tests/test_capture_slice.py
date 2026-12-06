"""SC-41/42/46 (plan 04 Task 7): three cell states, nothing fills an unknown cell, the PNG bytes, the preview slice document and its CLI."""
import hashlib
import json
import struct
import zlib

import numpy as np
import pytest
import rfc8785

from venue_import import capture
from venue_import.capture import FREE, OCCUPIED, UNKNOWN, CaptureError, grid_states, main, run_preview, write_png
from plyutil import room, write_manifest, write_ply


def idat(raw):
    out, i = b"", 8
    while i < len(raw):
        n, kind = struct.unpack(">I4s", raw[i:i + 8])
        out += raw[i + 8:i + 8 + n] if kind == b"IDAT" else b""
        i += 12 + n
    return out


def test_scn06_three_states_and_nothing_fills_unknown():
    uvh = np.array([[0.02, 0.02, 0.5]] * 3                          # cell (0,0): three points in the band
                   + [[0.07, 0.02, 0.5]] * 2 + [[0.07, 0.02, 0.0]]  # cell (1,0): two in the band, a floor point
                   + [[0.12, 0.02, 0.5]] * 2                        # cell (2,0): two in the band, no floor
                   + [[0.17, 0.02, 0.001]]                          # cell (3,0): floor only
                   + [[0.02, 0.07, 2.7]] * 9                        # cell (0,1): ceiling only
                   + [[9.0, 9.0, 0.5]])                             # outside the grid
    s, counts = grid_states(uvh, (0.0, 0.0), 0.05, 5, 2, (0.03, 1.2), 0.03)
    assert s.tolist() == [[OCCUPIED, FREE, UNKNOWN, FREE, UNKNOWN], [UNKNOWN] * 5]
    assert counts == {"floor": 2, "inBand": 7, "outsideGrid": 1}


def test_an_unknown_cell_ringed_by_free_cells_stays_unknown():
    pts = [[(i + 0.5) * 0.05, (j + 0.5) * 0.05, 0.0] for i in range(3) for j in range(3) if (i, j) != (1, 1)]
    assert grid_states(np.array(pts), (0.0, 0.0), 0.05, 3, 3, (0.03, 1.2), 0.03)[0][1, 1] == UNKNOWN


def test_png_bytes(tmp_path):
    write_png(tmp_path / "s.png", np.array([[OCCUPIED, FREE], [UNKNOWN, FREE]], dtype=np.uint8))
    raw = (tmp_path / "s.png").read_bytes()
    assert raw[:8] == b"\x89PNG\r\n\x1a\n" and struct.unpack(">IIBBBBB", raw[16:29]) == (2, 2, 8, 4, 0, 0, 0)
    rows = zlib.decompress(idat(raw))
    assert rows == bytes([0, 205, 0, 254, 255, 0, 0, 255, 254, 255])  # top line is the high-v row: (unknown, free); bottom: (occupied, free)


def test_preview_document(tmp_path):
    scan = tmp_path / "in"
    scan.mkdir()
    write_ply(scan / "scan.ply", room("y"))
    manifest = write_manifest(scan, "scan.ply", up="y")
    doc = run_preview(manifest, scan, tmp_path / "out", "0" * 64)
    png = (tmp_path / "out" / "slice-preview.png").read_bytes()
    assert doc["pass"] == "preview" and doc["grid"]["unit"] == "scan" and doc["band"]["rule"] == "relative_half_height"
    assert doc["counts"]["outsideGrid"] == 0
    assert max(doc["image"]["widthPx"], doc["image"]["heightPx"]) == 1024 and doc["image"]["sha256"] == hashlib.sha256(png).hexdigest()
    assert sum(doc["cells"].values()) == doc["image"]["widthPx"] * doc["image"]["heightPx"] and doc["cells"]["occupied"] > 0 and doc["cells"]["free"] > 0
    assert doc["transform"] is None and doc["coverage"] is None and doc["occupiedRuns"] is None and doc["generator"] is None
    assert doc["counts"]["outsideGrid"] == 0 and doc["thresholds"] == {"occupiedMinPoints": 3, "floorMinPoints": 1}
    body = {k: v for k, v in doc.items() if k != "digest"}
    assert doc["digest"] == hashlib.sha256(rfc8785.dumps(body)).hexdigest()
    assert json.loads((tmp_path / "out" / "slice-preview.json").read_text()) == doc


def test_preview_refuses_a_file_that_is_not_the_one_sealed(tmp_path):
    scan = tmp_path / "in"
    scan.mkdir()
    write_ply(scan / "scan.ply", room("y"))
    manifest = write_manifest(scan, "scan.ply", up="y")
    write_ply(scan / "scan.ply", room("y", seed=2))
    with pytest.raises(CaptureError) as e:
        run_preview(manifest, scan, tmp_path / "out", "0" * 64)
    assert e.value.code == "CAPTURE_FILE_HASH_MISMATCH"


def test_preview_of_a_parametric_capture(tmp_path):
    scan = tmp_path / "in"
    scan.mkdir()
    (scan / "room.json").write_text(json.dumps({"schemaVersion": 1, "documentType": "venue-capture-parametric",
                                                "walls": [{"id": "w1", "a": [0, 0], "b": [4, 0], "thickness": 0.1, "heightBand": [0, 2.7]}],
                                                "openings": [{"id": "o1", "a": [1, 0], "b": [2, 0], "kind": "door"}], "objects": []}))
    doc = run_preview(write_manifest(scan, "room.json", form="parametric"), scan, tmp_path / "out", "0" * 64)
    assert doc["floor"] is None and doc["band"]["rule"] == "parametric" and doc["cells"]["occupied"] > 0 and doc["cells"]["free"] > 0


def test_cli_refuses_to_overwrite(tmp_path, capsys):
    scan = tmp_path / "in"
    scan.mkdir()
    write_ply(scan / "scan.ply", room("y"))
    args = ["preview", "--manifest", str(write_manifest(scan, "scan.ply")), "--dir", str(scan), "--out", str(tmp_path / "out")]
    assert main(args) == 0
    assert "digest" in json.loads(capsys.readouterr().out.strip().splitlines()[-1])
    assert main(args) == 2
    assert capsys.readouterr().err.startswith("REFUSED OUT_EXISTS")


@pytest.mark.parametrize("lo,hi", [
    ([0.0, 0.0], [0.0002, 0.0001]),                                   # tiny scan units: q9 used to round the cell to 1026 x 513
    ([0.0, 0.0], [0.0001, 0.00005]),                                  # and to 1021 x 511
    ([-123.456789123, 987.654321987], [-123.456789123 + 0.37, 987.654321987 + 2.91]),  # offset origin, long side along y
    ([-3.2, 1.1], [12.7, 5.3]),                                       # metres
    ([5.0, 5.0], [5.0 + 1e-7, 5.0 + 1e-7]),                           # square, both sides long
])
def test_preview_grid_long_side_is_1024_and_holds_both_extremes(lo, hi):
    origin, cell, nx, ny = capture._preview_grid(np.array(lo), np.array(hi))
    g = json.loads(json.dumps({"origin": origin, "unitsPerPx": cell}))  # check with the values the slice JSON carries
    assert g["unitsPerPx"] > 0 and max(nx, ny) == 1024 and min(nx, ny) >= 1
    assert (nx, ny)[int(hi[1] - lo[1] > hi[0] - lo[0])] == 1024  # the long side, x or y
    pts = np.array([[lo[0], lo[1], 0.0], [hi[0], hi[1], 0.0], [lo[0], hi[1], 0.0], [hi[0], lo[1], 0.0]])
    assert grid_states(pts, g["origin"], g["unitsPerPx"], nx, ny, (0.03, 1.2), 0.03)[1]["outsideGrid"] == 0
    i = np.floor((pts[:, 0] - g["origin"][0]) / g["unitsPerPx"])
    j = np.floor((pts[:, 1] - g["origin"][1]) / g["unitsPerPx"])
    assert (i.min(), j.min()) == (0, 0) and (i.max(), j.max()) == (nx - 1, ny - 1)


@pytest.mark.parametrize("lo,hi", [([1.0, 2.0], [1.0, 2.0]), ([0.0, 0.0], [np.inf, 1.0]), ([0.0, 0.0], [np.nan, 1.0]), ([0.0, 0.0], [1.0, np.nan])])
def test_preview_grid_refuses_an_extent_that_makes_no_grid(lo, hi):
    with pytest.raises(CaptureError) as e:
        capture._preview_grid(np.array(lo), np.array(hi))
    assert e.value.code == "CAPTURE_EXTENT_DEGENERATE"
