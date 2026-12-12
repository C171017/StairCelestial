"""blender -b --factory-startup -P blender/build_portfolio_sculptures.py

Five active portfolio sculptures. Blender -Y faces the visitor.
The original globe remains in build_sanctuary_assets.py.
"""
from math import cos, exp, sin, pi
from pathlib import Path

import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

OUT = Path(__file__).resolve().parents[1] / "public/models/sanctuary"
scene = bpy.data.scenes.new("Portfolio miniatures")
bpy.context.window.scene = scene


def finish(name, rgb, metal=0.08, roughness=0.28):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    bsdf = material.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*rgb, 1)
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Coat Weight"].default_value = 0.26
    return material


gold = finish("Champagne brass", (0.88, 0.48, 0.13), 0.78)
cream = finish("Ivory", (0.94, 0.84, 0.62))
paper = finish("Rice paper", (0.97, 0.96, 0.88), 0.02, 0.48)
black = finish("Carbon", (0.006, 0.009, 0.02))
jade = finish("Petrol enamel", (0.008, 0.125, 0.15), 0.32)
red = finish("Oxblood leather", (0.29, 0.018, 0.022))
coral = finish("Vermilion", (0.93, 0.039, 0.024))
cyan = finish("Cyan", (0.012, 0.45, 0.8))
yellow = finish("Yellow", (1.0, 0.64, 0.018))
green = finish("Malachite", (0.02, 0.31, 0.21))
parts = []


def solid(material, bevel=0):
    obj = bpy.context.object
    obj.data.materials.append(material)
    for face in obj.data.polygons:
        face.use_smooth = True
    if bevel:
        edge = obj.modifiers.new("Roundover", "BEVEL")
        edge.width = bevel
        edge.segments = 3
        obj.modifiers.new("Normals", "WEIGHTED_NORMAL").keep_sharp = True
    parts.append(obj)
    return obj


def box(pos, size, material, radius=0.02):
    bpy.ops.mesh.primitive_cube_add(size=1, location=pos)
    obj = bpy.context.object
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return solid(material, radius)


def disk(pos, r, depth, material, angle=0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, location=pos, radius=r,
                                       depth=depth, rotation=(angle, 0, 0))
    return solid(material, min(depth * 0.28, 0.016))


def bead(pos, r, material):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=r, location=pos)
    for poly in bpy.context.object.data.polygons:
        poly.use_smooth = True
    return solid(material)


def stroke(points, width, material):
    data = bpy.data.curves.new("Stroke", "CURVE")
    data.dimensions = "3D"
    data.resolution_u = 4
    data.bevel_depth = width
    data.bevel_resolution = 1
    data.use_fill_caps = True
    spline = data.splines.new("BEZIER")
    spline.bezier_points.add(len(points) - 1)
    for point, coords in zip(spline.bezier_points, points):
        point.co = coords
        point.handle_left_type = point.handle_right_type = "AUTO"
    obj = bpy.data.objects.new("Stroke", data)
    scene.collection.objects.link(obj)
    data.materials.append(material)
    parts.append(obj)
    return obj


def rotate(group, angle, axis="Y", center=(0, 0, 0)):
    origin = Matrix.Translation(center)
    transform = origin @ Matrix.Rotation(angle, 4, axis) @ origin.inverted()
    bpy.context.view_layer.update()
    for obj in group:
        obj.matrix_world = transform @ obj.matrix_world


def export(name, bake=None):
    # Bake the bends and merge by finish to minimize draw calls.
    bpy.ops.object.select_all(action="DESELECT")
    for obj in parts:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.convert(target="MESH")
    groups = {}
    for obj in bpy.context.selected_objects:
        groups.setdefault(obj.data.materials[0].name, []).append(obj)
    for label, group in groups.items():
        bpy.ops.object.select_all(action="DESELECT")
        for obj in group:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = group[0]
        if len(group) > 1:
            bpy.ops.object.join()
        group[0].name = f"{name}_{label}"
    for group in groups.values():
        group[0].select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if bake:
        bake(bpy.context.selected_objects)
    bpy.ops.export_scene.gltf(filepath=str(OUT / f"{name}.glb"), use_selection=True,
                             use_active_scene=True, export_format="GLB", export_texcoords=False, export_yup=True)
    parts.clear()


