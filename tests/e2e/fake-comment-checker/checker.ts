#!/usr/bin/env bun
// Only the line comments used by the E2E fixtures. The real hook still runs and parses this as a subprocess.
const [, , command, flag, prompt] = process.argv
if (command !== "check" || flag !== "--prompt" || !prompt?.includes("{{comments}}")) process.exit(1)

const input: unknown = JSON.parse(await Bun.stdin.text())
if (typeof input !== "object" || input === null || !("tool_input" in input)) process.exit(1)
const args = input.tool_input
if (typeof args !== "object" || args === null || !("file_path" in args) || typeof args.file_path !== "string") process.exit(1)

const after = "content" in args ? args.content : "new_string" in args ? args.new_string : undefined
if (typeof after !== "string") process.exit(1)
const comments = after.split(/\r?\n/).flatMap((line, index) => {
  const text = line.trimStart()
  return text.startsWith("//") ? [{ text, line: index + 1 }] : []
})
if (comments.length > 0) {
  const records = comments.map(({ text, line }) => `\t<comment line-number="${line}">${text}</comment>`).join("\n")
  console.error(prompt.replace("{{comments}}", () => `<comments file="${args.file_path}">\n${records}\n</comments>`))
  process.exitCode = 2
}

export {}
