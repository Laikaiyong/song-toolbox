import pytest
from fastapi.testclient import TestClient

from server import create_app

SONG = {"title": "Crazy Glue", "artist": "Josh Woodward", "duration": 164.5, "language": "en"}
LINES = [{"words": [{"text": "gravity", "start": 1, "end": 2}]}]
FIND = {"title": "crazy glue!", "artist": "JOSH WOODWARD", "duration": 165}


@pytest.fixture
def client(tmp_path):
    return TestClient(create_app(str(tmp_path / "t.db"), "secret"))


def send(client, **extra):
    return client.post("/lyrics", json=SONG | extra)


def test_words_without_rights_are_refused(client):
    assert send(client, rights="unsure", lines=LINES).status_code == 422
    assert send(client, rights="open", lines=LINES).status_code == 422
    assert client.get("/lyrics", params=FIND).json() == []


def test_timings_without_words_are_shared(client):
    assert send(client, rights="unsure", timing=[[[1, 2]]]).status_code == 201
    [entry] = client.get("/lyrics", params=FIND).json()
    assert entry["lines"] is None and entry["timing"] == [[[1, 2]]]


def test_correction_comes_first_and_keeps_the_older_version(client):
    send(client, rights="mine", lines=LINES)
    send(client, rights="mine", lines=[{"words": [{"text": "Gravity", "start": 1, "end": 2}]}])
    words = [e["lines"][0]["words"][0]["text"] for e in client.get("/lyrics", params=FIND).json()]
    assert words == ["Gravity", "gravity"]


def test_a_longer_recording_is_a_different_song(client):
    send(client, rights="mine", lines=LINES)
    assert client.get("/lyrics", params=FIND | {"duration": 200}).json() == []


def test_copyright_report_hides_at_once_and_only_admin_restores(client):
    entry = send(client, rights="mine", lines=LINES).json()["id"]
    report = {"kind": "copyright", "contact": "owner@example.com", "message": "Mine."}
    assert client.post(f"/lyrics/{entry}/reports", json=report | {"contact": ""}).status_code == 422
    client.post(f"/lyrics/{entry}/reports", json=report)
    assert client.get(f"/lyrics/{entry}").status_code == 404
    url = f"/admin/lyrics/{entry}/hidden?hidden=false"
    assert client.put(url).status_code == 403
    client.put(url, headers={"x-admin-token": "secret"})
    assert client.get(f"/lyrics/{entry}").status_code == 200


def test_submissions_are_rate_limited(client):
    codes = [send(client, rights="unsure", timing=[[[i, i + 1]]]).status_code for i in range(31)]
    assert codes[-2:] == [201, 429]
