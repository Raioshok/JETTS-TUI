"""Runs INSIDE Blender (``blender -b --python blender_runtime.py -- job.json``).

The studio's fixed half: whatever script the model or the user wrote builds the
geometry, and this file does everything around it the same way each time
(lighting, framing, thumbnail, export, scene listing), so results do not depend
on a generated script remembering to. Reads one job file and writes one result
file; it is never imported by JettsTUI itself.

Works on Blender 4.2 to 5.x: options that differ between versions are picked
from what the running Blender offers.
"""

import json
import math
import os
import sys
import traceback

import bmesh
import bpy
import numpy as np
from mathutils import Vector

LIGHTING = {
    # sky colour, sky strength, [(kind, direction, energy, size, colour)]
    "studio": ((0.90, 0.92, 0.95), 0.4, [
        ("AREA", (1.4, -1.6, 1.8), 1.0, 1.4, (1.0, 0.96, 0.90)),
        ("AREA", (-1.8, -0.8, 0.9), 0.40, 1.8, (0.86, 0.92, 1.0)),
        ("AREA", (0.2, 1.9, 1.5), 0.70, 1.0, (1.0, 1.0, 1.0)),
    ]),
    "soft": ((1.0, 1.0, 1.0), 1.0, [("AREA", (0.6, -1.0, 2.2), 0.6, 3.0, (1.0, 1.0, 1.0))]),
    "sunset": ((0.62, 0.42, 0.42), 0.5, [
        ("SUN", (2.0, -1.2, 0.7), 4.0, 0.05, (1.0, 0.62, 0.32)),
        ("AREA", (-1.8, 0.6, 1.0), 0.35, 2.0, (0.55, 0.60, 1.0)),
    ]),
    "night": ((0.05, 0.07, 0.14), 0.5, [
        ("AREA", (-1.4, 1.4, 2.0), 0.55, 1.2, (0.55, 0.68, 1.0)),
        ("AREA", (1.6, -1.6, 0.8), 0.14, 1.2, (1.0, 0.72, 0.45)),
    ]),
}
VIEWS = {
    "hero": (1.0, -1.25, 0.72), "front": (0.0, -1.0, 0.12), "side": (1.0, 0.0, 0.12),
    "back": (0.0, 1.0, 0.12), "top": (0.0, -0.02, 1.0),
}


def op_kwargs(operator, **wanted):
    """Only the options this Blender's operator still has."""
    known = operator.get_rna_type().properties.keys()
    return {k: v for k, v in wanted.items() if k in known}


def empty_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def visible_objects(types=("MESH", "CURVE", "SURFACE", "META", "FONT")):
    return [o for o in bpy.context.scene.objects if o.type in types and not o.hide_render]


def bounds(objects=None):
    """World-space (min, max) of what is visible, modifiers applied.

    Measured on the vertices: ``bound_box`` still holds a 2 m placeholder for
    curves and text that were never drawn, which is always the case headless.
    """
    deps = bpy.context.evaluated_depsgraph_get()
    lows, highs = [], []
    for obj in objects or visible_objects():
        ev = obj.evaluated_get(deps)
        mesh = ev.to_mesh()
        if not mesh:
            continue
        if len(mesh.vertices):
            points = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
            mesh.vertices.foreach_get("co", points)
            matrix = np.array(ev.matrix_world)
            points = points.reshape(-1, 3) @ matrix[:3, :3].T + matrix[:3, 3]
            lows.append(points.min(axis=0))
            highs.append(points.max(axis=0))
        ev.to_mesh_clear()
    if not lows:
        return Vector((-1, -1, -1)), Vector((1, 1, 1))
    return Vector(np.min(lows, axis=0).tolist()), Vector(np.max(highs, axis=0).tolist())


def extent(obj):
    low, high = bounds([obj])
    return high - low


