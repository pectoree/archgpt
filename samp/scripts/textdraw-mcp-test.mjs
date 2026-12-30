#!/usr/bin/env node
/**
 * End-to-end test of the Textdraw Editor through the *real* MCP server: it
 * spawns dist/index.js over stdio and calls the tools exactly the way an agent
 * (or Claude Desktop) does, so the tool names, argument schemas and result
 * shapes are covered — not just the TextdrawManager methods the unit-style
 * demo script exercises.
 *
 * It works in a throwaway SA-MP root under .freebuff/ (git-ignored):
 * server.cfg, a gamemode to import from and one design-time sprite PNG.
 *
 * Run: node scripts/textdraw-mcp-test.mjs   (after `npm run build`)
 * Exit code is non-zero when any expectation fails.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { encodePng } from '../dist/txd.js';
import { buildDff, buildTxd } from './dff-fixture.mjs';
import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';

const repo = path.join(import.meta.dirname, '..');
const artifactDir = path.join(repo, '.freebuff', 'textdraw-mcp-test-artifacts');
const root = path.join(artifactDir, 'source');
const SPRITE = 'test:badge';
const PORT = Number(process.env.TEXTDRAW_TEST_PORT || 7799);

let failures = 0;
function check(label, ok, detail = '') {
    console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`);
    if (!ok) failures++;
}

/** 4x4 opaque checkerboard, so the sprite has real pixels behind it. */
function badgePng() {
    const rgba = Buffer.alloc(4 * 4 * 4);
    for (let y = 0; y < 4; y++) {
        for (let x = 0; x < 4; x++) {
            const o = (y * 4 + x) * 4;
            const on = (x + y) % 2 === 0;
            rgba[o] = on ? 220 : 20;
            rgba[o + 1] = on ? 40 : 20;
            rgba[o + 2] = on ? 90 : 20;
            rgba[o + 3] = 255;
        }
    }
    return encodePng({ width: 4, height: 4, rgba });
}

const gamemode = [
    '#include <a_samp>',
    'new Text:gHudTitle;',
    'new PlayerText:pNameTag[MAX_PLAYERS];',
    'public OnGameModeInit()',
    '{',
    '    gHudTitle = TextDrawCreate(320.0, 12.0, "test server");',
    '    TextDrawLetterSize(gHudTitle, 0.4, 1.6);',
    '    TextDrawAlignment(gHudTitle, 2);',
    '    TextDrawColor(gHudTitle, 0xFFCC00FF);',
    '    TextDrawFont(gHudTitle, 1);',
    '    AddSimpleModel(-1, 19379, -2000, "custom/sign.dff", "custom/sign.txd");',
    '    return 1;',
    '}',
    'public OnPlayerConnect(playerid)',
    '{',
    '    pNameTag[playerid] = CreatePlayerTextDraw(playerid, 20.0, 400.0, "name");',
    '    PlayerTextDrawLetterSize(playerid, pNameTag[playerid], 0.25, 1.0);',
    '    PlayerTextDrawFont(playerid, pNameTag[playerid], 2);',
    '    return 1;',
    '}',
    '',
].join('\n');

const playerArrayGamemode = [
    '#include <a_samp>',
    'new Text:gHudGlobal[2];',
    'new Text:gHudPerPlayer[MAX_PLAYERS];',
    'new PlayerText:SpeedoTD[MAX_PLAYERS][2];',
    'public OnGameModeInit()',
    '{',
    '    gHudGlobal[0] = TextDrawCreate(10.0, 10.0, "global one");',
    '    gHudGlobal[1] = TextDrawCreate(20.0, 10.0, "global two");',
    '    return 1;',
    '}',
    'public OnPlayerConnect(playerid)',
    '{',
    '    gHudPerPlayer[playerid] = TextDrawCreate(30.0, 30.0, "personal global");',
    '    for (new i = 0; i < 2; i++)',
    '    {',
    '        if (i == 0) SpeedoTD[playerid][0] = CreatePlayerTextDraw(playerid, 100.0, 200.0, "speed");',
    '        else SpeedoTD[playerid][1] = CreatePlayerTextDraw(playerid, 140.0, 200.0, "fuel");',
    '    }',
    '    PlayerTextDrawSetString(playerid, SpeedoTD[playerid][0], "SPD");',
    '    PlayerTextDrawLetterSize(playerid, SpeedoTD[playerid][0], 0.25, 1.0);',
    '    PlayerTextDrawTextSize(playerid, SpeedoTD[playerid][0], 30.0, 12.0);',
    '    PlayerTextDrawSetPos(playerid, SpeedoTD[playerid][0], 102.0, 202.0);',
    '    PlayerTextDrawColor(playerid, SpeedoTD[playerid][0], 0xFFFFFFFF);',
    '    PlayerTextDrawBoxColor(playerid, SpeedoTD[playerid][0], 0x000000AA);',
    '    PlayerTextDrawBackgroundColor(playerid, SpeedoTD[playerid][0], 0x00000000);',
    '    PlayerTextDrawAlignment(playerid, SpeedoTD[playerid][0], 1);',
    '    PlayerTextDrawFont(playerid, SpeedoTD[playerid][0], 1);',
    '    PlayerTextDrawSetOutline(playerid, SpeedoTD[playerid][0], 1);',
    '    PlayerTextDrawSetShadow(playerid, SpeedoTD[playerid][0], 1);',
    '    PlayerTextDrawSetProportional(playerid, SpeedoTD[playerid][0], 1);',
    '    PlayerTextDrawUseBox(playerid, SpeedoTD[playerid][0], 1);',
    '    PlayerTextDrawSetSelectable(playerid, SpeedoTD[playerid][0], 1);',
    '    PlayerTextDrawSetPreviewModel(playerid, SpeedoTD[playerid][0], 411);',
    '    PlayerTextDrawSetPreviewRot(playerid, SpeedoTD[playerid][0], 0.0, 0.0, 0.0, 1.0);',
    '    PlayerTextDrawSetPreviewVehCol(playerid, SpeedoTD[playerid][0], 1, 2);',
    '    PlayerTextDrawSetString(playerid, SpeedoTD[playerid][1], "FUEL");',
    '    PlayerTextDrawLetterSize(playerid, SpeedoTD[playerid][1], 0.30, 1.1);',
    '    PlayerTextDrawColor(playerid, SpeedoTD[playerid][1], 0x00FF00FF);',
    '    return 1;',
    '}',
    '',
].join('\n');

