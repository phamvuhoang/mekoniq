"""IFC -> VenueSpatialModelV1 (R6-D09): an engineer-machine tool. The runtime and the cloud only ever receive the model this writes.

One storey is read. Walls, slabs-free obstacles and spaces are plan-cut through the element's tessellated geometry (IfcOpenShell, world coordinates,
metres); doors become openings on the midline of the opening element they fill. Every element keeps its GlobalId and class in sourceRef, every
number is quantised to 1 micrometre, and the whole document is hashed exactly like the TypeScript sealVenue (RFC 8785 without the digest field).
Missing or wrong data is an issue with a reason (R6-D08), never a guess.
"""
import hashlib
import math

import ifcopenshell
import ifcopenshell.geom
import ifcopenshell.util.unit as U
import rfc8785
from shapely.geometry import LineString, Point, Polygon
from shapely.geometry.polygon import orient
from shapely.ops import polygonize, unary_union

IMPORTER = {"name": "mekoniq-venue-import", "version": "1"}
Q = 6
PLAN_CUTS_M = (0.15, 0.5, 0.9, 1.3)  # heights above the storey where walls and obstacles are cut; a robot band is below ~1.3 m
OBSTACLE_CLASSES = {"IfcFurnishingElement": "other", "IfcFurniture": "table", "IfcColumn": "fixture", "IfcBuildingElementProxy": "other", "IfcFlowTerminal": "fixture"}
MAX_EXTENT_M, DOOR_RANGE_M = 200.0, (0.4, 3.0)


def q(v):
    r = round(float(v), Q)
    return 0.0 if r == 0 else r


def _id(global_id, k=None):
    base = global_id.replace("$", ".")  # GlobalId alphabet is 0-9A-Za-z_$; '.' never occurs in it, so the mapping is one-to-one
    return base if k is None else f"{base}:{k}"


