# Archantum MCP Relay Result

- ID: source-architecture-counts-001
- Status: SUCCESS
- Tool: file_grep
- Executed at: 2026-12-28T03:36:54.292Z
- MCP_API_KEY SHA-256 fingerprint (first 8 hex): 8807deff

## Arguments (secrets redacted)

~~~json
{
  "patterns": [
    "(?i)OnGameModeInit",
    "(?i)hook\\s+OnGameModeInit",
    "(?i)OnPlayerConnect",
    "(?i)hook\\s+OnPlayerConnect",
    "(?i)mysql_(connect|tquery|format)",
    "(?i)(CreateTimer|SetTimerEx|SetTimer)"
  ],
  "paths": [
    "/home/container/artifacts/source/gamemodes"
  ],
  "outputMode": "count",
  "maxMatches": 5000,
  "caseSensitive": false
}
~~~

## Tool output

{"counts":[{"count":12,"path":"/home/container/artifacts/source/gamemodes/BUATAN/911CALL.pwn"},{"count":2,"path":"/home/container/artifacts/source/gamemodes/BUATAN/BILLS.pwn"},{"count":8,"path":"/home/container/artifacts/source/gamemodes/BUATAN/BLACK_MARKET.pwn"},{"count":5,"path":"/home/container/artifacts/source/gamemodes/BUATAN/DEALER.pwn"},{"count":5,"path":"/home/container/artifacts/source/gamemodes/BUATAN/FACTION_VEHICLE.pwn"},{"count":5,"path":"/home/container/artifacts/source/gamemodes/BUATAN/FIRE_SYSTEM.pwn"},{"count":6,"path":"/home/container/artifacts/source/gamemodes/BUATAN/GARKOT.pwn"},{"count":5,"path":"/home/container/artifacts/source/gamemodes/BUATAN/GUDANG_PEDAGANG.pwn"},{"count":17,"path":"/home/container/artifacts/source/gamemodes/BUATAN/INVENTORY.pwn"},{"count":11,"path":"/home/container/artifacts/source/gamemodes/BUATAN/MAPPING.pwn"},{"count":12,"path":"/home/container/artifacts/source/gamemodes/BUATAN/NPC_FAMILY.pwn"},{"count":5,"path":"/home/container/artifacts/source/gamemodes/BUATAN/PAYPHONE.pwn"},{"count":10,"path":"/home/container/artifacts/source/gamemodes/BUATAN/PAYTOLL.pwn"},{"count":14,"path":"/home/container/artifacts/source/gamemodes/BUATAN/PHONEBOOK.pwn"},{"count":19,"path":"/home/container/artifacts/source/gamemodes/BUATAN/PRIVATE_FARM.pwn"},{"count":30,"path":"/home/container/artifacts/source/gamemodes/BUATAN/RENTAL.pwn"},{"count":3,"path":"/home/container/artifacts/source/gamemodes/BUATAN/ROB_BANK.pwn"},{"count":7,"path":"/home/container/artifacts/source/gamemodes/BUATAN/SIGNAL.pwn"},{"count":5,"path":"/home/container/artifacts/source/gamemodes/BUATAN/SPEEDCAM.pwn"},{"count":3,"path":"/home/container/artifacts/source/gamemodes/BUATAN/STORAGE_VEHICLE.pwn"},{"count":13,"path":"/home/container/artifacts/source/gamemodes/BUATAN/UCP.pwn"},{"count":13,"path":"/home/container/artifacts/source/gamemodes/BUATAN/VEHICLE_TOYS.pwn"},{"count":5,"path":"/home/container/artifacts/source/gamemodes/BUATAN/VENDING_MACHINE.pwn"},{"count":21,"path":"/home/container/artifacts/source/gamemodes/BUATAN/WORKSHOP.pwn"},{"count":55,"path":"/home/container/artifacts/source/gamemodes/CMD/ADMIN.pwn"},{"count":4,"path":"/home/container/artifacts/source/gamemodes/CMD/FACTION.pwn"},{"count":18,"path":"/home/container/artifacts/source/gamemodes/CMD/PLAYER.pwn"},{"count":9,"path":"/home/container/artifacts/source/gamemodes/DATA/ACTOR.pwn"},{"count":6,"path":"/home/container/artifacts/source/gamemodes/DATA/ATM.pwn"},{"count":5,"path":"/home/container/artifacts/source/gamemodes/DATA/BISNIS.pwn"},{"count":205,"path":"/home/container/artifacts/source/gamemodes/DATA/DIALOG.pwn"},{"count":7,"path":"/home/container/artifacts/source/gamemodes/DATA/DOOR.pwn"},{"count":5,"path":"/home/container/artifacts/source/gamemodes/DATA/DYNAMIC_LOCKER.pwn"},{"count":2,"path":"/home/container/artifacts/source/gamemodes/DATA/EVENT.pwn"},{"count":4,"path":"/home/container/artifacts/source/gamemodes/DATA/FAMILY.pwn"},{"count":45,"path":"/home/container/artifacts/source/gamemodes/DATA/FUNCTION.pwn"},{"count":6,"path":"/home/container/artifacts/source/gamemodes/DATA/GAS_STATION.pwn"},{"count":8,"path":"/home/container/artifacts/source/gamemodes/DATA/GATE.pwn"},{"count":5,"path":"/home/container/artifacts/source/gamemodes/DATA/HOUSE.pwn"},{"count":1,"path":"/home/container/artifacts/source/gamemodes/DATA/JOBPRICE.pwn"},{"count":167,"path":"/home/container/artifacts/source/gamemodes/DATA/NATIVE.pwn"},{"count":67,"path":"/home/container/artifacts/source/gamemodes/DATA/PRIVATE_VEHICLE.pwn"},{"count":4,"path":"/home/container/artifacts/source/gamemodes/DATA/SALARY.pwn"},{"count":10,"path":"/home/container/artifacts/source/gamemodes/DATA/SERVER.pwn"},{"count":4,"path":"/home/container/artifacts/source/gamemodes/DATA/STRESS.pwn"},{"count":2,"path":"/home/container/artifacts/source/gamemodes/DATA/TEXTDRAW.pwn"},{"count":2,"path":"/home/container/artifacts/source/gamemodes/DATA/TEXTDRAWCLICK.pwn"},{"count":13,"path":"/home/container/artifacts/source/gamemodes/DATA/TOYS.pwn"},{"count":3,"path":"/home/container/artifacts/source/gamemodes/DATA/VOUCHER.pwn"},{"count":2,"path":"/home/container/artifacts/source/gamemodes/DATA/WEAPON_ATTH.pwn"},{"count":8,"path":"/home/container/artifacts/source/gamemodes/DISCORD/DCOMMANDS.pwn"},{"count":20,"path":"/home/container/artifacts/source/gamemodes/DISCORD/DFUNCTIONS.pwn"},{"count":63,"path":"/home/container/artifacts/source/gamemodes/JOB/JOB_BOX_ITEM.pwn"},{"count":3,"path":"/home/container/artifacts/source/gamemodes/JOB/JOB_BUTCHER.pwn"},{"count":6,"path":"/home/container/artifacts/source/gamemodes/JOB/JOB_FARMER.pwn"},{"count":102,"path":"/home/container/artifacts/source/gamemodes/JOB/JOB_FISH.pwn"},{"count":53,"path":"/home/container/artifacts/source/gamemodes/JOB/JOB_FISH_CENTER.pwn"},{"count":8,"path":"/home/container/artifacts/source/gamemodes/JOB/JOB_LUMBER.pwn"},{"count":2,"path":"/home/container/artifacts/source/gamemodes/JOB/JOB_MECH.pwn"},{"count":1,"path":"/home/container/artifacts/source/gamemodes/JOB/JOB_MINER.pwn"},{"count":43,"path":"/home/container/artifacts/source/gamemodes/JOB/JOB_PEMERAS_SUSU.pwn"},{"count":1,"path":"/home/container/artifacts/source/gamemodes/JOB/JOB_PIZZA.pwn"},{"count":3,"path":"/home/container/artifacts/source/gamemodes/JOB/JOB_PRODUCTION.pwn"},{"count":4,"path":"/home/container/artifacts/source/gamemodes/JOB/JOB_REFLENISH.pwn"},{"count":1,"path":"/home/container/artifacts/source/gamemodes/JOB/JOB_SMUGGLER.pwn"},{"count":1,"path":"/home/container/artifacts/source/gamemodes/JOB/JOB_TAXI.pwn"},{"count":8,"path":"/home/container/artifacts/source/gamemodes/JOB/JOB_TRASHMASTER.pwn"},{"count":80,"path":"/home/container/artifacts/source/gamemodes/arch.pwn"}],"filesMatched":68,"filesSearched":106,"matches":[],"totalMatches":1302}

