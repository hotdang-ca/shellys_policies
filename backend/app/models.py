from typing import Literal

from pydantic import BaseModel, Field


class PolicyPassage(BaseModel):
    document_id: str
    document_title: str
    filename: str
    section_heading: str
    page_number: int = Field(ge=1)
    passage_index: int = Field(ge=0)
    text: str
    content_hash: str
    ingested_at: str
    page_count: int = Field(ge=1)


class IngestionResult(BaseModel):
    document_id: str
    document_title: str
    filename: str
    page_count: int = Field(ge=1)
    passage_count: int = Field(ge=0)
    content_hash: str
    ingested_at: str


class PolicyDocumentSummary(BaseModel):
    document_id: str
    document_title: str
    filename: str
    page_count: int = Field(ge=1)
    passage_count: int = Field(ge=0)
    ingested_at: str


class PolicyDocumentListResponse(BaseModel):
    documents: list[PolicyDocumentSummary]
    read_only_mode: bool = False


class AdminVerifyResponse(BaseModel):
    authorized: bool
    read_only_mode: bool


class DeletePolicyDocumentResponse(BaseModel):
    document_id: str
    filename: str
    deleted: bool = True


class ReindexResponse(BaseModel):
    documents: list[IngestionResult]


class Citation(BaseModel):
    index: int = Field(ge=1)
    document_id: str
    document_title: str
    filename: str
    section_heading: str
    page_number: int = Field(ge=1)
    text: str
    score: float


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1)


class ChatRequest(BaseModel):
    messages: list[ChatMessage] = Field(min_length=1)
    document_ids: list[str] | None = None


class ChatMetaEvent(BaseModel):
    query: str
    citations: list[Citation]


class ChatTokenEvent(BaseModel):
    text: str


ChatErrorCode = Literal["model_busy"]


class ChatErrorEvent(BaseModel):
    message: str
    code: ChatErrorCode | None = None
