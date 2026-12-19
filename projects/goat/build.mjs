// Builds a dependency-free userscript from this project's own ES modules.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
const files = ['share-url.mjs', 'metadata.mjs', 'metadata-provider.mjs', 'local-player.mjs', 'lab-entry.mjs'];
const header = `// ==UserScript==
// @name         G.O.A.T - Extraction Lab
// @namespace    https://github.com/DeadShot472
// @version      0.3.0
// @description  TeraBox metadata diagnostics and local video playback; no remote media resolver
// @author       DeadShot472
// @match        https://web.telegram.org/*
// @grant        GM_xmlhttpRequest
// @grant        GM_registerMenuCommand
// @connect      raw.githubusercontent.com
// @connect      terabox.com
// @connect      teraboxapp.com
// @connect      terabox.app
// @connect      1024tera.com
// @connect      dm.1024tera.com
// @connect      1024terabox.com
// @connect      teraboxlink.com
// @run-at       document-idle
// ==/UserScript==`;
const sources = await Promise.all(files.map(file => readFile(new URL('src/' + file, import.meta.url), 'utf8')));
const body = sources.map(source => source.replace(/^import .*;\s*$/gm, '').replace(/^export /gm, '')).join('\n\n');
await mkdir(new URL('dist/', import.meta.url), { recursive: true });
await writeFile(new URL('dist/goat-extraction-lab.user.js', import.meta.url), header + '\n\n(function () {\n"use strict";\n' + body + '\n})();\n');
