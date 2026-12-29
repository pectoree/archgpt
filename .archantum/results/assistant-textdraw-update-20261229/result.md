# Archantum MCP Relay Result

- ID: assistant-textdraw-update-20261229
- Status: SUCCESS
- Tool: textdraw_update
- Executed at: 2026-12-29T10:10:05.472Z
- MCP_API_KEY SHA-256 fingerprint (first 8 hex): 8807deff

## Arguments (secrets redacted)

~~~json
{
  "project": "assistanttest",
  "textdraw": "AssistantProbe",
  "text": "ARCHANTUM SAVE TEST OK",
  "x": 335,
  "y": 225,
  "letterWidth": 0.34,
  "letterHeight": 1.45,
  "color": "0x55DDAAFF",
  "alignment": 2,
  "outline": 2,
  "shadow": 1
}
~~~

## Tool output

{
  "file": "/home/container/artifacts/source/.samp-mcp/textdraws/assistanttest.json",
  "before": {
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
  "after": {
    "id": "assistantprobe",
    "name": "AssistantProbe",
    "target": "global",
    "text": "ARCHANTUM SAVE TEST OK",
    "x": 335,
    "y": 225,
    "letterWidth": 0.34,
    "letterHeight": 1.45,
    "textSizeX": 500,
    "textSizeY": 22,
    "font": 1,
    "alignment": 2,
    "color": "0x55DDAAFF",
    "boxColor": "0x00000000",
    "background": "0x101820FF",
    "shadow": 1,
    "outline": 2,
    "proportional": true,
    "box": false,
    "selectable": true,
    "group": "assistant_test",
    "note": "Temporary isolated editor verification item; not part of the production HUD."
  }
}

