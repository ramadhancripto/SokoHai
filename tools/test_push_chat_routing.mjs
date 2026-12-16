import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../functions/index.js', import.meta.url));
const helpers = require('../functions/push.js')._testing;
const routing = helpers.shouldSkipAndroidChatPush;
const senderUidOf = helpers.senderUidOf;
assert.equal(routing({ type: 'chat', conversationId: 'conv_alice_bob' }), true, 'direct chat uses its dedicated Android data push');
assert.equal(routing({ type: 'chat', conversationId: 'conv_group_g_123' }), true, 'group Android push is handled by the message-create trigger, so the notification-centre copy is suppressed');
assert.equal(routing({ type: 'chat' }), false, 'chat notification without a conversation id must not be silently skipped');
assert.equal(routing({ type: 'orders', conversationId: 'conv_alice_bob' }), false, 'non-chat notification retains normal platform routing');
assert.equal(senderUidOf({ senderId: 'direct-sender' }), 'direct-sender', 'direct message senderId remains supported');
assert.equal(senderUidOf({ senderUid: 'group-sender' }), 'group-sender', 'hosted group message senderUid is recognized for FCM routing');
assert.equal(senderUidOf({}), '', 'messages without a sender are rejected');
console.log('ANDROID CHAT PUSH ROUTING: 7 passed, 0 failed');
