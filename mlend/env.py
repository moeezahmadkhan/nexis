"""Environment loading for the ML engine.

All three services read one env file at the repo root. A bare load_dotenv()
searches upward from the current working directory, which resolves
differently depending on where uvicorn was started from, so the path is
pinned explicitly here instead.

Import this module before reading os.environ. It is idempotent, so the
modules that need config can each import it without ordering concerns.

In Docker no file exists — compose injects the variables directly — and
load_dotenv is a no-op when the path is missing.
"""

from pathlib import Path

from dotenv import load_dotenv

REPO_ROOT = Path(__file__).resolve().parent.parent
ROOT_ENV = REPO_ROOT / ".env"
LOCAL_ENV = Path(__file__).resolve().parent / ".env"


def load() -> None:
    """Load the shared root env file, then any service-local override.

    override=False throughout, so real environment variables set by Docker
    or the shell always win over file contents.
    """
    load_dotenv(ROOT_ENV, override=False)
    load_dotenv(LOCAL_ENV, override=False)


load()
