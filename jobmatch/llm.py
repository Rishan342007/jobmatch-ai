"""Optional LLM layer.

The app is fully functional without any API key. When one is present the agent
uses it for planning and phrasing, but every fact still comes from the same
deterministic tools. If the call fails for any reason we fall back silently to
the local planner, so a demo never breaks in front of a reviewer.

Environment:
    JOBMATCH_LLM_KEY   (or OPENAI_API_KEY)
    JOBMATCH_LLM_MODEL default gpt-4o-mini
    JOBMATCH_LLM_BASE  default https://api.openai.com/v1
"""

from __future__ import annotations

import json
import os


def api_key() -> str:
    return os.environ.get("JOBMATCH_LLM_KEY") or os.environ.get("OPENAI_API_KEY") or ""


def available() -> bool:
    return bool(api_key())


def _post(payload: dict) -> dict:
    import requests

    base = os.environ.get("JOBMATCH_LLM_BASE", "https://api.openai.com/v1").rstrip("/")
    resp = requests.post(
        f"{base}/chat/completions",
        headers={"Authorization": f"Bearer {api_key()}", "Content-Type": "application/json"},
        json=payload,
        timeout=45,
    )
    resp.raise_for_status()
    return resp.json()


def run_tool_loop(system_prompt: str, user_message: str, tool_specs: list[dict], dispatch,
                  max_rounds: int = 4) -> tuple[str, list[dict]]:
    """Ask the model, execute any tool calls it makes, return (answer, trace)."""
    model = os.environ.get("JOBMATCH_LLM_MODEL", "gpt-4o-mini")
    messages = [{"role": "system", "content": system_prompt},
                {"role": "user", "content": user_message}]
    trace: list[dict] = []

    for _ in range(max_rounds):
        data = _post({
            "model": model,
            "messages": messages,
            "tools": tool_specs,
            "tool_choice": "auto",
            "temperature": 0.2,
        })
        msg = data["choices"][0]["message"]
        messages.append(msg)
        calls = msg.get("tool_calls") or []
        if not calls:
            return (msg.get("content") or "").strip(), trace

        for call in calls:
            name = call["function"]["name"]
            try:
                args = json.loads(call["function"].get("arguments") or "{}")
            except json.JSONDecodeError:
                args = {}
            result = dispatch(name, args)
            trace.append({"tool": name, "args": args,
                          "result": str(result)[:400]})
            messages.append({
                "role": "tool",
                "tool_call_id": call["id"],
                "content": json.dumps(result, default=str)[:6000],
            })

    return "I could not finish that in the allowed number of steps. Try a more specific question.", trace
