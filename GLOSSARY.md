# Shelly's Policies

A RAG-powered policy assistant that answers workplace policy questions for Shelly's Indigenous Bistro using grounded citations from its policy PDFs.

## Language

**Policy Document**:
A PDF document containing workplace policies or procedures for Shelly's Indigenous Bistro.
_Avoid_: File, doc, PDF, manual

**Policy Passage**:
A contiguous, section-aware excerpt extracted from a **Policy Document** (with its page number and heading metadata) that serves as the unit of retrieval.
_Avoid_: Chunk, snippet, vector, segment

**Citation**:
A reference linking a claim in an assistant response back to the specific **Policy Document**, **Policy Passage**, section, and page number that supports it.
_Avoid_: Source, link, footnote
