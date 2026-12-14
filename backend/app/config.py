from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=REPO_ROOT / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    qdrant_url: str = "http://localhost:6333"
    qdrant_api_key: str | None = None
    qdrant_collection: str = "policy_passages"
    cors_origins: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]

    policies_dir: Path = REPO_ROOT / "data" / "sample_policies"

    gemini_api_key: str = ""
    gemini_chat_model: str = "gemini-2.5-flash"
    gemini_embedding_model: str = "gemini-embedding-001"

    passage_max_chars: int = 1200
    passage_overlap_chars: int = 150
    retrieval_top_k: int = 6
    max_upload_bytes: int = 20 * 1024 * 1024

    read_only_mode: bool = False
    admin_passcode: str = ""

    def resolved_policies_dir(self) -> Path:
        if self.policies_dir.is_absolute():
            return self.policies_dir.resolve()
        return (REPO_ROOT / "backend" / self.policies_dir).resolve()
