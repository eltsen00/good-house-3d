"""Build a navigation-only mesh from a fresh Draco villa export.

Run with CPython, numpy, scipy and DracoPy. Example from this directory:
    python bake_collision.py path/to/raw-export.glb ../villa.glb

Keep this post-export pass after Blender. It changes collision flags, appends
one invisible obstacle mesh and preserves all original GLB buffer views.
The bevel/leaf component filters below are specific to VILLA-REF-05.
"""

import argparse
from itertools import product
import json
from pathlib import Path
import struct

import DracoPy
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial.transform import Rotation
from scipy.spatial import ConvexHull


def bake(file: Path, output: Path):
    b = file.read_bytes()
    lng = struct.unpack_from("<I", b, 12)[0]
    g = json.loads(b[20 : 20 + lng])
    blob = b[lng + 28 :]
    nodes = g["nodes"]

    def count(n):
        return (
            sum(g["accessors"][p["indices"]]["count"] // 3 for p in g["meshes"][n["mesh"]]["primitives"])
            if "mesh" in n
            else 0
        )

    def coll(n):
        return n.get("extras", {}).get("collidable", True)

    root = g["scenes"][g.get("scene", 0)]["nodes"][0]
    if nodes[root].get("name") != "House" or any(n.get("name") == "WalkObstacles" for n in nodes):
        raise ValueError("Use a fresh villa GLB export with House as the scene root.")
    if file.resolve() == output.resolve():
        raise ValueError("Keep a separate raw export for repeatable processing.")
    mats = {}

    def visit(i, P):
        n = nodes[i]
        if "matrix" in n:
            raise ValueError("Export the villa using TRS transforms.")
        M = np.eye(4)
        M[:3, :3] = Rotation.from_quat(n.get("rotation", [0, 0, 0, 1])).as_matrix() @ np.diag(
            n.get("scale", [1, 1, 1])
        )
        M[:3, 3] = n.get("translation", [0, 0, 0])
        mats[i] = P @ M
        for j in n.get("children", []):
            visit(j, mats[i])

    visit(root, np.eye(4))

    def parts(i):
        n = nodes[i]
        M = mats[i]
        vs = []
        fs = []
        total = 0
        for p in g["meshes"][n["mesh"]]["primitives"]:
            view = g["bufferViews"][p["extensions"]["KHR_draco_mesh_compression"]["bufferView"]]
            off = view.get("byteOffset", 0)
            mesh = DracoPy.decode(blob[off : off + view["byteLength"]])
            vs.append(mesh.points @ M[:3, :3].T + M[:3, 3])
            fs.append(mesh.faces + total)
            total += len(mesh.points)
        v = np.concatenate(vs)
        f = np.concatenate(fs)
        _, iv = np.unique(v.round(5), axis=0, return_inverse=True)
        iv = iv.ravel()
        k = iv[f]
        graph = coo_matrix(
            (np.ones(k.size), (k.ravel(), np.roll(k, 1, axis=1).ravel())), shape=(iv.max() + 1,) * 2
        )
        _, labels = connected_components(graph, directed=False)
        tags = labels[k[:, 0]]
        for sub in np.split(tags.argsort(), np.cumsum(np.bincount(tags))[:-1]):
            yield v[f[sub]]

    # Work on the export only. Preserve the existing stair ramps and tricky wall/door cuts.
    sides = np.array(
        [
            [0, 1, 3],
            [0, 3, 2],
            [4, 6, 7],
            [4, 7, 5],
            [0, 4, 5],
            [0, 5, 1],
            [2, 3, 7],
            [2, 7, 6],
            [0, 2, 6],
            [0, 6, 4],
            [1, 5, 7],
            [1, 7, 3],
        ]
    )
    corners = np.array(list(product([0, 1], repeat=3)))
    proxies = []
    detail = (
        "Light_",
        "Sconces_",
        "Sensor_",
        "Alarm_",
        "Irrigation",
        "SolarCell_",
        "Conduit_",
        "Rainwater_Clips",
        "Kitchen_Cookware",
        "Driveway_Joints",
        "Bed_Trim",
        "Garage_Door_Slats",
        "SolarConduit_",
        "PV_Riser",
        "PV_Edge",
        "PV_Corner",
        "PV_Turn",
        "Gutter_",
        "RainPipe_",
        "Drain_Returns",
        "Battery_Link",
    )
    kept = 0
    for i, n in enumerate(nodes):
        if not coll(n) or not count(n):
            continue
        name = n["name"]
        if name.startswith(
            (
                "Walk",
                "Stair_Rail_Main",
                "Floor_",
                "Interior_Walls",
                "Roof_West_Slab",
                "Site_Ground",
                "Living_CoffeeTable",
                "PV_Modules",
                "Hall_",
                "Door_Balcony",
                "Door_SkyLounge",
                "Living_Floor",
                "Garage_Car_Body",
                "FlowerBoxes_Roof_Terrace",
                "Sill_Window_",
                "Family_Lounge_Sofa",
                "MultiFunction_Lounge_Sofa",
                "Living_Rug",
            )
        ):
            kept += count(n)
            continue
        n.setdefault("extras", {})["collidable"] = False
        if name.startswith(detail):
            continue
        boxes = []
        for triangles in parts(i):
            lo = triangles.min(axis=(0, 1))
            hi = triangles.max(axis=(0, 1))
            size = hi - lo
            dim = sorted(size)
            # Keep the outline of rotated lounge seating, avoiding squared-off corners.
            if (
                len(triangles) == 428
                and name == "Bedroom_2F_C_Suite"
                and size[0] > 0.50
                and size[2] > 0.45
                and size[0] < 1
            ):
                points = triangles.reshape(-1, 3)
                directions = np.array(list(product([-1, 0, 1], repeat=3)))
                hull = np.unique(points[(points @ directions.T).argmax(axis=0)], axis=0)
                proxies.append(hull[ConvexHull(hull).simplices])
                continue
            # Thin plant leaves should not become solid walls across circulation paths.
            if (
                len(triangles) in (448, 280, 168)
                and name.startswith(("Living_Joinery", "Bedroom_", "Gallery_"))
                and size[1] > 0.45
            ):
                continue
            # Preserve exact non-convex architectural contours, including openings in room submeshes.
            if (size[1] > 1.85 and dim[2] > 1.95 and dim[1] > 1.3 and not name.startswith("Curtain")) or (
                len(triangles) > 108 and name.startswith(("Window_", "Entry_Door", "Door_", "Stair_"))
            ):
                axis = np.cross(triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0])
                flats = triangles[np.max(np.abs(axis), axis=1) > 0.008]
                if len(flats):
                    proxies.append(flats)
                continue
            if dim[2] < 0.30 or dim[1] < 0.10 and dim[2] < 0.88 or dim[0] < 0.001:
                continue
            if dim[0] < 0.016 and dim[1] < 0.15:
                continue
            boxes.append((lo, hi))
        # Fold adjacent coplanar cabinet fronts, drapery folds and rails into a single obstacle.
        merged = []
        for lo, hi in sorted(boxes, key=lambda z: -np.prod(z[1] - z[0])):
            for j, (l, h) in enumerate(merged):
                u = np.minimum(lo, l)
                v = np.maximum(hi, h)
                if (
                    np.all(hi + 0.02 >= l)
                    and np.all(h + 0.02 >= lo)
                    and (
                        np.sum((np.abs(l - lo) < 0.026) & (np.abs(h - hi) < 0.026)) >= 2
                        or np.prod(v - u) <= np.prod(h - l) * 1.04
                    )
                ):
                    merged[j] = (u, v)
                    break
            else:
                merged.append((lo, hi))
        boxes = merged
        for a, (lo, hi) in enumerate(boxes):
            if any(
                b != a
                and (np.all(lo >= l - 0.002) and np.all(hi <= h + 0.002))
                and (b < a or np.prod(h - l) > np.prod(hi - lo))
                for b, (l, h) in enumerate(boxes)
            ):
                continue
            solid = (lo + corners * (hi - lo))[sides]
            thin = int(np.argmin(hi - lo))
            if thin != 1 and hi[thin] - lo[thin] < 0.04:
                solid = solid[[0, 1] if thin == 0 else [8, 9]].copy()
                solid[:, :, thin] = (lo[thin] + hi[thin]) * 0.5
            proxies.append(solid)
    tr = np.concatenate(proxies)
    p, ix = np.unique(tr.reshape(-1, 3).round(4), axis=0, return_inverse=True)
    ix = ix.reshape(-1, 3)
    ix = ix[np.all(np.diff(np.sort(ix, axis=1), axis=1) > 0, axis=1)]
    ix = ix[np.unique(np.sort(ix, axis=1), axis=0, return_index=True)[1]]
    buf = DracoPy.encode(
        p.astype("float32"), ix.astype("uint32"), quantization_bits=18, compression_level=7
    )
    m = DracoPy.decode(buf)
    print("proxy", len(m.faces), "kept", kept, "total", kept + len(m.faces), "draco", len(buf))
    if len(m.faces) != len(ix) or len(m.points) > 65535:
        raise ValueError("Unexpected Draco index count or range.")

    def add(k, item):
        g[k].append(item)
        return len(g[k]) - 1

    v = add("bufferViews", dict(buffer=0, byteOffset=len(blob), byteLength=len(buf)))
    blob += buf + b"\0" * (-len(buf) % 4)
    a = add(
        "accessors",
        dict(
            type="VEC3",
            componentType=5126,
            count=len(m.points),
            min=m.points.min(axis=0).tolist(),
            max=m.points.max(axis=0).tolist(),
        ),
    )
    f = add("accessors", dict(type="SCALAR", componentType=5123, count=m.faces.size))
    mat = add(
        "materials",
        dict(
            name="Navigation only",
            pbrMetallicRoughness=dict(baseColorFactor=[0, 0, 0, 0], metallicFactor=0),
            alphaMode="BLEND",
        ),
    )
    mesh = add(
        "meshes",
        dict(
            name="WalkObstacles",
            primitives=[
                dict(
                    attributes={"POSITION": a},
                    indices=f,
                    material=mat,
                    mode=4,
                    extensions={
                        "KHR_draco_mesh_compression": dict(bufferView=v, attributes={"POSITION": 0})
                    },
                )
            ],
        ),
    )
    nodes[root]["children"].append(
        add("nodes", dict(mesh=mesh, name="WalkObstacles", extras=dict(walkSurface=True, pickable=False)))
    )
    g["buffers"][0]["byteLength"] = len(blob)
    j = json.dumps(g, separators=(",", ":")).encode()
    j += b" " * (-len(j) % 4)
    out = (
        struct.pack("<4sIII4s", b"glTF", 2, 28 + len(j) + len(blob), len(j), b"JSON")
        + j
        + struct.pack("<I4s", len(blob), b"BIN\0")
        + blob
    )
    output.write_bytes(out)
    print("bytes", len(out))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    bake(args.input, args.output)
