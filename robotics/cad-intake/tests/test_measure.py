"""CIN03 (S-CAD): the measuring tool, on shapes built here with CadQuery. The tool and these shapes share the OpenCASCADE kernel; see README."""
import hashlib
import json
import math
import subprocess
import sys
from pathlib import Path

import cadquery as cq
import pytest

ROOT = Path(__file__).resolve().parent.parent
POC = ROOT.parent / "manufacturing/fixtures/serve-cad-poc-v1"


def export(shape, tmp, name="part"):
    out = tmp / f"{name}.step"
    cq.exporters.export(shape, str(out))
    return out


def run(step):
    return subprocess.run([sys.executable, "-B", "-E", "-s", "-m", "cad_intake", "measure", "--step", str(step)], cwd=ROOT, capture_output=True, timeout=120)


def measure(step):
    p = run(step)
    assert p.returncode == 0, p.stderr.decode() + p.stdout.decode()
    assert p.stdout.count(b"\n") == 1
    return json.loads(p.stdout)


def plate(x, y, z):
    return cq.Workplane("XY").box(x, y, z, centered=(True, True, False))


def cylinder_faces(step):
    return [f for f in cq.importers.importStep(str(step)).faces().vals() if f.geomType() == "CYLINDER"]


def test_plate_with_four_holes(tmp_path):
    m = measure(export(plate(100, 60, 3).faces(">Z").workplane().pushPoints([(40, 20), (-40, 20), (40, -20), (-40, -20)]).hole(4.5), tmp_path))
    assert m["solids"] == 1 and m["bboxMm"] == [100.0, 60.0, 3.0] and m["bboxMinMm"] == [-50.0, -30.0, 0.0]
    assert abs(m["volumeMm3"] - (100 * 60 * 3 - 4 * math.pi * 2.25**2 * 3)) < 1e-2
    assert [(h["diameterMm"], h["axis"], h["lengthMm"]) for h in m["holes"]] == [(4.5, [0.0, 0.0, 1.0], 3.0)] * 4
    assert [(h["centerMm"][0], h["centerMm"][1], h["centerMm"][2]) for h in m["holes"]] == [(-40.0, -20.0, 1.5), (-40.0, 20.0, 1.5), (40.0, -20.0, 1.5), (40.0, 20.0, 1.5)]
    assert m["partialCylinders"] == []
    assert m["tool"]["name"] == "cad_intake" and m["tool"]["cadquery"] == "2.8.0" and m["units"] == "mm"
    assert "file" not in m and "digest" not in m and "lockSha256" not in m["tool"]


def test_boss_is_not_a_hole(tmp_path):
    m = measure(export(plate(60, 60, 3).faces(">Z").workplane().circle(5).extrude(8), tmp_path))
    assert m["holes"] == [] and m["partialCylinders"] == []


def test_slot_is_not_a_hole(tmp_path):
    m = measure(export(plate(60, 40, 3).faces(">Z").workplane().slot2D(20, 6).cutThruAll(), tmp_path))
    assert m["holes"] == []
    assert [c["radiusMm"] for c in m["partialCylinders"]] == [3.0, 3.0]
    assert all(abs(c["spanRad"] - math.pi) < 1e-6 for c in m["partialCylinders"])


def test_hole_split_by_a_seam_is_one_hole(tmp_path):
    half = cq.Solid.makeCylinder(3, 10, cq.Vector(0, 0, -5), cq.Vector(0, 0, 1), angleDegrees=180)
    other = half.rotate(cq.Vector(0, 0, 0), cq.Vector(0, 0, 1), 180)
    step = export(cq.Workplane().newObject([plate(40, 40, 3).val().cut(half, other)]), tmp_path)
    assert len(cylinder_faces(step)) == 2  # the shape really is split, or this test proves nothing
    m = measure(step)
    assert [(h["diameterMm"], h["lengthMm"]) for h in m["holes"]] == [(6.0, 3.0)] and m["partialCylinders"] == []


def test_holes_in_two_walls_are_two_holes(tmp_path):
    tube = plate(40, 40, 40).cut(cq.Workplane("XY").box(60, 36, 36, centered=(True, True, False)).translate((0, 0, 2)))
    m = measure(export(tube.faces(">Z").workplane().hole(5), tmp_path))
    assert [(h["diameterMm"], h["lengthMm"], h["centerMm"][2]) for h in m["holes"]] == [(5.0, 2.0, 1.0), (5.0, 2.0, 39.0)]


