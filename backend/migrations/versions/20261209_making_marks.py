"""Persist version-specific bead placements and retry cursors."""
from alembic import op
import sqlalchemy as sa

revision = "20261209_making_marks"
down_revision = "20261124_structure_lease"
branch_labels = depends_on = None


def upgrade():
    op.create_table(
        "version_making_progress",
        sa.Column("version_id", sa.String(36), sa.ForeignKey("project_versions.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("marks", sa.JSON(), nullable=False),
        sa.Column("device_sequences", sa.JSON(), nullable=False),
        mysql_engine="InnoDB", mysql_charset="utf8mb4",
    )


def downgrade():
    op.drop_table("version_making_progress")
