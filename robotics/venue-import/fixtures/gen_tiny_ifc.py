"""Generate MEKONIQ's own tiny IFC venue fixtures: one storey, a kitchen and a dining room, one interior door.

usage: python -I -B gen_tiny_ifc.py <out.ifc> [--schema IFC4|IFC4X3] [--unit mm|m] [--door-width 0.9]
                                     [--no-spaces] [--no-units] [--unit-lie] [--bad-wall] [--door-no-width] [--door-unhosted]
GlobalIds and the header timestamp are deterministic: the same arguments give the same bytes (checked by the tests).
Moved from the R6 research probe (docs/2026-11-25-R5~/probes/spatial/gen_tiny_ifc.py, 25/11/2026) with the negative variants added.
Kitchen x 0-2.9, dining x 3.1-6.0, both y 0-4 (metres); W-mid at x 2.9-3.1 with door D1 centred at y 1.95.
"""
import argparse
import uuid

import numpy as np

import ifcopenshell
import ifcopenshell.api.aggregate
import ifcopenshell.api.context
import ifcopenshell.api.feature
import ifcopenshell.api.geometry
import ifcopenshell.api.project
import ifcopenshell.api.root
import ifcopenshell.api.spatial
import ifcopenshell.api.unit
import ifcopenshell.guid

ap = argparse.ArgumentParser()
ap.add_argument("out")
ap.add_argument("--schema", default="IFC4", choices=["IFC4", "IFC4X3"])
ap.add_argument("--unit", default="mm", choices=["mm", "m"])
ap.add_argument("--door-width", type=float, default=0.9)
for flag in ("no-spaces", "no-units", "unit-lie", "bad-wall", "door-no-width", "door-unhosted"):
    ap.add_argument(f"--{flag}", action="store_true")
a = ap.parse_args()
variant = "/".join(k for k, v in sorted(vars(a).items()) if v is True)
scale = 0.001 if a.unit == "mm" and not a.no_units else 1.0
lie = 1000.0 if a.unit_lie else 1.0  # declares metres but writes millimetre numbers

_n = [0]
NS = uuid.UUID("6f0c1f0e-5b7a-4c57-9a55-3d1f6f0b7a11")


def _guid():
    _n[0] += 1
    return ifcopenshell.guid.compress(uuid.uuid5(NS, f"tiny-venue/{a.schema}/{a.unit}/{variant}/{_n[0]}").hex)


ifcopenshell.guid.new = _guid  # the API helpers call ifcopenshell.guid.new()

f = ifcopenshell.api.project.create_file(version=a.schema)
project = ifcopenshell.api.root.create_entity(f, ifc_class="IfcProject", name="Tiny venue fixture")
if not a.no_units:
    length = ifcopenshell.api.unit.add_si_unit(f, unit_type="LENGTHUNIT", prefix="MILLI" if a.unit == "mm" and not a.unit_lie else None)
    area = ifcopenshell.api.unit.add_si_unit(f, unit_type="AREAUNIT")
    ifcopenshell.api.unit.assign_unit(f, units=[length, area])
model = ifcopenshell.api.context.add_context(f, context_type="Model")
body = ifcopenshell.api.context.add_context(f, context_type="Model", context_identifier="Body", target_view="MODEL_VIEW", parent=model)
site = ifcopenshell.api.root.create_entity(f, ifc_class="IfcSite", name="Site")
building = ifcopenshell.api.root.create_entity(f, ifc_class="IfcBuilding", name="Venue")
storey = ifcopenshell.api.root.create_entity(f, ifc_class="IfcBuildingStorey", name="Ground")
storey.Elevation = 0.0
ifcopenshell.api.aggregate.assign_object(f, products=[site], relating_object=project)
ifcopenshell.api.aggregate.assign_object(f, products=[building], relating_object=site)
ifcopenshell.api.aggregate.assign_object(f, products=[storey], relating_object=building)


def box(ifc_class, name, x, y, z, angle_deg, length_m, thickness_m, height_m):
    el = ifcopenshell.api.root.create_entity(f, ifc_class=ifc_class, name=name)
    rep = ifcopenshell.api.geometry.add_wall_representation(f, context=body, length=length_m * lie, height=height_m * lie, thickness=thickness_m * lie)
    ifcopenshell.api.geometry.assign_representation(f, product=el, representation=rep)
    # This fixture uses quarter turns. Exact axes avoid platform-dependent
    # roundoff when IfcOpenShell reparents the door into its opening.
    c, s = {0: (1, 0), 90: (0, 1)}[angle_deg]
    m = np.eye(4)
    m[0][0], m[0][1], m[1][0], m[1][1] = c, -s, s, c
    m[0][3], m[1][3], m[2][3] = x * lie, y * lie, z * lie
    ifcopenshell.api.geometry.edit_object_placement(f, product=el, matrix=m, is_si=not a.unit_lie)
    return el


T, H, door_w = 0.2, 2.7, a.door_width
walls = [
    box("IfcWall", "W-south", 0.0, -T, 0.0, 0, 6.0, T, H),
    box("IfcWall", "W-north", 0.0, 4.0, 0.0, 0, 6.0, T, H),
    box("IfcWall", "W-west", 0.0, 0.0, 0.0, 90, 4.0, T, H),      # occupies x in [-0.2, 0]
    box("IfcWall", "W-east", 6.2, 0.0, 0.0, 90, 4.0, T, H),      # occupies x in [6.0, 6.2]
    box("IfcWall", "W-mid", 3.1, 0.0, 0.0, 90, 4.0, T, H),       # occupies x in [2.9, 3.1]
]
if a.bad_wall:
    walls.append(box("IfcWall", "W-zero", 4.5, 1.0, 0.0, 0, 1.0, 0.0, H))  # zero thickness: no plan area
slab = box("IfcSlab", "Floor", -T, -T, -0.2, 0, 6.4, 4.4, 0.2)
door = box("IfcDoor", "D1 kitchen-dining", 3.02, 1.5, 0.0, 90, door_w, 0.04, 2.1)
if not a.door_unhosted:
    opening = box("IfcOpeningElement", "Opening-D1", 3.2, 1.5, 0.0, 90, door_w, 0.4, 2.1)
    ifcopenshell.api.feature.add_feature(f, feature=opening, element=walls[4])
    ifcopenshell.api.feature.add_filling(f, opening=opening, element=door)
if not a.door_no_width:
    door.OverallWidth, door.OverallHeight = door_w * lie / scale, 2.1 * lie / scale
ifcopenshell.api.spatial.assign_container(f, products=walls + [slab, door], relating_structure=storey)
if not a.no_spaces:
    spaces = [box("IfcSpace", "Kitchen", 0.0, 0.0, 0.0, 0, 2.9, 4.0, H), box("IfcSpace", "Dining", 3.1, 0.0, 0.0, 0, 2.9, 4.0, H)]
    ifcopenshell.api.aggregate.assign_object(f, products=spaces, relating_object=storey)

f.header.file_name.name = "tiny-venue.ifc"
f.header.file_name.time_stamp = "2026-11-25T00:00:00"
f.write(a.out)
print(a.out, a.schema, a.unit, variant or "base", "entities", len(list(f)), "door", door.GlobalId)