# Ria — use the companion's mochi silhouette and asymmetric bow from
# RealTimeInput's RiaMochiArt.swift. All contours below are in the XZ plane.
ink = finish("Ria ink", (0.003, 0.0025, 0.005), 0, 0.69)
satin = finish("Ria white satin", (0.98, 0.964, 1.0), 0, 0.34)
onyx = finish("Ria onyx", (0.005, 0.005, 0.009), 0.12, 0.22)
rim = finish("Ria edge", (0.033, 0.025, 0.047), 0.04, 0.46)
rim.use_backface_culling = True
for material in (ink, satin):
    material.use_backface_culling = True
    shader = material.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Coat Weight"].default_value = 0.025 if material == ink else 0.19
    shader.inputs["Specular IOR Level"].default_value = 0.1 if material == ink else 0.46


# Preserve the artwork's cool crescent and soft bow shadows under moving light.
colors = satin.node_tree.nodes.new("ShaderNodeVertexColor")
colors.layer_name = "Satin"
satin.node_tree.links.new(colors.outputs["Color"],
                          satin.node_tree.nodes["Principled BSDF"].inputs["Base Color"])


def shade_satin(mesh, bow):
    colors = mesh.color_attributes.new(name="Satin", type="FLOAT_COLOR", domain="POINT")
    for v in mesh.vertices:
        x, y, z = v.co
        n = v.normal
        # Soft reflected blue under the cheeks and contact occlusion where
        # the bow, raised brow line and inset eyes meet the curved surface.
        shade = 0.45 * max(0, 0.48*n.x - 0.88*n.z)**1.4
        if bow:
            shade += 0.52 * bow_crease(x, z)
        elif y < 0:
            shade += 0.72 * exp(-((x-0.46)/0.34)**2 - ((z-0.61)/0.145)**2)
            shade += 0.57 * exp(-((x-0.855)/0.165)**2 - ((z-0.425)/0.205)**2)
            shade += 0.37 * exp(-((abs(x)-0.49)/0.136)**2 - ((z+0.032)/0.195)**2)
            shade += 0.22 * exp(-((abs(x)-0.48)/0.16)**2 - ((z-0.255)/0.063)**2)
        shade = min(0.8, shade)
        colors.data[v.index].color = (1-shade, 1-0.96*shade, 1-0.74*shade, 1)


def contour(start, curves, steps=12):
    points = []
    a = Vector(start)
    for b, c, d in curves:
        b, c, d = Vector(b), Vector(c), Vector(d)
        for i in range(steps):
            t = i / steps
            u = 1 - t
            points.append(a*u**3 + b*(3*t*u*u) + c*(3*t*t*u) + d*t**3)
        a = d
    return points


def shell(name, vertices, faces, material, outline=0):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    solid(material)
    if material == satin:
        shade_satin(mesh, name == "Bow")
    if outline:
        # Reversed outer shell keeps the fine ink edge at any viewing angle.
        hull = [v.co + v.normal * outline for v in mesh.vertices]
        shell(name + " outline", hull, [f[::-1] for f in faces], rim)


def loft(name, rings, start, end, material, outline=0):
    count = len(rings[0])
    verts = [v for ring in rings for v in ring]
    last = len(verts) - count
    faces = []
    for j in range(count):
        k = (j + 1) % count
        faces.append((len(verts), j, k))
        for i in range(0, last, count):
            faces.append((i+j, i+count+j, i+count+k, i+k))
        faces.append((last+k, last+j, len(verts)+1))
    shell(name, verts + [start, end], faces, material, outline)


