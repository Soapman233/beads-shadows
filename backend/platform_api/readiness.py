"""Read-only startup probe for the database configured for this installation."""
from functools import lru_cache
from pathlib import Path

from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy.exc import SQLAlchemyError

from .db import enabled, session_factory


@lru_cache(maxsize=1)
def migration_heads():
    migrations = Path(__file__).resolve().parents[1] / "migrations"
    return set(ScriptDirectory(str(migrations)).get_heads())


def database_status():
    if not enabled():
        return "disabled"
    try:
        factory = session_factory()
    except ValueError:
        return "invalid_configuration"
    try:
        with factory() as database:
            current = MigrationContext.configure(database.connection()).get_current_heads()
    except SQLAlchemyError:
        return "unavailable"
    return "ready" if set(current) == migration_heads() else "migration_required"


if __name__ == "__main__":
    status = database_status()
    print(f"Database: {status}")
    raise SystemExit(0 if status in ("ready", "disabled") else 1)
