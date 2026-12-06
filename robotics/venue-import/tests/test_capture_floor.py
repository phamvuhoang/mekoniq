"""SC-36 (plan 04 Task 6): the floor is fitted from the lowest points; a declared up axis that is off, or a scan without a floor, is refused."""
import numpy as np
import pytest

from venue_import.capture import CaptureError, fit_floor, to_floor_frame
from plyutil import room


def test_floor_normal_frame_and_heights():
    f = fit_floor(room("y"), "y")
    assert np.allclose(f["normal"], [0, 1, 0], atol=2e-3) and f["tiltDeg"] < 0.2
    E = np.array([f["e1"], f["e2"], f["normal"]])
    assert np.allclose(E @ E.T, np.eye(3), atol=1e-9) and np.linalg.det(E) > 0.999
    assert np.allclose(f["e1"], [1, 0, 0], atol=2e-3)  # x is the first axis that is not the normal
    uvh = to_floor_frame(np.array(f["point"])[None] + np.array([[0, 1.5, 0]]), f)
    assert abs(uvh[0, 2] - 1.5) < 5e-3


@pytest.mark.parametrize("up", ["x", "z", "-y", "-z"])
def test_every_declared_axis_and_sign(up):
    assert fit_floor(room(up), up)["tiltDeg"] < 0.2


def test_scn01_declared_up_axis_that_is_off_by_eight_degrees_is_refused():
    with pytest.raises(CaptureError) as e:
        fit_floor(room("y", tilt_deg=8.0), "y")
    assert e.value.code == "CAPTURE_UP_AXIS_MISMATCH"


def test_wrong_axis_and_a_scan_without_a_floor():
    with pytest.raises(CaptureError) as e:
        fit_floor(room("y"), "z")
    assert e.value.code in ("CAPTURE_UP_AXIS_MISMATCH", "CAPTURE_FLOOR_NOT_FOUND")
    with pytest.raises(CaptureError) as e:
        fit_floor(room("y", floor=False), "y")  # only a wall is left: the lowest points lie on a line
    assert e.value.code == "CAPTURE_FLOOR_NOT_FOUND"


def test_the_fit_is_deterministic():
    assert fit_floor(room("y"), "y") == fit_floor(room("y"), "y")