const serverCfg = [
    'echo Executing Server Config...',
    'lanmode 1',
    'rcon_password changeme',
    'maxplayers 32',
    'port 7777',
    'hostname samp-mcp textdraw test',
    'gamemode0 main 1',
    'filterscripts',
    'announce 0',
    'query 1',
    'maxnpc 0',
    '',
].join('\n');

await rm(root, { recursive: true, force: true });
await mkdir(path.join(root, 'gamemodes'), { recursive: true });
await mkdir(path.join(root, '.samp-mcp', 'textdraw-assets', 'sprites'), { recursive: true });
await writeFile(path.join(root, 'server.cfg'), serverCfg, 'utf8');
await writeFile(path.join(root, 'gamemodes', 'main.pwn'), gamemode, 'utf8');
await writeFile(path.join(root, '.samp-mcp', 'textdraw-assets', 'sprites', 'test__badge.png'), badgePng());

// A custom 0.3.DL model exactly where the gamemode's AddSimpleModel points.
const MODEL_TXD = 'sign_model';
await mkdir(path.join(root, 'custom'), { recursive: true });
await writeFile(path.join(root, 'custom', 'sign.dff'), buildDff({ textureName: MODEL_TXD }));
await writeFile(path.join(root, 'custom', 'sign.txd'), buildTxd({ name: MODEL_TXD }));

const client = new Client({ name: 'samp-mcp-textdraw-test', version: '1.0.0' }, { capabilities: {} });
const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.join(repo, 'dist', 'index.js')],
    cwd: repo,
    env: { ...process.env, RP_DEPLOY_ARTIFACT_DIR: artifactDir, SAMP_SERVER_ROOT: root },
});
await client.connect(transport);

/**
 * Calls a tool and returns its payload. Tools answer with a human summary
 * followed (sometimes) by a machine-readable data block, so the last block
 * that parses as JSON wins; otherwise the joined text is returned.
 */
async function call(name, args = {}) {
    const res = await client.callTool({ name, arguments: args });
    const blocks = (res.content ?? []).map((c) => c.text ?? '');
    if (res.isError) throw new Error(`${name} -> ${blocks.join('\n')}`);
    for (const block of [...blocks].reverse()) {
        try { return JSON.parse(block); } catch { /* not the data block */ }
    }
    return blocks.join('\n');
}

