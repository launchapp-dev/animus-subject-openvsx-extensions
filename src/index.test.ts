import { describe, expect, it } from "vitest";
import {
  compactRawExtension,
  descriptionFromExtension,
  extensionPath,
  extensionRef,
  extensionSubjectId,
  labelsFromExtension,
  matchesConfiguredFilters,
  matchesFilters,
  nativeStatus,
  openVsxUrl,
  parseExtensionRef,
  parseExtensionSubjectId,
  priorityFromExtension,
  searchPath,
  statusFromExtension,
  subjectFromExtension,
  titleFromExtension,
  toIso,
  truncate,
  type Config,
  type OpenVsxExtension,
} from "./index";

const config: Config = {
  apiUrl: "https://open-vsx.org/api",
  sortBy: "downloadCount",
  sortOrder: "desc",
  limit: 50,
};

const rustAnalyzer: OpenVsxExtension = {
  namespace: "rust-lang",
  name: "rust-analyzer",
  namespaceDisplayName: "rust-lang",
  displayName: "rust-analyzer",
  description: "Rust language support",
  version: "0.4.2918",
  targetPlatform: "universal",
  timestamp: "2026-05-30T01:21:51.106093Z",
  deprecated: false,
  preRelease: false,
  preview: false,
  downloadable: true,
  verified: true,
  downloadCount: 4_967_466,
  averageRating: 4.5,
  reviewCount: 10,
  license: "MIT OR Apache-2.0",
  homepage: "https://rust-analyzer.github.io/",
  repository: "https://github.com/rust-lang/rust-analyzer.git",
  categories: ["Programming Languages"],
  tags: ["rust", "lsp"],
  extensionKind: ["workspace"],
  engines: { vscode: "^1.85.0" },
  files: {
    download: "https://open-vsx.org/api/rust-lang/rust-analyzer/0.4.2918/file/rust-lang.rust-analyzer-0.4.2918.vsix",
  },
};

describe("Open VSX extension helpers", () => {
  it("parses refs and builds paths", () => {
    expect(parseExtensionRef("rust-lang.rust-analyzer")).toEqual({ namespace: "rust-lang", extension: "rust-analyzer", ref: "rust-lang/rust-analyzer" });
    expect(extensionRef(rustAnalyzer)).toEqual({ namespace: "rust-lang", extension: "rust-analyzer", ref: "rust-lang/rust-analyzer" });
    expect(extensionSubjectId(rustAnalyzer)).toBe("openvsx.extension:rust-lang/rust-analyzer");
    expect(parseExtensionSubjectId("openvsx.extension:rust-lang/rust-analyzer")).toEqual({ namespace: "rust-lang", extension: "rust-analyzer", ref: "rust-lang/rust-analyzer" });
    expect(extensionPath(parseExtensionRef("rust-lang/rust-analyzer"))).toBe("/rust-lang/rust-analyzer");
    expect(searchPath({ ...config, query: "rust", limit: 3 })).toBe("/-/search?size=3&offset=0&sortBy=downloadCount&sortOrder=desc&query=rust");
  });

  it("maps extensions to subjects", () => {
    const subject = subjectFromExtension(rustAnalyzer, "2026-05-30T21:30:00.000Z");
    expect(subject.id).toBe("openvsx.extension:rust-lang/rust-analyzer");
    expect(subject.kind).toBe("openvsx.extension");
    expect(subject.title).toBe("rust-analyzer");
    expect(subject.status).toBe("done");
    expect(subject.native_status).toBe("verified");
    expect(subject.priority).toBe(5);
    expect(subject.assignee).toBe("rust-lang");
    expect(subject.created_at).toBe("2026-05-30T01:21:51.106Z");
    expect(subject.url).toBe("https://open-vsx.org/extension/rust-lang/rust-analyzer");
    expect(subject.custom?.download_count).toBe(4_967_466);
    expect(subject.custom?.repository).toBe("https://github.com/rust-lang/rust-analyzer.git");
  });

  it("formats status, labels, URLs, and text", () => {
    expect(nativeStatus(rustAnalyzer)).toBe("verified");
    expect(nativeStatus({ ...rustAnalyzer, verified: false })).toBe("published");
    expect(nativeStatus({ ...rustAnalyzer, deprecated: true })).toBe("deprecated");
    expect(nativeStatus({ ...rustAnalyzer, downloadable: false })).toBe("unavailable");
    expect(nativeStatus({ ...rustAnalyzer, preRelease: true })).toBe("prerelease");
    expect(statusFromExtension({ ...rustAnalyzer, preRelease: true })).toBe("in-progress");
    expect(priorityFromExtension({ ...rustAnalyzer, deprecated: true })).toBe(1);
    expect(priorityFromExtension({ ...rustAnalyzer, downloadCount: 150_000, verified: false })).toBe(4);
    expect(labelsFromExtension(rustAnalyzer)).toContain("license:mit-or-apache-2-0");
    expect(labelsFromExtension(rustAnalyzer)).toContain("category:programming-languages");
    expect(openVsxUrl(rustAnalyzer)).toBe("https://open-vsx.org/extension/rust-lang/rust-analyzer");
    expect(titleFromExtension(rustAnalyzer)).toBe("rust-analyzer");
    expect(descriptionFromExtension({ namespace: "a", name: "b" })).toBe("Open VSX extension metadata for a/b");
  });

  it("filters extensions", () => {
    expect(matchesConfiguredFilters({ ...config, query: "rust" }, rustAnalyzer)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, query: "does-not-match" }, rustAnalyzer)).toBe(false);
    expect(matchesConfiguredFilters({ ...config, namespace: "rust-lang" }, rustAnalyzer)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, namespace: "redhat" }, rustAnalyzer)).toBe(false);
    expect(matchesFilters(config, rustAnalyzer, { labels_all: ["openvsx", "vscode", "verified"] })).toBe(true);
    expect(matchesFilters(config, rustAnalyzer, { status: ["ready"] })).toBe(false);
  });

  it("handles dates and compact raw data", () => {
    expect(toIso("2026-05-30T01:21:51.106093Z", "fallback")).toBe("2026-05-30T01:21:51.106Z");
    expect(toIso("not-a-date", "fallback")).toBe("fallback");
    expect(truncate("abcdef", 4)).toBe("a...");
    const raw = compactRawExtension({ ...rustAnalyzer, description: "a".repeat(1200) });
    expect(String(raw.description)).toHaveLength(1000);
  });
});
