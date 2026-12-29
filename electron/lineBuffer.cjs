function createLineBuffer(onLine) {
  let buffer = "";

  return {
    push(chunk) {
      buffer += chunk.toString();
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        onLine(line);
      }
    },
    flush() {
      if (!buffer) return;
      const line = buffer;
      buffer = "";
      onLine(line);
    },
  };
}

module.exports = { createLineBuffer };
