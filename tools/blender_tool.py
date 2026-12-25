"""Blender tools for the chat agent.

``blender_render`` builds through the same projects as the desktop Blender page
(``tools/blender_studio.py``), so every model made in chat can be opened, edited
and rendered there. ``blender_run_script`` stays the raw door.
"""

from __future__ import annotations

import os
import subprocess
import tempfile
import time
from pathlib import Path
from typing import Any, Dict, Optional

from tools import blender_studio as studio
from tools.registry import registry, tool_error, tool_result

BLENDER_TOOLSET = "blender-3d"


def _check_blender_available() -> bool:
    return studio.find_blender_binary() is not None


def _execute_blender_script(script_code: str, timeout_seconds: int = 180, extra_env: Optional[Dict[str, str]] = None) -> Dict[str, Any]:
    """Run one bpy script in headless Blender and capture its output."""
    blender_bin = studio.find_blender_binary()
    if not blender_bin:
        return {"success": False, "error": "Blender is not installed. Get it from https://www.blender.org/download/"}

    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
        script = Path(folder) / "script.py"
        script.write_text(script_code, encoding="utf-8")
        started = time.time()
        try:
            proc = subprocess.run(
                # Without the exit code Blender reports success for a script that raised.
                [blender_bin, "--background", "--disable-autoexec", "--python-exit-code", "3", "--python", str(script)],
                capture_output=True, text=True, timeout=timeout_seconds, encoding="utf-8", errors="replace",
                stdin=subprocess.DEVNULL, env={**studio.blender_env(), **(extra_env or {})}, **studio._hidden(),
            )
        except subprocess.TimeoutExpired:
            return {"success": False, "error": f"Blender was stopped after {timeout_seconds} seconds."}
        except OSError as exc:
            return {"success": False, "error": f"Blender could not start: {exc}"}
    result = {"success": proc.returncode == 0, "stdout": proc.stdout[-1500:], "duration_seconds": round(time.time() - started, 2)}
    if proc.returncode != 0:
        result.update(error="The script failed" if proc.returncode == 3 else f"Blender exited with code {proc.returncode}",
                      stderr=proc.stderr[-1500:])
    return result


def blender_status() -> str:
    binary = studio.find_blender_binary()
    return tool_result({
        "available": binary is not None,
        "path": binary,
        "version": studio.blender_version(binary) if binary else None,
        "models_dir": str(studio.models_dir()),
    })


def blender_render(
    prompt: str,
    output_format: str = "glb",
    quality: str = "draft",
    custom_bpy_script: Optional[str] = None,
    project_id: Optional[str] = None,
    lighting: str = "studio",
) -> str:
    """Build the next version of a 3D project, and optionally render it."""
    if not prompt and not custom_bpy_script and not project_id:
        return tool_error("Give a 'prompt' or a 'custom_bpy_script'.")
    if not _check_blender_available():
        return tool_error("Blender is not installed. Get it from https://www.blender.org/download/", success=False)

    started = time.time()
    created = not project_id
    try:
        if created:
            project_id = studio.create(prompt or "Model")
        else:
            studio.load(project_id)
        if custom_bpy_script:
            problem = studio.check_script(custom_bpy_script)
            if problem:
                raise studio.StudioError(f"{problem}. Only build the scene; export and rendering are done for you.")
            work = lambda job: studio.run_script(job, custom_bpy_script, label=prompt)  # noqa: E731
        elif prompt:
            work = lambda job: studio.write_model(job, prompt)  # noqa: E731
        else:
            work = None
        if work:
            studio.perform(studio.begin(project_id, "chat"), work)

        project = studio.load(project_id)
        version = studio.version_of(project)
        output = studio.file_for(project_id, f"v{version['n']}", "glb")
        if output_format.lower() == "png":
            final = quality == "final"
            options = {"width": 1600, "height": 1200, "final": final, "samples": 128 if final else 32, "lighting": lighting}
            entry = studio.perform(studio.begin(project_id, "render"), lambda job: studio.render(job, options))
            output = output.with_name(entry["file"])
    except studio.StudioError as exc:
        # A project that never got a model is only clutter.
        if created and project_id and not studio.load(project_id)["versions"]:
            studio.delete(project_id)
        return tool_error(str(exc), success=False)

    return tool_result({
        "success": True,
        "prompt": prompt,
        "format": output.suffix.lstrip("."),
        "output_path": str(output),
        "output_exists": True,
        "filename": output.name,
        "file_size_bytes": output.stat().st_size,
        "duration_seconds": round(time.time() - started, 2),
        "project_id": project_id,
        "version": version["n"],
        "preview_path": str(studio.file_for(project_id, f"v{version['n']}", "png")),
        "size_metres": version["scene"]["size"],
        "triangles": version["scene"]["triangles"],
        "objects": [o["name"] for o in version["scene"]["objects"]][:60],
    })


