from tests.fakes import FakeSarvamClient


def test_fake_sarvam_returns_scripted_replies_and_records_calls() -> None:
    fake = FakeSarvamClient()
    fake.chat_replies = ['{"genre": "Fantasy"}']
    fake.parse_statuses = ["running", "completed"]

    assert fake.chat_text("sarvam-105b", []) == '{"genre": "Fantasy"}'
    job = fake.start_parse(("a.pdf", b"x", "application/pdf"), language="en-IN")
    assert fake.parse_status(job) == "running"
    assert fake.parse_status(job) == "completed"
    assert fake.parse_status(job) == "completed"
    assert [name for name, _ in fake.calls][:2] == ["chat", "start_parse"]
