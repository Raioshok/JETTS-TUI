"""REST for the desktop Blender page, mounted at /api/plugins/blender/.

Thin: every rule lives in ``tools/blender_studio.py``. Work runs as a job; the
page polls ``GET /projects/{id}`` while one is running.
"""

from __future__ import annotations

import asyncio
import base64
import re
import time
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional

from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from tools import blender_studio as studio

router = APIRouter()

MAX_UPLOAD_BYTES = 100 * 1024 * 1024
MAX_IMAGE_CHARS = 12_000_000
_CHUNK = 64 * 1024
_TYPES = {".glb": "model/gltf-binary", ".gltf": "model/gltf+json", ".mp4": "video/mp4", ".obj": "text/plain", ".png": "image/png"}

Vector = List[float]


class PromptRequest(BaseModel):
    text: str = Field(min_length=1, max_length=8000)
    image: Optional[str] = Field(None, max_length=MAX_IMAGE_CHARS, pattern=r"^data:image/(png|jpeg|webp|gif);base64,")
    improve: bool = False


class ScriptRequest(BaseModel):
    script: str = Field(min_length=1, max_length=400_000)
    version: Optional[int] = None


class MaterialChange(BaseModel):
    color: Optional[Vector] = Field(None, min_length=3, max_length=3)
    roughness: Optional[float] = Field(None, ge=0, le=1)
    metallic: Optional[float] = Field(None, ge=0, le=1)
    alpha: Optional[float] = Field(None, ge=0, le=1)
    emission: Optional[float] = Field(None, ge=0, le=100)


class ObjectChange(BaseModel):
    object: str
    name: Optional[str] = Field(None, min_length=1, max_length=60)
    location: Optional[Vector] = Field(None, min_length=3, max_length=3)
    rotation: Optional[Vector] = Field(None, min_length=3, max_length=3)
    scale: Optional[Vector] = Field(None, min_length=3, max_length=3)
    material: Optional[MaterialChange] = None
    action: Optional[Literal["bevel", "delete", "duplicate", "flat", "ground", "simplify", "smooth", "subdivide"]] = None


class EditRequest(BaseModel):
    changes: List[ObjectChange] = Field(min_length=1, max_length=200)


class Camera(BaseModel):
    position: Vector = Field(min_length=3, max_length=3)
    target: Vector = Field(min_length=3, max_length=3)
    fov: float = Field(40, gt=1, lt=170)


class RenderRequest(BaseModel):
    width: int = Field(1280, ge=64, le=4096)
    height: int = Field(960, ge=64, le=4096)
    final: bool = False
    samples: int = Field(64, ge=1, le=1024)
    lighting: Literal["night", "soft", "studio", "sunset"] = "studio"
    transparent: bool = False
    frames: int = Field(0, ge=0, le=480)
    camera: Optional[Camera] = None


class NameRequest(BaseModel):
    name: str = Field(max_length=200)


class ImportRequest(BaseModel):
    path: str


def _guard(call, *args, **kwargs) -> Any:
    try:
        return call(*args, **kwargs)
    except studio.StudioError as exc:
        missing = str(exc).startswith("There is no such")
        raise HTTPException(status_code=404 if missing else 409, detail=str(exc)) from exc


def _start(project_id: str, kind: str, work) -> Dict[str, Any]:
    if not studio.find_blender_binary():
        raise HTTPException(status_code=503, detail="Blender is not installed on this computer")
    _guard(studio.load, project_id)
    _guard(studio.start, project_id, kind, work)
    return _guard(studio.detail, project_id)


def _require_blender() -> None:
    """Before a new project is made, so none is left empty."""
    if not studio.find_blender_binary():
        raise HTTPException(status_code=503, detail="Blender is not installed on this computer")


@router.get("/status")
def get_status():
    binary = studio.find_blender_binary()
    return {"available": binary is not None, "version": studio.blender_version(binary) if binary else "",
            "folder": str(studio.models_dir() / "projects")}


@router.get("/projects")
def list_projects():
    # Models made before projects existed sit loose in the folder.
    loose = [str(p) for p in sorted(studio.models_dir().iterdir()) if p.is_file() and p.suffix.lower() in studio.IMPORT_EXTS]
    return {"projects": studio.listing(), "loose": loose}


@router.post("/projects")
def create_project(req: PromptRequest):
    _require_blender()
    project_id = studio.create(req.text)
    return _start(project_id, "prompt", lambda job: studio.write_model(job, req.text, req.image, req.improve))


@router.get("/projects/{project_id}")
def get_project(project_id: str):
    return _guard(studio.detail, project_id)


@router.patch("/projects/{project_id}")
def rename_project(project_id: str, req: NameRequest):
    _guard(studio.rename, project_id, req.name)
    return _guard(studio.detail, project_id)


