import { definePlugin, PluginKind, type Subject, type SubjectBackend, type SubjectListParams, type SubjectStatus } from "@launchapp-dev/animus-plugin-sdk";

const NAME = "animus-subject-openvsx-extensions";
const VERSION = "0.1.0";
const SUBJECT_KIND = "openvsx.extension";
const DEFAULT_API_URL = "https://open-vsx.org/api";

interface Config {
  apiUrl: string;
  query?: string;
  category?: string;
  namespace?: string;
  sortBy: string;
  sortOrder: string;
  limit: number;
}

interface OpenVsxExtensionRef {
  namespace: string;
  extension: string;
  ref: string;
}

interface OpenVsxSearchResponse {
  offset?: number;
  totalSize?: number;
  extensions?: OpenVsxExtension[];
}

interface OpenVsxExtension {
  namespace?: string;
  name?: string;
  namespaceDisplayName?: string;
  namespaceUrl?: string;
  displayName?: string;
  description?: string;
  version?: string;
  versionAlias?: string[];
  targetPlatform?: string;
  timestamp?: string;
  deprecated?: boolean;
  preRelease?: boolean;
  preview?: boolean;
  downloadable?: boolean;
  verified?: boolean;
  unrelatedPublisher?: boolean;
  downloadCount?: number;
  averageRating?: number;
  reviewCount?: number;
  license?: string;
  homepage?: string;
  repository?: string;
  bugs?: string;
  sponsorLink?: string;
  categories?: string[];
  tags?: string[];
  extensionKind?: string[];
  localizedLanguages?: string[];
  bundledExtensions?: string[];
  dependencies?: Record<string, string>;
  engines?: Record<string, string>;
  files?: Record<string, string>;
  allVersions?: Record<string, string>;
  allVersionsUrl?: string;
  reviewsUrl?: string;
  publishedBy?: Record<string, unknown>;
  namespaceAccess?: string;
  [key: string]: unknown;
}

function optionalEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  return raw === "" ? undefined : raw;
}

function normalizeBaseUrl(raw: string | undefined, fallback: string): string {
  return (raw ?? fallback).replace(/\/+$/, "");
}

function readPositiveInt(raw: string | undefined, fallback: number, max: number): number {
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 1) return fallback;
  return Math.min(value, max);
}

function readConfig(): Config {
  return {
    apiUrl: normalizeBaseUrl(optionalEnv("OPENVSX_API_URL"), DEFAULT_API_URL),
    query: optionalEnv("OPENVSX_QUERY"),
    category: optionalEnv("OPENVSX_CATEGORY"),
    namespace: optionalEnv("OPENVSX_NAMESPACE"),
    sortBy: optionalEnv("OPENVSX_SORT_BY") ?? "downloadCount",
    sortOrder: optionalEnv("OPENVSX_SORT_ORDER") ?? "desc",
    limit: readPositiveInt(optionalEnv("OPENVSX_LIMIT"), 50, 500),
  };
}

function encodePathSegment(value: string): string {
  return encodeURIComponent(value);
}

function normalized(value: string | number | undefined | null, maxLength = 80): string | undefined {
  const trimmed = value === undefined || value === null ? undefined : String(value).trim();
  if (!trimmed) return undefined;
  const slug = trimmed.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug.slice(0, maxLength).replace(/-+$/g, "") || undefined;
}

function truncate(value: string | undefined, maxLength: number): string | undefined {
  if (!value) return undefined;
  return value.length <= maxLength ? value : `${value.slice(0, Math.max(0, maxLength - 3))}...`;
}

function parseExtensionRef(raw: string): OpenVsxExtensionRef {
  const normalizedRef = raw.includes("/") ? raw : raw.replace(".", "/");
  const parts = normalizedRef.split("/").map((part) => part.trim()).filter(Boolean);
  if (parts.length !== 2) throw new Error("Open VSX extension ref must be namespace/extension or namespace.extension");
  const [namespace, extension] = parts;
  if (!namespace || !extension) throw new Error("Open VSX extension ref must be namespace/extension or namespace.extension");
  return { namespace, extension, ref: `${namespace}/${extension}` };
}

function extensionRef(extension: OpenVsxExtension): OpenVsxExtensionRef {
  const namespace = extension.namespace?.trim();
  const name = extension.name?.trim();
  if (!namespace || !name) throw new Error("Open VSX extension is missing namespace or name");
  return { namespace, extension: name, ref: `${namespace}/${name}` };
}

