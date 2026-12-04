"""What a STEP file holds, in mm: solids, box, volume, area, centroid, inertia at unit density, and its holes (plan choice P4).

A hole is a stretch of one axis line over which the concave cylindrical faces of one radius go all the way round. A convex cylinder (a boss) is not looked at;
a concave stretch that does not close (a slot, an inner fillet, a groove) is listed in partialCylinders. Coaxial segments with a gap between them (two walls) are separate holes.
"""
import math
from importlib.metadata import version

import cadquery as cq
from OCP.Bnd import Bnd_Box
from OCP.BRep import BRep_Tool
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.BRepBndLib import BRepBndLib
from OCP.BRepGProp import BRepGProp, BRepGProp_Face
from OCP.BRepTools import BRepTools
from OCP.gp import gp_Pnt, gp_Vec
from OCP.GProp import GProp_GProps

from . import VERSION

NEAR_MM = 1e-6
NEAR_RAD = 1e-6
TURN = 2 * math.pi


class Refused(Exception):
    def __init__(self, code):
        super().__init__(code)
        self.code = code


def _round(value, digits):
    return round(float(value), digits) + 0.0  # + 0.0: -0.0 is written 0.0


def _mm(v):
    return [_round(x, 6) for x in v]


def _unit(v):
    return [_round(x, 9) for x in v]


def _dot(a, b):
    return sum(x * y for x, y in zip(a, b))


def _along(p, d, t):
    return [x + t * y for x, y in zip(p, d)]


def _minus(a, b):
    return [x - y for x, y in zip(a, b)]


def _cylinder(face):
    """(axis direction, point of the axis nearest the origin, radius, (t0, t1) along it, (angle0, span)) of a concave cylindrical face; None for a convex one."""
    wrapped = face.wrapped
    cylinder = BRepAdaptor_Surface(wrapped).Cylinder()
    position, radius = cylinder.Axis(), cylinder.Radius()
    location, direction = list(position.Location().Coord()), list(position.Direction().Coord())
    sign = next((1.0 if x > 0 else -1.0 for x in direction if abs(x) > 1e-9), 1.0)
    d = [sign * x for x in direction]
    foot = _along(location, d, -_dot(location, d))
    u0, u1, v0, v1 = BRepTools.UVBounds_s(wrapped)
    point, normal = gp_Pnt(), gp_Vec()
    BRepGProp_Face(wrapped).Normal((u0 + u1) / 2, (v0 + v1) / 2, point, normal)  # the outward normal of the solid
    p = list(point.Coord())
    radial = _minus(p, _along(foot, d, _dot(_minus(p, foot), d)))
    if _dot(radial, normal.Coord()) >= 0:
        return None
    ends = sorted(_dot(_minus(_along(location, direction, v), foot), d) for v in (v0, v1))
    # angles in one frame per axis line, so that faces with their own local frames can be added up
    helper = [1.0, 0.0, 0.0] if abs(d[0]) < 0.9 else [0.0, 1.0, 0.0]
    e1 = _minus(helper, [_dot(helper, d) * x for x in d])
    e1 = [x / math.hypot(*e1) for x in e1]
    e2 = [d[1] * e1[2] - d[2] * e1[1], d[2] * e1[0] - d[0] * e1[2], d[0] * e1[1] - d[1] * e1[0]]
    middle = math.atan2(_dot(radial, e2), _dot(radial, e1))
    span = u1 - u0  # ponytail: the face's uv box; a face with a window cut out of it still counts as covering it
    return d, foot, radius, tuple(ends), ((middle - span / 2) % TURN, span)


def _covered(arcs):
    """Total angle of the union of (start, span) arcs."""
    flat = []
    for start, span in arcs:
        if span >= TURN - NEAR_RAD:
            return TURN
        end = start + span
        flat += [(start, end)] if end <= TURN else [(start, TURN), (0.0, end - TURN)]
    total, reach = 0.0, 0.0
    for start, end in sorted(flat):
        total += max(0.0, end - max(start, reach - NEAR_RAD))
        reach = max(reach, end)
    return min(total, TURN)


