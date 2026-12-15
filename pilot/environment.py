"""Load only the project's .env; never search parent folders or echo values."""

from pathlib import Path

from dotenv import load_dotenv


def load_project_env(root: Path | None = None) -> bool:
    root = root or Path(__file__).resolve().parent.parent
    return load_dotenv(root / '.env', override=False, interpolate=False)
