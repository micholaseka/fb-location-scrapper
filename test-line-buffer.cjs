const assert = require("node:assert/strict");
const { createLineBuffer } = require("./electron/lineBuffer.cjs");

const lines = [];
const buffer = createLineBuffer((line) => lines.push(line));

buffer.push("first\nsec");
buffer.push("ond\r\nthird");
buffer.push("\nfourth");
assert.deepEqual(lines, ["first", "second", "third"]);
buffer.flush();
assert.deepEqual(lines, ["first", "second", "third", "fourth"]);
buffer.flush();
assert.deepEqual(lines, ["first", "second", "third", "fourth"]);

const partial = [];
const partialBuffer = createLineBuffer((line) => partial.push(line));
partialBuffer.push("tail");
assert.deepEqual(partial, []);
partialBuffer.flush();
assert.deepEqual(partial, ["tail"]);

console.log("Line buffer self-check passed");
