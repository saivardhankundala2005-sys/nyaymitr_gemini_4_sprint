import json
import urllib.request
from google import genai

PROVIDERS = {
    "Google Gemini": {
        "models": ["gemini-3.5-flash", "gemini-4-hydrogen", "gemini-3.8-flash", "gemini-2.5-flash"],
        "labels": {
            "gemini-3.5-flash": "Gemini 3.5 Flash (Fastest)",
            "gemini-4-hydrogen": "Gemini 4 Hydrogen",
            "gemini-3.8-flash": "Gemini 3.8 Flash",
            "gemini-2.5-flash": "Gemini 2.5 Flash",
        },
        "key_placeholder": "Uses .env GEMINI_API_KEY if left blank",
    },
    "OpenAI (ChatGPT)": {
        "models": ["gpt-4o-mini", "gpt-4o", "o3-mini"],
        "labels": {
            "gpt-4o-mini": "GPT-4o Mini",
            "gpt-4o": "GPT-4o",
            "o3-mini": "o3-mini",
        },
        "key_placeholder": "sk-...",
    },
    "Anthropic (Claude)": {
        "models": ["claude-3-5-sonnet-latest", "claude-3-7-sonnet-latest", "claude-3-5-haiku-latest"],
        "labels": {
            "claude-3-5-sonnet-latest": "Claude 3.5 Sonnet",
            "claude-3-7-sonnet-latest": "Claude 3.7 Sonnet",
            "claude-3-5-haiku-latest": "Claude 3.5 Haiku",
        },
        "key_placeholder": "sk-ant-...",
    },
}

TRANSIENT_MARKERS = (
    "429", "500", "502", "503", "504", "404",
    "RESOURCE_EXHAUSTED", "UNAVAILABLE",
    "disconnected", "RemoteProtocolError", "Timeout", "Connection",
)


class _SimpleResponse:
    def __init__(self, text: str):
        self.text = text


def _extract_system_and_prompt(contents, config):
    sys_inst = ""
    if config is not None and getattr(config, "system_instruction", None):
        sys_inst = str(config.system_instruction)
    prompt_str = contents if isinstance(contents, str) else "\n".join([str(c) for c in contents if isinstance(c, str)])
    return sys_inst, prompt_str


def _call_openai(api_key: str, model: str, system_inst: str, prompt: str, stream: bool = False):
    messages = []
    if system_inst:
        messages.append({"role": "system", "content": system_inst})
    messages.append({"role": "user", "content": prompt})

    body = json.dumps({"model": model, "messages": messages, "temperature": 0.2, "stream": stream}).encode("utf-8")
    req = urllib.request.Request(
        "https://api.openai.com/v1/chat/completions",
        data=body,
        method="POST",
        headers={
            "Authorization": f"Bearer {api_key.strip()}",
            "Content-Type": "application/json",
        },
    )
    if not stream:
        with urllib.request.urlopen(req, timeout=45) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        return data["choices"][0]["message"]["content"]

    def _gen():
        with urllib.request.urlopen(req, timeout=60) as resp:
            for raw_line in resp:
                line = raw_line.decode("utf-8", errors="ignore").strip()
                if not line.startswith("data: "):
                    continue
                payload = line[6:]
                if payload == "[DONE]":
                    break
                try:
                    obj = json.loads(payload)
                    delta = obj["choices"][0]["delta"].get("content")
                    if delta:
                        yield delta
                except Exception:
                    continue
    return _gen()


