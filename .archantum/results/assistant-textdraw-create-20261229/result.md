# Archantum MCP Relay Result

- ID: assistant-textdraw-create-20261229
- Status: SUCCESS
- Tool: textdraw_create
- Executed at: 2026-12-29T10:09:28.940Z
- MCP_API_KEY SHA-256 fingerprint (first 8 hex): 8807deff

## Arguments (secrets redacted)

~~~json
{
  "project": "assistanttest",
  "name": "AssistantProbe",
  "target": "global",
  "text": "ARCHANTUM TEXTDRAW TEST",
  "x": 320,
  "y": 210,
  "letterWidth": 0.32,
  "letterHeight": 1.35,
  "textSizeX": 500,
  "textSizeY": 22,
  "font": 1,
  "alignment": 2,
  "color": "0xF2B84BFF",
  "boxColor": "0x00000000",
  "background": "0x101820FF",
  "shadow": 1,
  "outline": 1,
  "proportional": true,
  "box": false,
  "selectable": true,
  "group": "assistant_test",
  "note": "Temporary isolated editor verification item; not part of the production HUD."
}
~~~

## Tool output

{
  "file": "/home/container/artifacts/source/.samp-mcp/textdraws/assistanttest.json",
  "textdraw": {
    "id": "assistantprobe",
    "name": "AssistantProbe",
    "target": "global",
    "text": "ARCHANTUM TEXTDRAW TEST",
    "x": 320,
    "y": 210,
    "letterWidth": 0.32,
    "letterHeight": 1.35,
    "textSizeX": 500,
    "textSizeY": 22,
    "font": 1,
    "alignment": 2,
    "color": "0xF2B84BFF",
    "boxColor": "0x00000000",
    "background": "0x101820FF",
    "shadow": 1,
    "outline": 1,
    "proportional": true,
    "box": false,
    "selectable": true,
    "group": "assistant_test",
    "note": "Temporary isolated editor verification item; not part of the production HUD."
  },
  "count": 1
}

