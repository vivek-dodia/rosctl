"""Pre-flight check run by docker-entrypoint.sh before ``alembic upgrade head``.

A database that was only ever created by the app's startup ``create_all`` has the tables but no
``alembic_version`` row. Running ``alembic upgrade head`` on it replays migration 001 against
existing tables and crash-loops the container with "relation already exists". This script tells
the two cases apart so the operator gets a clear instruction instead.

Exit codes: 0 = safe to upgrade (stamped, or empty database); 2 = legacy unstamped database.
"""
import asyncio
import sys

from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from app.config import get_settings

# Any of these existing without alembic_version means create_all built the schema
SENTINEL_TABLES = ("devices", "users", "system_settings")


async def _check() -> int:
    engine = create_async_engine(get_settings().database_url, pool_pre_ping=True)
    try:
        async with engine.connect() as conn:
            tables = {
                row[0] for row in (await conn.execute(text(
                    "SELECT tablename FROM pg_tables WHERE schemaname = current_schema()"
                ))).all()
            }
    finally:
        await engine.dispose()

    if "alembic_version" in tables:
        return 0
    if not tables.intersection(SENTINEL_TABLES):
        return 0  # empty database: alembic will create everything
    print(
        "This database was created by the application without Alembic (no alembic_version table).\n"
        "Stamp it at the revision matching its schema before upgrading, e.g.:\n"
        "    docker compose exec backend alembic stamp <revision>\n"
        "or start once with SKIP_MIGRATIONS=1 and run the migrations yourself.",
        file=sys.stderr,
    )
    return 2


if __name__ == "__main__":
    sys.exit(asyncio.run(_check()))
