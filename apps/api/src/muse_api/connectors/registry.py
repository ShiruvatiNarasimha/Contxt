"""Which connector serves a connection.

Sample connections (sample workspaces) are served by the Halcyon sample company for
every provider it has content for. Live connectors register here as they land; a
provider without one can't be connected for real yet.
"""

from functools import cache

from muse_api.connectors.base import Connector
from muse_api.connectors.sample import SampleConnector, company
from muse_api.models import ConnectionMode

# provider id → live connector factory. Filled by the real connectors (Slack, Google, …).
LIVE: dict[str, type[Connector]] = {}


class NotAvailable(Exception):
    def __init__(self, provider: str) -> None:
        super().__init__(f"No connector for {provider!r}.")
        self.provider = provider


@cache
def sample_providers() -> frozenset[str]:
    c = company()
    return frozenset(c.provider_of(d["app"]) for d in c.documents)


def connector_for(provider: str, mode: ConnectionMode) -> Connector:
    if mode == ConnectionMode.sample:
        if provider not in sample_providers():
            raise NotAvailable(provider)
        return SampleConnector(provider)
    live = LIVE.get(provider)
    if live is None:
        raise NotAvailable(provider)
    return live()