@router.delete("/projects/{project_id}")
def delete_project(project_id: str):
    _guard(studio.delete, project_id)
    return {"ok": True}


@router.post("/projects/{project_id}/prompt")
def prompt_project(project_id: str, req: PromptRequest):
    return _start(project_id, "prompt", lambda job: studio.write_model(job, req.text, req.image, req.improve))


@router.get("/projects/{project_id}/script/{version}")
def get_script(project_id: str, version: int):
    return {"script": _guard(studio.script_of, project_id, version)}


@router.post("/projects/{project_id}/script")
def run_project_script(project_id: str, req: ScriptRequest):
    parent = _guard(lambda: studio.version_of(studio.load(project_id), req.version))
    return _start(project_id, "script", lambda job: studio.run_script(job, req.script, parent["n"], parent.get("base")))


@router.post("/projects/{project_id}/edit")
def edit_project(project_id: str, req: EditRequest):
    changes = [c.model_dump(exclude_none=True) for c in req.changes]
    return _start(project_id, "edit", lambda job: studio.edit(job, changes))


@router.post("/projects/{project_id}/restore/{version}")
def restore_version(project_id: str, version: int):
    _guard(studio.restore, project_id, version)
    return _guard(studio.detail, project_id)


@router.post("/projects/{project_id}/render")
def render_project(project_id: str, req: RenderRequest):
    return _start(project_id, "render", lambda job: studio.render(job, req.model_dump(exclude_none=True)))


@router.delete("/projects/{project_id}/renders/{filename}")
def delete_render(project_id: str, filename: str):
    _guard(studio.delete_render, project_id, filename)
    return _guard(studio.detail, project_id)


@router.post("/projects/{project_id}/export/{fmt}")
def export_project(project_id: str, fmt: str):
    return _start(project_id, "export", lambda job: studio.export(job, fmt))


@router.post("/projects/{project_id}/cancel")
def cancel_job(project_id: str):
    job = studio.active_job(project_id)
    if job:
        job.cancel()
    return _guard(studio.detail, project_id)


@router.post("/projects/{project_id}/open")
def open_project(project_id: str):
    _guard(studio.open_in_blender, project_id)
    return _guard(studio.detail, project_id)


@router.post("/projects/{project_id}/bring-back")
def bring_back(project_id: str):
    return _start(project_id, "import", studio.bring_back)


def _import(path: Path, name: str) -> Dict[str, Any]:
    _require_blender()
    project_id = studio.create(Path(name).stem)
    return _start(project_id, "import", lambda job: studio.import_file(job, path, name))


@router.post("/import")
def import_model(req: ImportRequest):
    path = Path(req.path)
    if path.suffix.lower() not in studio.IMPORT_EXTS or not path.is_file():
        raise HTTPException(status_code=400, detail="Choose a .blend, .glb, .gltf, .fbx, .obj, .stl or .ply file")
    return _import(path, path.name)


def _sanitize_stem(raw_name: str) -> str:
    return re.sub(r"[^A-Za-z0-9._-]", "_", Path(raw_name).stem).strip("._-")[:64] or "model"


@router.post("/upload")
async def upload_model(file: UploadFile = File(...)):
    """For a remote backend, which cannot read the user's own path."""
    name = file.filename or "model.glb"
    ext = Path(name).suffix.lower()
    if ext not in studio.IMPORT_EXTS:
        raise HTTPException(status_code=400, detail="Choose a .blend, .glb, .gltf, .fbx, .obj, .stl or .ply file")
    target = studio.models_dir() / f"upload_{int(time.time())}_{_sanitize_stem(name)}{ext}"
    written = 0
    try:
        with target.open("wb") as buffer:
            while chunk := await file.read(_CHUNK):
                written += len(chunk)
                if written > MAX_UPLOAD_BYTES:
                    raise HTTPException(status_code=413, detail=f"The file is over {MAX_UPLOAD_BYTES // (1024 * 1024)} MB")
                buffer.write(chunk)
    except BaseException:
        target.unlink(missing_ok=True)
        raise
    return await asyncio.to_thread(_import, target, name)


def _file(filename: str) -> Path:
    path = studio.find_file(filename)
    if not path:
        raise HTTPException(status_code=404, detail="File not found")
    return path


@router.get("/files/{filename}")
def get_model_file(filename: str):
    path = _file(filename)
    return FileResponse(path=str(path), media_type=_TYPES.get(path.suffix.lower(), "application/octet-stream"), filename=filename)


@router.get("/data/{filename}")
def get_model_data(filename: str):
    """The same file for a remote desktop, whose only door here is JSON."""
    path = _file(filename)
    kind = _TYPES.get(path.suffix.lower(), "application/octet-stream")
    return {"url": f"data:{kind};base64,{base64.b64encode(path.read_bytes()).decode('ascii')}"}
