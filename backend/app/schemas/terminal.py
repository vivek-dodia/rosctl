from pydantic import BaseModel


class TerminalInput(BaseModel):
    type: str  # "input" | "resize"
    data: str | None = None  # base64 encoded for input
    cols: int | None = None  # for resize
    rows: int | None = None  # for resize


class TerminalOutput(BaseModel):
    type: str  # "output" | "status" | "error"
    data: str | None = None  # base64 encoded for output
    connected: bool | None = None  # for status
    message: str | None = None  # for error
