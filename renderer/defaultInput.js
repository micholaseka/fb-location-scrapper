export function applyDefaultInput(input, filePath) {
  if (!input.value) input.value = filePath;
}
