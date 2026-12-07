"""IMP01-IMP03 (R6-09, G-IMP1): IFC import keeps ids and units, stops with a reason on bad data, and is byte-for-byte repeatable.
Fixtures are generated here by fixtures/gen_tiny_ifc.py (own geometry, no third-party IFC files)."""
import hashlib
import json
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
GEN = ROOT / "fixtures" / "gen_tiny_ifc.py"
BASE_SHA256 = "72d076e6f59431cfce57ce8076b3ac6cdf63ec8243ac83c51aae9f6588afef9f"  # IFC4, mm, IfcOpenShell 0.9.0.post1


def gen(tmp, name, *args):
    out = tmp / f"{name}.ifc"
    subprocess.run([sys.executable, "-I", "-B", str(GEN), str(out), *args], check=True, capture_output=True)
    return out


def imp(tmp, ifc, *args, rc=0, out_name=None):
    out = tmp / (out_name or f"{ifc.stem}.json")
    p = subprocess.run([sys.executable, "-B", "-E", "-s", "-m", "venue_import", str(ifc), "--out", str(out), "--id", "tiny", "--name", "Tiny", *args], cwd=ROOT, capture_output=True, text=True)
    assert p.returncode == rc, p.stderr + p.stdout
    return json.loads(out.read_text()) if out.exists() else None, p


def codes(doc, severity=None):
    return sorted({i["code"] for i in doc["issues"] if severity is None or i["severity"] == severity})


def level(doc):
    return doc["levels"][0]


def test_imp01_ids_units_and_geometry(tmp_path):
    ifc = gen(tmp_path, "base")
    assert hashlib.sha256(ifc.read_bytes()).hexdigest() == BASE_SHA256
    doc, _ = imp(tmp_path, ifc)
    L = level(doc)
    assert codes(doc) == []
    src = doc["sources"][0]
    assert (src["kind"], src["schema"], src["sourceUnit"], src["fileSha256"]) == ("ifc", "IFC4", "millimetre", BASE_SHA256)
    assert src["importer"]["lockDigest"] == hashlib.sha256((ROOT / "requirements.lock").read_bytes()).hexdigest()
    assert doc["frame"]["fromSource"][:3] == [0.001, 0.0, 0.0]  # millimetres -> metres
    assert L["outline"] == [[0.0, 0.0], [6.4, 0.0], [6.4, 4.4], [0.0, 4.4]]
    # every element keeps its IFC GlobalId and class; W-mid is split by the door into two plan parts of the same wall
    names = sorted((e["sourceRef"]["elementClass"], e["sourceRef"]["name"]) for e in L["walls"])
    assert names == [("IfcWall", "W-east"), ("IfcWall", "W-mid"), ("IfcWall", "W-mid"), ("IfcWall", "W-north"), ("IfcWall", "W-south"), ("IfcWall", "W-west")]
    assert all(e["id"].split(":")[0].replace(".", "$") == e["sourceRef"]["elementId"] for e in L["walls"])
    mid = sorted((e for e in L["walls"] if e["sourceRef"]["name"] == "W-mid"), key=lambda e: e["polygon"][0][1])
    assert [len(e["polygon"]) for e in mid] == [4, 4]
    assert {tuple(map(tuple, e["polygon"])) for e in mid} == {((3.1, 0.2), (3.3, 0.2), (3.3, 1.7), (3.1, 1.7)), ((3.1, 2.6), (3.3, 2.6), (3.3, 4.2), (3.1, 4.2))}
    spaces = {s["name"]: s for s in L["spaces"]}
    assert sorted(spaces) == ["Dining", "Kitchen"]
    (d,) = L["openings"]
    assert d["sourceRef"]["elementClass"] == "IfcDoor" and d["segment"] == [[3.2, 1.7], [3.2, 2.6]]
    assert d["clearWidthM"] == {"value": 0.9, "basis": "nominal"} and d["clearHeightM"] == 2.1
    assert d["connects"] == sorted([spaces["Kitchen"]["id"], spaces["Dining"]["id"]]) and d["hostWallId"] == mid[0]["id"]


def test_imp01_metre_file_and_ifc4x3_give_the_same_plan(tmp_path):
    base, _ = imp(tmp_path, gen(tmp_path, "base"))
    for args in (["--unit", "m"], ["--schema", "IFC4X3"]):
        doc, _ = imp(tmp_path, gen(tmp_path, "v" + "-".join(args), *args))
        assert codes(doc) == []
        strip = lambda L: [(e["sourceRef"]["name"], e["polygon"]) for e in sorted(L["walls"], key=lambda e: (e["sourceRef"]["name"], e["polygon"]))]  # noqa: E731
        assert strip(level(doc)) == strip(level(base))
        assert level(doc)["openings"][0]["clearWidthM"] == level(base)["openings"][0]["clearWidthM"]
    assert doc["sources"][0]["schema"] == "IFC4X3"


@pytest.mark.parametrize("flags,code,severity", [
    (["--no-units"], "IFC_UNITS_UNKNOWN", "blocking"),
    (["--unit", "m", "--unit-lie"], "IFC_UNIT_IMPLAUSIBLE", "blocking"),
    (["--no-spaces"], "IFC_SPACES_MISSING", "blocking"),
    (["--bad-wall"], "IFC_GEOMETRY_INVALID", "blocking"),
    (["--door-unhosted"], "IFC_DOOR_UNHOSTED", "blocking"),
    (["--door-no-width"], "IFC_DOOR_WIDTH_DERIVED", "warning"),
])
def test_imp02_bad_data_stops_with_a_reason(tmp_path, flags, code, severity):
    doc, p = imp(tmp_path, gen(tmp_path, "bad", *flags), rc=2 if severity == "blocking" else 0)
    assert code in codes(doc, severity)
    issue = next(i for i in doc["issues"] if i["code"] == code)
    assert issue["detail"]
    assert json.loads(p.stdout)["blocking" if severity == "blocking" else "warnings"] == codes(doc, severity)
    if code == "IFC_GEOMETRY_INVALID":
        assert issue["elementId"] is not None and "W-zero" in issue["detail"]
    if code == "IFC_DOOR_WIDTH_DERIVED":
        assert level(doc)["openings"][0]["clearWidthM"] == {"value": 0.9, "basis": "derived"}


def test_imp02_refuses_to_overwrite_and_counts_storeys(tmp_path):
    ifc = gen(tmp_path, "base")
    imp(tmp_path, ifc)
    _, p = imp(tmp_path, ifc, rc=1)
    assert "OUT_EXISTS" in p.stderr
    doc, _ = imp(tmp_path, ifc, "--storey", "Basement", rc=2, out_name="missing.json")
    assert codes(doc) == ["IFC_STOREY_MISSING"]


def test_imp03_two_imports_give_equal_bytes_and_digest(tmp_path):
    a, b = gen(tmp_path, "a"), gen(tmp_path, "b")
    assert a.read_bytes() == b.read_bytes()
    da, _ = imp(tmp_path, a, out_name="a.json")
    db, _ = imp(tmp_path, b, out_name="b.json")
    assert (tmp_path / "a.json").read_bytes() == (tmp_path / "b.json").read_bytes()
    assert da["digest"] == db["digest"]
    narrow, _ = imp(tmp_path, gen(tmp_path, "narrow", "--door-width", "0.78"))
    assert narrow["digest"] != da["digest"] and level(narrow)["openings"][0]["clearWidthM"]["value"] == 0.78