# The round cross sections flatten at the cheeks and taper into a soft base.
body_depth = 0.74
profile = contour((0, 0), [
    ((0.63, 0), (1, 0.16), (1, 0.60)),
    ((1, 0.82), (0.942, 0.905), (0.712, 0.94)),
    ((0.482, 0.975), (0.30, 1), (0, 1)),
]) + [Vector((0, 1))]
rings = []
for radius, h in profile[1:-1]:
    rings.append([(radius*cos(i*pi/32), body_depth*radius*sin(i*pi/32), 0.84-1.62*h)
                  for i in range(64)])
loft("Mochi", rings, (0, 0, 0.84), (0, 0, -0.78), satin, 0.016)


def face_y(x, z):
    h = (0.84-z)/1.62
    for (r1, h1), (r2, h2) in zip(profile, profile[1:]):
        if h1 <= h <= h2:
            r = r1 + (r2-r1)*(h-h1)/(h2-h1)
            return -body_depth * max(0, r*r-x*x)**0.5
    raise ValueError("Facial feature outside mochi")


def cushion(name, path, center, surface, depth, material, outline=0, steps=12):
    # Closed, curved volumes. Orient the first cap toward the viewer.
    center = Vector(center)
    if sum(a.x*b.y-b.x*a.y for a, b in zip(path, path[1:]+path[:1])) < 0:
        path = path[::-1]
    def vertex(p, bulge):
        return (p.x, surface(*p) - depth*bulge, p.y)
    rings = []
    for i in range(1, steps):
        angle = pi*i/steps
        rings.append([vertex(center.lerp(p, sin(angle)), cos(angle)) for p in path])
    loft(name, rings, vertex(center, 1), vertex(center, -1), material, outline)


for side in [-1, 1]:
    # Domed black eyes with a lifted lash at each outside corner.
    eye = contour((0.47, 0.19), [
        ((0.55, 0.19), (0.585, 0.10), (0.58, 0.005)),
        ((0.58, -0.12), (0.535, -0.165), (0.47, -0.165)),
        ((0.39, -0.165), (0.36, -0.12), (0.36, 0.005)),
        ((0.36, 0.10), (0.39, 0.19), (0.47, 0.19)),
    ], 6)
    cushion("Eye", [Vector((side*x, z)) for x, z in eye],
            (side*0.47, 0.012), face_y, 0.072, onyx)
    lash = stroke([(side*x, face_y(x, z)-0.012, z) for x, z in
                   [(0.53, 0.098), (0.591, 0.097), (0.613, 0.157)]], 0.035, ink)
    lash.data.splines[0].bezier_points[-1].radius = 0.13
    brow = [(side*x, face_y(x, z)-0.008, z) for x, z in
            [(0.355, 0.28), (0.47, 0.33), (0.59, 0.274)]]
    stroke(brow, 0.026, ink)
    for tip in [brow[0], brow[-1]]:
        bead(tip, 0.026, ink)

smile = contour((-0.085, -0.215), [
    ((-0.04, -0.21), (0.04, -0.21), (0.085, -0.215)),
    ((0.139, -0.216), (0.107, -0.27), (0.069, -0.34)),
    ((0.012, -0.44), (-0.012, -0.44), (-0.069, -0.34)),
    ((-0.107, -0.27), (-0.139, -0.216), (-0.085, -0.215)),
], 6)
cushion("Smile", smile, (0, -0.29), face_y, 0.024, ink)

# The two puffed loops turn back toward the head at the knot.
knot = (0.535, 0.55)
left = contour(knot, [
    ((0.64, 0.36), (0.56, 0.012), (0.36, 0.012)),
    ((0.17, 0.012), (0.012, 0.31), (0.012, 0.46)),
    ((0.012, 0.66), (0.34, 0.66), knot),
])
right = contour(knot, [
    ((0.64, 0.46), (0.72, 0.405), (0.81, 0.405)),
    ((0.93, 0.405), (0.987, 0.50), (0.987, 0.63)),
    ((0.987, 0.78), (0.91, 0.981), (0.81, 0.981)),
    ((0.69, 0.981), (0.57, 0.77), knot),
])


def bow_point(u, v):
    return Vector((0.042+1.11*u, 1.19-0.945*v))


def bow_crease(x, z):
    dx = x-0.64
    return exp(-((z-0.67+0.41*dx)/0.056)**2 - (dx/0.24)**2)


