# GitHub Actions MCP Relay

One command per commit. Push only `.archantum/command.json` to `connect/host`.

Example command:

```json
{
  "id": "status-check-one",
  "tool": "rp_sftp_status",
  "args": {}
}
```

Use a new ID for every command. The relay rejects IDs already present in `.archantum/results/<id>/` or a prior `relay: <id>` commit.

## Security boundary

The relay allowlist and manual-dispatch choices contain non-production inspection and local-preview tools:
- SFTP status, Pawn source mirror (read-only on remote), and log tail.
- Server status, player/rule queries, and diagnostics.
- File read/search/tree/list, confined to the synchronized Pawn source mirror only.
- TextDraw list/preview/screenshot, plus create/update for the disposable `assistanttest` project and the single `AssistantProbe` item only.
- TXD scan/open and model scan/preview. TXD editing and preview-server startup are blocked.

The source-root selector rejects arbitrary filesystem paths and host overrides. Arbitrary network targets, production deployment, RCON, compile-and-load/restart, arbitrary file writes, server management, TextDraw mutation outside the disposable `assistanttest`/`AssistantProbe` test boundary, TextDraw deletion, TXD import/save/export, and plugin/include installation are blocked at the relay boundary. TextDraw/TXD/model previews may create local cache or preview files, but do not write to the remote server.

Production `arch.amx` deployment is exclusively handled by the protected GitHub Actions deployment workflow after a successful compile from `main`. The Bot relay must never deploy or restart the production server.
