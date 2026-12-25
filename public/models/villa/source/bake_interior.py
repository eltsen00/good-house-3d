"""Rebake villa-distance.bin after moving static furniture or walls in villa.blend.

Run with Python (NumPy and SciPy) and the path to Blender as the argument:
    python bake_interior.py /path/to/blender
The viewer only needs the resulting binary. No Python is needed during the demo.
"""

import sys
from pathlib import Path
import numpy as np

# GLB metres, +Y up. Match SIZE and villaClearance in InteriorShading.ts.
nx, ny, nz = 384, 256, 320
origin = np.array([8.0, 0.25, 6.666667])
scale = 24


def voxelize(output):
    import bpy
    from mathutils import Vector

    grid = np.zeros((nz, ny, nx), dtype=np.uint8)
    dg = bpy.context.evaluated_depsgraph_get()

    def sample(t):
        # Bisect the longest edge until vertex spacing is below a voxel.
        while len(t):
            p = t.reshape(-1, 3).astype(np.int32)
            x, y, z = p.T
            m = (x >= 0) & (x < nx) & (y >= 0) & (y < ny) & (z >= 0) & (z < nz)
            grid[z[m], y[m], x[m]] = 1
            d = t - t[:, [1, 2, 0]]
            sq = np.einsum("ijk,ijk->ij", d, d)
            keep = sq.max(axis=1) > 0.81
            if not keep.any():
                break
            k = sq[keep].argmax(axis=1)
            tr = t[keep]
            idx = np.arange(len(k))
            a, b, c = tr[idx, k], tr[idx, (k + 1) % 3], tr[idx, (k + 2) % 3]
            mid = (a + b) * 0.5
            t = np.concatenate([np.stack([a, mid, c], 1), np.stack([mid, b, c], 1)])

    for o in bpy.context.scene.objects:
        if o.type != "MESH" or o.get("walkSurface") or o.hide_render:
            continue
        if o.parent and o.parent.name in ["Site_Root", "SolarPanel_Roof"]:
            continue
        if o.name.startswith(
            (
                "Garden",
                "Site_",
                "Roof_Terrace_Lounge",
                "Rain",
                "Walk",
                "PV_",
                "Irrigation",
                "Planting_",
                "Driveway_",
                "Sedan_",
                "Solar",
                "Gutter",
            )
        ):
            continue
        if min((o.matrix_world @ Vector(v)).z for v in o.bound_box) > 10.21:
            continue
        mesh = o.evaluated_get(dg).data
        mesh.calc_loop_triangles()
        v = np.empty((len(mesh.vertices), 3), np.float32)
        mesh.vertices.foreach_get("co", v.ravel())
        mat = np.array(o.matrix_world)
        v = (v @ mat[:3, :3].T + mat[:3, 3])[:, [0, 2, 1]]
        v[:, 2] *= -1
        v = ((v + origin) * scale).astype(np.float32)
        ix = np.empty((len(mesh.loop_triangles), 3), np.int32)
        mesh.loop_triangles.foreach_get("vertices", ix.ravel())
        opaque = np.array(["glass" not in m.name.lower() for m in mesh.materials])
        if opaque.size and not opaque.all():
            slots = np.empty(len(ix), np.int32)
            mesh.loop_triangles.foreach_get("material_index", slots)
            ix = ix[opaque[slots]]
        for a in range(0, len(ix), 2048):
            sample(v[ix[a : a + 2048]])

    grid.tofile(output)


def bake(blender):
    import gzip
    import subprocess
    from tempfile import TemporaryDirectory
    from scipy.ndimage import distance_transform_edt, gaussian_filter

    script = Path(__file__).resolve()
    model = script.with_name("villa.blend")
    target = script.parents[3] / "textures" / "villa" / "villa-distance.bin"
    with TemporaryDirectory() as folder:
        voxels = Path(folder) / "opaque.bin"
        subprocess.run(
            [
                blender,
                "-b",
                str(model),
                "--python-exit-code",
                "1",
                "-P",
                str(script),
                "--",
                str(voxels),
            ],
            check=True,
        )
        surface = np.fromfile(voxels, dtype=np.uint8).reshape((nz, ny, nx))
    # Account for partially filled boundary voxels before quantizing the first metre.
    distance = distance_transform_edt(surface == 0).astype(np.float32)
    smooth = gaussian_filter(distance, 0.675)
    data = np.rint(np.minimum(1, (smooth + 0.33) / scale) * 255).astype(np.uint8)
    with target.open("wb") as file:
        with gzip.GzipFile(fileobj=file, mode="wb", compresslevel=6, mtime=0) as stream:
            stream.write(data)


if __name__ == "__main__":
    if "bpy" in sys.modules and "--" in sys.argv:
        voxelize(sys.argv[sys.argv.index("--") + 1])
    elif len(sys.argv) == 2:
        bake(sys.argv[1])
    else:
        raise SystemExit(__doc__)