def _call_claude(api_key: str, model: str, system_inst: str, prompt: str, stream: bool = False):
    payload_dict = {
        "model": model,
        "max_tokens": 2048,
        "temperature": 0.2,
        "messages": [{"role": "user", "content": prompt}],
        "stream": stream,
    }
    if system_inst:
        payload_dict["system"] = system_inst

    req = urllib.request.Request(
        "https://api.anthropic.com/v1/messages",
        data=json.dumps(payload_dict).encode("utf-8"),
        method="POST",
        headers={
            "x-api-key": api_key.strip(),
            "anthropic-version": "2023-06-01",
            "Content-Type": "application/json",
        },
    )
    if not stream:
        with urllib.request.urlopen(req, timeout=45) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        return "".join([b.get("text", "") for b in data.get("content", []) if b.get("type") == "text"])

    def _gen():
        with urllib.request.urlopen(req, timeout=60) as resp:
            for raw_line in resp:
                line = raw_line.decode("utf-8", errors="ignore").strip()
                if not line.startswith("data: "):
                    continue
                try:
                    obj = json.loads(line[6:])
                    if obj.get("type") == "content_block_delta":
                        txt = obj.get("delta", {}).get("text")
                        if txt:
                            yield txt
                except Exception:
                    continue
    return _gen()


def generate_brain_response(
    gemini_client,
    provider: str,
    model: str,
    contents,
    config=None,
    custom_key: str = "",
):
    """Unified non-streaming generation across Gemini, OpenAI (ChatGPT), and Anthropic (Claude)."""
    if provider == "OpenAI (ChatGPT)" and custom_key.strip() and isinstance(contents, str):
        sys_inst, prompt = _extract_system_and_prompt(contents, config)
        txt = _call_openai(custom_key, model, sys_inst, prompt, stream=False)
        return _SimpleResponse(txt), model

    if provider == "Anthropic (Claude)" and custom_key.strip() and isinstance(contents, str):
        sys_inst, prompt = _extract_system_and_prompt(contents, config)
        txt = _call_claude(custom_key, model, sys_inst, prompt, stream=False)
        return _SimpleResponse(txt), model

    # Google Gemini (default or custom Gemini key)
    active_client = genai.Client(api_key=custom_key.strip()) if (provider == "Google Gemini" and custom_key.strip()) else gemini_client
    gemini_models = PROVIDERS["Google Gemini"]["models"]
    candidates = [model] + [m for m in gemini_models if m != model]
    last_err = None
    for m in candidates:
        try:
            resp = active_client.models.generate_content(model=m, contents=contents, config=config)
            return resp, m
        except Exception as e:
            last_err = e
            if any(code in f"{type(e).__name__}: {e}" for code in TRANSIENT_MARKERS):
                continue
            raise
    raise last_err


def stream_brain_response(
    gemini_client,
    provider: str,
    model: str,
    contents,
    config=None,
    custom_key: str = "",
):
    """Unified streaming generation across Gemini, OpenAI (ChatGPT), and Anthropic (Claude)."""
    if provider == "OpenAI (ChatGPT)" and custom_key.strip() and isinstance(contents, str):
        sys_inst, prompt = _extract_system_and_prompt(contents, config)
        yield from _call_openai(custom_key, model, sys_inst, prompt, stream=True)
        return

    if provider == "Anthropic (Claude)" and custom_key.strip() and isinstance(contents, str):
        sys_inst, prompt = _extract_system_and_prompt(contents, config)
        yield from _call_claude(custom_key, model, sys_inst, prompt, stream=True)
        return

    active_client = genai.Client(api_key=custom_key.strip()) if (provider == "Google Gemini" and custom_key.strip()) else gemini_client
    gemini_models = PROVIDERS["Google Gemini"]["models"]
    candidates = [model] + [m for m in gemini_models if m != model]
    last_err = None
    for m in candidates:
        try:
            stream = active_client.models.generate_content_stream(model=m, contents=contents, config=config)
            yielded = False
            for chunk in stream:
                txt = getattr(chunk, "text", None)
                if txt:
                    yielded = True
                    yield txt
            if yielded:
                return
        except Exception as e:
            last_err = e
            if any(code in f"{type(e).__name__}: {e}" for code in TRANSIENT_MARKERS):
                continue
            raise
    if last_err:
        raise last_err