def principled(material):
    if not material or not material.node_tree:
        return None
    return next((n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)


def material_info(material):
    shader = principled(material)
    if not shader:
        return {"name": material.name} if material else None
    get = lambda key, default: shader.inputs[key].default_value if key in shader.inputs else default  # noqa: E731
    return {
        "name": material.name,
        "color": [round(c, 4) for c in list(get("Base Color", (0.8, 0.8, 0.8, 1)))[:3]],
        "roughness": round(get("Roughness", 0.5), 3),
        "metallic": round(get("Metallic", 0.0), 3),
        "alpha": round(get("Alpha", 1.0), 3),
        "emission": round(get("Emission Strength", 0.0), 3),
        # A texture or node drives the colour, so a flat value would not show.
        "textured": bool("Base Color" in shader.inputs and shader.inputs["Base Color"].is_linked),
        "users": material.users,
    }


def scene_info():
    deps = bpy.context.evaluated_depsgraph_get()
    objects, triangles, vertices, open_edges = [], 0, 0, 0
    for obj in visible_objects():
        ev = obj.evaluated_get(deps)
        mesh = ev.to_mesh()
        tris = verts = 0
        if mesh:
            mesh.calc_loop_triangles()
            tris, verts = len(mesh.loop_triangles), len(mesh.vertices)
            bm = bmesh.new()
            bm.from_mesh(mesh)
            open_edges += sum(1 for e in bm.edges if not e.is_manifold)
            bm.free()
            ev.to_mesh_clear()
        slot = next((s.material for s in obj.material_slots if s.material), None)
        objects.append({
            "name": obj.name, "triangles": tris,
            "location": [round(v, 4) for v in obj.location],
            "rotation": [round(math.degrees(v), 2) for v in obj.rotation_euler],
            "scale": [round(v, 4) for v in obj.scale],
            "size": [round(v, 4) for v in extent(obj)],
            "material": material_info(slot),
        })
        triangles += tris
        vertices += verts
    low, high = bounds()
    return {
        "objects": objects, "triangles": triangles, "vertices": vertices,
        "size": [round(v, 4) for v in (high - low)] if objects else [0, 0, 0],
        "watertight": bool(objects) and open_edges == 0,
    }


def set_engine(scene, final, samples):
    engines = scene.render.bl_rna.properties["engine"].enum_items.keys()
    if final:
        scene.render.engine = "CYCLES"
        scene.cycles.samples = samples
        scene.cycles.use_denoising = True
        use_gpu(scene)
        return
    # 4.2 to 4.5 call it BLENDER_EEVEE_NEXT; the id went back to BLENDER_EEVEE in 5.0.
    scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "BLENDER_EEVEE"
    if hasattr(scene, "eevee") and hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = min(samples, 32)


def use_gpu(scene):
    prefs = getattr(bpy.context.preferences.addons.get("cycles"), "preferences", None)
    if not prefs:
        return
    for kind in ("OPTIX", "CUDA", "HIP", "METAL", "ONEAPI"):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
        except Exception:
            continue
        gpus = [d for d in prefs.devices if d.type == kind]
        if gpus:
            for device in prefs.devices:
                device.use = device.type == kind
            scene.cycles.device = "GPU"
            return


def light_and_frame(job):
    """Our own light and camera, sized to the model. Nothing here is saved."""
    scene = bpy.context.scene
    low, high = bounds()
    centre = (low + high) / 2
    radius = max((high - low).length / 2, 0.01)

    sky, strength, lamps = LIGHTING.get(job.get("lighting"), LIGHTING["studio"])
    world = scene.world = bpy.data.worlds.new("Studio")
    if not world.node_tree:
        world.use_nodes = True
    background = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    background.inputs["Color"].default_value = (*sky, 1)
    background.inputs["Strength"].default_value = strength

    # Lamps that belong to the model (a desk lamp) stay; ours are added to them.
    for index, (kind, direction, energy, size, color) in enumerate(lamps):
        data = bpy.data.lights.new(f"Studio light {index}", kind)
        data.color = color
        if kind == "SUN":
            data.energy, data.angle = energy, size
        else:
            data.size = size * radius
            # Area light power falls with distance squared; keep exposure the
            # same for a ring and for a building.
            data.energy = energy * 150 * radius * radius
        lamp = bpy.data.objects.new(data.name, data)
        lamp.location = centre + Vector(direction) * radius * 1.8
        lamp.rotation_euler = (centre - lamp.location).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(lamp)

    if job.get("floor", True) and not job.get("transparent"):
        mesh = bpy.data.meshes.new("Studio floor")
        r = radius * 40
        mesh.from_pydata([(-r, -r, 0), (r, -r, 0), (r, r, 0), (-r, r, 0)], [], [(0, 1, 2, 3)])
        floor = bpy.data.objects.new("Studio floor", mesh)
        floor.location = (centre.x, centre.y, low.z - radius * 0.002)
        paint = bpy.data.materials.new("Studio floor")
        if not paint.node_tree:
            paint.use_nodes = True
        shader = principled(paint)
        shade = 0.035 if job.get("lighting") == "night" else 0.75
        shader.inputs["Base Color"].default_value = (shade, shade, shade, 1)
        shader.inputs["Roughness"].default_value = 0.85
        mesh.materials.append(paint)
        scene.collection.objects.link(floor)

    data = bpy.data.cameras.new("Studio camera")
    data.lens = float(job.get("lens") or 50)
    camera = bpy.data.objects.new("Studio camera", data)
    scene.collection.objects.link(camera)
    scene.camera = camera
    pivot = bpy.data.objects.new("Studio pivot", None)
    pivot.location = centre
    scene.collection.objects.link(pivot)

    view = job.get("camera")
    if view:  # what the user framed in the viewport
        eye, target = Vector(view["position"]), Vector(view["target"])
        data.angle = math.radians(float(view.get("fov") or 40))
        data.sensor_fit = "VERTICAL"
    else:
        aspect = scene.render.resolution_x / max(1, scene.render.resolution_y)
        half = data.angle / 2
        half = min(half, math.atan(math.tan(half) / aspect)) if aspect > 1 else min(half, math.atan(math.tan(half) * aspect))
        target = centre
        eye = centre + Vector(VIEWS.get(job.get("view"), VIEWS["hero"])).normalized() * radius / math.sin(half) * 1.04
    camera.location = eye
    camera.rotation_euler = (target - eye).to_track_quat("-Z", "Y").to_euler()
    span = (eye - centre).length + radius * 60
    data.clip_start, data.clip_end = max(radius / 500, 1e-4), span
    bpy.context.view_layer.update()
    camera.parent = pivot
    camera.matrix_parent_inverse = pivot.matrix_world.inverted()
    return pivot


def render(job, path):
    scene = bpy.context.scene
    settings = scene.render
    settings.resolution_x, settings.resolution_y = int(job["width"]), int(job["height"])
    settings.resolution_percentage = 100
    settings.film_transparent = bool(job.get("transparent"))
    try:
        scene.view_settings.view_transform = "AgX"
    except TypeError:
        pass
    set_engine(scene, bool(job.get("final")), int(job.get("samples") or 32))
    pivot = light_and_frame(job)

    frames = int(job.get("frames") or 0)
    image = settings.image_settings
    if frames > 1:
        scene.frame_start, scene.frame_end = 1, frames
        settings.fps = 24
        for frame, angle in ((1, 0.0), (frames + 1, math.tau)):
            pivot.rotation_euler.z = angle
            pivot.keyframe_insert("rotation_euler", index=2, frame=frame)
        for curve in action_curves(pivot):
            for key in curve.keyframe_points:
                key.interpolation = "LINEAR"
        if hasattr(image, "media_type"):
            image.media_type = "VIDEO"
        image.file_format = "FFMPEG"
        settings.ffmpeg.format, settings.ffmpeg.codec = "MPEG4", "H264"
        settings.ffmpeg.constant_rate_factor = "HIGH"
        settings.filepath = path
        settings.use_file_extension = False
        bpy.ops.render.render(animation=True)
    else:
        image.file_format = "PNG"
        image.color_mode = "RGBA" if job.get("transparent") else "RGB"
        settings.filepath = path
        bpy.ops.render.render(write_still=True)


def action_curves(obj):
    action = obj.animation_data.action
    if hasattr(action, "fcurves"):
        return list(action.fcurves)
    # 5.x keeps curves inside layers and slots.
    return [c for layer in action.layers for strip in layer.strips for bag in strip.channelbags for c in bag.fcurves]


def export(path, fmt):
    if fmt in ("glb", "gltf"):
        op = bpy.ops.export_scene.gltf
        op(**op_kwargs(op, filepath=path, export_format="GLB", export_apply=True, export_yup=True,
                       export_cameras=False, export_lights=False, use_visible=True))
    elif fmt == "blend":
        bpy.ops.wm.save_as_mainfile(filepath=path, compress=True, copy=True)
    elif fmt == "fbx":
        op = bpy.ops.export_scene.fbx
        op(**op_kwargs(op, filepath=path, path_mode="COPY", embed_textures=True, use_visible=True))
    elif fmt == "obj":
        bpy.ops.wm.obj_export(filepath=path, export_materials=True, apply_modifiers=True)
    elif fmt == "stl":
        bpy.ops.wm.stl_export(filepath=path, apply_modifiers=True)
    elif fmt == "ply":
        bpy.ops.wm.ply_export(filepath=path, apply_modifiers=True)
    elif fmt in ("usdz", "usdc"):
        bpy.ops.wm.usd_export(filepath=path)
    else:
        raise ValueError(f"unknown format {fmt}")


def import_model(path):
    ext = os.path.splitext(path)[1].lower()
    if ext == ".blend":
        with bpy.data.libraries.load(path, link=False) as (source, into):
            into.objects = source.objects
        for obj in into.objects:
            if obj and obj.type not in ("CAMERA",):
                bpy.context.scene.collection.objects.link(obj)
    elif ext in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=path)
    elif ext == ".fbx":
        (getattr(bpy.ops.wm, "fbx_import", None) or bpy.ops.import_scene.fbx)(filepath=path)
    elif ext == ".obj":
        bpy.ops.wm.obj_import(filepath=path)
    elif ext == ".stl":
        bpy.ops.wm.stl_import(filepath=path)
    elif ext == ".ply":
        bpy.ops.wm.ply_import(filepath=path)
    else:
        raise ValueError(f"cannot import {ext} files")