def bow_y(x, z):
    return -0.535 + 0.24*(x-0.64) + 0.096*bow_crease(x, z)


for path, center in [(left, (0.32, 0.35)), (right, (0.80, 0.655))]:
    cushion("Bow", [bow_point(*p) for p in path], bow_point(*center),
            bow_y, 0.195, satin, 0.019, 24)
kx, kz = bow_point(*knot)
bead((kx, -0.615, kz), 0.13, onyx)
# Let the nearer cheek and the projecting bow read in the settled pose.
rotate(parts, -0.245, "Z")
rotate(parts, 0.07, "X")
export("ria")

# PHI 102 — YYYY SOWATT. The paths are in the original 906 x 502
# illustration's coordinates so the glances and expressions stay in register.
lacquer = finish("Sowatt ink", (0.014, 0.011, 0.022), 0.14, 0.34)
ivory = finish("Sowatt ivory", (1.0, 0.79, 0.49), 0.02, 0.38)
pupil = finish("Sowatt pupil", (0.002, 0.0015, 0.004), 0.0, 0.56)
vermillion = finish("Sowatt seal", (0.96, 0.042, 0.009), 0.12, 0.22)
for mat in [lacquer, pupil, ivory]:
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Coat Weight"].default_value = 0.15 if mat == lacquer else 0.03
    bsdf.inputs["Specular IOR Level"].default_value = 0.27 if mat == lacquer else 0.12
ivory_shader = ivory.node_tree.nodes["Principled BSDF"]
ivory_shader.inputs["Emission Color"].default_value = (1, 0.75, 0.41, 1)
ivory_shader.inputs["Emission Strength"].default_value = 0.41


class SpeechBubble:
    def __init__(self, x, y, radius, tip, depth):
        self.x, self.y, self.r = x, y, radius
        self.center = Vector(((x-392)*1.09, depth, (238-y)*1.09))
        # Revolve the whole bubble around its speaking direction, blending
        # the rounded body into the tapered point without a cone seam.
        axis = Vector((tip[0]-x, 0, y-tip[1]))
        length = axis.length/radius
        rotation = Vector((0, 0, -1)).rotation_difference(axis.normalized())

        def point(z, r, a):
            p = rotation @ Vector((r*cos(a), r*sin(a), z))
            p.y *= 0.80
            return (self.center + radius*p)/180

        profile = [(cos(i*2.91/24), sin(i*2.91/24)) for i in range(1, 25)]
        profile += [(-0.986, 0.18), (-1.0, 0.153), (-1.026, 0.14),
                    (-length+0.045, 0.022), (-length+0.012, 0.012)]
        rings = [[point(z, r, i*pi/20) for i in range(40)] for z, r in profile]
        loft("Speech bubble", rings, point(1, 0, 0), point(-length, 0, 0), lacquer)

    def point(self, p, lift):
        x, z = (p.x-self.x)*0.974, (self.y-p.y)*0.974
        surface = -0.80 * max(0, self.r*self.r - x*x - z*z)**0.5
        return (self.center + Vector((x, surface-lift, z)))/180

    def mark(self, start, upper, end, lower, height=3.0):
        # Sweep a rounded ivory inlay between two Bezier edges, conforming
        # every vertex to the dome, including the narrow crescent eyebrows.
        a, b = Vector(start), Vector(end)
        u, v, w, q = map(Vector, (*upper, *lower))
        rings = []
        for i in range(1, 15):
            t = i/15
            s = 1-t
            base = a*s**3 + b*t**3
            top = base + 3*t*s*(s*u+t*v)
            bottom = base + 3*t*s*(s*w+t*q)
            ring = []
            for j in range(12):
                angle = j*pi/6
                pos = top.lerp(bottom, 0.5-0.5*sin(angle))
                lift = 0.65 + height*cos(angle)*sin(pi*t)**0.5
                ring.append(self.point(pos, lift))
            rings.append(ring)
        loft("Expression", rings, self.point(a, 0.65), self.point(b, 0.65), ivory)

    def dot(self, x, y, rx, ry, material=pupil):
        def point(t, a):
            p = Vector((x+rx*cos(a)*sin(t), y-ry*sin(a)*sin(t)))
            return self.point(p, 2.1 + 4.1*cos(t))
        rings = [[point(i*pi/10, j*pi/10) for j in range(20)] for i in range(1, 10)]
        loft("Inset", rings, point(0, 0), point(pi, 0), material)


