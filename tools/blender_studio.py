"""3D studio: projects on disk, Blender jobs, and the model that writes scripts.

Shared by the chat tools (``tools/blender_tool.py``) and the desktop Blender
page (``plugins/blender/dashboard/plugin_api.py``), so a model made in chat
opens in the studio and the other way round.

On disk, under ``<JETTSTUI_HOME>/blender_models/projects/<id>/``:
``project.json`` plus one set of files per version, every one named
``<id>~v<n>.<ext>``. The project id in the name lets one flat file lookup
(``find_file``) serve all of them.
"""

from __future__ import annotations

import ast
import contextvars
import json
import logging
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import uuid
from functools import lru_cache
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

from jettstui_constants import get_jettstui_home

logger = logging.getLogger(__name__)

RUNTIME = Path(__file__).with_name("blender_runtime.py")
BUILD_TIMEOUT = 180
RENDER_TIMEOUT = 1800
MAX_REPAIRS = 3
IMPORT_EXTS = {".blend", ".fbx", ".glb", ".gltf", ".obj", ".ply", ".stl"}
EXPORT_FORMATS = {"blend", "fbx", "glb", "obj", "ply", "stl", "usdz"}
_ID = re.compile(r"[a-z0-9][a-z0-9-]{0,60}")


class StudioError(Exception):
    """A failure whose message is written for the user."""


class Cancelled(StudioError):
    def __init__(self) -> None:
        super().__init__("Stopped")


# --- Blender itself ---------------------------------------------------------


def find_blender_binary() -> Optional[str]:
    """Locate Blender: PATH first, then the usual install locations."""
    binary = shutil.which("blender")
    if binary and Path(binary).is_file():
        return binary

    home = Path.home()
    if sys.platform == "win32":
        roots = [os.environ.get("ProgramFiles", r"C:\Program Files"), os.environ.get("ProgramFiles(x86)"),
                 os.environ.get("LOCALAPPDATA")]
        candidates = []
        for root in filter(None, roots):
            installs = (Path(root) / "Blender Foundation").glob("Blender*")
            candidates += [p / "blender.exe" for p in sorted(installs, key=_version_key, reverse=True)]
            candidates.append(Path(root) / "Steam/steamapps/common/Blender/blender.exe")
    elif sys.platform == "darwin":
        candidates = [Path(root) / "Applications/Blender.app/Contents/MacOS/Blender" for root in ("/", home)]
    else:
        candidates = [
            Path("/usr/bin/blender"), Path("/usr/local/bin/blender"), Path("/snap/bin/blender"),
            Path("/var/lib/flatpak/exports/bin/org.blender.Blender"),
            home / ".local/share/flatpak/exports/bin/org.blender.Blender",
        ]
    return next((str(c) for c in candidates if c.is_file()), None)


def _version_key(path: Path) -> List[int]:
    return [int(n) for n in re.findall(r"\d+", path.name)]


@lru_cache(maxsize=4)
def blender_version(binary: str) -> str:
    try:
        out = subprocess.run([binary, "--version"], capture_output=True, text=True, timeout=20,
                             encoding="utf-8", errors="replace", **_hidden()).stdout
    except (OSError, subprocess.TimeoutExpired):
        return "Blender"
    return next((line.strip() for line in out.splitlines() if "Blender" in line), "Blender")


def _hidden() -> Dict[str, Any]:
    return {"creationflags": subprocess.CREATE_NO_WINDOW} if sys.platform == "win32" else {}


def blender_env() -> Dict[str, str]:
    """Scripts have no business with the user's API keys."""
    from tools.environments.local import _sanitize_subprocess_env

    return _sanitize_subprocess_env(dict(os.environ))


# --- Projects ---------------------------------------------------------------


def models_dir() -> Path:
    path = get_jettstui_home() / "blender_models"
    path.mkdir(parents=True, exist_ok=True)
    return path


def project_dir(project_id: str) -> Path:
    if not _ID.fullmatch(project_id or ""):
        raise StudioError("There is no such project")
    return models_dir() / "projects" / project_id


def file_for(project_id: str, stem: str, ext: str) -> Path:
    return project_dir(project_id) / f"{project_id}~{stem}.{ext}"