function isExtensionRef(value: OpenVsxExtension | OpenVsxExtensionRef): value is OpenVsxExtensionRef {
  return typeof (value as OpenVsxExtensionRef).ref === "string";
}

function extensionSubjectId(extensionOrRef: OpenVsxExtension | OpenVsxExtensionRef | string): string {
  const ref = typeof extensionOrRef === "string" ? parseExtensionRef(extensionOrRef) : "ref" in extensionOrRef ? extensionOrRef : extensionRef(extensionOrRef);
  return `${SUBJECT_KIND}:${ref.ref}`;
}

function parseExtensionSubjectId(id: string): OpenVsxExtensionRef {
  const raw = id.startsWith(`${SUBJECT_KIND}:`) ? id.slice(`${SUBJECT_KIND}:`.length) : id;
  return parseExtensionRef(decodeURIComponent(raw));
}

function extensionPath(ref: OpenVsxExtensionRef): string {
  return `/${encodePathSegment(ref.namespace)}/${encodePathSegment(ref.extension)}`;
}

function searchPath(config: Config, offset = 0): string {
  const params = new URLSearchParams();
  params.set("size", String(config.limit));
  params.set("offset", String(offset));
  params.set("sortBy", config.sortBy);
  params.set("sortOrder", config.sortOrder);
  if (config.query) params.set("query", config.query);
  if (config.category) params.set("category", config.category);
  return `/-/search?${params.toString()}`;
}

function toIso(value: string | null | undefined, fallback = new Date().toISOString()): string {
  if (!value) return fallback;
  const millis = Date.parse(value);
  return Number.isFinite(millis) ? new Date(millis).toISOString() : fallback;
}

function nativeStatus(extension: OpenVsxExtension): string {
  if (extension.deprecated) return "deprecated";
  if (extension.downloadable === false) return "unavailable";
  if (extension.preRelease) return "prerelease";
  if (extension.verified) return "verified";
  return "published";
}

function statusFromExtension(extension: OpenVsxExtension): SubjectStatus {
  const status = nativeStatus(extension);
  if (status === "deprecated") return "cancelled";
  if (status === "unavailable") return "blocked";
  if (status === "prerelease") return "in-progress";
  return "done";
}

function priorityFromExtension(extension: OpenVsxExtension): number {
  if (extension.deprecated) return 1;
  if (extension.downloadable === false || extension.preRelease) return 2;
  if ((extension.downloadCount ?? 0) >= 1_000_000) return 5;
  if ((extension.downloadCount ?? 0) >= 100_000) return 4;
  return 3;
}

function labelsFromExtension(extension: OpenVsxExtension): string[] {
  const ref = extensionRef(extension);
  const labels = new Set<string>(["openvsx", "vscode", "extension", ref.namespace, ref.extension, nativeStatus(extension)]);
  if (extension.license) labels.add(`license:${normalized(extension.license) ?? extension.license}`);
  if (extension.verified) labels.add("verified");
  if (extension.preRelease) labels.add("pre-release");
  if (extension.preview) labels.add("preview");
  if (extension.unrelatedPublisher) labels.add("unrelated-publisher");
  for (const category of extension.categories ?? []) labels.add(`category:${normalized(category) ?? category}`);
  for (const tag of extension.tags ?? []) labels.add(tag);
  for (const kind of extension.extensionKind ?? []) labels.add(`kind:${kind}`);
  return [...labels];
}

function openVsxUrl(extension: OpenVsxExtension | OpenVsxExtensionRef): string {
  const ref = isExtensionRef(extension) ? extension : extensionRef(extension);
  return `https://open-vsx.org/extension/${encodePathSegment(ref.namespace)}/${encodePathSegment(ref.extension)}`;
}

function titleFromExtension(extension: OpenVsxExtension): string {
  const ref = extensionRef(extension);
  return extension.displayName?.trim() || `${ref.namespace}.${ref.extension}`;
}

function descriptionFromExtension(extension: OpenVsxExtension): string {
  const ref = extensionRef(extension);
  return extension.description?.trim() || `Open VSX extension metadata for ${ref.ref}`;
}

function compactRawExtension(extension: OpenVsxExtension): Record<string, unknown> {
  return {
    ...extension,
    description: truncate(extension.description, 1000),
  };
}

