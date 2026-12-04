"""P2, the LD19 LiDAR bracket (S-CAD plan 04). Authoring side, run by hand:  .venv-cad/bin/python -B -E -s cad/lidar-bracket.py  writes lidar-bracket.step beside this file.
Every number is assumed. ld19HoleSpacingMm and ld19HoleDiameterMm are placeholders: the pinned LD19 manual V2.3 has no dimensioned mounting drawing (see ../README.md)."""
from pathlib import Path

import cadquery as cq

sizeXMm = 60.0
sizeYMm = 60.0
thicknessMm = 3.0
ld19HoleSpacingMm = 30.0
ld19HoleDiameterMm = 2.5
mountHoleDiameterMm = 4.5
mountHoleOffsetXMm = 22.0

half = ld19HoleSpacingMm / 2
bracket = (cq.Workplane("XY").box(sizeXMm, sizeYMm, thicknessMm, centered=(True, True, False))
           .faces(">Z").workplane().pushPoints([(x, y) for x in (-half, half) for y in (-half, half)]).hole(ld19HoleDiameterMm)
           .faces(">Z").workplane().pushPoints([(-mountHoleOffsetXMm, 0), (mountHoleOffsetXMm, 0)]).hole(mountHoleDiameterMm))
cq.exporters.export(bracket, str(Path(__file__).with_suffix(".step")), exportType="STEP")
