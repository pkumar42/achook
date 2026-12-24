// Runtime validation coverage for the legal workspace entry points.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import App from "./App";

describe("Amicus workspace", () => {
  it("renders question and document-upload entry points", () => {
    const markup = renderToStaticMarkup(<App />);

    expect(markup).toContain("Ask a matter question");
    expect(markup).toContain("Choose a document");
    expect(markup).toContain("PDF or TXT");
  });
});
