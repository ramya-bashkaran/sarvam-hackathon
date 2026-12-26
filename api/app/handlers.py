"""Job handlers by job type. Later sub-tasks add entries (for example book analysis)."""

from app.jobs import Handler

HANDLERS: dict[str, Handler] = {}
