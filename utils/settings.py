from __future__ import annotations

import json
import os
from dataclasses import dataclass
from pathlib import Path

from utils.env_loader import ROOT, load_env

load_env()


DEFAULT_MODEL = "Abiray/gemma-4-E4B-it-OBLITERATED-GGUF:Q4_K_M"


def _path_from_env(name: str, default: str) -> Path:
    raw = os.environ.get(name, default)
    path = Path(raw).expanduser()
    if path.is_absolute():
        return path
    return ROOT / path


def _int_from_env(name: str, default: int) -> int:
    return int(os.environ.get(name, str(default)))


def _float_from_env(name: str, default: float) -> float:
    return float(os.environ.get(name, str(default)))


@dataclass(frozen=True)
class ServerSettings:
    llama_chat_url: str
    config_path: Path
    default_model: str
    keepalive_interval_seconds: int
    max_conversation_turns: int
    max_tool_steps: int
    net_probe_host: str
    net_probe_port: int
    net_probe_timeout_seconds: float
    host: str
    port: int


@dataclass(frozen=True)
class TerminalSettings:
    chat_url: str
    config_path: Path
    llama_models_url: str
    models_dir: Path
    max_depth: int
    session_id: str | None
    net_probe_host: str
    net_probe_port: int
    net_probe_interval_seconds: float
    net_probe_timeout_seconds: float


def server_settings() -> ServerSettings:
    return ServerSettings(
        llama_chat_url=os.environ.get("RHEA_LLAMA_URL", "http://localhost:8080/v1/chat/completions"),
        config_path=_path_from_env("RHEA_CONFIG_PATH", "config.json"),
        default_model=os.environ.get("RHEA_MODEL", DEFAULT_MODEL),
        keepalive_interval_seconds=_int_from_env("RHEA_KEEPALIVE_INTERVAL", 4 * 60),
        max_conversation_turns=_int_from_env("RHEA_MAX_CONVERSATION_TURNS", 3),
        max_tool_steps=_int_from_env("RHEA_MAX_TOOL_STEPS", 10),
        net_probe_host=os.environ.get("RHEA_NET_HOST", "1.1.1.1"),
        net_probe_port=_int_from_env("RHEA_NET_PORT", 443),
        net_probe_timeout_seconds=_float_from_env("RHEA_NET_TIMEOUT", 0.5),
        host=os.environ.get("RHEA_SERVER_HOST", "0.0.0.0"),
        port=_int_from_env("RHEA_SERVER_PORT", 8000),
    )


def terminal_settings() -> TerminalSettings:
    return TerminalSettings(
        chat_url=os.environ.get("RHEA_CHAT_URL", "http://localhost:8000/chat"),
        config_path=_path_from_env("RHEA_CONFIG_PATH", "config.json"),
        llama_models_url=os.environ.get("RHEA_MODELS_URL", "http://localhost:8080/v1/models"),
        models_dir=_path_from_env("RHEA_MODELS_DIR", "~/.cache/llama.cpp"),
        max_depth=_int_from_env("RHEA_MAX_DEPTH", 3),
        session_id=os.environ.get("RHEA_SESSION_ID"),
        net_probe_host=os.environ.get("RHEA_NET_HOST", "1.1.1.1"),
        net_probe_port=_int_from_env("RHEA_NET_PORT", 443),
        net_probe_interval_seconds=_float_from_env("RHEA_NET_INTERVAL", 5),
        net_probe_timeout_seconds=_float_from_env("RHEA_NET_TIMEOUT", 0.8),
    )


def load_selected_model(config_path: Path, default_model: str) -> str:
    try:
        return json.loads(config_path.read_text()).get("model", default_model)
    except Exception:
        return default_model


def save_selected_model(config_path: Path, model_id: str) -> None:
    try:
        config = json.loads(config_path.read_text())
    except Exception:
        config = {}

    config["model"] = model_id
    config_path.parent.mkdir(parents=True, exist_ok=True)
    config_path.write_text(json.dumps(config, indent=2) + "\n")
