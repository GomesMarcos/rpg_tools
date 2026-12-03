"""Settings used by pytest. Secrets still come from the environment; a throwaway key is
provided only when none is set, so tests run without any configuration."""

import os

os.environ.setdefault("DJANGO_SECRET_KEY", "test-only-secret-key")

from .settings import *  # noqa: E402,F401,F403