function subjectFromExtension(extension: OpenVsxExtension, fetchedAt = new Date().toISOString()): Subject {
  const ref = extensionRef(extension);
  const timestamp = toIso(extension.timestamp, fetchedAt);
  return {
    id: extensionSubjectId(ref),
    kind: SUBJECT_KIND,
    title: titleFromExtension(extension),
    description: descriptionFromExtension(extension),
    status: statusFromExtension(extension),
    created_at: timestamp,
    updated_at: timestamp,
    labels: labelsFromExtension(extension),
    assignee: extension.namespaceDisplayName ?? ref.namespace,
    url: openVsxUrl(ref),
    native_status: nativeStatus(extension),
    priority: priorityFromExtension(extension),
    custom: {
      extension_ref: ref.ref,
      namespace: ref.namespace,
      extension: ref.extension,
      display_name: extension.displayName,
      namespace_display_name: extension.namespaceDisplayName,
      namespace_url: extension.namespaceUrl,
      version: extension.version,
      version_alias: extension.versionAlias ?? [],
      target_platform: extension.targetPlatform,
      timestamp: extension.timestamp,
      deprecated: Boolean(extension.deprecated),
      prerelease: Boolean(extension.preRelease),
      preview: Boolean(extension.preview),
      downloadable: extension.downloadable,
      verified: Boolean(extension.verified),
      unrelated_publisher: Boolean(extension.unrelatedPublisher),
      download_count: extension.downloadCount,
      average_rating: extension.averageRating,
      review_count: extension.reviewCount,
      license: extension.license,
      homepage: extension.homepage,
      repository: extension.repository,
      bugs: extension.bugs,
      sponsor_link: extension.sponsorLink,
      categories: extension.categories ?? [],
      tags: extension.tags ?? [],
      extension_kind: extension.extensionKind ?? [],
      localized_languages: extension.localizedLanguages ?? [],
      bundled_extensions: extension.bundledExtensions ?? [],
      dependencies: extension.dependencies,
      engines: extension.engines,
      files: extension.files,
      all_versions: extension.allVersions,
      all_versions_url: extension.allVersionsUrl,
      reviews_url: extension.reviewsUrl,
      published_by: extension.publishedBy,
      namespace_access: extension.namespaceAccess,
      raw: compactRawExtension(extension),
    },
  };
}

function matchesConfiguredFilters(config: Config, extension: OpenVsxExtension): boolean {
  if (config.namespace && extension.namespace?.toLowerCase() !== config.namespace.toLowerCase()) return false;
  if (!config.query) return true;
  const needle = config.query.toLowerCase();
  const subject = subjectFromExtension(extension);
  const haystack = [
    subject.title,
    subject.description,
    extension.namespace,
    extension.name,
    extension.displayName,
    extension.description,
    extension.license,
    extension.homepage,
    extension.repository,
    extension.bugs,
    ...(extension.categories ?? []),
    ...(extension.tags ?? []),
    ...(extension.extensionKind ?? []),
  ].join(" ").toLowerCase();
  return haystack.includes(needle);
}

function matchesFilters(config: Config, extension: OpenVsxExtension, params: SubjectListParams): boolean {
  if (!matchesConfiguredFilters(config, extension)) return false;
  const subject = subjectFromExtension(extension);
  if (params.status && params.status.length > 0 && !params.status.includes(subject.status)) return false;
  if (params.assignee && params.assignee.length > 0 && (!subject.assignee || !params.assignee.includes(subject.assignee))) return false;
  const labels = new Set(subject.labels ?? []);
  if (params.labels_all && !params.labels_all.every((label) => labels.has(label))) return false;
  if (params.labels_any && params.labels_any.length > 0 && !params.labels_any.some((label) => labels.has(label))) return false;
  if (params.updated_since && new Date(subject.updated_at) < new Date(params.updated_since)) return false;
  return true;
}

class OpenVsxExtensionsClient {
  constructor(private readonly config: Config) {}

  async requestJson<T>(path: string): Promise<T> {
    const headers = new Headers();
    headers.set("Accept", "application/json");
    headers.set("User-Agent", `${NAME}/${VERSION} (https://github.com/launchapp-dev/${NAME})`);
    const response = await fetch(`${this.config.apiUrl}${path}`, { headers });
    const text = await response.text();
    if (!response.ok) throw new Error(`Open VSX API ${response.status} ${response.statusText}: ${text.slice(0, 500)}`);
    return JSON.parse(text) as T;
  }

