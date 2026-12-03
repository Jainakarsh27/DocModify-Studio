from typing import Any, Literal, Optional
from pydantic import BaseModel, Field


DocType = Literal["pdf", "docx", "xlsx", "pptx", "image"]


class EditOperation(BaseModel):
    op: Literal["replace", "insert_after", "delete", "update_cell"] = Field(
        default="replace",
        description="Type of document edit operation",
    )
    target: str = Field(
        default="",
        description="Exact text, number, line, or phrase to locate in the document",
    )
    replacement: str = Field(
        default="",
        description="New text, number, line, or content to write",
    )
    occurrence: Literal["all", "first", "last"] | int = Field(
        default="all",
        description="Which match occurrence to modify ('all', 'first', 'last', or 1-based index)",
    )
    page: Optional[int] = Field(
        default=None,
        description="Optional 1-based page/slide index to restrict the edit",
    )
    sheet_name: Optional[str] = Field(
        default=None,
        description="Optional Excel sheet name",
    )
    cell: Optional[str] = Field(
        default=None,
        description="Optional Excel cell reference like 'B12'",
    )
    match_case: bool = Field(
        default=False,
        description="Whether text matching should be strictly case-sensitive",
    )


class EditRequest(BaseModel):
    doc_id: str
    instruction: str = ""
    openai_api_key: Optional[str] = None
    model: str = "gpt-4o-mini"
    operations: Optional[list[EditOperation]] = None


class AppliedChange(BaseModel):
    op: str
    target: str
    replacement: str
    locations: int
    preserved_style: str
    note: str = ""


class EditResponse(BaseModel):
    doc_id: str
    file_name: str
    doc_type: DocType
    version: int = 0
    max_version: int = 0
    can_undo: bool = False
    can_redo: bool = False
    planner_used: str
    summary: str
    changes: list[AppliedChange]
    preview: dict[str, Any]
    download_url: str


class AuthRegisterRequest(BaseModel):
    name: str
    email: str
    password: str


class AuthLoginRequest(BaseModel):
    email: str
    password: str


class GoogleAuthRequest(BaseModel):
    credential: str


class AdminCreateUserRequest(BaseModel):
    name: str
    email: str
    password: str = ""
    role: Literal["user", "owner"] = "user"


class AdminRoleUpdateRequest(BaseModel):
    role: Literal["user", "owner"]


class OrganizePagesRequest(BaseModel):
    page_order: Optional[list[int]] = None
    rotations: Optional[dict[int, int]] = None


class TemplateCreateRequest(BaseModel):
    name: str
    doc_id: str
    placeholders: Optional[list[str]] = None


class TemplateGenerateRequest(BaseModel):
    rows: list[dict[str, str]]
