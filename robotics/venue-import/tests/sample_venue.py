"""The 10 x 7 m R6 readiness venue (tests/support/venue.ts readinessVenue()) as a dict, plus four 0.1 m boundary walls inside the outline.
Only what the synthetic scan generator reads: outline, walls, openings, obstacles. Every dimension is an assumed fixture value, not a survey."""


def rect(x, y, w, h):
    return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]


def _wall(i, poly):
    return {"id": i, "polygon": poly, "heightBandM": [0, 2.7]}


def _table(i, poly):
    return {"id": i, "kind": "table", "polygon": poly, "heightBandM": [0, 0.75]}


VENUE = {"schemaVersion": 1, "documentType": "venue-spatial-model", "id": "venue-r6-sample", "revision": 1, "kind": "as_designed",
         "levels": [{"id": "L0", "outline": rect(0, 0, 10, 7),
                     "walls": [_wall("W-mid-s", rect(3.5, 0, 0.2, 3)), _wall("W-mid-n", rect(3.5, 4.2, 0.2, 2.8)),
                               _wall("W-S", rect(0, 0, 10, 0.1)), _wall("W-N", rect(0, 6.9, 10, 0.1)), _wall("W-W", rect(0, 0.1, 0.1, 6.8)), _wall("W-E", rect(9.9, 0.1, 0.1, 6.8))],
                     "openings": [{"id": "D1", "kind": "door", "segment": [[3.6, 3], [3.6, 4.2]]}],
                     "obstacles": [_table("T1", rect(5.1, 1.1, 0.8, 0.8)), _table("T2", rect(7.6, 1.1, 0.8, 0.8)), _table("T3", rect(5.1, 5.1, 0.8, 0.8)), _table("T4", rect(7.6, 5.1, 0.8, 0.8))]}]}
