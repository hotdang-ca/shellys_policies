"""Live smoke probe for configured Gemini models and Qdrant connectivity.

Run via:
    make smoke
"""

from qdrant_client import QdrantClient

from app.config import Settings
from app.providers import GeminiProvider


def main() -> int:
    settings = Settings()

    print(f"Checking Qdrant at {settings.qdrant_url} ...")
    qdrant = QdrantClient(
        url=settings.qdrant_url,
        api_key=settings.qdrant_api_key or None,
        timeout=5,
        check_compatibility=False,
    )
    collections = qdrant.get_collections()
    print(f"  OK: Qdrant reachable ({len(collections.collections)} collection(s)).")

    provider = GeminiProvider(
        api_key=settings.gemini_api_key,
        chat_model=settings.gemini_chat_model,
        embedding_model=settings.gemini_embedding_model,
    )

    print(f"Checking Gemini embedding model ({settings.gemini_embedding_model}) ...")
    vector = provider.embed_query("Shelly's Indigenous Bistro workplace policy smoke test")
    print(f"  OK: received {len(vector)}-dim embedding vector.")

    print(f"Checking Gemini chat model ({settings.gemini_chat_model}) ...")
    reply = "".join(
        provider.stream_answer(
            system_prompt="Reply with exactly: OK",
            user_prompt="Health check",
        )
    ).strip()
    print(f"  OK: chat stream responded ({reply!r}).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
