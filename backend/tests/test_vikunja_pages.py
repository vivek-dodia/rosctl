"""The Vikunja client reads every page of a ticket's comments."""
import asyncio

import httpx

from app.core.vikunja import PAGE_SIZE, VikunjaClient


def test_comments_are_read_past_the_first_page(monkeypatch):
    pages = {1: [{"id": i} for i in range(PAGE_SIZE)], 2: [{"id": PAGE_SIZE}]}
    asked = []

    def answer(request: httpx.Request) -> httpx.Response:
        page = int(request.url.params["page"])
        asked.append(page)
        return httpx.Response(200, json=pages.get(page, []), headers={"x-pagination-total-pages": "2"})

    real = httpx.AsyncClient
    monkeypatch.setattr(httpx, "AsyncClient", lambda **kwargs: real(transport=httpx.MockTransport(answer), **kwargs))
    rows = asyncio.run(VikunjaClient("http://vikunja.test", "token", 1).list_comments(7))
    assert len(rows) == PAGE_SIZE + 1 and rows[-1] == {"id": PAGE_SIZE} and asked == [1, 2]
