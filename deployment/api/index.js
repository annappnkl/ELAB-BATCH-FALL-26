import {readFileSync} from 'node:fs';
import {createHandler} from '../lib/handler.js';

const login = (message='Use your personal invitation link to access the partner preview.', form='') => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Partner access · TUM.ai E-Lab</title><link rel="stylesheet" href="/styles.css"><style>body{background:#f5f0fc}.access{max-width:480px;margin:12vh auto;padding:36px;background:white;border:1px solid #e0daec;border-radius:24px}h1{font-size:42px;letter-spacing:-2px;font-weight:400;margin:0 0 24px}p{color:#756b82;line-height:1.6}label{display:block;margin-top:20px}input,button{box-sizing:border-box;width:100%;padding:14px 18px;border-radius:12px;font:inherit}input{margin-top:8px;border:1px solid #ddd5e9}button{margin-top:24px;border:0;background:#1a0843;color:white;cursor:pointer}@media(max-width:540px){.access{margin:40px 20px;padding:28px}}</style><main class="access"><h1>Partner access</h1><p>TUM.ai E-Lab · Fall 2026</p><p role="status">${message}</p>${form}</main></html>`;

export default createHandler(login);