def edit(changes):
    for change in changes:
        obj = bpy.context.scene.objects.get(change["object"])
        if obj is None:
            raise ValueError(f"there is no object named {change['object']!r}")
        if change.get("location"):
            obj.location = change["location"]
        if change.get("rotation"):
            obj.rotation_mode = "XYZ"
            obj.rotation_euler = [math.radians(v) for v in change["rotation"]]
        if change.get("scale"):
            obj.scale = change["scale"]
        if change.get("material"):
            paint(obj, change["material"])
        action = change.get("action")
        if action == "delete":
            bpy.data.objects.remove(obj, do_unlink=True)
            continue
        if action == "duplicate":
            twin = obj.copy()
            if obj.data:
                twin.data = obj.data.copy()
            twin.location.x += max(extent(obj).x, 0.01) * 1.15
            for collection in obj.users_collection:
                collection.objects.link(twin)
        elif action == "smooth" and obj.type == "MESH":
            obj.data.shade_smooth()
        elif action == "flat" and obj.type == "MESH":
            obj.data.shade_flat()
        elif action == "subdivide":
            modifier = obj.modifiers.new("Subdivide", "SUBSURF")
            modifier.levels = modifier.render_levels = 2
        elif action == "bevel":
            modifier = obj.modifiers.new("Bevel", "BEVEL")
            modifier.width, modifier.segments = max(min(extent(obj)), 0.001) * 0.06, 3
            modifier.limit_method = "ANGLE"
        elif action == "simplify":
            obj.modifiers.new("Simplify", "DECIMATE").ratio = 0.5
        elif action == "ground":
            bpy.context.view_layer.update()
            obj.location.z -= bounds([obj])[0].z
        if change.get("name"):
            obj.name = change["name"]


