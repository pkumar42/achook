from app.mock_services import MockServices


def test_mock_search_returns_only_documents_for_requested_matter() -> None:
    services = MockServices()
    services.index_document(
        "matter-a",
        "job-a",
        "terms.txt",
        b"Orion contract payment is due in 30 days.",
    )

    answer = services.answer("matter-a", "When is Orion contract payment due?")
    other_matter = services.answer("matter-b", "When is Orion contract payment due?")

    assert answer["sources"] == [{"file_name": "terms.txt"}]
    assert "30 days" in answer["answer"]
    assert other_matter["sources"] == []


def test_mock_upload_reports_completed_job() -> None:
    services = MockServices()

    result = services.index_document("matter-a", "job-a", "notes.txt", b"Useful notes.")

    assert result["status"] == "completed"
    assert services.get_job_status("job-a") == result
