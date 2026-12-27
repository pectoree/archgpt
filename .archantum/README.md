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

The allowlist is deliberately read-only / inspection-oriented. Production deployment, arbitrary file writes, server management, and TextDraw mutation tools are not exposed through this relay.
