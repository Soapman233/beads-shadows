"""Per-bead placement progress shared by the owner's devices on an immutable chart."""
import hashlib
import json
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, StrictInt
from sqlalchemy import ForeignKey, JSON, select
from sqlalchemy.orm import Mapped, Session, mapped_column

from .auth import User, current_user
from .db import Base, get_db
from .projects import ProjectVersion, find_project

router = APIRouter(prefix="/projects", tags=["逐颗制作"])


class MakingProgress(Base):
    __tablename__ = "version_making_progress"
    version_id: Mapped[str] = mapped_column(ForeignKey("project_versions.id", ondelete="CASCADE"), primary_key=True)
    revision: Mapped[int]
    marks: Mapped[list] = mapped_column(JSON)
    device_sequences: Mapped[dict] = mapped_column(JSON)


class Change(BaseModel):
    model_config = ConfigDict(extra="forbid")
    index: StrictInt = Field(ge=0)
    done: bool = Field(strict=True)
    sequence: StrictInt = Field(ge=1, le=2**53 - 1)


class Changes(BaseModel):
    model_config = ConfigDict(extra="forbid")
    device: UUID
    changes: list[Change] = Field(min_length=1, max_length=256)


def chart_version(db, user, project_id, revision, signature, *, lock=False):
    project = find_project(db, user, project_id, lock=lock)
    if revision < 1 or revision > project.revision:
        raise HTTPException(404, "未找到图纸版本")
    # Trash/restore can advance project metadata without creating a chart version.
    query = select(ProjectVersion).where(ProjectVersion.project_id == project.id, ProjectVersion.revision <= revision)
    version = db.scalar(query.order_by(ProjectVersion.revision.desc()).limit(1))
    pattern = version.data.get("pattern") if version else None
    if not pattern:
        raise HTTPException(409, "此版本没有可同步的图纸")
    colors = sorted([[c["code"], c["hex"].upper()] for c in pattern["palette"]],
                    key=lambda c: c[0].encode("utf-16-be"))
    values = [pattern["width"], pattern["height"], pattern["cells"], colors]
    encoded = json.dumps(values, ensure_ascii=False, separators=(",", ":")).encode()
    if hashlib.sha256(encoded).hexdigest() != signature:
        raise HTTPException(409, "本机图纸与账号版本不同，请先同步项目")
    return version


def snapshot(row):
    return {"revision": row.revision, "marks": row.marks} if row else {"revision": 0, "marks": []}


@router.get("/{project_id}/versions/{revision}/making-marks")
def get_marks(project_id: str, revision: int, signature: str = Query(pattern=r"^[0-9a-f]{64}$"),
              user: User = Depends(current_user), db: Session = Depends(get_db)):
    version = chart_version(db, user, project_id, revision, signature)
    return snapshot(db.get(MakingProgress, version.id))


@router.patch("/{project_id}/versions/{revision}/making-marks")
def update_marks(project_id: str, revision: int, body: Changes, signature: str = Query(pattern=r"^[0-9a-f]{64}$"),
                 user: User = Depends(current_user), db: Session = Depends(get_db)):
    version = chart_version(db, user, project_id, revision, signature, lock=True)
    cells = version.data["pattern"]["cells"]
    previous = 0
    for change in body.changes:
        if change.sequence <= previous or change.index >= len(cells) or cells[change.index] is None:
            raise HTTPException(422, "制作记录包含无效格子或顺序")
        previous = change.sequence
    row = db.scalar(select(MakingProgress).where(MakingProgress.version_id == version.id).with_for_update())
    if row is None:
        row = MakingProgress(version_id=version.id, revision=0, marks=[], device_sequences={})
        db.add(row)
    device = str(body.device)
    cursor = row.device_sequences.get(device, 0)
    if previous > cursor:
        marks = set(row.marks)
        for change in body.changes:
            if change.sequence > cursor:
                if change.done:
                    marks.add(change.index)
                else:
                    marks.discard(change.index)
        row.marks = sorted(marks)
        row.device_sequences = {**row.device_sequences, device: previous}
        row.revision += 1
    db.commit()
    return snapshot(row)
