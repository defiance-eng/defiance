"""Incremental Server-Sent Events (SSE) parser for Defiance streams."""
from __future__ import annotations

import codecs
from collections.abc import AsyncIterator, Iterable, Iterator
from dataclasses import dataclass
import json
from typing import Any, Literal


@dataclass(frozen=True, slots=True)
class SseEvent:
    event: str
    data: str
    id: str | None = None
    retry: int | None = None

    def json(self) -> Any:
        return json.loads(self.data)


@dataclass(frozen=True, slots=True)
class StudioChatChunk:
    kind: Literal["sse", "json"]
    event: SseEvent | None = None
    payload: Any = None


class SseDecoder:
    """Chunk-safe WHATWG SSE §9.2.6 decoder handling UTF-8 BOM, split CRLF, and clean EOF."""

    def __init__(self) -> None:
        self._utf8 = codecs.getincrementaldecoder("utf-8")(errors="replace")
        self._seen_any_char = False
        self._buffer = ""
        self._pending_cr = False
        self._event_name = "message"
        self._data_lines: list[str] = []
        self._event_id: str | None = None
        self._retry: int | None = None

    def feed(self, chunk: bytes | str) -> list[SseEvent]:
        text = self._utf8.decode(chunk, final=False) if isinstance(chunk, (bytes, bytearray)) else chunk
        return self._consume(text)

    def finish(self) -> list[SseEvent]:
        tail = self._utf8.decode(b"", final=True)
        events = self._consume(tail)
        if self._pending_cr:
            self._pending_cr = False
            self._buffer += "\n"
            events.extend(self._drain_lines())
        # Per WHATWG SSE §9.2.6, discard any incomplete line or unterminated event at EOF.
        self._buffer = ""
        self._event_name = "message"
        self._data_lines = []
        self._retry = None
        return events

    def _consume(self, text: str) -> list[SseEvent]:
        if not text:
            return []
        if not self._seen_any_char:
            self._seen_any_char = True
            if text.startswith("\ufeff"):
                text = text[1:]
                if not text:
                    return []
        if self._pending_cr:
            self._pending_cr = False
            if text.startswith("\n"):
                self._buffer += "\n"
                text = text[1:]
            else:
                self._buffer += "\n"
        if text.endswith("\r"):
            self._pending_cr = True
            text = text[:-1]
        if text:
            self._buffer += text.replace("\r\n", "\n").replace("\r", "\n")
        return self._drain_lines()

    def _drain_lines(self) -> list[SseEvent]:
        events: list[SseEvent] = []
        while True:
            idx = self._buffer.find("\n")
            if idx == -1:
                break
            line = self._buffer[:idx]
            self._buffer = self._buffer[idx + 1 :]
            ev = self._process_line(line)
            if ev is not None:
                events.append(ev)
        return events

    def _process_line(self, line: str) -> SseEvent | None:
        if line == "":
            return self._flush_event()
        if line.startswith(":"):
            return None
        colon = line.find(":")
        if colon == -1:
            field = line
            value = ""
        else:
            field = line[:colon]
            value = line[colon + 1 :]
            if value.startswith(" "):
                value = value[1:]
        if field == "event":
            self._event_name = value or "message"
        elif field == "data":
            self._data_lines.append(value)
        elif field == "id":
            if "\x00" not in value:
                self._event_id = value
        elif field == "retry":
            if value.isdigit():
                self._retry = int(value)
        return None

    def _flush_event(self) -> SseEvent | None:
        if not self._data_lines:
            self._event_name = "message"
            self._retry = None
            return None
        ev = SseEvent(
            event=self._event_name,
            data="\n".join(self._data_lines),
            id=self._event_id,
            retry=self._retry,
        )
        self._event_name = "message"
        self._data_lines = []
        self._retry = None
        return ev


def iter_sse_bytes(chunks: Iterable[bytes | str]) -> Iterator[SseEvent]:
    """Synchronously yield parsed SSE events from a stream of byte or text chunks."""
    decoder = SseDecoder()
    for chunk in chunks:
        yield from decoder.feed(chunk)
    yield from decoder.finish()


async def aiter_sse_bytes(chunks: AsyncIterator[bytes | str]) -> AsyncIterator[SseEvent]:
    """Asynchronously yield parsed SSE events from an async stream of byte or text chunks."""
    decoder = SseDecoder()
    async for chunk in chunks:
        for ev in decoder.feed(chunk):
            yield ev
    for ev in decoder.finish():
        yield ev
