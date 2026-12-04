"""P1, the Serve tray (S-CAD plan 04). Authoring side, run by hand:  .venv-cad/bin/python -B -E -s cad/tray.py  writes tray.step beside this file.
Every number is assumed: sizeX/Y come from the load-profile tray polygon, which is itself an assumption; the rest has no source. The product only hashes this script."""
from pathlib import Path

import cadquery as cq

sizeXMm = 400.0
sizeYMm = 460.0
thicknessMm = 3.0
cornerRadiusMm = 20.0
mountHoleDiameterMm = 4.5
mountHoleOffsetXMm = 170.0
mountHoleOffsetYMm = 200.0

# origin at the centre of the bottom face
tray = (cq.Workplane("XY").box(sizeXMm, sizeYMm, thicknessMm, centered=(True, True, False)).edges("|Z").fillet(cornerRadiusMm)
        .faces(">Z").workplane().pushPoints([(x, y) for x in (-mountHoleOffsetXMm, mountHoleOffsetXMm) for y in (-mountHoleOffsetYMm, mountHoleOffsetYMm)]).hole(mountHoleDiameterMm))
cq.exporters.export(tray, str(Path(__file__).with_suffix(".step")), exportType="STEP")