# The five faces look at each other, with the smirking voice out in front.
leader = SpeechBubble(408, 136, 116, (481, 278), -18)
leader.mark((334, 141), ((369, 128), (412, 110)), (445, 103), ((384, 160), (442, 143)))
leader.mark((458, 101), ((471, 97), (491, 92)), (504, 91), ((450, 135), (501, 134)))
leader.mark((380, 97), ((404, 65), (443, 53)), (438, 92), ((403, 75), (431, 63)))
leader.mark((465, 79), ((478, 52), (492, 51)), (503, 80), ((479, 62), (489, 64)))
leader.mark((410, 165), ((431, 165), (457, 157)), (475, 147), ((441, 242), (450, 225)), 4)
leader.dot(436, 110, 9.6, 11)
leader.dot(494, 97, 9.6, 11)

side_eye = SpeechBubble(213, 190, 84, (318, 242), 4)
side_eye.mark((166, 183), ((190, 180), (223, 175)), (246, 173), ((198, 208), (241, 208)))
side_eye.mark((252, 172), ((266, 170), (281, 166)), (292, 165), ((260, 198), (292, 194)))
side_eye.dot(240, 181, 7.2, 8.4)
side_eye.dot(286, 175, 6.8, 8.3)
side_eye.mark((222, 243), ((215, 224), (245, 222)), (263, 219), ((239, 267), (259, 241)))

angry = SpeechBubble(311, 333, 88, (403, 403), -4)
angry.mark((270, 303), ((296, 312), (323, 322)), (340, 327), ((282, 350), (326, 358)))
angry.mark((353, 331), ((363, 322), (374, 309)), (382, 300), ((370, 347), (386, 327)))
angry.mark((285, 287), ((301, 293), (327, 303)), (344, 312), ((313, 303), (344, 335)))
angry.mark((354, 311), ((362, 306), (373, 294)), (380, 286), ((351, 341), (375, 298)))
angry.dot(333, 335, 8.3, 8)
angry.dot(379, 322, 6.6, 8.2)
angry.mark((321, 355), ((338, 356), (353, 354)), (362, 350), ((301, 415), (345, 406)))

glee = SpeechBubble(569, 259, 83, (522, 364), 7)
glee.mark((519, 266), ((508, 225), (532, 235)), (550, 266), ((527, 286), (543, 289)))
glee.mark((560, 248), ((551, 205), (594, 191)), (601, 229), ((569, 285), (604, 256)))
glee.mark((509, 251), ((507, 211), (520, 209)), (534, 235), ((514, 221), (519, 219)))
glee.mark((550, 222), ((555, 186), (582, 186)), (600, 206), ((563, 194), (581, 196)))
glee.dot(524, 272, 7.2, 10)
glee.dot(566, 256, 8.2, 11)
glee.mark((551, 289), ((565, 286), (580, 278)), (591, 267), ((587, 367), (607, 328)), 4)

surprise = SpeechBubble(465, 391, 62, (530, 459), -13)
surprise.mark((437, 381), ((440, 357), (471, 346)), (475, 368), ((437, 397), (478, 393)))
surprise.mark((486, 361), ((488, 337), (515, 352)), (515, 372), ((487, 381), (513, 387)))
surprise.mark((437, 362), ((444, 351), (454, 344)), (459, 350), ((444, 356), (452, 352)), 2)
surprise.mark((487, 344), ((490, 337), (499, 343)), (505, 350), ((492, 344), (497, 347)), 2)
surprise.dot(468, 362, 7.6, 8.8)
surprise.dot(504, 357, 7, 7.7)
surprise.dot(490, 408, 7, 16, ivory)
surprise.dot(474, 342, 11.6, 7.8, vermillion)
export("sowatt")

