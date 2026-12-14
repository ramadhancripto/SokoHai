#!/usr/bin/env node
// Regression contract: conversation metadata listener failures (typing/read receipts/presence)
// used to have an empty callback and silently left the chat partially stale.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const acorn = require('acorn');
const source = fs.readFileSync(new URL('../js/app/34-chat-core.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../css/88-chat-hub.css', import.meta.url), 'utf8');
const ast = acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'module' });
const nodes = [];
function walk(node) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { node.forEach(walk); return; }
  if (node.type) nodes.push(node);
  for (const [key, value] of Object.entries(node)) {
    if (key === 'start' || key === 'end' || key === 'loc') continue;
    if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object') walk(value);
  }
}
walk(ast);
const calls = nodes.filter(n => n.type === 'CallExpression' && n.callee?.type === 'MemberExpression'
  && n.callee.property?.name === 'onSnapshot' && n.arguments.length >= 3);
assert(calls.length >= 2, 'message and conversation listeners remain separate');
const metadataListener = calls.map(c => c.arguments[2]).find(fn => fn?.type === 'FunctionExpression'
  && nodes.some(n => n.type === 'CallExpression' && n.callee?.name === 'showChatSyncWarning'
    && n.start >= fn.body.start && n.end <= fn.body.end));
assert(metadataListener, 'conversation metadata listener has a dedicated failure handler');
assert(metadataListener.params[0]?.name === 'err' && metadataListener.body.body.length > 0,
  'metadata listener error callback must receive and handle the error');
const handlerCalls = nodes.filter(n => n.type === 'CallExpression' && n.start >= metadataListener.body.start && n.end <= metadataListener.body.end);
assert(handlerCalls.some(n => n.callee?.name === 'chatLog'), 'metadata listener failures are logged');
assert(handlerCalls.some(n => n.callee?.name === 'showChatSyncWarning'), 'metadata listener failures are surfaced without killing message flow');
assert(handlerCalls.some(n => n.callee?.name === 'showChatSyncWarning' && n.arguments[0]?.name === 'convId'
  && n.arguments[1]?.name === 'openToken'), 'stale conversation errors are scoped to the active open token');
const helper = nodes.find(n => n.type === 'FunctionDeclaration' && n.id?.name === 'showChatSyncWarning');
assert(helper && source.slice(helper.start, helper.end).includes('skhChatRetryHistory'), 'warning offers an actionable retry');
assert(css.includes('.skh-chat-sync-warning') && css.includes('.skh-chat-sync-retry:focus-visible'), 'warning has responsive styling and visible keyboard focus');
console.log('CHAT METADATA LISTENER: 7 passed, 0 failed');
