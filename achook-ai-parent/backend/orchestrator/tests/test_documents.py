import pytest

from app.documents import split_text, validate_filename


def test_validate_filename_reduces_path_to_supported_name() -> None:
    assert validate_filename(r"C:\uploads\contract.PDF") == "contract.PDF"


def test_validate_filename_rejects_unsupported_extension() -> None:
    with pytest.raises(ValueError, match="Only PDF and TXT"):
        validate_filename("contract.docx")


def test_split_text_preserves_content_with_overlap() -> None:
    text = "one two three four five six seven eight"
    chunks = split_text(text, chunk_size=15, overlap=4)
    assert " ".join(chunks).replace("  ", " ").startswith("one two three")
    assert chunks[0][-4:] == chunks[1][:4]


def test_split_text_rejects_invalid_overlap() -> None:
    with pytest.raises(ValueError, match="Chunk overlap"):
        split_text("some text", chunk_size=10, overlap=10)
