"""The answer as the Ask screen shows it, built from the same events the stream sends
(the client applies them identically). Stored with the answer, so reopening a
conversation shows exactly what streamed."""

from typing import Any

Event = dict[str, Any]


class AnswerView:
    def __init__(self) -> None:
        self.meta: Event | None = None
        self.steps: list[Event | None] = []
        self.stages: list[Event | None] = [None] * 6
        self.sources: list[Event] = []
        self.blocks: list[Event] = []
        self.followups: list[str] = []
        self.done: Event | None = None
        self.error: str | None = None

    def apply(self, e: Event) -> None:
        match e["type"]:
            case "meta":
                self.meta = {k: v for k, v in e.items() if k != "type"}
            case "step":
                while len(self.steps) <= e["index"]:
                    self.steps.append(None)
                self.steps[e["index"]] = {"step": e["step"], "status": e["status"]}
            case "stage":
                self.stages[e["index"]] = {"stage": e["stage"], "status": e["status"]}
            case "sources":
                self.sources = e["sources"]
            case "block":
                self.blocks.append({"kind": e["kind"], "runs": []})
            case "delta":
                if not self.blocks:
                    return
                runs: list[Event] = self.blocks[-1]["runs"]
                for run in e["runs"]:
                    prev = runs[-1] if runs else None
                    if prev and "t" in prev and "t" in run:
                        runs[-1] = {"t": prev["t"] + run["t"]}
                    elif prev and "strong" in prev and "strong" in run:
                        runs[-1] = {"strong": prev["strong"] + run["strong"]}
                    else:
                        runs.append(run)
            case "followups":
                self.followups = e["items"]
            case "done":
                self.done = {k: v for k, v in e.items() if k != "type"}
            case "error":
                self.error = e["message"]

    def cited(self) -> set[int]:
        return {run["cite"] for b in self.blocks for run in b["runs"] if "cite" in run}

    def to_json(self) -> Event:
        return {
            "meta": self.meta,
            "steps": [s for s in self.steps if s is not None],
            "stages": self.stages,
            "sources": self.sources,
            "blocks": self.blocks,
            "followups": self.followups,
            "done": self.done,
            "error": self.error,
        }