# Manga Lab — a raised ink panel with a colored iris and a dipped pen.
box((0, 0, 0), (1.66, 0.13, 2.1), black, 0.052)
box((0, -0.07, 0), (1.53, 0.055, 1.97), paper)
for z in (-0.53, 0.58):
    box((0, -0.105, z), (1.53, 0.025, 0.055), black)
for i in range(-5, 6):
    stroke([(i*0.134, -0.113, 0.93), (i*0.089, -0.113, 0.62)], 0.013, black)
disk((-0.1, -0.119, -0.005), 0.35, 0.04, black, pi/2)
disk((-0.1, -0.148, -0.005), 0.302, 0.04, cyan, pi/2)
disk((-0.1, -0.18, 0.035), 0.185, 0.04, black, pi/2)
disk((-0.24, -0.217, 0.14), 0.09, 0.041, paper, pi/2)
disk((0.044, -0.213, -0.11), 0.045, 0.04, paper, pi/2)
stroke([(-0.7, -0.19, 0.38), (-0.52, -0.19, 0.32), (-0.1, -0.19, 0.37),
        (0.26, -0.19, 0.28), (0.63, -0.19, -0.05)], 0.065, black)
stroke([(-0.58, -0.18, -0.19), (-0.27, -0.18, -0.355),
        (0.08, -0.18, -0.36), (0.48, -0.18, -0.2)], 0.025, black)
for x, color in zip([-0.5, -0.16, 0.18], [coral, yellow, cyan]):
    disk((x, -0.114, -0.74), 0.131, 0.043, color, pi/2)
rotate(parts, -0.14)
start = len(parts)
disk((0, -0.31, 0.31), 0.093, 1.41, jade)
disk((0, -0.31, -0.39), 0.108, 0.25, gold)
disk((0, -0.31, 1.015), 0.095, 0.055, gold)
bpy.ops.mesh.primitive_cone_add(vertices=32, radius1=0.015, radius2=0.105,
                                depth=0.38, location=(0, -0.31, -0.7))
solid(black)
rotate(parts[start:], 0.39)
for obj in parts[start:]:
    obj.location.x += 0.77
rotate(parts, 0.11, "Z")
export("manga")

# Debony — glazed mineral samples pivoting around a shared brass fastener.
for layer, (angle, base, vein) in enumerate([
        (-0.45, green, cream), (0, black, gold), (0.45, cream, jade)]):
    start = len(parts)
    y = 0.17 * (1-layer)
    box((0, y, 0.83), (0.846, 0.143, 2.21), base, 0.046)
    for i, z in enumerate([0.32, 0.94, 1.57]):
        offset = (-1)**(i+layer)
        coords = [(-0.4, 0.26), (-0.24, 0.13), (-0.14, 0.045), (0.06, 0.007),
                  (0.13, -0.08), (0.28, -0.16), (0.406, -0.32)]
        stroke([(x, y-0.073, z+offset*dz) for x, dz in coords], 0.013, vein)
        stroke([(x, y-0.073, z+offset*dz) for x, dz in
                [(-0.14, 0.045), (0.03, 0.13), (0.29, 0.17), (0.4, 0.28)]], 0.007, vein)
    rotate(parts[start:], angle)
disk((0, 0, 0), 0.085, 0.55, gold, pi/2)
disk((0, -0.28, 0), 0.165, 0.08, gold, pi/2)
disk((0, -0.327, 0), 0.098, 0.022, black, pi/2)
disk((0, -0.346, 0), 0.055, 0.02, gold, pi/2)
rotate(parts, -0.11, "Z")
export("ceramics")

# Chinese Politics Atlas — miniature cutaway of the congress chamber.
velvet = finish("Crimson velvet", (0.65, 0.013, 0.009), 0.02, 0.61)
wine = finish("Auditorium carpet", (0.17, 0.004, 0.009), 0, 0.65)
limestone = finish("Warm limestone", (0.92, 0.704, 0.46), 0, 0.47)
gilt = finish("Gilt relief", (1, 0.57, 0.066), 0.46, 0.29)


