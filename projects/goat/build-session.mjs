import { readFileSync, writeFileSync } from 'node:fs';
const src = readFileSync(new URL('./src/browser-session.mjs', import.meta.url),'utf8');
const hosts = ['www.terabox.com','terabox.com','www.terabox.app','terabox.app','www.1024tera.com','1024tera.com','dm.1024tera.com','www.teraboxapp.com','teraboxapp.com'];
const meta = ['// ==UserScript==','// @name         G.O.A.T - Browser Session Lab','// @namespace    https://github.com/DeadShot472/Universal-Embed-Player','// @version      0.6.1','// @description  Verify authorized media on its existing TeraBox origin; no external resolver.', ...hosts.map(h=>'// @match        https://'+h+'/*'),'// @grant        none','// @run-at       document-idle','// @noframes','// ==/UserScript=='].join('\n');
writeFileSync(new URL('./dist/goat-session-lab.user.js', import.meta.url),meta+'\n(() => {\n"use strict";\n'+src.replace(/^export /gm,'')+'\ninstallSessionLab();\n})();\n');
