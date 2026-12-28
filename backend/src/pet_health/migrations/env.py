"""Run by Alembic. The caller, `pet_health.db.migrate`, supplies the connection."""

from alembic import context

from pet_health.models import Base

context.configure(
    connection=context.config.attributes["connection"],
    target_metadata=Base.metadata,
    render_as_batch=True,
)
with context.begin_transaction():
    context.run_migrations()