def test_a_hole_along_x_has_a_positive_axis(tmp_path):
    # centred on the face: the default workplane origin is the world origin projected, which here is on an edge of the cube
    m = measure(export(plate(20, 20, 20).faces("<X").workplane(centerOption="CenterOfBoundBox").hole(4), tmp_path))
    assert [h["axis"] for h in m["holes"]] == [[1.0, 0.0, 0.0]]


def test_two_solids_are_counted(tmp_path):
    two = cq.Compound.makeCompound([plate(10, 10, 2).val(), plate(10, 10, 2).val().translate(cq.Vector(30, 0, 0))])
    assert measure(export(cq.Workplane().newObject([two]), tmp_path))["solids"] == 2


def test_same_file_gives_the_same_line(tmp_path):
    step = export(plate(50, 30, 2).faces(">Z").workplane().hole(3), tmp_path)
    assert run(step).stdout == run(step).stdout != b""


def test_garbage_is_refused(tmp_path):
    bad = tmp_path / "bad.step"
    bad.write_text("this is not a STEP file\n")
    p = run(bad)
    assert p.returncode == 1 and json.loads(p.stdout) == {"status": "refused", "code": "CAD_STEP_UNREADABLE"}
    assert [x.name for x in tmp_path.iterdir()] == ["bad.step"]


def test_a_step_without_a_solid_is_refused(tmp_path):
    p = run(export(cq.Workplane().newObject([cq.Face.makePlane(10, 10)]), tmp_path))
    assert p.returncode == 1 and json.loads(p.stdout)["code"] == "CAD_STEP_NO_SOLID"


def test_inertia_of_a_box_at_unit_density(tmp_path):
    a, b, c = 10.0, 20.0, 30.0
    m = measure(export(cq.Workplane("XY").box(a, b, c).translate((100, 50, 7)), tmp_path))
    assert m["centroidMm"] == [100.0, 50.0, 7.0] and m["areaMm2"] == 2 * (a * b + b * c + a * c)
    expected = [a * b * c * (b * b + c * c) / 12, a * b * c * (a * a + c * c) / 12, a * b * c * (a * a + b * b) / 12, 0, 0, 0]
    for got, want in zip(m["inertiaUnitDensity"], expected):
        assert abs(got - want) <= 1e-6 * max(expected)


def half_round(z, height, side):
    """Half of a radius 3 cylinder about Z from z upwards: side -1 is the half with x < 0, side 1 the other."""
    base = cq.Workplane("XY").workplane(offset=z)
    return base.circle(3).extrude(height).intersect(base.center(5 * side, 0).rect(10, 10).extrude(height))


def test_two_half_rounds_at_different_heights_are_not_a_hole(tmp_path):
    m = measure(export(plate(40, 40, 10).cut(half_round(0, 5, -1)).cut(half_round(5, 5, 1)), tmp_path))
    assert m["holes"] == []
    assert [c["radiusMm"] for c in m["partialCylinders"]] == [3.0]
    assert abs(m["partialCylinders"][0]["spanRad"] - math.pi) < 1e-6


def test_a_shallow_hole_that_goes_on_as_a_groove_is_only_as_deep_as_it_closes(tmp_path):
    # clean=False keeps the faces apart; merged into one L-shaped face this is the window limit in the README
    shape = plate(40, 40, 10)
    for z, height, side in ((7, 3, -1), (7, 3, 1), (0, 7, -1)):
        shape = shape.cut(half_round(z, height, side), clean=False)
    m = measure(export(shape, tmp_path))
    assert [(h["diameterMm"], h["lengthMm"], h["centerMm"]) for h in m["holes"]] == [(6.0, 3.0, [0.0, 0.0, 8.5])]
    assert [c["radiusMm"] for c in m["partialCylinders"]] == [3.0]


@pytest.mark.parametrize("name", ["tray", "lidar-bracket"])
def test_a_committed_step_measures_as_the_committed_measure(name):
    """The committed measures were made on the Mac; the CI job runs this on x86-64 Linux. Exact: a difference there is a finding, not noise to tolerate."""
    step = POC / "cad" / f"{name}.step"
    want = json.loads((POC / "measures" / f"{hashlib.sha256(step.read_bytes()).hexdigest()}.json").read_bytes())
    # added by `lab-manufacturing.mjs measure`, not by this tool
    del want["file"], want["tool"]["lockSha256"], want["digest"]
    assert measure(step) == want
