"""Blender background build. Runtime frame is X left, Y up, Z forward (metres)."""

import json
import math
from collections import defaultdict
from math import copysign, cos, pi, sin, tau
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public/models"
OUT.mkdir(exist_ok=True, parents=True)
palette = dict(
    M_Livery="14969c",
    M_Accent="f9e52e",
    M_Secondary="151923",
    M_Helmet="ffeb00",
    M_TCam="ffd52d",
    M_TyreWall="eabd32",
    M_TyreTread="25252a",
    M_Carbon="181d24",
    M_Suit="106460",
    M_Visor="133569",
    M_White="eeeef4",
    M_Dark="090a0e",
    M_Rim="444850",
    M_Silver="aebdc3",
    M_RainLight="ef1422",
    M_Display="142134",
    M_Glass="427397",
    M_Stone="d9bb95",
)
M, A, B, C, T, H = (
    "M_Livery",
    "M_Accent",
    "M_Secondary",
    "M_Carbon",
    "M_TyreTread",
    "M_Helmet",
)
R, W, K, S = "M_Rim", "M_White", "M_Dark", "M_Silver"


def reset():
    global geos, pivots, materials, tag
    bpy.ops.wm.read_factory_settings(use_empty=True)
    geos = defaultdict(lambda: [[], [], [], []])
    materials = {}
    pivots = {}
    tag = "body"