def paint(obj, values):
    slot = next((s for s in obj.material_slots if s.material), None)
    material = slot.material if slot else None
    if material is None or not principled(material):
        material = bpy.data.materials.new(f"{obj.name} material")
        if not material.node_tree:
            material.use_nodes = True
        if slot:
            slot.material = material
        else:
            obj.data.materials.append(material)
    elif material.users > 1:
        # Repainting one chair must not repaint the table it shares wood with.
        material = slot.material = material.copy()
    shader = principled(material)
    if values.get("color"):
        socket = shader.inputs["Base Color"]
        for link in list(socket.links):
            material.node_tree.links.remove(link)
        socket.default_value = (*values["color"][:3], 1)
        material.diffuse_color = (*values["color"][:3], 1)
        shader.inputs["Emission Color"].default_value = (*values["color"][:3], 1)
    for key, socket in (("roughness", "Roughness"), ("metallic", "Metallic"),
                        ("alpha", "Alpha"), ("emission", "Emission Strength")):
        if values.get(key) is not None and socket in shader.inputs:
            for link in list(shader.inputs[socket].links):
                material.node_tree.links.remove(link)
            shader.inputs[socket].default_value = float(values[key])


def finish_version(job):
    """Everything a version needs on disk: source file, web model, listing, picture."""
    bpy.context.view_layer.update()
    info = scene_info()
    if not info["objects"]:
        raise ValueError("the script ran but left no visible mesh in the scene")
    if any(not math.isfinite(v) for v in info["size"]):
        raise ValueError("the model has invalid coordinates (NaN or infinity)")
    bpy.ops.wm.save_as_mainfile(filepath=job["blend"], compress=True, copy=True)
    export(job["glb"], "glb")
    render({"width": 640, "height": 480, "samples": 24, "lighting": "studio"}, job["thumb"])
    return info


