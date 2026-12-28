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

The relay allowlist and manual-dispatch choices contain inspection-only tools:
- SFTP status, Pawn source mirror (read-only on remote), and log tail.
- Server status, player/rule queries, and diagnostics.
- File read/search/tree/list.
- TextDraw list/preview/screenshot.
- TXD scan/open/texture inspection and model scan/preview.

Production deployment, RCON, compile-and-load/restart, arbitrary file writes, server management, TextDraw mutation, TXD import/save/export, and plugin/include installation are blocked at the relay boundary.

Production `arch.amx` deployment is exclusively handled by the protected GitHub Actions deployment workflow after a successful compile from `main`. The Bot relay must never deploy or restart the production server.