def blender_run_script(script: str, output_path: Optional[str] = None) -> str:
    """Run an arbitrary Blender Python (bpy) script directly."""
    if not script or not script.strip():
        return tool_error("Empty script provided.")

    extra_env = {"JETTSTUI_BLENDER_OUTPUT_PATH": output_path} if output_path else None
    res = _execute_blender_script(script, timeout_seconds=180, extra_env=extra_env)
    if not res.get("success"):
        return tool_error(
            res.get("error", "Script execution failed"),
            stdout=res.get("stdout"),
            stderr=res.get("stderr"),
            success=False,
        )

    resolved_out = Path(output_path) if output_path else None
    output_exists = bool(resolved_out and resolved_out.is_file() and resolved_out.stat().st_size > 0)
    file_size_bytes = resolved_out.stat().st_size if output_exists and resolved_out else 0

    return tool_result({
        "success": True,
        "duration_seconds": res.get("duration_seconds", 0),
        "output_path": output_path if output_exists else None,
        "filename": resolved_out.name if output_exists and resolved_out else None,
        "file_size_bytes": file_size_bytes if output_exists else None,
        "output_exists": output_exists,
        "stdout": res.get("stdout", ""),
    })


BLENDER_STATUS_SCHEMA = {
    "name": "blender_status",
    "description": "Check if Blender is installed locally, get version and executable path.",
    "parameters": {"type": "object", "properties": {}},
}

BLENDER_RENDER_SCHEMA = {
    "name": "blender_render",
    "description": (
        "Build a 3D model in Blender and show it in chat. Write 'custom_bpy_script' yourself for control: it only builds "
        "geometry and materials in an empty scene (z up, metres, standing on z=0); lighting, camera, preview and GLB export "
        "are done for you. Without a script, a second model writes one from 'prompt'. "
        "Pass 'project_id' from an earlier result to add a new version of that model."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "prompt": {"type": "string", "description": "What to build, or what to change in the given project."},
            "custom_bpy_script": {"type": "string", "description": "Complete bpy script. No file, network or render calls."},
            "project_id": {"type": "string", "description": "Continue this project instead of starting a new one."},
            "output_format": {
                "type": "string", "enum": ["glb", "png"], "default": "glb",
                "description": "'glb' for the interactive model, 'png' to also render a still image.",
            },
            "quality": {
                "type": "string", "enum": ["draft", "final"], "default": "draft",
                "description": "For 'png': 'draft' is fast (EEVEE), 'final' is ray traced (Cycles).",
            },
            "lighting": {"type": "string", "enum": sorted(["studio", "soft", "sunset", "night"]), "default": "studio"},
        },
        "required": ["prompt"],
    },
}

BLENDER_RUN_SCRIPT_SCHEMA = {
    "name": "blender_run_script",
    "description": "Run an arbitrary Blender Python (bpy) script headless in Blender. Returns execution logs and result.",
    "parameters": {
        "type": "object",
        "properties": {
            "script": {
                "type": "string",
                "description": "The complete Python script using the bpy module to execute.",
            },
            "output_path": {
                "type": "string",
                "description": "Optional path where the script saves a 3D model or render.",
            },
        },
        "required": ["script"],
    },
}

registry.register_toolset_alias("blender", BLENDER_TOOLSET)

registry.register(
    name="blender_status",
    toolset=BLENDER_TOOLSET,
    schema=BLENDER_STATUS_SCHEMA,
    handler=lambda args, **kw: blender_status(),
    check_fn=_check_blender_available,
    emoji="🧊",
)

registry.register(
    name="blender_render",
    toolset=BLENDER_TOOLSET,
    schema=BLENDER_RENDER_SCHEMA,
    handler=lambda args, **kw: blender_render(
        prompt=args.get("prompt", ""),
        output_format=args.get("output_format") or "glb",
        quality=args.get("quality") or "draft",
        custom_bpy_script=args.get("custom_bpy_script"),
        project_id=args.get("project_id"),
        lighting=args.get("lighting") or "studio",
    ),
    check_fn=_check_blender_available,
    emoji="🎨",
)

registry.register(
    name="blender_run_script",
    toolset=BLENDER_TOOLSET,
    schema=BLENDER_RUN_SCRIPT_SCHEMA,
    handler=lambda args, **kw: blender_run_script(
        script=args.get("script", ""),
        output_path=args.get("output_path"),
    ),
    check_fn=_check_blender_available,
    emoji="⚙️",
)
