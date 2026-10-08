"""SQL building blocks for migrations: the runtime role and row-level security.

Migrations call these instead of repeating the SQL. **Never change what an existing
helper emits** — migrations that already ran would silently mean something else.
Add a new helper (or a `_v2`) instead.
"""

from alembic import op

APP_ROLE = "muse_app"

# NULLIF: once a custom setting has been used in a session, "unset" reads as ''.
_CURRENT_WORKSPACE = "NULLIF(current_setting('app.workspace_id', true), '')::uuid"
_CURRENT_USER = "NULLIF(current_setting('app.user_id', true), '')::uuid"


def create_app_role() -> None:
    """Create `muse_app` (idempotent) and grant it DML on everything in `public`.

    The role is cluster-wide and may be shared by several databases (dev and test),
    so downgrades revoke its privileges here but never drop it. It is created
    NOLOGIN: production logs in as a separate LOGIN role that is a member of it.
    """
    op.execute(
        f"""
        DO $$ BEGIN
            IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '{APP_ROLE}') THEN
                CREATE ROLE {APP_ROLE} NOLOGIN;
            END IF;
        END $$;
        """
    )
    op.execute(f"GRANT USAGE ON SCHEMA public TO {APP_ROLE}")
    op.execute(f"GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO {APP_ROLE}")
    op.execute(f"GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO {APP_ROLE}")
    op.execute(
        "ALTER DEFAULT PRIVILEGES IN SCHEMA public "
        f"GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO {APP_ROLE}"
    )
    op.execute(
        f"ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO {APP_ROLE}"
    )


def drop_app_role_grants() -> None:
    op.execute(
        "ALTER DEFAULT PRIVILEGES IN SCHEMA public "
        f"REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLES FROM {APP_ROLE}"
    )
    op.execute(
        "ALTER DEFAULT PRIVILEGES IN SCHEMA public "
        f"REVOKE USAGE, SELECT ON SEQUENCES FROM {APP_ROLE}"
    )
    op.execute(f"REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM {APP_ROLE}")
    op.execute(f"REVOKE ALL ON ALL TABLES IN SCHEMA public FROM {APP_ROLE}")
    op.execute(f"REVOKE USAGE ON SCHEMA public FROM {APP_ROLE}")


def enable_tenant_rls(table: str) -> None:
    """Force RLS on a tenant table: rows are visible and writable only while the
    transaction's `app.workspace_id` matches their `workspace_id`."""
    op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
    op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
    op.execute(
        f"CREATE POLICY tenant_isolation ON {table} "
        f"USING (workspace_id = {_CURRENT_WORKSPACE}) "
        f"WITH CHECK (workspace_id = {_CURRENT_WORKSPACE})"
    )


def disable_tenant_rls(table: str) -> None:
    op.execute(f"DROP POLICY IF EXISTS tenant_isolation ON {table}")
    op.execute(f"ALTER TABLE {table} NO FORCE ROW LEVEL SECURITY")
    op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")


def append_only(table: str) -> None:
    """The runtime role may add and read rows, never change or remove them."""
    op.execute(f"REVOKE UPDATE, DELETE ON {table} FROM {APP_ROLE}")


def owner_only(table: str, column: str = "user_id") -> None:
    """On top of tenant isolation, rows are visible and writable only to the person
    they belong to (`app.user_id`). RESTRICTIVE: it narrows every other policy."""
    op.execute(
        f"CREATE POLICY owner_only ON {table} AS RESTRICTIVE "
        f"USING ({column} = {_CURRENT_USER}) "
        f"WITH CHECK ({column} = {_CURRENT_USER})"
    )


def drop_owner_only(table: str) -> None:
    op.execute(f"DROP POLICY IF EXISTS owner_only ON {table}")
