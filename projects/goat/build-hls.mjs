import { readFile, writeFile, mkdir } from 'node:fs/promises';
const header = `// ==UserScript==
// @name         G.O.A.T - HLS Lab
// @namespace    https://github.com/DeadShot472
// @version      0.4.0
// @description  Public HLS sample playback diagnostic; no TeraBox resolution
// @author       DeadShot472
// @match        https://web.telegram.org/*
// @grant        GM_registerMenuCommand
// @require      https://cdn.jsdelivr.net/npm/hls.js@1.7.4/dist/hls.min.js
// @run-at       document-idle
// ==/UserScript==`;
const code = (await readFile(new URL('src/hls-demo.mjs', import.meta.url),'utf8')).replace(/^export /gm,'');
await mkdir(new URL('dist/', import.meta.url), {recursive:true});
await writeFile(new URL('dist/goat-hls-lab.user.js', import.meta.url),header+'\n\n(function(){\n"use strict";\n'+code+'\nGM_registerMenuCommand("Test Public HLS Playback", () => openHlsDemo(typeof Hls === "undefined" ? null : Hls));\n})();\n');
