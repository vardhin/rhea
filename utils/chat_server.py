from __future__ import annotations

import asyncio
import json
import socket
import time
from collections.abc import AsyncIterator

import httpx
from fastapi import FastAPI
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

import tools.calculator  # noqa: F401
import tools.download_file  # noqa: F401
import tools.image_search  # noqa: F401
import tools.list_tools  # noqa: F401
import tools.memory  # noqa: F401
import tools.open_file  # noqa: F401
import tools.search  # noqa: F401
import tools.shell  # noqa: F401
import tools.string_utils  # noqa: F401
from tools import execute_tool, get_all_tools
from tools.memory import auto_memory_ingest, build_memory_context, ensure_memory_daemon
from utils.settings import ServerSettings, load_selected_model, server_settings
from utils.tool_call_strategy import ToolCallStrategy


settings = server_settings()
app = FastAPI()
tool_call_strategy = ToolCallStrategy()
_SESSION_HISTORY: dict[str, list[dict[str, str]]] = {}


class ChatRequest(BaseModel):
    prompt: str
    model: str | None = None
    session_id: str | None = None


def current_model() -> str:
    return load_selected_model(settings.config_path, settings.default_model)


def network_status(settings: ServerSettings = settings) -> str:
    start = time.monotonic()
    try:
        with socket.create_connection(
            (settings.net_probe_host, settings.net_probe_port),
            timeout=settings.net_probe_timeout_seconds,
        ):
            pass
    except Exception:
        return "offline"

    ms = int((time.monotonic() - start) * 1000)
    label = "online" if ms < 200 else "slow"
    return f"{label} ({ms}ms)"


def session_key(session_id: str | None) -> str:
    if session_id and session_id.strip():
        return session_id.strip()
    return "default"


def session_history(key: str) -> list[dict[str, str]]:
    return list(_SESSION_HISTORY.get(key, []))


def remember_turn(key: str, user_prompt: str, assistant_reply: str) -> None:
    if not user_prompt.strip() and not assistant_reply.strip():
        return

    history = _SESSION_HISTORY.get(key, [])
    history.append({"role": "user", "content": user_prompt})
    history.append({"role": "assistant", "content": assistant_reply})

    max_messages = settings.max_conversation_turns * 2
    _SESSION_HISTORY[key] = history[-max_messages:]


async def keep_llama_warm() -> None:
    payload = {
        "model": current_model(),
        "messages": [{"role": "user", "content": "hi"}],
        "max_tokens": 1,
        "stream": False,
    }
    async with httpx.AsyncClient(timeout=30) as client:
        while True:
            await asyncio.sleep(settings.keepalive_interval_seconds)
            try:
                payload["model"] = current_model()
                await client.post(settings.llama_chat_url, json=payload)
            except Exception:
                pass


@app.on_event("startup")
async def startup() -> None:
    asyncio.create_task(keep_llama_warm())
    await asyncio.to_thread(ensure_memory_daemon)


@app.post("/chat")
async def chat(req: ChatRequest) -> StreamingResponse:
    model = req.model if req.model else current_model()
    key = session_key(req.session_id)

    memory_context = await asyncio.to_thread(build_memory_context, req.prompt)
    await asyncio.to_thread(auto_memory_ingest, req.prompt)

    tools = get_all_tools()
    messages = [
        {"role": "system", "content": tool_call_strategy.build_system_prompt(tools)},
        {"role": "system", "content": f"ENV: network={await asyncio.to_thread(network_status)}"},
        {"role": "system", "content": f"MEMORY: {memory_context if memory_context else '(none)'}"},
        *session_history(key),
        {"role": "user", "content": req.prompt},
    ]

    return StreamingResponse(
        stream_chat(model, messages, tools, key, req.prompt),
        media_type="text/event-stream",
    )


async def call_llama(client: httpx.AsyncClient, model: str, messages: list[dict]) -> tuple[str, list[str]]:
    payload = {
        "model": model,
        "messages": messages,
        "stream": True,
        "temperature": 0.0,
        "max_tokens": 512,
    }
    chunks = []
    async with client.stream("POST", settings.llama_chat_url, json=payload) as resp:
        async for line in resp.aiter_lines():
            if not line.startswith("data:"):
                continue
            data = line[5:].strip()
            if data == "[DONE]":
                break
            try:
                chunk = json.loads(data)
            except json.JSONDecodeError:
                continue
            token = chunk.get("choices", [{}])[0].get("delta", {}).get("content", "")
            if token:
                chunks.append(token)
    return "".join(chunks), chunks


async def stream_chat(
    model: str,
    messages: list[dict],
    tools: dict,
    key: str,
    initial_user_prompt: str,
) -> AsyncIterator[str]:
    async with httpx.AsyncClient(timeout=60) as client:
        for step in range(settings.max_tool_steps):
            raw, chunks = await call_llama(client, model, messages)
            await asyncio.to_thread(auto_memory_ingest, raw)
            parsed = tool_call_strategy.parse_response(raw, tools)

            if parsed is None:
                remember_turn(key, initial_user_prompt, raw)
                for token in chunks:
                    yield f"data: {json.dumps({'token': token})}\n\n"
                yield f"data: {json.dumps({'done': True, 'type': 'text'})}\n\n"
                return

            thought, func_name, kwargs = parsed
            if thought:
                yield f"data: {json.dumps({'thought': thought, 'step': step})}\n\n"
            yield f"data: {json.dumps({'tool_call': func_name, 'args': kwargs, 'step': step})}\n\n"

            try:
                result = await asyncio.to_thread(execute_tool, func_name, kwargs)
                result_str = str(result)
            except Exception as exc:
                result_str = f"ERROR: {exc}"

            await asyncio.to_thread(auto_memory_ingest, result_str)
            yield f"data: {json.dumps({'tool_result': result_str, 'step': step})}\n\n"

            messages.append({"role": "assistant", "content": raw})
            messages.append({"role": "user", "content": f"Tool result: {result_str}"})

    remember_turn(key, initial_user_prompt, "Tool step limit reached")
    yield f"data: {json.dumps({'error': 'Tool step limit reached', 'done': True})}\n\n"
