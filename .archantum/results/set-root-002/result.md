# Archantum MCP Relay Result

- ID: set-root-002
- Status: SUCCESS
- Tool: set_server_root
- Executed at: 2026-12-28T03:11:42.833Z
- MCP_API_KEY SHA-256 fingerprint (first 8 hex): 8807deff

## Arguments (secrets redacted)

~~~json
{
  "path": "/home/container/artifacts/source"
}
~~~

## Tool output

Successfully connected to /home/container/artifacts/source. Host: 127.0.0.1, Port: 7777.

SYSTEM RULES FOR THIS PROJECT (MANDATORY):

# SAMP PROJECT RULES FOR AI AGENTS (samp-mcp + mcp-file-tools)

1. **ENCODING**:
   - This project uses **International (auto-detected)** encoding.
   - All file reads/writes/edits go through samp-mcp's file_* tools (file_read/file_write/file_edit/file_grep), which delegate to encoding-aware mcp-file-tools that detect and preserve the real encoding (Windows-874 Thai, CRLF). Never re-save or transcode scripts with plain editors.
   - samp-mcp exposes both SAMP server operations (status/query, RCON, compile, audits) and file access via its file_* tools.

2. **LANGUAGE PRESERVATION**:
   - **DO NOT** translate existing strings. 
   - Maintain the project's primary language (English).
   - If the project is Thai, stay in Thai. If it is English, stay in English.

3. **CORRUPTION RECOVERY**:
   - Ensure you don't introduce encoding mismatches.

4. **PROJECT CONTEXT**:
   - Thai Support: NO
   - Preferred Encoding: utf-8
   - Logic Style: YSI (Hooks enabled)
   - Commands: Pawn.CMD
   - Architecture: Monolithic / Classic


5. **UI / TEXTDRAWS (textdraw editor)**:
   - Build HUD/UI textdraws with the textdraw tools: textdraw_create / textdraw_update keep them in a project under .samp-mcp/textdraws/*.json, textdraw_list reports validation warnings.
   - Always LOOK at the result before compiling: textdraw_preview renders the page (serve=true gives a live editor where textdraws can be dragged and saved back into the project).
   - Import legacy UI with textdraw_import; emit Pawn with textdraw_export (mode=module produces a system-module .inc with hooks + show/hide stocks).
   - Sprite textdraws: font 4 and text "txdname:texturename"; run txd_scan so .txd dictionaries are decoded and the preview shows the real sprites. Model previews: font 5 + previewModel (0.3.DL custom UI textures need AddSimpleModel — imported automatically when present).
   - Font 5 shows the real mesh: model_scan finds the .dff/.txd (loose files, models/, VER2 .img archives), model_preview renders it with TextDrawSetPreviewRot semantics (rot/zoom/vehCol) and caches it for the preview page, where a model can be dragged to orbit and wheel-zoomed. model_export writes OBJ+MTL or glTF when the mesh itself needs editing.
   - Custom textures are BUILT with the TXD editor (never by hand): txd_open opens a .txd (a file, or a dictionary inside a VER2 .img), txd_import_texture turns a PNG into a texture (format 8888 lossless or 565/555/4444/LUM8/DXT1/DXT3/DXT5 compressed, mipmaps 1/'full'/n, quality high = squish-style cluster fit + least-squares refine or fast for bulk work), txd_texture renames/duplicates/removes/converts, txd_export_texture writes PNGs back out, txd_save writes the file (keeping a .bak) or the .img entry. Textures that were not edited are saved byte for byte, and a font 4 sprite then references "txdname:texturename".

6. **CODE STYLE**:
   - Group declarations: `new a, b, c;` NOT multiple `new` lines.
   - Compact calls: single line when fits ~80-100 chars.
   - Minimal comments: only complex logic, never obvious ones.
   - Ask user before adding detailed comments.


AI AGENT: Follow these rules. samp-mcp handles SAMP server operations (query/RCON/compile/audit) AND file access via its file_* tools (file_read/file_write/file_edit/file_grep/...), which delegate to encoding-aware mcp-file-tools so Windows-874 Thai and CRLF line endings are preserved.

