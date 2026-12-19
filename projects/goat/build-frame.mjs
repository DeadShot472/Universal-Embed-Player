import {readFileSync,writeFileSync} from 'node:fs';
import {FRAME_HOSTS} from './src/official-frame.mjs';
const src=readFileSync(new URL('./src/official-frame.mjs',import.meta.url),'utf8');
const header=['// ==UserScript==','// @name         G.O.A.T - Official Frame Lab','// @namespace    https://github.com/DeadShot472/Universal-Embed-Player','// @version      0.6.3','// @description  Test first-party TeraBox playback in Telegram, respecting browser framing rules.','// @match        https://web.telegram.org/*',...FRAME_HOSTS.map(h=>'// @match        https://'+h+'/*'),'// @grant        GM_registerMenuCommand','// @run-at       document-idle','// ==/UserScript=='].join('\n');
writeFileSync(new URL('./dist/goat-official-frame-lab.user.js',import.meta.url),header+'\n(()=>{\n"use strict";\n'+src.replace(/^export /gm,'')+'\nstartOfficialFrameLab();\n})();\n');
