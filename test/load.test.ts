import { describe, expect, it } from "vitest";
import { parseIndex } from "../src/load.js";

describe("parseIndex", () => {
  it("refuses data without a skills array", () => {
    expect(() => parseIndex(undefined as never)).toThrow("Not a Skillland index: no skills array.");
    expect(() => parseIndex({ skills: "nope" } as never)).toThrow("Not a Skillland index: no skills array.");
  });

  it("fills in what older copies of the file leave out", () => {
    const index = parseIndex({ generatedAt: "2026-12-07", skills: [{ id: "owner/repo/sk", name: "sk" }] });
    expect(index.validator).toBeNull();
    expect(index.total).toBe(1);
    expect(index.skills).toEqual([
      {
        id: "owner/repo/sk",
        name: "sk",
        source: "owner/repo",
        url: "https://skillland.io/skills/owner/repo/sk",
        repo: "https://github.com/owner/repo",
        skillUrl: null,
        purpose: "other",
        description: null,
        installs: 0,
        stars: null,
        official: false,
        fromGitHub: false,
        score: null,
        grade: null,
        failedRules: [],
      },
    ]);
    expect(index.categories).toEqual([{ slug: "other", label: "other" }]);
  });

  it("keeps the values the file provides", () => {
    const index = parseIndex({
      generatedAt: "2026-12-07",
      validator: "0.10.1",
      total: 9,
      skills: [
        {
          id: "anthropics/skills/pdf",
          name: "pdf",
          source: "anthropics/skills",
          url: "https://example.test/pdf",
          repo: "https://github.com/anthropics/skills",
          skillUrl: "https://github.com/anthropics/skills/tree/main/skills/pdf",
          purpose: "documents",
          description: "Read PDFs.",
          installs: 12,
          stars: 5,
          official: true,
          fromGitHub: true,
          score: 84,
          grade: "B",
          failedRules: ["description-no-trigger"],
        },
      ],
      categories: [{ slug: "documents", label: "Documents" }],
    });
    expect(index.validator).toBe("0.10.1");
    expect(index.total).toBe(9);
    expect(index.skills[0]).toMatchObject({
      source: "anthropics/skills",
      url: "https://example.test/pdf",
      skillUrl: "https://github.com/anthropics/skills/tree/main/skills/pdf",
      purpose: "documents",
      installs: 12,
      stars: 5,
      official: true,
      fromGitHub: true,
      score: 84,
      grade: "B",
      failedRules: ["description-no-trigger"],
    });
    expect(index.categories).toEqual([{ slug: "documents", label: "Documents" }]);
  });

  it("derives sorted unique categories from the purposes when none are listed", () => {
    const index = parseIndex({
      generatedAt: "2026-12-07",
      categories: [],
      skills: [
        { id: "a/b/one", name: "one", purpose: "agents" },
        { id: "a/b/two", name: "two", purpose: "documents" },
        { id: "a/b/three", name: "three", purpose: "agents" },
      ],
    });
    expect(index.categories).toEqual([
      { slug: "agents", label: "agents" },
      { slug: "documents", label: "documents" },
    ]);
  });
});