def chamber_mesh(name, vertices, faces, material, bevel=0):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj = solid(material, bevel)
    if bevel:
        obj.modifiers["Roundover"].segments = 1
    return obj


def slab(name, outline, bottom, top, material, bevel=0.008):
    n = len(outline)
    verts = [(x, y, z) for z in (bottom, top) for x, y in outline]
    faces = [tuple(reversed(range(n))), tuple(range(n, 2*n))]
    for i in range(n):
        j = (i+1) % n
        faces.append((i, j, j+n, i+n))
    return chamber_mesh(name, verts, faces, material, bevel)


def arc(radius, a, b, count=36):
    angles = [a+(b-a)*i/count for i in range(count+1)]
    return [(radius*sin(t), -radius*cos(t)) for t in angles]


def back(x):
    return 0.29 - 0.285*x*x


# The stone plinth follows the fan of seats at the front and the curved
# proscenium behind. The gold aisles separate three banks of delegates.
angle = 0.88
outline = arc(1.94, -angle, angle) + [(1.46, -0.60)]
outline += [(x, back(x)+0.08) for x in [1.22-2.44*i/32 for i in range(33)]]
outline += [(-1.46, -0.60)]
slab("Plinth", outline, -0.14, 0, limestone, 0.018)
slab("Inlaid rim", outline, -0.115, -0.091, gilt)
for row, seats in enumerate([5, 7, 9]):
    inner = 0.73 + row*0.37
    outer = inner + 0.37
    level = 0.018 + row*0.035
    for bank in [-1, 0, 1]:
        mid = bank*0.575
        span = 0.287 - 0.063/inner
        band = arc(outer, mid-span, mid+span, 12) + arc(inner, mid+span, mid-span, 12)
        slab("Tier", band, 0, level, wine, 0.004)
        width = 2*span*(outer-0.079)/seats
        for i in range(seats):
            a = mid + span*((i+0.5)*2/seats - 1)
            r = outer-0.08
            seat = box((r*sin(a), -r*cos(a), level+0.084),
                       (width*0.94, 0.089, 0.171), velvet, 0.022)
            seat.modifiers["Roundover"].segments = 1
            seat.rotation_euler.z = a
        rail = arc(inner+0.039, mid-span, mid+span, 12) + arc(inner, mid+span, mid-span, 12)
        slab("Desk rail", rail, level, level+0.059, gilt, 0.005)
    for a in [-0.2875, 0.2875]:
        span = 0.058/inner
        aisle = arc(1.94 if row == 2 else outer, a-span, a+span, 3) + arc(inner, a+span, a-span, 3)
        slab("Aisle", aisle, 0, level+0.009, gilt, 0.004)

# Broad podium and three shallow concentric steps.
for i, r in enumerate([0.65, 0.574, 0.494]):
    slab("Dais", arc(r, -1.37, 1.37), i*0.053, (i+1)*0.053, paper)
box((0, -0.26, 0.262), (0.545, 0.19, 0.21), limestone)
box((0, -0.26, 0.378), (0.6, 0.224, 0.043), paper, 0.012)
box((0, -0.36, 0.34), (0.55, 0.022, 0.024), gilt, 0.004)

