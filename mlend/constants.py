import os
import env  # loads the shared repo-root .env


UNKNOWN_STR = "unknown"

# --- LLM provider ------------------------------------------------------------
OPENAI_API_KEY = os.environ.get("OPENAI_API_KEY", "")

# Base URL for the OpenAI-compatible endpoint. Empty means api.openai.com.
# Point it at a gateway to use one instead, e.g. OpenRouter:
#   OPENAI_BASE_URL=https://openrouter.ai/api/v1
# An OpenRouter key (sk-or-...) sent to api.openai.com returns 401, so this
# must be set whenever the key is not an OpenAI key.
OPENAI_BASE_URL = os.environ.get("OPENAI_BASE_URL") or None

# Gateways namespace their model ids ("openai/gpt-4o-mini"); OpenAI does not
# ("gpt-4o-mini"). Every model is therefore overridable from the env, with
# defaults left on the bare OpenAI ids so existing behaviour is unchanged.
QA_MODEL = os.environ.get("QA_MODEL", "gpt-4.1")
SCORING_MODEL = os.environ.get("SCORING_MODEL", "gpt-4o-mini")
EXPLAIN_MODEL = os.environ.get("EXPLAIN_MODEL", "gpt-4o-mini")
SECTOR_MODEL = os.environ.get("SECTOR_MODEL", "gpt-4o-mini")
SUMMARY_MODEL = os.environ.get("SUMMARY_MODEL", "gpt-4o-mini")
EXTRACT_MODEL = os.environ.get("EXTRACT_MODEL", "gpt-4o")
ENRICH_MODEL = os.environ.get("ENRICH_MODEL", "gpt-4.1")

BACKEND_URL = os.environ.get("BACKEND_URL", "")
LLAMA_CLOUD_API_KEY = os.environ.get("LLAMA_CLOUD_API_KEY", "")
ML_CALLBACK_SECRET = os.environ.get("ML_CALLBACK_SECRET", "")


# Reasoning models (qwen3.x-flash, deepseek-r1, o-series) emit reasoning
# tokens before any content, and they count against max_tokens. Several call
# sites here budget 400-500 tokens, which a reasoning pass can consume
# entirely — the model then returns content=None and ml_service raises
# "invalid response payload". Disabling reasoning keeps those budgets valid.
# Set LLM_REASONING=on to let the model think, or to an integer to cap it.
_REASONING = os.environ.get("LLM_REASONING", "off").strip().lower()
if _REASONING in ("off", "false", "0", "no"):
    LLM_EXTRA_BODY = {"reasoning": {"enabled": False}}
elif _REASONING.isdigit():
    LLM_EXTRA_BODY = {"reasoning": {"max_tokens": int(_REASONING)}}
else:
    LLM_EXTRA_BODY = {}


def make_openai_client():
    """Build an OpenAI-compatible client that honours OPENAI_BASE_URL.

    Chat completions are wrapped so LLM_EXTRA_BODY is applied to every call
    without each call site having to pass it. An explicit extra_body from a
    caller still wins.
    """
    from openai import OpenAI

    client = OpenAI(api_key=OPENAI_API_KEY, base_url=OPENAI_BASE_URL)

    if LLM_EXTRA_BODY:
        original_create = client.chat.completions.create

        def create_with_extra_body(*args, **kwargs):
            merged = dict(LLM_EXTRA_BODY)
            merged.update(kwargs.get("extra_body") or {})
            kwargs["extra_body"] = merged
            return original_create(*args, **kwargs)

        client.chat.completions.create = create_with_extra_body

    return client