def _runs(faces):
    """[t0, t1, closed, angle] along one segment, cut at every face end: angles only add up between faces at the same height."""
    cuts = []
    for t in sorted(t for ends, _ in faces for t in ends):
        if not cuts or t - cuts[-1] > NEAR_MM:
            cuts.append(t)
    runs = []
    for a, b in zip(cuts, cuts[1:]):
        angle = _covered([arc for (t0, t1), arc in faces if t0 <= a + NEAR_MM and t1 >= b - NEAR_MM])
        closed = angle >= TURN - NEAR_RAD
        if runs and runs[-1][2] == closed:
            runs[-1][1], runs[-1][3] = b, max(runs[-1][3], angle)
        else:
            runs.append([a, b, closed, angle])
    return runs


def _cylinders(solids):
    lines = []  # [direction, foot, radius, [(ends, arc)]]; ponytail: linear search, a part has few cylinders
    for solid in solids:
        for face in solid.Faces():
            if face.geomType() != "CYLINDER":
                continue
            found = _cylinder(face)
            if not found:
                continue
            d, foot, radius, ends, arc = found
            for line in lines:
                if abs(line[2] - radius) <= NEAR_MM and math.dist(line[0], d) <= 1e-9 and math.dist(line[1], foot) <= NEAR_MM:
                    line[3].append((ends, arc))
                    break
            else:
                lines.append([d, foot, radius, [(ends, arc)]])
    holes, partial = [], []
    for d, foot, radius, faces in lines:
        segments = []  # [t1, faces]
        for (t0, t1), arc in sorted(faces):
            if segments and t0 <= segments[-1][0] + NEAR_MM:
                segments[-1][0] = max(segments[-1][0], t1)
                segments[-1][1].append(((t0, t1), arc))
            else:
                segments.append([t1, [((t0, t1), arc)]])
        for t0, t1, closed, angle in (run for _, part in segments for run in _runs(part)):
            if closed:
                holes.append({"diameterMm": _round(2 * radius, 6), "axis": _unit(d), "centerMm": _mm(_along(foot, d, (t0 + t1) / 2)), "lengthMm": _round(t1 - t0, 6)})
            else:
                partial.append({"radiusMm": _round(radius, 6), "axis": _unit(d), "spanRad": _round(angle, 9)})
    holes.sort(key=lambda h: (h["diameterMm"], h["centerMm"], h["axis"]))
    partial.sort(key=lambda c: (c["radiusMm"], c["axis"], c["spanRad"]))
    return holes, partial


def measure(path):
    try:
        shapes = cq.importers.importStep(str(path)).vals()
    except Exception as e:  # whatever the reader throws on a file it cannot read
        raise Refused("CAD_STEP_UNREADABLE") from e
    shapes = [s for s in shapes if isinstance(s, cq.Shape)]
    solids = [solid for shape in shapes for solid in shape.Solids()]
    if not solids:
        raise Refused("CAD_STEP_NO_SOLID")
    body = cq.Compound.makeCompound(solids).wrapped
    box = Bnd_Box()
    BRepBndLib.AddOptimal_s(body, box, False, False)  # the geometry itself: no triangulation, no tolerance gap
    x0, y0, z0, x1, y1, z1 = box.Get()
    volume, surface = GProp_GProps(), GProp_GProps()
    BRepGProp.VolumeProperties_s(body, volume)
    BRepGProp.SurfaceProperties_s(body, surface)
    inertia = volume.MatrixOfInertia()  # about the centre of mass
    holes, partial = _cylinders(solids)
    return {
        "schemaVersion": 1,
        "documentType": "cad-measure",
        "tool": {"name": "cad_intake", "version": VERSION, "cadquery": cq.__version__, "ocp": version("cadquery-ocp")},
        "units": "mm",
        "solids": len(solids),
        "bboxMinMm": _mm((x0, y0, z0)),
        "bboxMm": _mm((x1 - x0, y1 - y0, z1 - z0)),
        "volumeMm3": _round(volume.Mass(), 3),
        "areaMm2": _round(surface.Mass(), 3),
        "centroidMm": _mm(volume.CentreOfMass().Coord()),
        "inertiaUnitDensity": [_round(inertia.Value(i, j), 3) for i, j in ((1, 1), (2, 2), (3, 3), (1, 2), (1, 3), (2, 3))],
        "holes": holes,
        "partialCylinders": partial,
    }
