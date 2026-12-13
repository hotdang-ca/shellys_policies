# Use Qdrant for Policy Retrieval

Status: accepted

Even though Shelly's Indigenous Bistro currently has only a small set of policy PDFs (which could fit in Gemini's context window or a local SQLite database), we chose **Qdrant** as our dedicated vector database. This keeps the retrieval layer scalable as the policy corpus grows, supports hybrid search (dense Gemini embeddings + sparse BM25 keyword matching) and metadata payload filtering out of the box, and provides practical, production-realistic vector DB experience for this portfolio project.

## Considered Options

- **Qdrant** (chosen): Purpose-built vector DB with native hybrid search (RRF fusion), payload filtering, and clean Docker / Qdrant Cloud deployment.
- **PostgreSQL + `pgvector`**: Strong general-purpose relational + vector option, but less specialized vector-search ergonomics and fewer dedicated hybrid-search primitives out of the box.
- **Chroma / LanceDB / Context-stuffing**: Simpler for a tiny static corpus, but does not scale as cleanly or demonstrate dedicated vector-DB architecture.