def find_file(filename: str) -> Optional[Path]:
    """A model file by bare name: a project's, or an older one kept flat."""
    if not filename or filename != Path(filename).name or "\\" in filename or ":" in filename:
        return None
    project_id = filename.split("~", 1)[0]
    root = models_dir()
    if "~" in filename and _ID.fullmatch(project_id):
        root = root / "projects" / project_id
    path = root / filename
    return path if path.is_file() else None


_store_lock = threading.RLock()


def load(project_id: str) -> Dict[str, Any]:
    try:
        return json.loads((project_dir(project_id) / "project.json").read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise StudioError("There is no such project") from None


def _save(project: Dict[str, Any]) -> None:
    project["updated"] = time.time()
    path = project_dir(project["id"]) / "project.json"
    partial = path.with_suffix(".tmp")
    partial.write_text(json.dumps(project, ensure_ascii=False, indent=1), encoding="utf-8")
    os.replace(partial, path)


def change(project_id: str, update: Callable[[Dict[str, Any]], None]) -> Dict[str, Any]:
    with _store_lock:
        project = load(project_id)
        update(project)
        _save(project)
        return project


def create(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:32].strip("-") or "model"
    project_id = f"{slug}-{uuid.uuid4().hex[:6]}"
    project_dir(project_id).mkdir(parents=True)
    _save({"id": project_id, "name": _title(name), "created": time.time(), "current": 0,
           "versions": [], "renders": []})
    return project_id


def _title(text: str) -> str:
    return " ".join(text.split())[:60] or "Model"


def rename(project_id: str, name: str) -> Dict[str, Any]:
    if not name.strip():
        raise StudioError("Give the project a name")
    return change(project_id, lambda p: p.update(name=_title(name)))


def delete(project_id: str) -> None:
    if active_job(project_id):
        raise StudioError("Stop the running work first")
    folder = project_dir(project_id)
    load(project_id)
    shutil.rmtree(folder)


def version_of(project: Dict[str, Any], number: Optional[int] = None) -> Dict[str, Any]:
    wanted = number or project["current"]
    found = next((v for v in project["versions"] if v["n"] == wanted), None)
    if not found:
        raise StudioError("This project has no model yet")
    return found


def restore(project_id: str, number: int) -> Dict[str, Any]:
    """Going back only moves the pointer; later versions stay in the list."""
    version_of(load(project_id), number)
    return change(project_id, lambda p: p.update(current=number))


def script_of(project_id: str, number: int) -> str:
    path = file_for(project_id, f"v{number}", "py")
    return path.read_text(encoding="utf-8") if path.is_file() else ""


def delete_render(project_id: str, filename: str) -> Dict[str, Any]:
    project = load(project_id)
    if not any(r["file"] == filename for r in project["renders"]):
        raise StudioError("There is no such picture")
    (project_dir(project_id) / filename).unlink(missing_ok=True)
    return change(project_id, lambda p: p.update(renders=[r for r in p["renders"] if r["file"] != filename]))


def listing() -> List[Dict[str, Any]]:
    """Every project, newest first, without the per-object detail."""
    projects = []
    for path in (models_dir() / "projects").glob("*/project.json"):
        try:
            project = json.loads(path.read_text(encoding="utf-8"))
            job = active_job(project["id"])
            projects.append({
                "id": project["id"], "name": project["name"], "updated": project["updated"],
                "current": project["current"], "versions": len(project["versions"]),
                "thumb": f"{project['id']}~v{project['current']}.png" if project["current"] else None,
                "busy": bool(job),
            })
        except (OSError, ValueError, KeyError):
            logger.warning("Skipping unreadable 3D project %s", path)
    return sorted(projects, key=lambda p: p["updated"], reverse=True)


# --- Jobs -------------------------------------------------------------------


class Job:
    """One piece of work on one project. ``step`` is a key the page translates."""

    def __init__(self, project_id: str, kind: str) -> None:
        self.id = uuid.uuid4().hex[:12]
        self.project_id, self.kind = project_id, kind
        self.state, self.step = "running", "waiting"
        self.error = ""
        self.progress: Optional[float] = None
        self.output = ""
        self.started = time.time()
        self.stop = threading.Event()
        self.process: Optional[subprocess.Popen] = None

    def at(self, step: str) -> None:
        if self.stop.is_set():
            raise Cancelled()
        self.step, self.progress = step, None

    def cancel(self) -> None:
        self.stop.set()
        process = self.process
        if process and process.poll() is None:
            process.kill()

    def view(self) -> Dict[str, Any]:
        return {"id": self.id, "project": self.project_id, "kind": self.kind, "state": self.state,
                "step": self.step, "error": self.error, "progress": self.progress,
                "output": self.output, "started": self.started}


_jobs: Dict[str, Job] = {}  # project id -> its latest job
_jobs_lock = threading.Lock()
# Blender fills the GPU and most cores, so one runs at a time.
_blender = threading.Lock()


def job_of(project_id: str) -> Optional[Job]:
    return _jobs.get(project_id)


def active_job(project_id: str) -> Optional[Job]:
    job = _jobs.get(project_id)
    return job if job and job.state == "running" else None


def begin(project_id: str, kind: str) -> Job:
    with _jobs_lock:
        if active_job(project_id):
            raise StudioError("This project is already working on something")
        job = _jobs[project_id] = Job(project_id, kind)
        return job


def perform(job: Job, work: Callable[[Job], Any]) -> Any:
    """Run ``work`` and settle the job whatever happens."""
    try:
        result = work(job)
        if job.stop.is_set():
            raise Cancelled()
        job.state = "done"
        return result
    except Cancelled:
        job.state = "cancelled"
        raise
    except Exception as exc:
        job.state = "error"
        job.error = str(exc) or type(exc).__name__
        if not isinstance(exc, StudioError):
            logger.exception("3D job failed")
        raise


def start(project_id: str, kind: str, work: Callable[[Job], Any]) -> Job:
    """Same in the background; the page follows along through ``job_of``."""
    job = begin(project_id, kind)

    def run() -> None:
        try:
            perform(job, work)
        except Exception:
            pass  # recorded on the job

    # The active profile's home lives in a context variable.
    threading.Thread(target=contextvars.copy_context().run, args=(run,), daemon=True, name=f"blender-{kind}").start()
    return job


def run_blender(job: Job, spec: Dict[str, Any], base: Optional[Path] = None, timeout: int = BUILD_TIMEOUT) -> Dict[str, Any]:
    """One headless Blender run of ``blender_runtime.py``; returns its result."""
    binary = find_blender_binary()
    if not binary:
        raise StudioError("Blender is not installed on this computer")
    folder = project_dir(job.project_id)
    request, answer = folder / f"{job.id}.job.json", folder / f"{job.id}.result.json"
    answer.unlink(missing_ok=True)
    request.write_text(json.dumps({**spec, "result": str(answer)}), encoding="utf-8")
    command = [binary, "--background", "--factory-startup", "--disable-autoexec"]
    if base:
        command.append(str(base))
    command += ["--python-exit-code", "3", "--python", str(RUNTIME), "--", str(request)]

    while not _blender.acquire(timeout=0.5):
        if job.stop.is_set():
            request.unlink(missing_ok=True)
            raise Cancelled()
    tail: List[str] = []
    timed_out = threading.Event()
    try:
        if job.stop.is_set():
            raise Cancelled()
        process = job.process = subprocess.Popen(
            command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL,
            text=True, encoding="utf-8", errors="replace", env=blender_env(), cwd=str(folder), **_hidden(),
        )
        if job.stop.is_set():  # cancelled between the check and the start
            process.kill()

        def expire() -> None:
            timed_out.set()
            process.kill()

        clock = threading.Timer(timeout, expire)
        clock.start()
        try:
            for line in process.stdout:
                tail = [*tail[-60:], line.rstrip()]
                frame = re.search(r"\bframe (\d+)", line)
                if frame and spec.get("frames"):
                    job.progress = min(1.0, int(frame.group(1)) / spec["frames"])
            process.wait()
        finally:
            clock.cancel()
            process.stdout.close()
        if job.stop.is_set():
            raise Cancelled()
        if timed_out.is_set():
            return {"ok": False, "script_error": True, "error": f"Blender was stopped after {timeout} seconds. Make the scene lighter."}
        if not answer.is_file():
            raise StudioError("Blender closed unexpectedly:\n" + "\n".join(tail[-12:]))
        return json.loads(answer.read_text(encoding="utf-8"))
    finally:
        job.process = None
        _blender.release()
        request.unlink(missing_ok=True)
        answer.unlink(missing_ok=True)


# --- Scripts ----------------------------------------------------------------

_MODULES = {"bpy", "bmesh", "mathutils", "math", "cmath", "random", "colorsys", "itertools", "functools",
            "collections", "dataclasses", "typing", "enum", "statistics", "string", "re", "numpy", "__future__"}
_CALLS = {"open", "exec", "eval", "compile", "__import__", "input", "breakpoint", "globals", "vars", "locals",
          "getattr", "setattr", "delattr"}
_BPY = re.compile(
    r"bpy\.(app|path|utils|msgbus)\b"
    r"|bpy\.data\.libraries\b"
    r"|bpy\.ops\.(wm|script|text|render|image|sound|export_\w+|import_\w+|preferences|extensions|file|console)\b"
)
_FILE_METHODS = {"save", "save_render", "save_as", "filepath_from_user", "driver_add", "as_module", "tofile", "fromfile",
                 "savetxt", "loadtxt", "genfromtxt", "memmap", "ctypeslib", "savez", "load_library"}


def check_script(source: str) -> Optional[str]:
    """Why a model-written script may not run, or None.

    It only has to build geometry, so files, network, processes and Blender's
    own file operators are refused.
    shortcut: this reads the source and is not a sandbox; run Blender under a
    restricted OS account if scripts from strangers are ever accepted.
    """
    try:
        tree = ast.parse(source)
    except SyntaxError as exc:
        return f"line {exc.lineno}: {exc.msg}"
    for node in ast.walk(tree):
        names: List[str] = []
        if isinstance(node, ast.Import):
            names = [a.name.split(".")[0] for a in node.names]
        elif isinstance(node, ast.ImportFrom):
            names = [(node.module or "").split(".")[0]]
            if names == ["bpy"]:
                return f"line {node.lineno}: write 'import bpy' and use full names"
        elif isinstance(node, ast.alias) and node.name.startswith("bpy.") and node.asname:
            return "write 'import bpy' and use full names"
        blocked = [n for n in names if n not in _MODULES]
        if blocked:
            return f"line {node.lineno}: importing {blocked[0]} is not allowed"
        if isinstance(node, ast.Name) and (node.id in _CALLS or node.id.startswith("__") and node.id != "__name__"):
            return f"line {node.lineno}: {node.id} is not allowed"
        if isinstance(node, ast.Attribute):
            if node.attr.startswith("__") or node.attr in _FILE_METHODS:
                return f"line {node.lineno}: .{node.attr} is not allowed"
            found = _BPY.match(ast.unparse(node))
            if found:
                return f"line {node.lineno}: {found.group(0)} is not allowed; only build the scene"
        # `ops = bpy.ops` would hide the names above.
        value = getattr(node, "value", None)
        if isinstance(node, (ast.Assign, ast.NamedExpr, ast.AnnAssign)) and value is not None:
            if ast.unparse(value) in {"bpy", "bpy.ops", "bpy.data"}:
                return f"line {node.lineno}: use {ast.unparse(value)} by its full name"
    return None


GUIDE = """You write Blender Python (bpy) scripts that build 3D models. They run headless in Blender {version}.

Answer with one short sentence for the user saying what you made or changed, then ONE ```python block with the whole script. First line of the script: `# Name: <two to four words>`.

The scene is {scene}. Lighting, camera, floor, rendering and export are done for you: never add them (a light that belongs to the model, such as a lamp, is fine).

Rules
- Allowed imports: bpy, bmesh, mathutils, math, random, colorsys, itertools, functools, collections, dataclasses, numpy. No files, network, getattr/setattr, bpy.app, bpy.utils, or bpy.ops for wm, render, import or export. Always write bpy.ops and bpy.data in full.
- Z is up, units are metres at believable real sizes, the model stands on z = 0 centred on the origin, its front faces -Y.
- Put sizes and colours in named constants at the top so they are easy to change. Seed any randomness.
- One object per meaningful part, with a clear name ("Seat", "Leg 1"). Parts must touch or overlap; nothing floats. Check positions with arithmetic: primitives are centred on their location, so a leg of height h sits at z = h/2.
- Prefer bmesh, curves with bevel, lathe (spin/screw), and modifiers (bevel, subdivision, mirror, array, solidify, boolean) over bare boxes. Give hard edges a small bevel and smooth-shade curved surfaces (`obj.data.shade_smooth()`).
- Aim for a recognisable silhouette and real construction detail: seams, trims, handles, thickness. Stay under about 300,000 triangles.
- Materials: Principled BSDF, found by `node.type == 'BSDF_PRINCIPLED'`. Inputs are named "Base Color", "Roughness", "Metallic", "Alpha", "Emission Color", "Emission Strength", "Transmission Weight", "Coat Weight", "Subsurface Weight", "Specular IOR Level". Set flat values on them: procedural texture nodes are lost in the web preview. Base colours are linear RGB.
- Removed from current Blender, do not use: use_auto_smooth, calc_normals, bpy.ops.object.shade_auto_smooth, "Specular", "Emission", "Transmission", "Subsurface", "Clearcoat" inputs, and material.shadow_method."""


def _ask(job: Job, messages: List[Dict[str, Any]], vision: bool) -> str:
    from agent.auxiliary_client import call_llm, extract_content_or_reasoning

    try:
        response = call_llm(task="vision" if vision else "blender", messages=messages, max_tokens=16000, timeout=300)
    except Exception as exc:
        logger.warning("3D script request failed: %s", exc)
        raise StudioError(f"The AI model could not answer: {exc}") from exc
    if job.stop.is_set():
        raise Cancelled()
    if getattr(response.choices[0], "finish_reason", None) == "length":
        raise StudioError("The AI model ran out of room writing the script. Ask for something simpler, or choose a larger model.")
    return extract_content_or_reasoning(response) or ""


def split_reply(reply: str) -> tuple[str, str]:
    """(what it says, the script)."""
    blocks = re.findall(r"```(?:python|py)?[ \t]*\n(.*?)```", reply, re.S)
    said = re.sub(r"```.*?```", "", reply, flags=re.S).strip()
    return " ".join(said.split())[:400], max(blocks, key=len).strip() + "\n" if blocks else ""


def _picture(path: Path) -> str:
    import base64

    return "data:image/png;base64," + base64.b64encode(path.read_bytes()).decode("ascii")


def _content(text: str, image: Optional[str]) -> Any:
    return [{"type": "text", "text": text}, {"type": "image_url", "image_url": {"url": image}}] if image else text


# --- Work -------------------------------------------------------------------


def _version_files(project_id: str, stem: str) -> Dict[str, str]:
    return {key: str(file_for(project_id, stem, ext)) for key, ext in (("blend", "blend"), ("glb", "glb"), ("thumb", "png"))}


def _commit(project_id: str, stem: str, scene: Dict[str, Any], **fields: Any) -> Dict[str, Any]:
    """Publish a finished build as the next version. Until here nothing of it
    is visible, so a failed or cancelled job leaves the project as it was."""
    with _store_lock:
        project = load(project_id)
        number = max([v["n"] for v in project["versions"]], default=0) + 1
        for ext in ("blend", "glb", "png", "py"):
            built = file_for(project_id, stem, ext)
            if built.is_file():
                os.replace(built, file_for(project_id, f"v{number}", ext))
        version = {"n": number, "created": time.time(), "scene": scene, **fields}
        project["versions"].append(version)
        project["current"] = number
        _save(project)
        return version


def _discard(project_id: str, stem: str) -> None:
    for path in project_dir(project_id).glob(f"{project_id}~{stem}.*"):
        path.unlink(missing_ok=True)


def _build(job: Job, source: str, stem: str, base: Optional[int]) -> Dict[str, Any]:
    script = file_for(job.project_id, stem, "py")
    script.write_text(source, encoding="utf-8")
    spec = {"action": "build", "script": str(script), "on_base": bool(base), **_version_files(job.project_id, stem)}
    return run_blender(job, spec, file_for(job.project_id, f"v{base}", "blend") if base else None)


def write_model(job: Job, text: str, image: Optional[str] = None, improve: bool = False,
                parent: Optional[int] = None) -> Dict[str, Any]:
    """Ask the model for a script, run it, and have it fix what breaks."""
    project_id = job.project_id
    project = load(project_id)
    before = version_of(project, parent) if project["versions"] else None
    binary = find_blender_binary()
    if not binary:
        raise StudioError("Blender is not installed on this computer")

    base = before.get("base") if before else None
    source = script_of(project_id, before["n"]) if before else ""
    if before and (not source or base):
        # An imported or hand-made scene has no script that rebuilds it, so the
        # new script changes the scene as it stands.
        base, source = before["n"], ""

    request = text
    if source:
        request = f"This script builds the current model:\n```python\n{source}```\n"
        if before.get("edits"):
            request += ("The user then changed these objects by hand (degrees, linear colours). Keep the changes in your script:\n"
                        f"{json.dumps(before['edits'], ensure_ascii=False)}\n")
        request += f"\nChange it as asked and keep everything else as it is: {text}"
    elif before:
        parts = [{k: o[k] for k in ("name", "location", "size", "material")} for o in before["scene"]["objects"][:80]]
        request = f"Objects already in the scene:\n{json.dumps(parts, ensure_ascii=False)}\n\nWrite a script that changes this scene as asked: {text}"
    if image:
        request += "\n\nThe attached picture is the reference."

    scene = "already loaded with the user's model; change it and never clear it" if base else "empty"
    system = {"role": "system", "content": GUIDE.format(version=blender_version(binary).replace("Blender ", ""), scene=scene)}
    first = {"role": "user", "content": _content(request, image)}
    messages = [system, first]
    stem = f"build-{job.id}"
    try:
        job.at("writing")
        said, script = split_reply(_ask(job, messages, bool(image)))
        for attempt in range(MAX_REPAIRS + 1):
            problem = check_script(script) if script else "there was no ```python block in the answer"
            if not problem:
                job.at("building")
                result = _build(job, script, stem, base)
                if result["ok"]:
                    break
                if not result.get("script_error"):
                    raise StudioError(result["error"])
                problem = result["error"]
            if attempt == MAX_REPAIRS:
                raise StudioError(f"The script still failed after {MAX_REPAIRS} fixes. Last problem: {problem}")
            job.at("fixing")
            messages = [system, first, {"role": "assistant", "content": f"{said}\n```python\n{script}```"},
                        {"role": "user", "content": f"That script failed:\n{problem}\n\nReturn the whole corrected script."}]
            fixed_said, script = split_reply(_ask(job, messages, bool(image)))
            said = said or fixed_said

        if improve:
            scene_info, better = _improve(job, text, script, stem, base, system)
            if better:
                script, result = better, {"scene": scene_info}

        name = re.match(r"#\s*Name:\s*(.+)", script)
        version = _commit(project_id, stem, result["scene"], kind="prompt", prompt=text, said=said, base=base,
                          parent=before["n"] if before else None)
        if name and version["n"] == 1:
            change(project_id, lambda p: p.update(name=_title(name.group(1))))
        return version
    finally:
        _discard(project_id, stem)
        _discard(project_id, f"better-{job.id}")


def _improve(job: Job, text: str, script: str, stem: str, base: Optional[int], system: Dict[str, Any]) -> tuple:
    """One look at the picture. Any trouble here keeps the model that works."""
    job.at("looking")
    second = f"better-{job.id}"
    question = (f"The request was: {text}\n\nThis script made the attached picture:\n```python\n{script}```\n"
                "Look for parts that float, intersect wrongly, are missing, out of proportion or hard to recognise. "
                "If it is good, answer only OK. Otherwise return the whole corrected script.")
    try:
        reply = _ask(job, [system, {"role": "user", "content": _content(question, _picture(file_for(job.project_id, stem, "png")))}], True)
        _, better = split_reply(reply)
        if not better or check_script(better):
            return None, ""
        job.at("improving")
        result = _build(job, better, second, base)
        if not result["ok"]:
            return None, ""
    except Cancelled:
        raise
    except StudioError as exc:
        logger.info("3D self-check skipped: %s", exc)
        return None, ""
    for ext in ("blend", "glb", "png", "py"):
        os.replace(file_for(job.project_id, second, ext), file_for(job.project_id, stem, ext))
    return result["scene"], better


def _simple(job: Job, step: str, spec: Dict[str, Any], loaded: Optional[Path], **fields: Any) -> Dict[str, Any]:
    """A one-run job that ends in a new version."""
    stem = f"build-{job.id}"
    try:
        job.at(step)
        result = run_blender(job, {**spec, **_version_files(job.project_id, stem)}, loaded)
        if not result["ok"]:
            raise StudioError(result["error"])
        return _commit(job.project_id, stem, result["scene"], **fields)
    finally:
        _discard(job.project_id, stem)


def run_script(job: Job, source: str, parent: Optional[int] = None, base: Optional[int] = None, label: str = "") -> Dict[str, Any]:
    """The user's (or the chat agent's) own script."""
    stem = f"build-{job.id}"
    try:
        job.at("building")
        result = _build(job, source, stem, base)
        if not result["ok"]:
            raise StudioError(result["error"])
        return _commit(job.project_id, stem, result["scene"], kind="script", prompt=label, base=base, parent=parent)
    finally:
        _discard(job.project_id, stem)


def edit(job: Job, changes: List[Dict[str, Any]], parent: Optional[int] = None) -> Dict[str, Any]:
    before = version_of(load(job.project_id), parent)
    script = file_for(job.project_id, f"v{before['n']}", "py")
    version = _simple(job, "editing", {"action": "edit", "changes": changes},
                      file_for(job.project_id, f"v{before['n']}", "blend"),
                      kind="edit", objects=[c["object"] for c in changes], parent=before["n"],
                      base=before.get("base"), edits=[*before.get("edits", []), *changes])
    if script.is_file():
        shutil.copyfile(script, file_for(job.project_id, f"v{version['n']}", "py"))
    return version


def import_file(job: Job, path: Path, label: str = "") -> Dict[str, Any]:
    return _simple(job, "importing", {"action": "import", "source": str(path)}, None,
                   kind="import", prompt=label or path.name, base=None, parent=load(job.project_id)["current"] or None)


def render(job: Job, options: Dict[str, Any]) -> Dict[str, Any]:
    project = load(job.project_id)
    number = version_of(project, options.get("version"))["n"]
    video = int(options.get("frames") or 0) > 1
    output = file_for(job.project_id, f"render-{job.id}", "mp4" if video else "png")
    job.at("rendering")
    try:
        result = run_blender(job, {**options, "action": "render", "output": str(output)},
                             file_for(job.project_id, f"v{number}", "blend"), RENDER_TIMEOUT)
        if not result["ok"] or not output.is_file():
            raise StudioError(result.get("error") or "Blender finished without a picture")
    except Exception:
        output.unlink(missing_ok=True)
        raise
    entry = {"file": output.name, "created": time.time(), "version": number, "video": video,
             "width": options["width"], "height": options["height"]}
    change(job.project_id, lambda p: p["renders"].insert(0, entry))
    return entry


def export(job: Job, fmt: str, number: Optional[int] = None) -> Path:
    if fmt not in EXPORT_FORMATS:
        raise StudioError(f"Cannot export {fmt}")
    number = version_of(load(job.project_id), number)["n"]
    output = file_for(job.project_id, f"v{number}", fmt)
    if not output.is_file():  # blend and glb already exist for every version
        job.at("exporting")
        result = run_blender(job, {"action": "export", "format": fmt, "output": str(output)},
                             file_for(job.project_id, f"v{number}", "blend"))
        if not result["ok"] or not output.is_file():
            output.unlink(missing_ok=True)
            raise StudioError(result.get("error") or "Blender finished without a file")
    job.output = output.name
    return output


# --- Working in Blender itself ------------------------------------------------


def _work_file(project_id: str) -> Path:
    return file_for(project_id, "work", "blend")


def open_in_blender(project_id: str) -> None:
    """Open a working copy, so saving there never rewrites a version."""
    binary = find_blender_binary()
    if not binary:
        raise StudioError("Blender is not installed on this computer")
    number = version_of(load(project_id))["n"]
    work = _work_file(project_id)
    shutil.copyfile(file_for(project_id, f"v{number}", "blend"), work)
    change(project_id, lambda p: p.update(work=work.stat().st_mtime_ns))
    subprocess.Popen([binary, "--disable-autoexec", str(work)], env=blender_env(), stdin=subprocess.DEVNULL,
                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def changed_in_blender(project: Dict[str, Any]) -> bool:
    try:
        return bool(project.get("work")) and _work_file(project["id"]).stat().st_mtime_ns != project["work"]
    except OSError:
        return False


def bring_back(job: Job) -> Dict[str, Any]:
    work = _work_file(job.project_id)
    stamp = work.stat().st_mtime_ns
    version = import_file(job, work, "Blender")
    change(job.project_id, lambda p: p.update(work=stamp))
    return version


def detail(project_id: str) -> Dict[str, Any]:
    project = load(project_id)
    job = job_of(project_id)
    return {**project, "changed_in_blender": changed_in_blender(project), "job": job.view() if job else None}