def script_error(path):
    """The traceback without this file's frames, pointing at the script's lines."""
    kind, error, trace = sys.exc_info()
    frames = [f for f in traceback.extract_tb(trace) if f.filename == path]
    if isinstance(error, SyntaxError):
        return "".join(traceback.format_exception_only(kind, error))
    where = "".join(f'  line {f.lineno}: {f.line}\n' for f in frames)
    return f"{where}{kind.__name__}: {error}"


def run(job):
    action = job["action"]
    if action == "build":
        if not job.get("on_base"):  # else the script changes the loaded version
            empty_scene()
        with open(job["script"], encoding="utf-8") as handle:
            source = handle.read()
        try:
            exec(compile(source, job["script"], "exec"), {"__name__": "__main__", "__file__": job["script"]})
        except (Exception, SystemExit):
            return {"ok": False, "error": script_error(job["script"]), "script_error": True}
        try:
            return {"ok": True, "scene": finish_version(job)}
        except ValueError as error:
            return {"ok": False, "error": str(error), "script_error": True}
    if action == "import":
        empty_scene()
        import_model(job["source"])
        return {"ok": True, "scene": finish_version(job)}
    # Everything else starts from a version already loaded from its .blend.
    if action == "edit":
        edit(job["changes"])
        return {"ok": True, "scene": finish_version(job)}
    if action == "render":
        render(job, job["output"])
    elif action == "export":
        export(job["output"], job["format"])
    else:
        raise ValueError(f"unknown action {action}")
    return {"ok": True}


def main():
    with open(sys.argv[sys.argv.index("--") + 1], encoding="utf-8") as handle:
        job = json.load(handle)
    try:
        result = run(job)
    except Exception as error:
        traceback.print_exc()
        result = {"ok": False, "error": f"{type(error).__name__}: {error}"}
    with open(job["result"], "w", encoding="utf-8") as handle:
        json.dump(result, handle)


main()
