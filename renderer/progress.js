const PROGRESS_PREFIX = "@@PROGRESS|";

export function formatProgressMessage(current, total, keyword = "") {
  const safeKeyword = String(keyword).replace(/[|\r\n]+/g, " ").trim();
  return `${PROGRESS_PREFIX}${current}|${total}|${safeKeyword}`;
}

export function parseProgressMessage(message) {
  const line = String(message ?? "").trim();
  if (!line.startsWith(PROGRESS_PREFIX)) return null;

  const parts = line.slice(PROGRESS_PREFIX.length).split("|");
  const current = Number(parts[0]);
  const total = Number(parts[1]);
  if (!Number.isInteger(current) || !Number.isInteger(total) || total <= 0) {
    return null;
  }
  if (current < 0 || current > total) return null;

  return {
    current,
    total,
    keyword: parts.slice(2).join("|").trim(),
  };
}