# Pleated rear curtain. The two gathered swags stand proud of the vertical folds.
xs = [-1.105 + 2.21*i/144 for i in range(145)]
folds = [(x, back(x)-0.037+0.027*cos(42*pi*x/2.21)) for x in xs]
slab("Pleats", folds + [(x, back(x)+0.047) for x in xs[::-1]], 0, 1.17, velvet, 0)
for side in [-1, 1]:
    verts, faces = [], []
    for j in range(25):
        v = j/24
        for i in range(33):
            t = i/32
            x = side*(0.04 + 0.68*t + (0.59-0.245*t)*v)
            y = back(x)-0.128-0.048*sin(7*pi*v)-0.072*sin(pi*t)
            z = 0.025+0.28*(1-v) + (0.90+0.26*v)*t**2.7
            verts.append((x, y, z))
            if i and j:
                k = j*33+i
                face = (k-34, k-33, k, k-1)
                faces.append(face if side < 0 else face[::-1])
    chamber_mesh("Gathered drape", verts, faces, velvet)
    # Faceted side walls face into the auditorium.
    wall = [(1.00, -0.09), (1.31, -0.67), (1.47, -0.58), (1.19, 0.03)]
    wall = [(side*x, y) for x, y in wall[::side]]
    slab("Wing", wall, 0, 0.963, limestone, 0.016)
    slab("Wing cap", wall, 0.96, 1.027, paper, 0.012)
    for z in [0.065, 0.876]:
        slab("Wing molding", [(x-0.023*side, y) for x, y in wall], z, z+0.042, paper)
    for x, y, h in [(1.071, -0.056, 1.16), (1.385, -0.589, 0.95)]:
        for z, w, height, mat in [(h/2, 0.185, h, limestone), (0.052, 0.218, 0.104, paper),
                                  (h-0.042, 0.212, 0.048, gilt), (h, 0.227, 0.071, paper)]:
            box((side*x, y, z), (w, w, height), mat, 0.009).rotation_euler.z = side*0.44

xs = [-1.18+2.36*i/40 for i in range(41)]
rim = [(x, back(x)-0.206) for x in xs] + [(x, back(x)+0.079) for x in xs[::-1]]
slab("Cornice", rim, 1.16, 1.231, limestone)
slab("Gold cornice", rim, 1.136, 1.178, gilt)

# A raised five-pointed star with a ridge from the center to each tip.
star = [(0, -0.086, 0.75)]
for i in range(10):
    r = 0.26 if i % 2 == 0 else 0.116
    star.append((r*sin(i*pi/5), 0.024 if i % 2 == 0 else 0.064, 0.75+r*cos(i*pi/5)))
star += [(x, 0.23, z) for x, y, z in star[1:]]
faces = []
for i in range(1, 11):
    j = i % 10 + 1
    faces.extend([(0, j, i), (i, j, j+10, i+10)])
faces.append(tuple(range(11, 21)))
relief = chamber_mesh("Star", star, faces, gilt)
for face in relief.data.polygons:
    face.use_smooth = False

# Tip the floor toward the approaching camera, revealing all three rows.
rotate(parts, 0.51, "X")


def chamber_shadows(objects):
    # Bake short-range contact shadows into vertex colors, leaving the
    # moving sky to light the model. No extra textures or runtime passes.
    vertices, faces = [], []
    for obj in objects:
        offset = len(vertices)
        vertices.extend(v.co for v in obj.data.vertices)
        faces.extend([offset+i for i in f.vertices] for f in obj.data.polygons)
    tree = BVHTree.FromPolygons(vertices, faces)
    directions = []
    for i in range(48):
        z = (i+0.5)/24 - 1
        radius = (1-z*z)**0.5
        directions.append(Vector((radius*cos(i*2.4), radius*sin(i*2.4), z)))
    for obj in objects:
        mesh = obj.data
        material = mesh.materials[0]
        shader = material.node_tree.nodes["Principled BSDF"]
        base = shader.inputs["Base Color"]
        rgb = base.default_value[:3]
        colors = mesh.color_attributes.new(name="Occlusion", type="FLOAT_COLOR", domain="POINT")
        for v in mesh.vertices:
            normal = v.normal
            origin = v.co + normal*0.002
            shadow = 0
            for direction in directions:
                weight = normal.dot(direction)
                if weight <= 0:
                    continue
                distance = tree.ray_cast(origin, direction, 0.36)[3]
                if distance is not None:
                    shadow += weight*(1-distance/0.36)
            light = max(0.28, 1-shadow/12)
            colors.data[v.index].color = (*[c*light for c in rgb], 1)
        attribute = material.node_tree.nodes.new("ShaderNodeVertexColor")
        attribute.layer_name = colors.name
        material.node_tree.links.new(attribute.outputs["Color"], base)


export("chamber", chamber_shadows)
