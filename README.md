# animus-subject-openvsx-extensions

Open VSX extensions subject backend plugin for Animus.

This plugin queries the public Open VSX Registry API and exposes VS Code-compatible extensions as `openvsx.extension` subjects. Subjects include namespace, extension name, display name, latest version, download and rating counts, verification state, license, repository, homepage, categories, tags, extension kind, engines, file URLs, and publisher metadata.

## Install

```sh
animus plugin install launchapp-dev/animus-subject-openvsx-extensions
```

## Use

```sh
animus subject list --kind openvsx.extension --limit 5 --json
```

```sh
animus subject get --kind openvsx.extension --id openvsx.extension:rust-lang/rust-analyzer --json
```

## Configuration

- `OPENVSX_API_URL`: optional Open VSX API base URL. Defaults to `https://open-vsx.org/api`.
- `OPENVSX_QUERY`: optional Open VSX search query.
- `OPENVSX_CATEGORY`: optional Open VSX category filter.
- `OPENVSX_NAMESPACE`: optional exact namespace filter applied locally.
- `OPENVSX_SORT_BY`: optional Open VSX search sort field. Defaults to `downloadCount`.
- `OPENVSX_SORT_ORDER`: optional Open VSX search sort order. Defaults to `desc`.
- `OPENVSX_LIMIT`: optional maximum extension count from 1 to 500. Defaults to 50.

## Source

- Open VSX Registry: https://open-vsx.org/
- Open VSX API explorer: https://open-vsx.org/swagger-ui/index.html
- Open VSX API docs: https://open-vsx.org/v3/api-docs
- Open VSX source repository: https://github.com/eclipse/openvsx
