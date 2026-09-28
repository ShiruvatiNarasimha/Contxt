"""Print the API's OpenAPI schema: `uv run python -m muse_api.openapi`.

The web app generates its typed client from this file (`make gen-api`); CI fails
when either is stale. Output is deterministic (sorted keys, no env-dependent parts).
"""

import json
import sys

from muse_api.config import Settings
from muse_api.main import create_app


def main() -> None:
    app = create_app(Settings(env="development", auth_mode="dev", log_level="WARNING"))
    json.dump(app.openapi(), sys.stdout, indent=2, sort_keys=True, ensure_ascii=False)
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