  async list(): Promise<OpenVsxExtension[]> {
    const response = await this.requestJson<OpenVsxSearchResponse>(searchPath(this.config));
    return (response.extensions ?? []).filter((extension) => matchesConfiguredFilters(this.config, extension)).slice(0, this.config.limit);
  }

  async get(ref: OpenVsxExtensionRef): Promise<OpenVsxExtension> {
    return this.requestJson<OpenVsxExtension>(extensionPath(ref));
  }
}

function buildBackend(): SubjectBackend {
  let cached: { client: OpenVsxExtensionsClient; config: Config } | null = null;
  const runtime = (): { client: OpenVsxExtensionsClient; config: Config } => {
    if (!cached) {
      const config = readConfig();
      cached = { client: new OpenVsxExtensionsClient(config), config };
    }
    return cached;
  };
  return {
    async list(params) {
      const { client, config } = runtime();
      const extensions = await client.list();
      return {
        subjects: extensions.filter((extension) => matchesFilters(config, extension, params)).map((extension) => subjectFromExtension(extension)),
        next_cursor: null,
        fetched_at: new Date().toISOString(),
      };
    },
    async get(params) {
      const { client } = runtime();
      return subjectFromExtension(await client.get(parseExtensionSubjectId(params.id)));
    },
    schema() {
      return {
        kinds: [SUBJECT_KIND],
        status_values: ["ready", "in-progress", "blocked", "done", "cancelled"],
        supports_watch: false,
        supports_create: false,
        supports_pagination: false,
        native_status_values: ["published", "verified", "prerelease", "deprecated", "unavailable"],
        status_dispatch_hints: [
          { native_status: "published", status: "done" },
          { native_status: "verified", status: "done" },
          { native_status: "prerelease", status: "in-progress" },
          { native_status: "deprecated", status: "cancelled" },
          { native_status: "unavailable", status: "blocked" },
        ],
        custom_fields: ["extension_ref", "namespace", "extension", "display_name", "namespace_display_name", "namespace_url", "version", "version_alias", "target_platform", "timestamp", "deprecated", "prerelease", "preview", "downloadable", "verified", "unrelated_publisher", "download_count", "average_rating", "review_count", "license", "homepage", "repository", "bugs", "sponsor_link", "categories", "tags", "extension_kind", "localized_languages", "bundled_extensions", "dependencies", "engines", "files", "all_versions", "all_versions_url", "reviews_url", "published_by", "namespace_access", "raw"],
      };
    },
    async health() {
      try {
        const { client } = runtime();
        const extensions = await client.list();
        return extensions.length > 0 ? { status: "healthy", uptime_ms: null, memory_usage_bytes: null, last_error: null } : { status: "unhealthy", uptime_ms: null, memory_usage_bytes: null, last_error: "Open VSX search returned no extensions" };
      } catch (err) {
        return { status: "unhealthy", uptime_ms: null, memory_usage_bytes: null, last_error: String(err) };
      }
    },
  };
}

export {
  OpenVsxExtensionsClient,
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
  type OpenVsxExtensionRef,
};

const plugin = definePlugin({
  kind: PluginKind.SubjectBackend,
  name: NAME,
  version: VERSION,
  description: "Open VSX extensions subject backend plugin for Animus",
  subject_kinds: [SUBJECT_KIND],
  env_required: [
    { name: "OPENVSX_API_URL", description: "Optional Open VSX API base URL. Defaults to https://open-vsx.org/api.", required: false },
    { name: "OPENVSX_QUERY", description: "Optional Open VSX search query.", required: false },
    { name: "OPENVSX_CATEGORY", description: "Optional Open VSX category filter.", required: false },
    { name: "OPENVSX_NAMESPACE", description: "Optional exact namespace filter applied locally.", required: false },
    { name: "OPENVSX_SORT_BY", description: "Optional Open VSX search sort field. Defaults to downloadCount.", required: false },
    { name: "OPENVSX_SORT_ORDER", description: "Optional Open VSX search sort order. Defaults to desc.", required: false },
    { name: "OPENVSX_LIMIT", description: "Optional maximum extension count from 1 to 500. Defaults to 50.", required: false },
  ],
  impl: buildBackend(),
});

function isDirectRun(): boolean {
  const entry = process.argv[1] ?? "";
  return entry.endsWith("index.cjs") || entry.endsWith("index.js") || entry.endsWith(NAME);
}

if (isDirectRun()) {
  plugin.run().catch((err) => {
    process.stderr.write(`[${NAME}] fatal: ${String(err)}\n`);
    process.exit(1);
  });
}
