---
name: blender-3d
description: Make, change, render and export 3D models with Blender.
version: 2.0.0
author: JettsTUI
license: MIT
platforms: [linux, macos, windows]
triggers:
  - "blender"
  - "3d model"
  - "render 3d"
  - "bpy"
  - "generate 3d"
  - "3d scene"
  - "glb"
  - "gltf"
  - "/3d"
metadata:
  jettstui:
    tags: [blender, 3d, modeling, rendering]
    category: creative
---

# Blender 3D Skill

Builds real models by running Blender Python in the background. Every result is
a version of a studio project, so it can be changed again in chat or on the
desktop app's **Blender 3D** page. It does not sculpt, rig or animate characters.

## When to Use

- The user asks for a 3D model, a GLB, or a rendered picture of an object.
- The user wants a change to a model made earlier in the conversation.

## Prerequisites

Blender 4.2 or newer. Call `blender_status` first when unsure; if it reports
Blender missing, point the user to https://www.blender.org/download/.

## How to Run

Write the script yourself and pass it as `custom_bpy_script`. You know what the
user wants; without a script, a side model has to write it from `prompt` alone.

## Quick Reference

- `blender_status()`: is Blender here, and which version.
- `blender_render(prompt, output_format, quality, custom_bpy_script, project_id, lighting)`
  - `output_format`: `glb` for a model to turn around, `png` for a picture.
  - `quality`: `draft` is quick, `final` is ray traced.
  - `lighting`: `studio`, `soft`, `sunset` or `night`.
  - `project_id`: from an earlier result, to add a version to that project.
  - Returns `project_id`, `version`, `preview_path`, `size_metres`, `triangles`, `objects`.
- `blender_run_script(script, output_path)`: anything else Blender can do.

## Procedure

1. Settle real sizes in metres. A mug is 0.09 tall, a chair 0.9.
2. Write a full script that builds the object in an empty scene, standing on
   z = 0, centred on x and y, front facing -Y.
3. Name every object for what it is ("Seat", "Left leg"). The studio lists them
   and the user edits them by name.
4. Give each part a Principled BSDF material: `Base Color`, `Roughness`,
   `Metallic`, `Emission Color`, `Emission Strength`.
5. Bevel hard edges and use smooth shading on curves.
6. Call `blender_render`, then look at `preview_path` with `vision_analyze`.
   Fix floating, clipping or badly sized parts before you answer.
7. For a change, send the whole updated script with the same `project_id`.

## Pitfalls

- Leave out cameras, lights and export calls: the studio adds its own.
- For 3D printing, make one closed solid with walls of at least 1.2 mm.
- Prefer `bpy.data` and `bmesh` over `bpy.ops`, which depends on the selection.
- Look nodes up by type, not by name: names follow Blender's language.

## Verification

`size_metres` matches what was asked, `objects` lists every part, and the
preview shows them joined up.
