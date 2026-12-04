"""MuJoCo side (TA-11): the MJCF that mujoco_worker/compile.py makes of the cell scene bundle, loaded as it is. All quantities are in the arm base frame.

compile.py is only called. It is compiled with the relative mesh directory "blobs" from inside the bundle, so the MJCF (and its sha256) does not depend on where the bundle is.
"""
import json
import sys
from contextlib import chdir
from pathlib import Path

import mujoco
import numpy as np


def compile_bundle(bundle, worker_root):
    """(mjcf, names, model) of the bundle written by writeArmCellBundle."""
    sys.path.insert(0, str(worker_root))
    from mujoco_worker.compile import compile_cell

    def read(name):
        return json.loads(Path(name).read_bytes())

    with chdir(bundle):
        mjcf, names = compile_cell(read("arm-cell-scene.json"), read("component.json"), read("physics.json"), "blobs")
        return mjcf, names, mujoco.MjModel.from_xml_string(mjcf)


class Side:
    def __init__(self, doc):
        self.mjcf, names, m = compile_bundle(doc["bundleDir"], doc["workerRoot"])
        joints = [m.joint(name).id for name in names["joints"]]
        self.model = m
        self.qpos = [int(m.jnt_qposadr[j]) for j in joints]
        self.dofs = [int(m.jnt_dofadr[j]) for j in joints]
        self.base = int(m.body_parentid[m.jnt_bodyid[joints[0]]])
        self.flange = int(m.jnt_bodyid[joints[-1]])
        self.tool = np.array(doc["toolM"], float)
        self.mass = float(doc["payload"]["massKg"])
        self.com = np.array(doc["payload"]["comInToolM"], float)

    def evaluate(self, q):
        m = self.model
        d = mujoco.MjData(m)
        mujoco.mj_resetDataKeyframe(m, d, m.key("home").id)  # cups parked, gripper joints at 0
        d.qpos[self.qpos] = q
        d.qvel[:] = 0
        mujoco.mj_forward(m, d)
        base_r, base_p = d.xmat[self.base].reshape(3, 3), d.xpos[self.base]
        world_r = d.xmat[self.flange].reshape(3, 3)
        flange_r = base_r.T @ world_r
        flange_p = base_r.T @ (d.xpos[self.flange] - base_p)
        linear, angular = np.zeros((3, m.nv)), np.zeros((3, m.nv))
        mujoco.mj_jacBody(m, d, linear, angular, self.flange)
        full = np.zeros((m.nv, m.nv))
        mujoco.mj_fullM(m, d, full)
        gravity = d.qfrc_bias[self.dofs].copy()  # at zero velocity: what the mechanism must hold
        # the cell has no payload body on the flange: the payload is a point at the TCP, held with -J^T (m g) (plan choice P5)
        point = d.xpos[self.flange] + world_r @ (self.tool + self.com)
        at_point = np.zeros((3, m.nv))
        mujoco.mj_jac(m, d, at_point, None, point, self.flange)
        return {
            "flange": (flange_p, flange_r),
            "tcp": (flange_p + flange_r @ self.tool, flange_r),
            "jacobian": np.vstack([base_r.T @ linear[:, self.dofs], base_r.T @ angular[:, self.dofs]]),
            "gravity": gravity,
            "gravityPayload": gravity - at_point[:, self.dofs].T @ (self.mass * m.opt.gravity),
            "mass": full[np.ix_(self.dofs, self.dofs)],
        }


def load(doc):
    return Side(doc)
