"""Pinocchio side (TA-12): the model built through the API from component.json and physics.json, sharing no code with mujoco_worker/compile.py (T-D13).

Joints are matched by name; armature comes from physics.json; every gripper link rides the sixth joint at gripper angle 0. The base frame is the arm base, gravity -z.
`mutate` spoils this side only, for the negative cases (KIN03): "armature" leaves it out, "axis" turns the axis of J3 round, "payload" leaves the payload out.
"""
import json
from pathlib import Path

import numpy as np
import pinocchio as pin

JOINTS = ("J1", "J2", "J3", "J4", "J5", "J6")


def _placement(origin):
    x, y, z, w = origin["quaternionXyzw"]
    quaternion = pin.Quaternion(w, x, y, z)
    quaternion.normalize()
    return pin.SE3(quaternion.matrix(), np.array(origin["xyzM"], float))


def _inertia(link):
    xx, xy, xz, yy, yz, zz = link["inertiaKgM2"]
    return pin.Inertia(float(link["massKg"]["value"]), np.array(link["comM"], float), np.array([[xx, xy, xz], [xy, yy, yz], [xz, yz, zz]], float))


def _build(component, physics, gravity, mutate):
    links = {l["id"]: l for l in component["links"]}
    joints = {j["id"]: j for j in component["joints"]}
    armature = {a["joint"]: value for a, value in zip(physics["actuators"], physics["armatureKgM2"], strict=True)}
    model, parent = pin.Model(), 0
    model.gravity.linear = np.array([0.0, 0.0, -gravity])
    for name in JOINTS:
        j = joints[name]
        axis = np.array(j["axis"], float)
        if mutate == "axis" and name == "J3":
            axis = -axis
        parent = model.addJoint(parent, pin.JointModelRevoluteUnaligned(axis / np.linalg.norm(axis)), _placement(j["origin"]), name)
        model.appendBodyToJoint(parent, _inertia(links[j["child"]]), pin.SE3.Identity())
    rest = [(joints[JOINTS[-1]]["child"], pin.SE3.Identity())]
    while rest:
        link, at = rest.pop()
        for j in component["joints"]:
            if j["parent"] == link:
                here = at * _placement(j["origin"])
                model.appendBodyToJoint(parent, _inertia(links[j["child"]]), here)
                rest.append((j["child"], here))
    values = model.armature.copy()
    for name in JOINTS:
        values[model.joints[model.getJointId(name)].idx_v] = 0.0 if mutate == "armature" else armature[name]
    model.armature = values
    return model


class Side:
    def __init__(self, doc, mutate=None):
        bundle = Path(doc["bundleDir"])
        component = json.loads((bundle / "component.json").read_bytes())
        physics = json.loads((bundle / "physics.json").read_bytes())
        self.model = _build(component, physics, float(doc["gravityMps2"]), mutate)
        self.flange = self.model.getJointId(JOINTS[-1])
        self.tool = pin.SE3(np.eye(3), np.array(doc["toolM"], float))
        self.loaded = self.model.copy()
        point = self.tool.translation + np.array(doc["payload"]["comInToolM"], float)
        if mutate != "payload":
            self.loaded.appendBodyToJoint(self.flange, pin.Inertia(float(doc["payload"]["massKg"]), point, np.zeros((3, 3))), pin.SE3.Identity())

    def evaluate(self, q):
        q = np.array(q, float)
        data = self.model.createData()
        pin.forwardKinematics(self.model, data, q)
        flange = data.oMi[self.flange].copy()
        tcp = flange * self.tool
        pin.computeJointJacobians(self.model, data, q)
        jacobian = pin.getJointJacobian(self.model, data, self.flange, pin.ReferenceFrame.LOCAL_WORLD_ALIGNED).copy()
        gravity = pin.computeGeneralizedGravity(self.model, data, q).copy()
        mass = pin.crba(self.model, self.model.createData(), q)
        loaded = pin.computeGeneralizedGravity(self.loaded, self.loaded.createData(), q).copy()
        return {
            "flange": (flange.translation.copy(), flange.rotation.copy()),
            "tcp": (tcp.translation.copy(), tcp.rotation.copy()),
            "jacobian": jacobian,
            "gravity": gravity,
            "gravityPayload": loaded,
            "mass": np.triu(mass) + np.triu(mass, 1).T,
        }


def load(doc, mutate=None):
    return Side(doc, mutate)