class Importer:
    def __init__(self, path, lock_digest):
        self.raw = open(path, "rb").read()
        self.f = ifcopenshell.open(path)
        self.issues = []
        self.lock_digest = lock_digest
        self.settings = ifcopenshell.geom.settings()
        self.settings.set("use-world-coords", True)

    def issue(self, code, detail, element=None, severity="blocking"):
        self.issues.append({"code": code, "severity": severity, "elementId": element, "detail": detail})

    def shape(self, el):
        try:
            sh = ifcopenshell.geom.create_shape(self.settings, el)
        except Exception as e:  # geometry the kernel cannot build is reported, not skipped
            self.issue("IFC_GEOMETRY_INVALID", f"{el.is_a()} {el.GlobalId} '{el.Name}': {type(e).__name__}", _id(el.GlobalId))
            return None
        return sh.geometry.verts, sh.geometry.faces

    def cut(self, el, heights):
        """Union of plan sections at the given absolute heights, and the element's z range."""
        g = self.shape(el)
        if g is None:
            return None, None
        v, fc = g
        zs = v[2::3]
        if not zs:
            return None, None
        polys = []
        for z in heights:
            segs = set()
            for i in range(0, len(fc), 3):
                pts = []
                for k in range(3):
                    a, b = fc[i + k] * 3, fc[i + (k + 1) % 3] * 3
                    da, db = v[a + 2] - z, v[b + 2] - z
                    if (da < 0) != (db < 0):
                        t = da / (da - db)
                        pts.append((round(v[a] + (v[b] - v[a]) * t, 9), round(v[a + 1] + (v[b + 1] - v[a + 1]) * t, 9)))
                if len(pts) == 2 and pts[0] != pts[1]:
                    segs.add(tuple(sorted(pts)))
            if segs:
                polys += list(polygonize(unary_union([LineString(s) for s in sorted(segs)])))
        return (unary_union(polys) if polys else None), (min(zs), max(zs))

    def rings(self, geom, el, kind):
        """Simple polygons of a plan section: holes and slivers are reported, never filled silently."""
        out = []
        parts = [] if geom is None else list(getattr(geom, "geoms", [geom]))
        for p in parts:
            if p.area < 1e-6:
                continue
            if p.interiors:
                self.issue("IFC_GEOMETRY_UNSUPPORTED", f"{kind} {el.GlobalId} '{el.Name}' has a hole in plan; split it in the source", _id(el.GlobalId))
                continue
            out.append(list(orient(p.simplify(0), 1.0).exterior.coords)[:-1])  # counter-clockwise, collinear vertices dropped
        if not out:
            self.issue("IFC_GEOMETRY_INVALID", f"{kind} {el.GlobalId} '{el.Name}' has no plan area at the cut heights", _id(el.GlobalId))
        return out

    def run(self, venue_id, name, revision, storey_name=None, cut_height=1.0):
        f, scale = self.f, None
        try:
            lu = U.get_project_unit(f, "LENGTHUNIT")
        except Exception:
            lu = None
        if lu is None:
            self.issue("IFC_UNITS_UNKNOWN", "the project declares no length unit; coordinates cannot be read as metres")
        else:
            scale = U.calculate_unit_scale(f)
        unit_name = None if lu is None else (f"{(lu.Prefix or '').lower()}{lu.Name.lower()}" if lu.is_a("IfcSIUnit") else lu.Name)
        storeys = sorted(f.by_type("IfcBuildingStorey"), key=lambda s: (s.Elevation or 0.0, s.GlobalId))
        if storey_name is not None:
            storeys = [s for s in storeys if s.Name == storey_name]
        if not storeys:
            self.issue("IFC_STOREY_MISSING", "no building storey (or none with the requested name): the floor cannot be determined")
            return self.document(venue_id, name, revision, None, unit_name, scale)
        if len(storeys) > 1:
            self.issue("IFC_STOREY_AMBIGUOUS", f"{len(storeys)} storeys; name the one to import (one storey per venue model, R6-D05)")
            return self.document(venue_id, name, revision, None, unit_name, scale)
        storey = storeys[0]
        elev = (storey.Elevation or 0.0) * (scale or 1.0)
        cuts = [elev + h for h in PLAN_CUTS_M]
        contained = [e for rel in (storey.ContainsElements or []) for e in rel.RelatedElements]
        spaces = sorted([e for rel in (storey.IsDecomposedBy or []) for e in rel.RelatedObjects if e.is_a("IfcSpace")], key=lambda e: e.GlobalId)
        walls = sorted([e for e in contained if e.is_a("IfcWall")], key=lambda e: e.GlobalId)
        doors = sorted([e for e in contained if e.is_a("IfcDoor")], key=lambda e: e.GlobalId)
        furniture = sorted([e for e in contained if any(e.is_a(c) for c in OBSTACLE_CLASSES)], key=lambda e: e.GlobalId)

        L = {"walls": [], "spaces": [], "openings": [], "obstacles": []}
        wall_geom = {}
        for w in walls:
            g, z = self.cut(w, [elev + cut_height])
            for k, ring in enumerate(self.rings(g, w, "wall")):
                wid = _id(w.GlobalId, None if k == 0 else k)
                wall_geom.setdefault(w.GlobalId, []).append((wid, Polygon(ring)))
                L["walls"].append({"id": wid, "polygon": ring, "heightBandM": [z[0] - elev, z[1] - elev], "sourceRef": self.ref(w)})
        for o in furniture:
            g, z = self.cut(o, cuts)
            for k, ring in enumerate(self.rings(g, o, "obstacle")):
                kind = next(v for c, v in OBSTACLE_CLASSES.items() if o.is_a(c))
                L["obstacles"].append({"id": _id(o.GlobalId, None if k == 0 else k), "kind": kind, "polygon": ring, "heightBandM": [z[0] - elev, z[1] - elev], "movable": o.is_a("IfcFurniture"), "sourceRef": self.ref(o)})
        space_polys = []
        if not spaces:
            self.issue("IFC_SPACES_MISSING", "the storey has no IfcSpace: free space is never inferred from walls alone")
        for s in spaces:
            g, _ = self.cut(s, [elev + cut_height])
            rings = self.rings(g, s, "space")
            if rings:
                space_polys.append((_id(s.GlobalId), Polygon(rings[0])))
                L["spaces"].append({"id": _id(s.GlobalId), "name": s.Name or s.GlobalId, "usage": getattr(s, "LongName", None), "polygon": rings[0], "sourceRef": self.ref(s)})
        for d in doors:
            self.door(d, elev + cut_height, scale, wall_geom, space_polys, L)

        everything = [p for _, polys in wall_geom.items() for _, p in polys] + [Polygon(s["polygon"]) for s in L["spaces"]]
        if not everything:
            self.issue("IFC_GEOMETRY_INVALID", "no wall or space has plan geometry on this storey")
            return self.document(venue_id, name, revision, None, unit_name, scale)
        x0, y0, x1, y1 = unary_union(everything).bounds
        if x1 - x0 > MAX_EXTENT_M or y1 - y0 > MAX_EXTENT_M:
            self.issue("IFC_UNIT_IMPLAUSIBLE", f"the storey spans {x1 - x0:.1f} x {y1 - y0:.1f} m; the declared unit ({unit_name}) is probably wrong")
        shift = lambda ring: [[q(x - x0), q(y - y0)] for x, y in ring]  # noqa: E731
        for key in ("walls", "spaces", "obstacles"):
            for e in L[key]:
                e["polygon"] = shift(e["polygon"])
                if "heightBandM" in e:
                    e["heightBandM"] = [q(e["heightBandM"][0]), q(e["heightBandM"][1])]
        for o in L["openings"]:
            o["segment"] = shift(o["segment"])
        level = {"id": _id(storey.GlobalId), "name": storey.Name or "Storey", "elevationM": q(elev), "outline": [[0.0, 0.0], [q(x1 - x0), 0.0], [q(x1 - x0), q(y1 - y0)], [0.0, q(y1 - y0)]],
                 **L, "zones": [], "stations": []}
        frame = None if scale is None else [q(v) for v in (scale, 0, 0, -x0, 0, scale, 0, -y0, 0, 0, scale, -elev, 0, 0, 0, 1)]
        return self.document(venue_id, name, revision, level, unit_name, scale, frame)

    def door(self, d, z_cut, scale, wall_geom, space_polys, L):
        did = _id(d.GlobalId)
        fills = d.FillsVoids or []
        if not fills:
            self.issue("IFC_DOOR_UNHOSTED", f"door {d.GlobalId} '{d.Name}' fills no opening: its position in the wall is unknown", did)
            return
        op = fills[0].RelatingOpeningElement
        host = op.VoidsElements[0].RelatingBuildingElement if op.VoidsElements else None
        g, _ = self.cut(op, [z_cut])
        if g is None or g.area < 1e-6:
            self.issue("IFC_GEOMETRY_INVALID", f"opening of door {d.GlobalId} has no plan area", did)
            return
        rect = g.minimum_rotated_rectangle
        c = list(rect.exterior.coords)[:4]
        e1, e2 = (c[0], c[1]), (c[1], c[2])
        long_, short_ = (e1, e2) if math.dist(*e1) >= math.dist(*e2) else (e2, e1)
        length, depth = math.dist(*long_), math.dist(*short_)
        ux, uy = (long_[1][0] - long_[0][0]) / length, (long_[1][1] - long_[0][1]) / length
        cx, cy = rect.centroid.x, rect.centroid.y
        a, b = (cx - ux * length / 2, cy - uy * length / 2), (cx + ux * length / 2, cy + uy * length / 2)
        if d.OverallWidth:
            width, basis = d.OverallWidth * (scale or 1.0), "nominal"
            if not (DOOR_RANGE_M[0] <= width <= DOOR_RANGE_M[1]):
                self.issue("IFC_UNIT_IMPLAUSIBLE", f"door {d.GlobalId} OverallWidth reads as {width:.3f} m; the declared unit is probably wrong", did)
            if width > length + 1e-6:
                self.issue("IFC_DOOR_WIDTH_CLIPPED", f"door {d.GlobalId} OverallWidth {width:.3f} m exceeds its {length:.3f} m opening; the opening width is used", did, "warning")
                width, basis = length, "derived"
        else:
            width, basis = length, "derived"
            self.issue("IFC_DOOR_WIDTH_DERIVED", f"door {d.GlobalId} has no OverallWidth; the clear width is taken from its opening ({length:.3f} m) and must be surveyed", did, "warning")
        nx, ny = -uy, ux
        off = depth / 2 + 0.05
        side = lambda s: next((sid for sid, p in space_polys if p.contains(Point(cx + nx * s * off, cy + ny * s * off))), None)  # noqa: E731
        sides = [side(1), side(-1)]
        connects = sorted(sides) if all(sides) and sides[0] != sides[1] else None
        if connects is None:
            if any(sides):
                self.issue("IFC_DOOR_EXTERIOR", f"door {d.GlobalId} '{d.Name}' opens to outside the modelled spaces", did, "warning")
            else:
                self.issue("IFC_DOOR_UNCONNECTED", f"door {d.GlobalId} '{d.Name}' does not join two spaces", did)
        host_id = wall_geom[host.GlobalId][0][0] if host is not None and host.GlobalId in wall_geom else None
        L["openings"].append({"id": did, "kind": "door", "segment": [list(a), list(b)], "clearWidthM": {"value": q(width), "basis": basis},
                              "clearHeightM": q(d.OverallHeight * (scale or 1.0)) if d.OverallHeight else None, "defaultState": "open",
                              "connects": connects, "hostWallId": host_id, "sourceRef": self.ref(d)})

    def ref(self, el):
        return {"sourceId": "ifc-1", "elementId": el.GlobalId, "elementClass": el.is_a(), "name": el.Name}

    def document(self, venue_id, name, revision, level, unit_name, scale, frame=None):
        empty = {"id": "L0", "name": "Storey", "elevationM": 0.0, "outline": [[0.0, 0.0], [1.0, 0.0], [1.0, 1.0], [0.0, 1.0]], "spaces": [], "walls": [], "openings": [], "obstacles": [], "zones": [], "stations": []}
        doc = {"schemaVersion": 1, "documentType": "venue-spatial-model", "id": venue_id, "revision": revision, "name": name, "kind": "as_designed", "basedOn": None,
               "frame": {"unit": "m", "up": "z", "originNote": "lower-left corner of the storey's plan bounds; fromSource maps IFC length units to this frame", "fromSource": frame},
               "sources": [{"id": "ifc-1", "kind": "ifc", "fileSha256": hashlib.sha256(self.raw).hexdigest(), "bytes": len(self.raw), "schema": self.f.schema,
                            "sourceUnit": unit_name, "importer": {**IMPORTER, "lockDigest": self.lock_digest}}],
               "levels": [level or empty], "verticals": [{"id": _id(s.GlobalId), "kind": "stair", "status": "not_modelled"} for s in sorted(self.f.by_type("IfcStair"), key=lambda e: e.GlobalId)],
               "issues": sorted(self.issues, key=lambda i: (i["code"], i["elementId"] or "", i["detail"]))}
        doc["digest"] = hashlib.sha256(rfc8785.dumps(doc)).hexdigest()
        return doc