try {
    const tools = (await client.listTools()).tools.map((t) => t.name);
    const editorTools = ['textdraw_list', 'textdraw_create', 'textdraw_update', 'textdraw_delete', 'textdraw_import', 'textdraw_export', 'textdraw_preview', 'textdraw_screenshot', 'textdraw_preview_server', 'txd_scan'];
    const modelTools = ['model_scan', 'model_preview', 'model_export'];
    check('all ten textdraw and texture tools are advertised', editorTools.every((t) => tools.includes(t)), `${tools.length} tools total`);
    check('the three 3D model tools are advertised', modelTools.every((t) => tools.includes(t)), modelTools.join(', '));

    const connected = String(await call('set_server_root', { path: root }));
    check('set_server_root accepts the SA-MP root', connected.includes('Successfully connected'), connected.split('\n')[0]);

    const scan = await call('txd_scan', {});
    check('txd_scan returns a parseable result with the index file', typeof scan.indexFile === 'string', `${scan.scannedFiles} file(s), ${scan.dictionaries?.length ?? 0} dictionaries`);

    const imported = await call('textdraw_import', { project: 'test', path: 'gamemodes/main.pwn', mode: 'replace' });
    check('textdraw_import reads TextDrawCreate/CreatePlayerTextDraw code', imported.imported === 2, imported.created?.join(', '));
    check('textdraw_import keeps AddSimpleModel entries', imported.simpleModels === 1, `${imported.simpleModels} model(s)`);
    const playerArrayPath = path.join(root, 'gamemodes', 'player-array.pwn');
    await writeFile(playerArrayPath, playerArrayGamemode, 'utf8');
    const playerArrayImport = await call('textdraw_import', { project: 'player-array', path: 'gamemodes/player-array.pwn', mode: 'replace' });
    check('Pawn parser imports global, per-player global and two-dimensional PlayerTextDraw arrays',
        playerArrayImport.imported === 5 && playerArrayImport.created?.includes('gHudGlobal[0]') && playerArrayImport.created?.includes('gHudGlobal[1]') && playerArrayImport.created?.includes('gHudPerPlayer[playerid]') && playerArrayImport.created?.includes('SpeedoTD[playerid][0]') && playerArrayImport.created?.includes('SpeedoTD[playerid][1]'),
        playerArrayImport.created?.join(', ') ?? 'no names');
    const playerArrayList = await call('textdraw_list', { project: 'player-array' });
    const speedTd = playerArrayList.textdraws?.find((td) => td.name === 'SpeedoTD[playerid][0]');
    const fuelTd = playerArrayList.textdraws?.find((td) => td.name === 'SpeedoTD[playerid][1]');
    check('PlayerTextDraw setters strip playerid and apply to the correct array element',
        speedTd?.text === 'SPD' && speedTd?.x === 102 && speedTd?.y === 202 &&
        speedTd?.letterWidth === 0.25 && speedTd?.textSizeX === 30 && speedTd?.font === 1 &&
        speedTd?.outline === 1 && speedTd?.shadow === 1 && speedTd?.proportional === true &&
        speedTd?.box === true && speedTd?.selectable === true && speedTd?.previewModel === 411 &&
        fuelTd?.text === 'FUEL' && fuelTd?.x === 140 && fuelTd?.y === 200 && fuelTd?.letterWidth === 0.3,
        JSON.stringify({ speedTd, fuelTd }));
    const arrayModule = String(await call('textdraw_export', { project: 'player-array', mode: 'module' }));
    check('module exporter groups array declarations with valid Pawn dimensions',
        arrayModule.includes('new Text:gHudGlobal[2];') &&
        arrayModule.includes('new Text:gHudPerPlayer[MAX_PLAYERS];') &&
        arrayModule.includes('new PlayerText:SpeedoTD[MAX_PLAYERS][2];'),
        arrayModule.split('\n').filter((line) => line.startsWith('new ')).join('\n'));
    check('module exporter initializes global and per-player TextDraws in the correct hooks',
        arrayModule.includes('hook OnGameModeInit()') &&
        arrayModule.includes('gHudGlobal[0] = TextDrawCreate(') &&
        arrayModule.includes('hook OnPlayerConnect(playerid)') &&
        arrayModule.includes('gHudPerPlayer[playerid] = TextDrawCreate(') &&
        arrayModule.includes('SpeedoTD[playerid][0] = CreatePlayerTextDraw('),
        'global arrays use OnGameModeInit; per-player arrays use OnPlayerConnect');
    check('module show/hide uses exact PlayerTextDraw array elements once',
        arrayModule.includes('PlayerTextDrawShow(playerid, SpeedoTD[playerid][0]);') &&
        arrayModule.includes('PlayerTextDrawHide(playerid, SpeedoTD[playerid][0]);') &&
        !arrayModule.includes('SpeedoTD[playerid][0][playerid]'),
        'array element expression');
    const playerArrayShot = await client.callTool({ name: 'textdraw_screenshot', arguments: { project: 'player-array', overlay: true } });
    const playerArrayImage = (playerArrayShot.content ?? []).find((block) => block.type === 'image');
    const playerArrayPng = playerArrayImage?.type === 'image' ? Buffer.from(playerArrayImage.data, 'base64') : Buffer.alloc(0);
    const playerArrayText = (playerArrayShot.content ?? []).find((block) => block.type === 'text' && typeof block.text === 'string');
    let playerArrayMeta = null;
    try { playerArrayMeta = playerArrayText ? JSON.parse(playerArrayText.text) : null; } catch { /* report below */ }
    check('array PlayerTextDraw screenshot renders both distinct definitions',
        playerArrayPng.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
        playerArrayPng.readUInt32BE(16) === 640 && playerArrayPng.readUInt32BE(20) === 480 &&
        playerArrayMeta?.bounds?.length === 5,
        `${playerArrayMeta?.bounds?.length ?? 0} bounds`);


    const sprite = await call('textdraw_create', { project: 'test', name: 'gBadge', text: SPRITE, font: 4, x: 10, y: 10, textSizeX: 32, textSizeY: 32 });
    check('textdraw_create stores a font 4 sprite', sprite.textdraw.font === 4 && sprite.textdraw.text === SPRITE, `${sprite.count} textdraws`);

    const updated = await call('textdraw_update', { project: 'test', textdraw: 'gBadge', x: 44.5, y: 20.25, box: true });
    check('textdraw_update patches by name (takes `textdraw`)', updated.after.x === 44.5 && updated.after.y === 20.25 && updated.before.x === 10, `x ${updated.before.x} -> ${updated.after.x}`);

    const listed = await call('textdraw_list', { project: 'test' });
    check('textdraw_list returns definitions, stats and warnings', listed.total === 3 && listed.stats.global === 2 && Array.isArray(listed.warnings), `${listed.total} textdraws, ${listed.warnings.length} warnings`);
    check('validation knows the sprite only exists as a design-time image', listed.warnings.some((w) => w.includes('design-time image')), listed.warnings[0] ?? '');

    const statements = String(await call('textdraw_export', { project: 'test', mode: 'statements' }));
    check('textdraw_export emits Pawn statements', statements.includes('gBadge = TextDrawCreate(44.500000, 20.250000, "test:badge")'), 'statements');
    const json = await call('textdraw_export', { project: 'test', mode: 'json' });
    check('textdraw_export mode=json is parseable and re-importable', json.project === 'test' && json.textdraws.length === 3 && json.textdraws.every((t) => typeof t.name === 'string'), `${json.textdraws.length} textdraws`);
    const module = String(await call('textdraw_export', { project: 'test', mode: 'module' }));
    check('textdraw_export mode=module produces a system module', module.includes('y_hooks') || module.includes('OnGameModeInit'), 'module');

    const preview = String(await call('textdraw_preview', { project: 'test', serve: true, port: PORT, inlineAssets: false }));
    const url = (preview.match(/Live editor server: (\S+)/) ?? [])[1];
    check('textdraw_preview starts the editor server', Boolean(url), url ?? preview.split('\n').slice(-1)[0]);
    check('textdraw_preview resolves the design-time sprite', preview.includes('design-time images'), 'sprite source reported');

    const screenshot = await client.callTool({ name: 'textdraw_screenshot', arguments: { project: 'test', overlay: true } });
    const screenshotImage = (screenshot.content ?? []).find((block) => block.type === 'image');
    const screenshotText = (screenshot.content ?? []).find((block) => block.type === 'text' && typeof block.text === 'string');
    let screenshotMeta = null;
    try { screenshotMeta = screenshotText ? JSON.parse(screenshotText.text) : null; } catch { /* report below */ }
    const screenshotBytes = screenshotImage?.type === 'image' ? Buffer.from(screenshotImage.data, 'base64') : Buffer.alloc(0);
    const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    const isPng = screenshotBytes.subarray(0, 8).equals(pngSignature);
    const pngWidth = isPng && screenshotBytes.length >= 24 ? screenshotBytes.readUInt32BE(16) : 0;
    const pngHeight = isPng && screenshotBytes.length >= 24 ? screenshotBytes.readUInt32BE(20) : 0;
    check('textdraw_screenshot returns a valid PNG image', isPng && screenshotImage?.mimeType === 'image/png', `${pngWidth}x${pngHeight}`);
    check('textdraw_screenshot renders exact 640x480 dimensions', pngWidth === 640 && pngHeight === 480, `${pngWidth}x${pngHeight}`);
    check(
        'TextDraw screenshot uses a writable project-local temp filesystem',
        typeof screenshotMeta?.runtimeTemp?.directory === 'string' &&
            screenshotMeta.runtimeTemp.directory.includes(path.join('.samp-mcp', 'runtime-tmp')) &&
            screenshotMeta.runtimeTemp.freeBytesAtStart > 0,
        JSON.stringify(screenshotMeta?.runtimeTemp ?? null),
    );
    const visibleBounds = screenshotMeta?.bounds?.filter((b) => b.visible) ?? [];
    check('textdraw_screenshot returns pixel and 640x448 grid bounds', screenshotMeta?.overlay === true && screenshotMeta?.bounds?.length === 3 && visibleBounds.length > 0 && visibleBounds.every((b) => typeof b.id === 'string' && typeof b.x === 'number' && typeof b.y === 'number' && typeof b.gridY === 'number'), `${visibleBounds.length} visible bounds`);
    check(
        'textdraw_screenshot returns non-zero painted bounds for rendered textdraws',
        visibleBounds.every((b) => b.width > 0 && b.height > 0),
        JSON.stringify(visibleBounds.map((b) => ({ id: b.id, width: b.width, height: b.height }))),
    );
    check('screenshot pixel/grid Y mapping matches 640x480 scaling', visibleBounds.every((b) => Math.abs(b.y - b.gridY * (480 / 448)) <= 0.05), 'grid Y × 480/448 = screenshot pixel Y');

    const status = String(await call('textdraw_preview_server', { action: 'status' }));
    check('textdraw_preview_server reports the running server', status.includes('running at http://127.0.0.1:'), status.split('\n')[0]);

    if (url) {
        const base = url.replace(/\/$/, '');
        const page = await fetch(base + '/');
        const html = await page.text();
        const payload = await (await fetch(`${base}/api/textdraws?project=test`)).json();
        const asset = await fetch(`${base}/assets/test__badge.png`);
        check('the served page is the editor', page.status === 200 && html.includes('Textdraws'), `${html.length} bytes`);
        check('preview scales to fit narrow devices', html.includes('wrap.clientWidth') && html.includes('@media (max-width:760px)'), 'responsive stage + mobile layout');
        check('preview recalculates after device rotation', html.includes("window.addEventListener('resize', applyViewport)"), 'resize handler');
        check('TextDraw drag supports touch and mouse', html.includes("stage.addEventListener('pointerdown'") && html.includes("stage.addEventListener('pointercancel'"), 'Pointer Events');
        check('font 5 model orbit supports touch and mouse', html.includes("mimg.addEventListener('pointerdown'") && html.includes("stage.addEventListener('pointermove'"), 'Pointer Events');
        check('the page API returns the project', payload.textdraws.length === 3, `${payload.textdraws.length} textdraws`);
        check('sprite bytes are served from the sprites directory', asset.status === 200 && (await asset.arrayBuffer()).byteLength > 40, `HTTP ${asset.status}`);
        check('the sprite asset is the design-time image', payload.assets[SPRITE]?.source.includes('design override'), payload.assets[SPRITE]?.source ?? 'missing');

        // ---- Real browser coverage: mobile touch, input focus, save/reload and conflicts ----
        let browser;
        try {
            chromium.setGraphicsMode = false;
            const useSystemChromium = Boolean(process.env.CHROMIUM_PATH);
            const executablePath = process.env.CHROMIUM_PATH || await chromium.executablePath();
            const args = useSystemChromium
                ? ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
                : await puppeteer.defaultArgs({ args: chromium.args, headless: 'shell' });
            browser = await puppeteer.launch({
                args,
                executablePath,
                headless: 'shell',
                defaultViewport: { width: 390, height: 844, deviceScaleFactor: 1 },
                timeout: 30000,
            });
            const mobile = await browser.newPage();
            await mobile.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
            await mobile.goto(base + '/', { waitUntil: 'networkidle0', timeout: 30000 });

            const mobileLayout = await mobile.evaluate(() => {
                const wrap = document.getElementById('stageWrap');
                const outer = document.getElementById('stageOuter');
                return {
                    viewport: window.innerWidth,
                    document: document.documentElement.scrollWidth,
                    wrap: wrap?.clientWidth ?? 0,
                    stage: outer?.getBoundingClientRect().width ?? 0,
                    stageFirst: wrap && document.querySelector('main > .panel')
                        ? wrap.getBoundingClientRect().top < document.querySelector('main > .panel').getBoundingClientRect().top
                        : false,
                };
            });
            check('mobile editor fits a 390px viewport without horizontal overflow',
                mobileLayout.document <= mobileLayout.viewport + 1 && mobileLayout.stage <= mobileLayout.wrap + 1,
                JSON.stringify(mobileLayout));
            check('mobile canvas is placed before the side panels',
                mobileLayout.stageFirst, 'stage top ' + mobileLayout.stage);

            const mobileData = await (await fetch(base + '/api/textdraws?project=test')).json();
            const titleDef = mobileData.textdraws.find((td) => td.name === 'gBadge');
            const titleSelector = titleDef ? '.td[data-id="' + titleDef.id + '"]' : '';
            const touchSurfaceSelector = titleSelector + ' .sprite';
            await mobile.waitForSelector(touchSurfaceSelector, { visible: true, timeout: 10000 });
            const titleRect = await mobile.$eval(touchSurfaceSelector, (el) => {
                const r = el.getBoundingClientRect();
                return { x: r.left + r.width / 2, y: r.top + r.height / 2, width: r.width, height: r.height };
            });
            await mobile.touchscreen.tap(titleRect.x, titleRect.y);
            await mobile.waitForSelector('#props textarea', { timeout: 10000 });
            await mobile.click('#props textarea');
            await mobile.keyboard.down('Control');
            await mobile.keyboard.press('A');
            await mobile.keyboard.up('Control');
            const typedText = 'Mobile TextDraw focus verified';
            await mobile.keyboard.type(typedText, { delay: 8 });
            const inputResult = await mobile.evaluate(() => ({
                value: document.querySelector('#props textarea')?.value ?? '',
                focused: document.activeElement === document.querySelector('#props textarea'),
            }));
            check('property textarea keeps focus while typing multiple characters',
                inputResult.value === typedText && inputResult.focused, JSON.stringify(inputResult));

            const dragSurfaceSelector = titleSelector + ' .ph';
            await mobile.waitForSelector(dragSurfaceSelector, { visible: true, timeout: 10000 });
            const dragStart = await mobile.$eval(dragSurfaceSelector, (el) => {
                const r = el.getBoundingClientRect();
                return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
            });
            const touch = await mobile.target().createCDPSession();
            await touch.send('Input.dispatchTouchEvent', {
                type: 'touchStart',
                touchPoints: [{ x: dragStart.x, y: dragStart.y, id: 1 }],
            });
            await touch.send('Input.dispatchTouchEvent', {
                type: 'touchMove',
                touchPoints: [{ x: dragStart.x + 12, y: dragStart.y + 9, id: 1 }],
            });
            await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
            await touch.detach();
            await mobile.waitForFunction(() => {
                const button = document.getElementById('saveBtn');
                return button && !button.disabled;
            }, { timeout: 10000 }).catch(() => {});
            await mobile.click('#saveBtn');
            await mobile.waitForFunction(
                () => document.getElementById('status')?.textContent?.startsWith('saved '),
                { timeout: 15000 },
            ).catch(() => {});
            const mobileSaved = await (await fetch(base + '/api/textdraws?project=test')).json();
            const savedTitle = mobileSaved.textdraws.find((td) => td.id === titleDef.id);
            check('mobile edit and touch drag are saved to the project',
                savedTitle?.text === typedText && (savedTitle.x !== titleDef.x || savedTitle.y !== titleDef.y),
                JSON.stringify({ before: { x: titleDef.x, y: titleDef.y }, after: { x: savedTitle?.x, y: savedTitle?.y }, text: savedTitle?.text }));

            await mobile.setViewport({ width: 844, height: 390, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
            await mobile.waitForFunction(() => document.documentElement.scrollWidth <= window.innerWidth + 1, { timeout: 5000 });
            const landscapeFits = await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
            check('mobile landscape rotation recalculates without horizontal overflow', landscapeFits, '844x390');

            await mobile.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1, isMobile: false, hasTouch: false });
            await mobile.waitForFunction(() => document.documentElement.scrollWidth <= window.innerWidth + 1, { timeout: 5000 });
            const desktopFits = await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
            check('desktop editor fits a 1280px viewport', desktopFits, '1280x800');

            const baselineState = await (await fetch(base + '/api/state?project=test')).json();
            const stalePayload = await (await fetch(base + '/api/textdraws?project=test')).json();
            await call('textdraw_update', { project: 'test', textdraw: 'gBadge', text: 'EXTERNAL UPDATE KEPT' });
            const staleResponse = await fetch(base + '/api/textdraws', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    project: 'test',
                    textdraws: stalePayload.textdraws,
                    expectedMtimeMs: baselineState.mtimeMs,
                }),
            });
            const staleResult = await staleResponse.json();
            const afterConflict = await (await fetch(base + '/api/textdraws?project=test')).json();
            const badgeAfterConflict = afterConflict.textdraws.find((td) => td.name === 'gBadge');
            check('stale editor Save is rejected with HTTP 409',
                staleResponse.status === 409 && staleResult.conflict === true, 'HTTP ' + staleResponse.status);
            check('concurrent MCP edit survives the rejected stale Save',
                badgeAfterConflict?.text === 'EXTERNAL UPDATE KEPT', badgeAfterConflict?.text ?? 'missing');

            await mobile.click('#resetBtn');
            await mobile.waitForFunction(
                () => document.getElementById('status')?.textContent === 'reloaded latest saved project',
                { timeout: 10000 },
            );
            const reselect = await mobile.$eval(dragSurfaceSelector, (el) => {
                const r = el.getBoundingClientRect();
                return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
            });
            await mobile.mouse.click(reselect.x, reselect.y);
            await mobile.waitForSelector('#props textarea', { timeout: 10000 });
            await mobile.$eval('#props textarea', (el) => {
                el.value = 'LOCAL UNSAVED CHANGE';
                el.dispatchEvent(new Event('input', { bubbles: true }));
            });
            await call('textdraw_update', { project: 'test', textdraw: 'gBadge', text: 'LATEST EXTERNAL VALUE' });
            await mobile.waitForFunction(
                () => document.getElementById('status')?.textContent?.includes('another editor changed'),
                { timeout: 7000 },
            );
            const conflictUi = await mobile.evaluate(() => ({
                disabled: document.getElementById('saveBtn')?.disabled ?? false,
                status: document.getElementById('status')?.textContent ?? '',
            }));
            check('editor detects external writes and disables conflicting Save',
                conflictUi.disabled && conflictUi.status.includes('reload before saving'), JSON.stringify(conflictUi));
            mobile.once('dialog', (dialog) => dialog.accept());
            await mobile.click('#resetBtn');
            await mobile.waitForFunction(
                () => document.getElementById('status')?.textContent === 'reloaded latest saved project',
                { timeout: 10000 },
            );
            const reloadedBadge = await (await fetch(base + '/api/textdraws?project=test')).json();
            check('Reload recovers the latest external project version',
                reloadedBadge.textdraws.find((td) => td.name === 'gBadge')?.text === 'LATEST EXTERNAL VALUE',
                'latest saved data is visible after discard/reload');
            await mobile.close();
        } catch (error) {
            check('real browser mobile/desktop editor flow', false, error.message);
        } finally {
            if (browser) await browser.close().catch(() => {});
        }
    }

    // ---- 3D models -------------------------------------------------------
    const modelScan = await call('model_scan', { depth: 3, limit: 20 });
    check('model_scan finds the AddSimpleModel .dff', modelScan.dffs.some((d) => d.file.includes('sign.dff')), `${modelScan.scannedFiles} dff file(s)`);
    check('model_scan maps the AddSimpleModel id (-2000) to that .dff', Boolean(modelScan.modelIds?.['-2000']), JSON.stringify(modelScan.modelIds));
    check('model_scan resolves the companion .txd texture', modelScan.dffs.some((d) => d.textures.includes(MODEL_TXD) && d.texturesFound.includes(MODEL_TXD)), JSON.stringify(modelScan.dffs.map((d) => `${d.file}:${d.texturesFound.length}/${d.textures.length}`)));
    check('model_scan reports the geometry it parsed', modelScan.dffs.some((d) => d.stats.triangles === 12 && d.stats.vertices === 24), JSON.stringify(modelScan.dffs[0]?.stats));
    check('model_scan flags model ids with no .dff (font 5 default 411)', Array.isArray(modelScan.unmappedModelIds), modelScan.unmappedModelIds.join(','));

    const modelPreview = String(await call('model_preview', { model: -2000, rot: [-45, 0, -45], zoom: 1, width: 128, height: 128, background: '0x101820FF' }));
    check('model_preview renders by AddSimpleModel id', modelPreview.includes('128x128') && modelPreview.includes('PNG:'), modelPreview.split('\n')[1] ?? '');
    check('model_preview drew the .txd texture', modelPreview.includes(`Textures drawn: ${MODEL_TXD}`), modelPreview.match(/Textures drawn:.*/)?.[0] ?? '');
    check('model_preview reports the parsed hierarchy', /atomics .* frames/.test(modelPreview), modelPreview.split('\n')[3] ?? '');

    const modelExport = String(await call('model_export', { model: 'sign', format: 'gltf' }));
    check('model_export writes glTF for a bare model name', modelExport.includes('.gltf') && modelExport.includes('12 triangles'), modelExport.split('\n')[1] ?? '');
    const objExport = String(await call('model_export', { model: -2000, format: 'obj' }));
    check('model_export writes OBJ + MTL + texture PNG', objExport.includes('.obj') && objExport.includes('.mtl') && objExport.includes(`${MODEL_TXD}.png`), objExport.split('\n').slice(1, 3).join(' '));

    const modelIcon = await call('textdraw_create', { project: 'test', name: 'gModelIcon', font: 5, previewModel: -2000, x: 320, y: 260, textSizeX: 96, textSizeY: 96, previewRot: [-45, 0, -45] });
    check('textdraw_create stores a font 5 model preview', modelIcon.textdraw.font === 5 && modelIcon.textdraw.previewModel === -2000, JSON.stringify(modelIcon.textdraw.previewRot));

    const modelPreviewPage = String(await call('textdraw_preview', { project: 'test', inlineAssets: false }));
    check('textdraw_preview renders the font 5 model from its .dff', modelPreviewPage.includes('3D model previews: 1'), modelPreviewPage.split('\n')[3] ?? '');
    check('no unmapped model ids are reported any more', !modelPreviewPage.includes('Font 5 texts without a .dff'), 'missing-model line absent');

    if (url) {
        const base = url.replace(/\/$/, '');
        const payload = await (await fetch(`${base}/api/textdraws?project=test`)).json();
        const modelAsset = payload.models['-2000'];
        check('the page payload carries the rendered model', Boolean(modelAsset) && modelAsset.url.startsWith('models/'), modelAsset?.url ?? 'missing');
        const modelPng = await fetch(base + '/' + modelAsset.url);
        check('the model PNG is served by the editor', modelPng.status === 200 && Number(modelPng.headers.get('content-type')?.includes('image/png')), `HTTP ${modelPng.status}`);
        const rendered = await (await fetch(base + '/api/model', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ model: -2000, rot: [0, 0, 0], zoom: 1.5, size: 64 }),
        })).json();
        check('POST /api/model re-renders on demand (orbit + wheel zoom)', String(rendered.url ?? '').startsWith('data:image/png;base64,'), rendered.source ?? JSON.stringify(rendered).slice(0, 80));
        check('the live render reuses the decoded texture', Array.isArray(rendered.missing) && rendered.missing.length === 0, (rendered.missing ?? []).join(','));
    }

    // ---- TXD editor ------------------------------------------------------
    const txdTools = ['txd_open', 'txd_import_texture', 'txd_texture', 'txd_export_texture', 'txd_save'];
    check('the five TXD editing tools are advertised', txdTools.every((t) => tools.includes(t)), `${tools.length} tools total`);

    const txdOpened = await call('txd_open', { file: 'custom/sign.txd' });
    check('txd_open lists the dictionary and its textures',
        txdOpened.id === 'custom/sign.txd' && txdOpened.textures.length === 1 && txdOpened.textures[0].name === MODEL_TXD,
        `${txdOpened.textures?.length} texture(s): ${txdOpened.textures?.map((t) => t.name).join(',')}`);
    check('txd_open reports format, size and mip levels',
        txdOpened.textures[0].format === '8888' && txdOpened.textures[0].width === 32 && txdOpened.textures[0].levels === 1,
        JSON.stringify(txdOpened.textures[0]));

    const txdImport = await call('txd_import_texture', {
        txd: 'custom/sign.txd',
        png: '.samp-mcp/textdraw-assets/sprites/test__badge.png',
        name: 'sign_badge',
        format: 'DXT5',
        mipmaps: 'full',
    });
    const importedTexture = txdImport.textures.find((t) => t.name === 'sign_badge');
    check('txd_import_texture adds a PNG as a DXT5 texture with a full mip chain',
        Boolean(importedTexture) && importedTexture.format === 'DXT5' && importedTexture.levels === 3,
        JSON.stringify(importedTexture));
    check('the imported texture reports the same format the writer uses',
        txdImport.textures.length === 2 && txdImport.dirty === true, `${txdImport.textures.length} texture(s)`);

    const txdRename = await call('txd_texture', { txd: 'custom/sign.txd', action: 'rename', texture: 'sign_badge', name: 'sign_badge2' });
    check('txd_texture rename renames in place', txdRename.textures.some((t) => t.name === 'sign_badge2'), txdRename.textures.map((t) => t.name).join(','));
    const txdConvert = await call('txd_texture', { txd: 'custom/sign.txd', action: 'convert', texture: 'sign_badge2', format: '4444', mipmaps: 2 });
    const convertedTexture = txdConvert.textures.find((t) => t.name === 'sign_badge2');
    check('txd_texture convert changes the raster format and level count',
        convertedTexture.format === '4444' && convertedTexture.levels === 2, JSON.stringify(convertedTexture));
    const txdDuplicate = await call('txd_texture', { txd: 'custom/sign.txd', action: 'duplicate', texture: 'sign_badge2', name: 'sign_badge3' });
    check('txd_texture duplicate copies it under a new name', txdDuplicate.textures.length === 3 && txdDuplicate.textures[2].name === 'sign_badge3', txdDuplicate.textures.map((t) => t.name).join(','));
    const txdRemove = await call('txd_texture', { txd: 'custom/sign.txd', action: 'remove', texture: 'sign_badge3' });
    check('txd_texture remove drops it again', txdRemove.textures.length === 2, txdRemove.textures.map((t) => t.name).join(','));

    const txdExport = await call('txd_export_texture', { txd: 'custom/sign.txd', texture: 'sign_badge2' });
    const exportedFile = path.join(root, txdExport.files?.[0]?.file ?? '');
    check('txd_export_texture decodes the unsaved texture to a PNG',
        txdExport.files?.length === 1 && (await readFile(exportedFile).catch(() => null))?.subarray(1, 4).toString('latin1') === 'PNG',
        txdExport.files?.[0]?.file ?? 'no file');

    const txdSave = await call('txd_save', { txd: 'custom/sign.txd' });
    check('txd_save writes the dictionary and reports what it wrote',
        txdSave.target === 'file' && txdSave.bytes > 0 && txdSave.backup === 'custom/sign.txd.bak', JSON.stringify(txdSave));
    const txdReopen = await call('txd_open', { file: 'custom/sign.txd' });
    check('the saved dictionary holds the edited textures',
        txdReopen.textures.map((t) => `${t.name}:${t.format}`).join(' ') === `${MODEL_TXD}:8888 sign_badge2:4444`,
        txdReopen.textures.map((t) => `${t.name}:${t.format}`).join(' '));
    const txdDiscard = String(await call('txd_save', { txd: 'custom/sign.txd', discard: true }));
    check('txd_save discard=true closes the workspace without writing', txdDiscard.includes('without saving'), txdDiscard);

    const modelAfterTxdEdit = String(await call('model_preview', { model: 'sign', width: 96, height: 96 }));
    check('model_preview still renders the model after its dictionary was rewritten',
        modelAfterTxdEdit.includes('Textures drawn:'), modelAfterTxdEdit.match(/Textures drawn:.*/)?.[0] ?? '');

    const removed = await call('textdraw_delete', { project: 'test', targets: ['gBadge'] });
    check('textdraw_delete removes by name', removed.removed.length === 1 && removed.left === 3, `left ${removed.left}`);

    const stopped = String(await call('textdraw_preview_server', { action: 'stop' }));
    check('textdraw_preview_server stops cleanly', stopped.includes('stopped'), stopped.split('\n')[0]);
} catch (error) {
    check('no tool threw', false, error.message);
} finally {
    await client.close();
}

console.log(failures ? `\n${failures} check(s) failed.` : '\nAll textdraw MCP tool checks passed.');
process.exitCode = failures ? 1 : 0;
// the stdio child closes asynchronously — do not force process.exit while it does
setTimeout(() => process.exit(process.exitCode), 250).unref();
