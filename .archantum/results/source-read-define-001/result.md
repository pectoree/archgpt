# Archantum MCP Relay Result

- ID: source-read-define-001
- Status: SUCCESS
- Tool: file_read
- Executed at: 2026-12-28T03:35:00.837Z
- MCP_API_KEY SHA-256 fingerprint (first 8 hex): 8807deff

## Arguments (secrets redacted)

~~~json
{
  "path": "/home/container/artifacts/source/gamemodes/DEFINE.pwn",
  "limit": 220,
  "maxCharacters": 22000,
  "lineNumbers": true
}
~~~

## Tool output

{"content":"1\t#define ANTIDEPRESSANT_PRICE 400 // Harga tetap Apotek per item\r\n2\t// Server Define\r\n3\t#define TEXT_GAMEMODE\t\"Archantum Roleplay v1.0.8\"\r\n4\t#define TEXT_WEBURL\t\"\"\r\n5\t#define TEXT_LANGUAGE\t\"Indonesia\"\r\n6\t#define SERVER_BOT      \"ARCHANTUM:RP\"\r\n7\t#define SERVER_NAME     \"ARCHANTUM\"\r\n8\t\r\n9\t// MySQL configuration\r\n10\t#define\t\tMYSQL_HOST \t        \"43.157.223.246\"\r\n11\t#define\t\tMYSQL_USER \t\t\t\"u9_oAi0VWYk2I\"\r\n12\t#define\t\tMYSQL_PASSWORD \t\t\"dB.q6zW6io.aP2Alg^z+Sqnm\"\r\n13\t#define\t\tMYSQL_DATABASE \t\t\"s9_vedusa\"\r\n14\t\r\n15\t// how many seconds until it kicks the player for taking too long to login\r\n16\t#define\t\tSECONDS_TO_LOGIN  60\r\n17\t\r\n18\t// default spawn point: Las Venturas (The High Roller)\r\n19\t#define \tDEFAULT_POS_X \t\t1094.34\r\n20\t#define \tDEFAULT_POS_Y \t\t-2037.15\r\n21\t#define \tDEFAULT_POS_Z \t\t82.75\r\n22\t#define \tDEFAULT_POS_A \t\t0.07\r\n23\t\r\n24\t//Android Client Check\r\n25\t#define IsPlayerAndroid(%0)                 GetPVarInt(%0, \"NotAndroid\") == 0\r\n26\t\r\n27\t//\r\n28\t#define forex(%0,%1) for(new %0 = 0; %0 \u003c %1; %0++)\r\n29\t\r\n30\t// Message\r\n31\t#define function%0(%1) forward %0(%1); public %0(%1)\r\n32\t#define Servers(%1,%2) SendClientMessageEx(%1, COLOR_WHITE, \"\"GREY_E\"\u003cServer\u003e: \"WHITE_E\"\"%2)\r\n33\t#define Info(%1,%2) SendClientMessageEx(%1, COLOR_WHITEP, \"\"YELLOW_E\"\u003c!\u003e: \"WHITE_E\"\"%2)\r\n34\t#define Vehicle(%1,%2) SendClientMessageEx(%1, COLOR_WHITEP, \"\"LB_E\"\u003cVehicle\u003e: \"WHITE_E\"\"%2)\r\n35\t#define Usage(%1,%2) SendClientMessage(%1, COLOR_GREY, \"\u003cUsage\u003e: \"WHITE_E\"\"%2)\r\n36\t#define Names(%1,%2) SendClientMessage(%1, COLOR_GREY, \"\u003cNames\u003e: \"WHITE_E\"\"%2)\r\n37\t#define Error(%1,%2) SendClientMessageEx(%1, COLOR_GREY3, \"\"RED_E\"\u003c404\u003e: \"WHITE_E\"\"%2)\r\n38\t#define PermissionError(%0) SendClientMessage(%0, COLOR_RED, \"\u003c404\u003e: \"WHITE_E\"You are not allowed to use this commands!\")\r\n39\t#define SpeedCheck(%0,%1,%2,%3,%4) floatround(floatsqroot(%4?(%0*%0+%1*%1+%2*%2):(%0*%0+%1*%1) ) *%3*1.6)\r\n40\t#define SendSyntaxMessage(%0,%1) \\\r\n41\t        SendClientMessageEx(%0, COLOR_GREY, \"\u003cUsage\u003e: \"WHITE_E\"\"%1)\r\n42\t\r\n43\t#define HOLDING(%0)                     ((newkeys \u0026 (%0)) == (%0))\r\n44\t\r\n45\t#define SendCustomMessage(%0,%1,%2)     SendClientMessageEx(%0, COLOR_LBLUE, %1\": \"WHITE\"\"%2)\r\n46\t\r\n47\t#define PRESSED(%0) \\\r\n48\t    (((newkeys \u0026 (%0)) == (%0)) \u0026\u0026 ((oldkeys \u0026 (%0)) != (%0)))\r\n49\t\r\n50\t//Converter\r\n51\t#define minplus(%1) \\\r\n52\t        (((%1) \u003c 0) ? (-(%1)) : ((%1)))\r\n53\t\r\n54\t// AntiCaps\r\n55\t#define UpperToLower(%1) for( new ToLowerChar; ToLowerChar \u003c strlen( %1 ); ToLowerChar ++ ) if ( %1[ ToLowerChar ]\u003e 64 \u0026\u0026 %1[ ToLowerChar ] \u003c 91 ) %1[ ToLowerChar ] += 32\r\n56\t\r\n57\t// Banneds\r\n58\tconst BAN_MASK = (-1 \u003c\u003c (32 - (/*this is the CIDR ip detection range [def: 26]*/26)));\r\n59\t\r\n60\t//---------[ Define Faction ]-----\r\n61\t#define SAPD\t1\t\t//locker 1573.26, -1652.93, -40.59\r\n62\t#define\tSAGS\t2\t\t// 1464.10, -1790.31, 2349.68\r\n63\t#define SAMD\t3\t\t// -1100.25, 1980.02, -58.91\r\n64\t#define SANEW\t4\t\t// 256.14, 1776.99, 701.08\r\n65\t#define SACF    5               // 256.14, 1776.99, 701.08\r\n66\t//---------[ JOB ]---------//\r\n67\t#define BOX_INDEX            9 // Index Box Barang\r\n68\t\r\n69\t//mdc\r\n70\t#define MAX_EMERGENCY\t\t\t\t300\r\n71\t#define MDC_ERROR               (21001)\r\n72\t#define MDC_ERROR               (21001)\r\n73\t#define MDC_SELECT              (21000)\r\n74\t#define MDC_OPEN                (45400)\r\n","contentHash":"fd4052b269cde81b","detectedEncoding":"ascii","encodingConfidence":100,"endLine":74,"fileSizeBytes":3065,"hint":"This file is plain utf-8 with no BOM, so your built-in file tools handle it correctly — prefer them for it. These encoding-aware tools are for non-utf-8 files.","startLine":1,"totalLines":74}

