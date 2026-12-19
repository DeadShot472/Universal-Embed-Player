import {readFile,writeFile,mkdir} from 'node:fs/promises';
const files=['share-url.mjs','metadata.mjs','metadata-provider.mjs','local-player.mjs','browser-network.mjs','telegram-integration.mjs'];
const header=`// ==UserScript==
// @name         G.O.A.T for Telegram - Integration Preview
// @namespace    https://github.com/DeadShot472
// @version      0.5.0
// @description  Opt-in Telegram share actions and permitted local playback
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
const sources=await Promise.all(files.map(p=>readFile(new URL('src/'+p,import.meta.url),'utf8')));
const code=sources.map(s=>s.replace(/^import .*;\s*$/gm,'').replace(/^export /gm,'')).join('\n\n');
await mkdir(new URL('dist/',import.meta.url),{recursive:true});
await writeFile(new URL('dist/goat-integration-preview.user.js',import.meta.url),header+'\n\n(function(){\n"use strict";\n'+code+'\nstartTelegramIntegration();\n})();\n');