def material(key):
    if key in materials:
        return materials[key]
    m = bpy.data.materials.new(key)
    m.use_nodes = True
    p = m.node_tree.nodes.get("Principled BSDF")
    v = palette.get(key, key)
    p.inputs["Base Color"].default_value = tuple(
        (int(v[i : i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4)
    ) + (1,)
    p.inputs["Metallic"].default_value = (
        0.7 if key in [S, R, "M_Visor", "M_Glass"] else 0.25 if key in (M, A, B) else 0
    )
    p.inputs["Roughness"].default_value = (
        0.85
        if key in (T, K, "M_Stone")
        else 0.22
        if key in (M, B, H, "M_Visor")
        else 0.46
    )
    materials[key] = m
    return m


def group(name, x=0, y=0, z=0, parent=None):
    global tag
    tag = name
    pivots[name] = (Vector((x, y, z)), parent)


def frame(p):
    return (p[0], -p[2], p[1])


def add(mat, pts, faces, smooth=False):
    v, f, colors, shade = geos[tag]
    start = len(v)
    v.extend([frame(p) for p in pts])
    for face in faces:
        f.append([start + i for i in face])
        colors.append(mat)
        shade.append(smooth)


def save(name):
    nodes = {}
    for obj, (pivot, parent) in pivots.items():
        v, f, c, shade = geos[obj]
        mesh = None
        if v:
            mesh = bpy.data.meshes.new(obj)
            mesh.from_pydata(v, [], f)
            slots = list(dict.fromkeys(c))
            for key in slots:
                mesh.materials.append(material(key))
            for p, k, sm in zip(mesh.polygons, c, shade):
                p.material_index = slots.index(k)
                p.use_smooth = sm
            mesh.transform(
                __import__("mathutils").Matrix.Translation(-Vector(frame(pivot)))
            )
            bm = bmesh.new()
            bm.from_mesh(mesh)
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
            bm.to_mesh(mesh)
            bm.free()
            mesh.update()
        ob = bpy.data.objects.new(obj, mesh)
        bpy.context.collection.objects.link(ob)
        if parent:
            ob.parent = nodes[parent]
        ob.location = frame(pivot - pivots[parent][0] if parent else pivot)
        nodes[obj] = ob
    bpy.ops.export_scene.gltf(
        filepath=str(OUT / (name + ".glb")),
        export_format="GLB",
        export_yup=True,
        export_cameras=False,
        export_lights=False,
        export_animations=False,
    )
    print("exported", name, sum(len(g[1]) for g in geos.values()), "faces")


def loft(m, rings, smooth=True, cap=True):
    n = len(rings[0])
    j = len(rings) - 1
    fs = [
        (k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i)
        for k in range(j)
        for i in range(n)
    ]
    if cap:
        fs.extend([tuple(range(n - 1, -1, -1)), tuple(j * n + i for i in range(n))])
    add(m, [p for row in rings for p in row], fs, smooth)


def box(m, x, y, z, w, h, d, bevel=0):
    b = min(bevel, w * 0.45, h * 0.45, d * 0.45)

    def ring(Y, r):
        l = w / 2 - r
        q = d / 2 - r
        e = b * 0.7 if r else b
        p = (
            [(-l, -q), (l, -q), (l, q), (-l, q)]
            if not b
            else [
                (-l + e, -q),
                (l - e, -q),
                (l, -q + e),
                (l, q - e),
                (l - e, q),
                (-l + e, q),
                (-l, q - e),
                (-l, -q + e),
            ]
        )
        return [(x + a, Y, z + c) for a, c in p]

    loft(
        m,
        [
            ring(y - h / 2, b * 0.55),
            ring(y - h / 2 + b, 0),
            ring(y + h / 2 - b, 0),
            ring(y + h / 2, b * 0.55),
        ]
        if b
        else [ring(y - h / 2, 0), ring(y + h / 2, 0)],
        False,
    )


def beam(m, a, b, r, r2=None, seg=8):
    a = Vector(a)
    b = Vector(b)
    t = (b - a).normalized()
    u = t.cross(Vector((0, 1, 0) if abs(t.y) < 0.96 else (0, 0, 1))).normalized()
    v = t.cross(u)
    loft(
        m,
        [
            [p + (u * cos(theta) + v * sin(theta)) * rad for theta in angles(seg)]
            for p, rad in [(a, r), (b, r if r2 is None else r2)]
        ],
    )


def angles(n):
    return [tau * j / n for j in range(n)]


def signpow(a, p):
    return copysign(abs(a) ** p, a)


def blade(m, edge, dx):
    """Thin, sharp carbon sheet. The front and back faces follow one profile."""
    pts = list(map(Vector, edge))
    delta = Vector(dx) * 0.5
    n = len(pts)
    faces = [tuple(range(n - 1, -1, -1)), tuple(range(n, 2 * n))]
    faces += [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
    add(m, [a - delta for a in pts] + [a + delta for a in pts], faces)


def interpolate_sections(rows, steps=3):
    result = []
    for i, b in enumerate(rows[:-1]):
        a = rows[max(0, i - 1)]
        c = rows[i + 1]
        d = rows[min(len(rows) - 1, i + 2)]
        for j in range(steps):
            f = j / steps
            result.append(
                tuple(
                    B
                    + 0.5
                    * f
                    * (
                        C
                        - A
                        + f * (2 * A - 5 * B + 4 * C - D + f * (3 * (B - C) + D - A))
                    )
                    for A, B, C, D in zip(a, b, c, d)
                )
            )
    return result + [rows[-1]]


def shell(m, sections, n=24, p=0.68):
    # A denser silhouette and tangent-continuous engine cover in close views.
    if refined and len(sections) > 3:
        sections = interpolate_sections(sections, 4)
        n = max(n, 36)
    # x centre, y centre, z station, local half-width, local half-height
    loft(
        m,
        [
            [
                (x + rx * signpow(cos(t), p), y + ry * signpow(sin(t), p), z)
                for t in angles(n)
            ]
            for x, y, z, rx, ry in sections
        ],
    )


def lathe(m, x, y, z, profile, n=44):
    loft(
        m,
        [
            [(x + dx, y + rad * cos(t), z + rad * sin(t)) for t in angles(n)]
            for dx, rad in profile
        ],
        True,
        False,
    )


def path(m, pts, r):
    pts = list(map(Vector, pts))
    rings = []
    for j, p in enumerate(pts):
        t = (pts[min(j + 1, len(pts) - 1)] - pts[max(j - 1, 0)]).normalized()
        u = t.cross(Vector((0, 1, 0))).normalized()
        v = t.cross(u)
        rings.append([p + r * (cos(a) * u + sin(a) * v) for a in angles(12)])
    loft(m, rings)


def racecar(high):
    global refined
    refined = high
    reset()
    group("body")
    # Split keel, floor, diffuser and a tapered carbon survival cell.
    box(C, 0, 0.078, -0.196, 1.53, 0.057, 2.55, 0.021)
    box(K, 0, 0.052, -0.05, 0.355, 0.025, 2.98)
    shell(
        C,
        [
            (0, 0.20, -2.12, 0.475, 0.012),
            (0, 0.145, -1.82, 0.49, 0.021),
            (0, 0.104, -1.56, 0.51, 0.024),
            (0, 0.089, -1.28, 0.56, 0.025),
        ],
        12,
        0.4,
    )
    # Convergent throat and open exit. The old solid cap hides vane depth.
    for i in range(-4, 5):
        k = abs(i) / 4
        edge = [
            (i * width, h + 0.022 * k * k, z)
            for width, h, z in [
                (0.098, 0.052, -1.47),
                (0.105, 0.105, -1.76),
                (0.112, 0.211, -2.065),
                (0.114, 0.188, -2.149),
                (0.114, 0.067, -2.124),
                (0.105, 0.035, -1.7),
            ]
        ]
        blade(C, edge, (0.009, 0, 0))
    for h, z in [(0.204, -2.122), (0.22, -2.084), (0.244, -2.062)]:
        beam(R, (-0.458, h, z), (0.458, h, z), 0.005)
    shell(
        M,
        [
            (0, 0.32, -1.89, 0.132, 0.09),
            (0, 0.34, -1.34, 0.253, 0.21),
            (0, 0.38, -0.54, 0.34, 0.278),
            (0, 0.376, 0.2, 0.335, 0.265),
            (0, 0.423, 0.64, 0.28, 0.218),
            (0, 0.457, 1.19, 0.227, 0.165),
            (0, 0.437, 1.73, 0.19, 0.132),
            (0, 0.378, 2.06, 0.125, 0.111),
            (0, 0.254, 2.39, 0.086, 0.063),
            (0, 0.22, 2.43, 0.073, 0.04),
        ],
    )
    # Engine cowling, fin, intake throat, contrasting spine.
    shell(
        B,
        [
            (0, 0.48, -1.82, 0.08, 0.07),
            (0, 0.54, -1.31, 0.154, 0.18),
            (0, 0.655, -0.93, 0.213, 0.244),
            (0, 0.737, -0.592, 0.184, 0.291),
            (0, 0.775, -0.343, 0.157, 0.264),
            (0, 0.8, -0.285, 0.12, 0.21),
        ],
    )
    shell(
        M,
        [
            (0, 0.548, -1.77, 0.018, 0.032),
            (0, 0.671, -1.48, 0.02, 0.106),
            (0, 0.782, -0.795, 0.026, 0.138),
            (0, 0.877, -0.55, 0.034, 0.115),
        ],
        10,
    )
    shell(
        M,
        [
            (0, 0.925, -0.678, 0.097, 0.066),
            (0, 0.96, -0.438, 0.166, 0.121),
            (0, 0.962, -0.282, 0.153, 0.115),
        ],
    )
    shell(K, [(0, 0.958, -0.278, 0.133, 0.093), (0, 0.958, -0.271, 0.125, 0.086)])
    beam(C, (0, 0.871, -0.265), (0, 1.04, -0.265), 0.009)

    # Steel-edged exhaust, gearbox, rain light cassette and heat shield.
    def tail_ring(mat, y, rings, x=0, n=32):
        loft(
            mat,
            [
                [(x + cos(a) * r, y + sin(a) * r, z) for a in angles(n)]
                for z, r in rings
            ],
            True,
            False,
        )

    tail_ring(
        R,
        0.485,
        [
            (-1.54, 0.076),
            (-1.978, 0.071),
            (-2.106, 0.064),
            (-2.112, 0.064),
            (-2.114, 0.06),
            (-2.11, 0.058),
        ],
    )
    tail_ring(
        K, 0.485, [(-2.11, 0.058), (-2.075, 0.057), (-1.982, 0.059), (-1.975, 0.0001)]
    )
    tail_ring(S, 0.485, [(-2.107, 0.0645), (-2.112, 0.065), (-2.115, 0.0595)])
    for z in [-2.005, -2.071]:
        tail_ring("766250", 0.485, [(z, 0.071), (z - 0.005, 0.072), (z - 0.009, 0.071)])
    box(C, 0, 0.328, -1.891, 0.325, 0.168, 0.4, 0.052)
    box(C, 0, 0.296, -2.105, 0.136, 0.171, 0.093, 0.017)
    box(R, 0, 0.296, -2.15, 0.11, 0.145, 0.015, 0.006)
    box(K, 0, 0.296, -2.159, 0.104, 0.139, 0.008)
    for j in range(6):
        box("M_RainLight", 0, 0.241 + j * 0.022, -2.164, 0.087, 0.014, 0.004, 0.002)
    for side in [-1, 1]:
        x = side * 0.093
        beam(C, (x, 0.306, -2.064), (x, 0.424, -1.958), 0.022)
        if high:
            tail_ring(
                R, 0.441, [(-1.905, 0.023), (-2.01, 0.024), (-2.015, 0.018)], x, 16
            )
            beam(K, (x, 0.441, -2.013), (x, 0.441, -2.018), 0.017, seg=16)
            for j in range(6):
                beam(
                    R,
                    (side * 0.044, 0.239 + j * 0.022, -2.164),
                    (side * 0.044, 0.239 + j * 0.022, -2.168),
                    0.003,
                )
    for j in range(6):
        box(R, 0, 0.592, -1.025 - j * 0.075, 0.347 - 0.019 * j, 0.014, 0.036)
    for side in (-1, 1):
        x = lambda a: side * a
        shell(
            M,
            [
                (x(0.247), 0.255, -1.44, 0.09, 0.074),
                (x(0.358), 0.29, -1.17, 0.185, 0.1),
                (x(0.395), 0.311, -0.94, 0.27, 0.132),
                (x(0.495), 0.347, -0.51, 0.319, 0.157),
                (x(0.528), 0.386, -0.08, 0.333, 0.166),
                (x(0.523), 0.46, 0.29, 0.339, 0.138),
                (x(0.506), 0.51, 0.514, 0.309, 0.091),
                (x(0.50), 0.531, 0.59, 0.263, 0.063),
            ],
            22,
            0.56,
        )
        shell(
            K,
            [
                (x(0.525), 0.495, 0.567, 0.244, 0.072),
                (x(0.523), 0.498, 0.602, 0.218, 0.052),
            ],
            16,
            0.53,
        )
        shell(
            A,
            [
                (x(0.429), 0.389, -1.08, 0.041, 0.014),
                (x(0.625), 0.46, -0.704, 0.077, 0.019),
                (x(0.739), 0.519, -0.228, 0.07, 0.021),
                (x(0.753), 0.567, 0.253, 0.063, 0.023),
                (x(0.664), 0.591, 0.545, 0.087, 0.013),
            ],
            12,
        )
        shell(
            B,
            [
                (x(0.612), 0.129, -1.268, 0.065, 0.03),
                (x(0.733), 0.157, -0.75, 0.117, 0.047),
                (x(0.767), 0.164, 0.195, 0.132, 0.057),
                (x(0.768), 0.196, 0.77, 0.079, 0.11),
            ],
            12,
        )
        # Rolled floor lip, diffuser inlets and notched side rails.
        shell(
            C,
            [
                (x(0.695), 0.084, -1.36, 0.055, 0.019),
                (x(0.796), 0.097, -1.17, 0.076, 0.018),
                (x(0.837), 0.095, -0.26, 0.054, 0.016),
                (x(0.836), 0.081, 0.57, 0.067, 0.017),
                (x(0.784), 0.082, 0.86, 0.089, 0.018),
            ],
            12,
            0.48,
        )
        path(
            A,
            [
                (x(0.754), 0.094, -1.31),
                (x(0.859), 0.098, -1.145),
                (x(0.885), 0.092, 0.66),
            ],
            0.005,
        )
        if high:
            for j in range(5):
                a = 0.66 - j * 0.101
                blade(
                    C,
                    [
                        (x(0.824), 0.096, a - 0.198),
                        (x(0.883), 0.119, a - 0.105),
                        (x(0.887), 0.205, a),
                        (x(0.853), 0.159, a + 0.007),
                    ],
                    (0.009, 0, 0),
                )
            for j in range(4):
                a = -1.254 + j * 0.127
                blade(
                    C,
                    [
                        (x(0.85), 0.098, a),
                        (x(0.893), 0.133, a + 0.052),
                        (x(0.89), 0.148, a + 0.12),
                        (x(0.822), 0.102, a + 0.151),
                    ],
                    (0.008, 0, 0),
                )
            for z in [-0.81, -0.46, -0.16, 0.075, 0.25]:
                beam(R, (x(0.814), 0.096, z), (x(0.823), 0.167, z - 0.036), 0.006)
        # Side fences, front wing endplate, rear suspension shrouds.
        blade(
            B,
            [
                (x(0.87), h, z)
                for h, z in [
                    (0.077, 0.545),
                    (0.229, 0.593),
                    (0.38, 0.799),
                    (0.298, 0.908),
                    (0.104, 0.935),
                ]
            ],
            (0.024, 0, 0),
        )
        blade(
            M,
            [
                (x(0.902), h, z)
                for h, z in [
                    (0.042, 1.9),
                    (0.239, 1.929),
                    (0.313, 2.021),
                    (0.297, 2.27),
                    (0.211, 2.39),
                    (0.115, 2.426),
                    (0.061, 2.408),
                ]
            ],
            (0.033, 0, 0),
        )
        path(
            A,
            [
                (x(0.902), h, z)
                for h, z in [
                    (0.239, 1.929),
                    (0.313, 2.021),
                    (0.297, 2.27),
                    (0.211, 2.39),
                ]
            ],
            0.009,
        )
        if high:
            for i in range(3):
                beam(
                    R,
                    (x(0.918), 0.088, 1.95 + i * 0.192),
                    (x(0.924), 0.088, 1.95 + i * 0.192),
                    0.006,
                )
            for dz in [0, 0.078]:
                path(
                    C,
                    [
                        (x(0.772), 0.159, 2.14 + dz),
                        (x(0.823), 0.192, 2.111 + dz),
                        (x(0.889), 0.22, 2.056 + dz),
                    ],
                    0.009,
                )
        box(C, x(0.906), 0.055, 2.155, 0.102, 0.021, 0.52)
        for pos in [1.695, -1.695]:
            for h in [0.219, 0.433]:
                for dz in [-0.297, 0.297]:
                    beam(
                        C,
                        (x(0.183), h + 0.036, pos + dz),
                        (x(0.747), h, pos),
                        0.023,
                        0.015,
                    )
            beam(
                C,
                (x(0.192), 0.534, pos - 0.094),
                (x(0.737), 0.236, pos + 0.03),
                0.022,
                0.014,
            )
            beam(
                C, (x(0.169), 0.347, pos + 0.126), (x(0.73), 0.317, pos + 0.053), 0.015
            )
            lathe(K, x(0.69), 0.354, pos, [(-0.048, 0.178), (0.048, 0.178)], 20)
        beam(C, (x(0.206), 0.556, 0.52), (x(0.523), 0.684, 0.401), 0.017)
        beam(C, (x(0.481), 0.58, 0.56), (x(0.569), 0.666, 0.424), 0.014)
        box(M, x(0.557), 0.694, 0.418, 0.216, 0.092, 0.117, 0.035)
        box("M_Visor", x(0.554), 0.699, 0.357, 0.17, 0.058, 0.01, 0.004)
        shell(
            B,
            [
                (x(0.564), 0.687, -2.187, 0.027, 0.207),
                (x(0.557), 0.644, -2.042, 0.037, 0.265),
                (x(0.544), 0.633, -1.776, 0.024, 0.261),
            ],
            12,
            0.38,
        )
        blade(
            A,
            [
                (x(0.584), h, z)
                for h, z in [
                    (0.862, -2.18),
                    (0.885, -2.162),
                    (0.878, -1.802),
                    (0.841, -1.796),
                    (0.858, -2.08),
                ]
            ],
            (0.016, 0, 0),
        )
        if high:
            for z in [-2.149, -2.074, -1.927, -1.842]:
                for h in [0.692, 0.843]:
                    beam(R, (x(0.573), h, z), (x(0.596), h, z), 0.006, seg=8)
            for j in range(4):
                path(
                    C,
                    [
                        (x(0.568), 0.424 + j * 0.029, -1.884),
                        (x(0.578), 0.49 + j * 0.029, -2.06),
                        (x(0.576), 0.55 + j * 0.029, -2.16),
                    ],
                    0.006,
                )
            for pos in [1.695, -1.695]:
                for h in [0.22, 0.435]:
                    beam(
                        R,
                        (x(0.206), h + 0.036, pos - 0.283),
                        (x(0.256), h + 0.032, pos - 0.253),
                        0.026,
                        0.023,
                    )
                    beam(
                        C,
                        (x(0.61), h + 0.002, pos - 0.066),
                        (x(0.699), h, pos - 0.029),
                        0.021,
                        0.03,
                    )
                beam(R, (x(0.375), 0.346, pos), (x(0.662), 0.346, pos), 0.018, 0.025)
                beam(C, (x(0.651), 0.22, pos), (x(0.651), 0.47, pos), 0.041, 0.023)

        box("M_RainLight", x(0.566), 0.645, -2.19, 0.022, 0.13, 0.016)
        for dz in [-0.073, 0.073]:
            beam(
                C,
                (x(0.123), 0.232, -1.794 + dz),
                (x(0.106), 0.782, -1.982 + dz),
                0.026,
                0.021,
            )
        if high:
            for j in range(9):
                box(C, x(0.686), 0.126, 0.694 - j * 0.077, 0.165, 0.02, 0.014)
            for j in range(7):
                beam(
                    K,
                    (x(0.303), 0.592 - 0.017 * j, -0.453 - 0.067 * j),
                    (x(0.522), 0.505 - 0.015 * j, -0.534 - 0.068 * j),
                    0.01,
                )
            for z in [1.15, 1.25]:
                beam(K, (x(0.021), 0.604, z), (x(0.021), 0.762, z - 0.032), 0.004)
            path(
                A,
                [
                    (x(0.184), 0.482, 1.77),
                    (x(0.23), 0.537, 1.133),
                    (x(0.283), 0.563, 0.688),
                ],
                0.013,
            )

    # Cambered wing sections swept back at the outer ends.
    def foil(mat, z, y, width, chord, rise, sweep):
        rows = []
        for f in [-1, -0.92, -0.66, -0.3, 0, 0.3, 0.66, 0.92, 1]:
            yy = y + f * f * rise
            zz = z - sweep * abs(f) ** 1.5
            rows.append(
                [
                    (f * width, yy + dy, zz + dz * chord)
                    for dz, dy in [
                        (0.5, 0),
                        (0.35, 0.014),
                        (-0.1, 0.032),
                        (-0.48, 0.068),
                        (-0.52, 0.042),
                        (-0.22, 0.006),
                        (0.36, -0.014),
                    ]
                ]
            )
        loft(mat, rows, False)

    foil(C, 2.337, 0.079, 0.893, 0.364, 0.038, 0.103)
    foil(M, 2.122, 0.122, 0.891, 0.229, 0.061, 0.05)
    if high:
        foil(C, 1.999, 0.169, 0.885, 0.147, 0.077, 0.051)
        for k in [-1, 1]:
            for a in [0.184, 0.472, 0.795]:
                blade(
                    R,
                    [
                        (k * a, h + a * a * 0.066, z)
                        for h, z in [
                            (0.13, 2.254),
                            (0.154, 2.238),
                            (0.215, 2.006),
                            (0.185, 2.01),
                        ]
                    ],
                    (0.008, 0, 0),
                )
    foil(C, -1.976, 0.65, 0.553, 0.329, 0.028, 0.049)
    foil(M, -1.963, 0.731, 0.553, 0.288, 0.027, 0.052)
    foil(B, -2.003, 0.4, 0.509, 0.185, 0.019, 0)
    group("rw_flap", 0, 0.831, -2.035)
    loft(
        B,
        [
            [
                (u, h + u * u * 0.024, z)
                for h, z in [
                    (0.78, -2.116),
                    (0.905, -2.119),
                    (0.908, -2.09),
                    (0.882, -2.022),
                    (0.842, -1.981),
                    (0.789, -1.961),
                    (0.773, -1.98),
                    (0.801, -2.048),
                ]
            ]
            for u in [-0.553, -0.33, 0, 0.33, 0.553]
        ],
        False,
    )
    for j in range(2):
        path(
            A if j == 0 else C,
            [
                (u, 0.907 + u * u * 0.024, -2.114 + j * 0.019)
                for u in [-0.551, -0.33, 0, 0.33, 0.551]
            ],
            0.006,
        )

    for i in [-1, 1]:
        box(C, i * 0.488, 0.812, -2.125, 0.008, 0.05, 0.009)
    group("tcam_housing", 0, 1.111, -0.423)
    box("M_TCam", 0, 1.116, -0.419, 0.317, 0.056, 0.094, 0.022)
    box(K, 0, 1.083, -0.413, 0.072, 0.071, 0.076, 0.018)
    beam(K, (0, 1.114, -0.358), (0, 1.114, -0.342), 0.019)
    if high:
        for direction in [-1, 1]:
            beam(
                K,
                (direction * 0.13, 1.115, -0.461),
                (direction * 0.13, 1.115, -0.474),
                0.015,
                seg=16,
            )
        beam(K, (0, 1.114, -0.453), (0, 1.114, -0.481), 0.024, seg=16)
        beam("M_Visor", (0, 1.114, -0.481), (0, 1.114, -0.483), 0.017, seg=16)
        beam(R, (0, 1.142, -0.402), (0, 1.168, -0.402), 0.003)
    group("halo")
    shell(
        K,
        [
            (0, 0.609, -0.297, 0.205, 0.064),
            (0, 0.607, 0.005, 0.249, 0.062),
            (0, 0.609, 0.399, 0.219, 0.061),
            (0, 0.642, 0.558, 0.173, 0.026),
        ],
    )
    for sn, side in [("L", 1), ("R", -1)]:
        hoop = [
            (side * 0.286, 0.65, -0.275),
            (side * 0.304, 0.951, -0.095),
            (side * 0.298, 0.981, 0.243),
        ]
        hoop += [
            (side * 0.298 * cos(a), 0.981 - 0.029 * sin(a), 0.243 + 0.395 * sin(a))
            for a in [pi * j / 24 for j in range(1, 13)]
        ]
        path(B, hoop, 0.021)
        path(A, [(x, y + 0.018, z) for x, y, z in hoop[1:]], 0.0065)
        beam(C, (side * 0.298, 0.585, 0.004), (side * 0.3, 0.949, 0.037), 0.023, 0.019)
    beam(C, (0, 0.641, 0.694), (0, 0.952, 0.638), 0.016, 0.010)
    for k in [-1, 1]:
        for j in range(3):
            beam(
                R,
                (k * 0.298, 0.936, 0.144 + j * 0.024),
                (k * 0.298, 0.951, 0.144 + j * 0.024),
                0.006,
            )
    group("driver_helmet", 0, 0.789, -0.03)
    for low, high_r, mat in [
        (-1.49, -0.61, B),
        (-0.61, -0.38, H),
        (-0.38, -0.29, W),
        (-0.29, 0.25, "M_Visor"),
        (0.25, 0.36, K),
        (0.36, 0.49, A),
        (0.49, 0.55, W),
        (0.55, 1.56, H),
    ]:
        loft(
            mat,
            [
                [
                    (
                        0.151 * cos(t) * cos(a),
                        0.786 + 0.168 * sin(a),
                        -0.047 + 0.176 * sin(t) * cos(a),
                    )
                    for t in angles(32)
                ]
                for a in [low, (low + high_r) / 2, high_r]
            ],
            True,
            False,
        )
    group("steering_wheel", 0, 0.699, 0.355)
    box(C, 0, 0.696, 0.36, 0.305, 0.176, 0.052, 0.021)
    box("M_Display", 0, 0.703, 0.331, 0.16, 0.096, 0.009)
    for side in [-1, 1]:
        box(K, 0.144 * side, 0.687, 0.347, 0.046, 0.18, 0.067, 0.021)
        box("M_Suit", 0.163 * side, 0.681, 0.31, 0.065, 0.133, 0.072, 0.025)
        beam(C, (0.091 * side, 0.604, 0.335), (0.155 * side, 0.645, 0.343), 0.018)
        for j in range(4):
            beam(
                "M_Suit",
                (0.133 * side, 0.638 + 0.023 * j, 0.3),
                (0.164 * side, 0.638 + 0.023 * j, 0.309),
                0.013,
            )
        beam(
            R, (0.099 * side, 0.641, 0.318), (0.099 * side, 0.641, 0.333), 0.022, seg=14
        )
        beam(
            A, (0.099 * side, 0.641, 0.314), (0.099 * side, 0.641, 0.318), 0.011, seg=10
        )
        for j, m in enumerate([A, W, "M_RainLight", "M_TCam"]):
            beam(
                m,
                (side * (0.104 + 0.019 * (j % 2)), 0.672 + (j // 2) * 0.04, 0.32),
                (side * (0.104 + 0.019 * (j % 2)), 0.672 + (j // 2) * 0.04, 0.329),
                0.008,
            )
    for i in range(13):
        box(
            ["149e63", "M_TCam", "M_RainLight"][i // 5],
            (i - 6) * 0.012,
            0.771,
            0.33,
            0.009,
            0.008,
            0.006,
        )
    for node, p in {
        "cam_cockpit": (0, 0.819, 0.102),
        "cam_tcam": (0, 1.139, -0.302),
        "cam_nose": (0, 0.471, 2.14),
        "cam_rear": (0, 1.08, -0.655),
    }.items():
        group(node, *p)
    for front in [True, False]:
        for side in [-1, 1]:
            code = ("F" if front else "R") + ("L" if side > 0 else "R")
            x, y, z = (
                (0.805 if front else 0.787) * side,
                0.354,
                1.695 if front else -1.695,
            )
            half = 0.135 if front else 0.162
            if front:
                group("steer_" + code, x, y, z)
            group("wheel_" + code, x, y, z, "steer_" + code if front else None)

            def wheel(m, profile):
                lathe(
                    m,
                    x,
                    y,
                    z,
                    [(side * xx, r) for xx, r in profile],
                    72 if high else 20,
                )

            wheel(
                T,
                [
                    (-half, 0.18),
                    (-half - 0.003, 0.267),
                    (-half, 0.315),
                    (-half + 0.01, 0.339),
                    (-half + 0.032, 0.352),
                    (-half + 0.07, 0.354),
                    (half - 0.07, 0.354),
                    (half - 0.032, 0.352),
                    (half - 0.01, 0.341),
                    (half, 0.322),
                    (half + 0.004, 0.27),
                    (half, 0.207),
                ],
            )

            # Brake heat shroud, recessed centre bell and rolled beadlock rim lip.
            def face(m, profile):
                wheel(m, [(half + off, rad) for off, rad in profile])

            face(K, [(-0.014, 0.224), (-0.045, 0.204), (-0.05, 0.061), (-0.045, 0.003)])
            face(
                C,
                [
                    (-0.052, 0.214),
                    (-0.023, 0.219),
                    (0.006, 0.221),
                    (0.008, 0.229),
                    (0.005, 0.232),
                    (-0.006, 0.232),
                ],
            )
            face(R, [(0.005, 0.228), (0.008, 0.228), (0.008, 0.232), (0.003, 0.235)])
            face("M_TyreWall", [(0.005, 0.300), (0.0055, 0.305)])
            face(R, [(-0.021, 0.057), (0.019, 0.055), (0.021, 0.049), (0.023, 0.04)])
            face(
                K,
                [
                    (0.019, 0.045),
                    (0.029, 0.04),
                    (0.033, 0.037),
                    (0.033, 0.019),
                    (0.028, 0.006),
                ],
            )
            if high:
                face(
                    R,
                    [(-0.019, 0.20), (-0.006, 0.205), (-0.004, 0.208), (-0.005, 0.212)],
                )
                face(S, [(0.008, 0.227), (0.009, 0.2285)])
                face(C, [(0.004, 0.236), (0.005, 0.239)])
                face("M_TyreWall", [(0.006, 0.241), (0.006, 0.244)])
                face(T, [(0.001, 0.318), (0.002, 0.32), (0.001, 0.321)])
                # Swept forged wheel spokes and countersunk hub bolts.
                for angle in angles(10):

                    def polar(off, r, a):
                        return (x + side * (half + off), y + r * cos(a), z + r * sin(a))

                    for direction in [-1, 1]:
                        pts = []
                        for off, r, shift, delta in [
                            (0.011, 0.042, 0, 0.118),
                            (0.004, 0.092, 0.042, 0.061),
                            (-0.006, 0.153, 0.10, 0.038),
                            (-0.003, 0.212, 0.158, 0.033),
                        ]:
                            a = angle + direction * shift
                            pts.append(
                                [
                                    polar(off + qx, r, a + qy * delta)
                                    for qx, qy in [
                                        (-0.016, -1),
                                        (0.001, -1),
                                        (0.003, -0.56),
                                        (0.003, 0.56),
                                        (0.001, 1),
                                        (-0.016, 1),
                                    ]
                                ]
                            )
                        loft(R, pts, False)
                    beam(
                        S,
                        polar(0.018, 0.048, angle),
                        polar(0.023, 0.048, angle),
                        0.0033,
                        seg=6,
                    )
                    beam(
                        R,
                        polar(-0.017, 0.199, angle + 0.15),
                        polar(-0.002, 0.205, angle + 0.15),
                        0.005,
                        seg=6,
                    )
                # One locking nut, inserted axially with a hollow socket.
                loft(
                    "bb923e",
                    [
                        [polar(off, r, a) for a in angles(12)]
                        for off, r in [
                            (0.021, 0.032),
                            (0.026, 0.038),
                            (0.038, 0.037),
                            (0.043, 0.031),
                            (0.043, 0.018),
                        ]
                    ],
                    False,
                    False,
                )
                face(K, [(0.026, 0.0185), (0.043, 0.0185)])
                face(R, [(0.04, 0.017), (0.044, 0.017), (0.044, 0.014)])
                for k in [-1, 1]:
                    a = pi / 2 * k
                    beam(
                        "M_White", polar(0.007, 0.209, a), polar(0.008, 0.221, a), 0.003
                    )
    save("formula" if high else "field")


def landmarks():
    # Run the owner's original native geometry kit in a dedicated namespace.
    src = ROOT / "race/src/mesh"
    ns = {"__file__": str(src / "primitives.py")}
    for filename in ["primitives.py", "landmarks.py"]:
        exec(compile((src / filename).read_text(), str(src / filename), "exec"), ns)
    with ns["at"](42, 60):
        ns["city"]()
    reset()
    for (section, name, layer), bag in ns["bags"].items():
        node = name.split(" ")[0] + "_" + layer
        group(node)
        for f in bag.f:
            color = bag.c[f[0]]
            pts = [(bag.v[i][0], bag.v[i][2], -bag.v[i][1]) for i in f]
            add(color, pts, [tuple(range(len(f)))])
    # Curved glass panels, tapered tips, bright floor spandrels.
    group("Flame_Towers")
    for k, (x, y, h) in enumerate(
        [(-2253, -416, 180), (-2318, -358, 160), (-2182, -443, 148)]
    ):
        a = -0.46 + k * 1.06

        def floor(t):
            r = 1.02 - abs((t - 0.205) * 1.257) ** 2
            return [
                (x + cos(a) * u - sin(a) * v, 26 + t * h, -y - sin(a) * u - cos(a) * v)
                for u, v in [
                    (32 * t * t + 42 * r * cos(b), 22 * r * sin(b)) for b in angles(32)
                ]
            ]

        for j in range(53):
            loft(
                "M_Glass" if j % 4 else "396b88",
                [floor(j / 53), floor((j + 0.87) / 53)],
                True,
                False,
            )
            loft("abbfc5", [floor((j + 0.87) / 53), floor((j + 1) / 53)], False, False)
    save("boulevard")


def course():
    reset()
    group("Baku_Asphalt")
    line = json.loads((ROOT / "public/data/track.json").read_text())

    def edge(i, k):
        x, y, z, w = line[i % len(line)]
        dx, dy = [line[(i + 1) % len(line)][j] - line[i - 1][j] for j in [0, 1]]
        u = k * w / math.hypot(dx, dy)
        return x - dy * u, z, -y - dx * u

    for i in range(0, len(line), 3):
        j = (i + 3) % len(line)
        add(
            "535359", [edge(i, -1), edge(j, -1), edge(j, 1), edge(i, 1)], [(0, 1, 2, 3)]
        )
    save("course")
    bpy.ops.wm.save_as_mainfile(
        filepath=str(ROOT / ".cache" / "course.blend"), compress=True
    )


if __name__ == "__main__":
    (ROOT / ".cache").mkdir(exist_ok=True)
    racecar(True)
    racecar(False)
    course()
    landmarks()
