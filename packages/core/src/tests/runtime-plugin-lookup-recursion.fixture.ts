import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { plugin as registerPlugin } from "bun"
import { createRuntimePlugin } from "../runtime-plugin.js"

const tempRoot = mkdtempSync(join(tmpdir(), "core-runtime-plugin-lookup-recursion-fixture-"))
const packageDir = join(tempRoot, "node_modules", "dotted.pkg")
const entryPath = join(tempRoot, "entry.ts")

mkdirSync(packageDir, { recursive: true })
writeFileSync(
  join(packageDir, "package.json"),
  JSON.stringify({ name: "dotted.pkg", type: "module", main: "index.js" }),
)
writeFileSync(join(packageDir, "index.js"), 'export const dotted = "dotted"')
writeFileSync(
  entryPath,
  [
    'import { marker } from "fixture-runtime"',
    'import { dotted } from "dotted.pkg"',
    '// tells a process started from "missing.ts" apart from "a process that',
    '// only mentions other.ts"',
    "export const result = `${marker}:${dotted}`",
  ].join("\n"),
)

const lookups = new Map<string, number>()

registerPlugin.clearAll()

// Bun asks plugins in order of registration, so this one sees every lookup before the runtime plugin does.
registerPlugin({
  name: "lookup-counter",
  setup(build) {
    build.onResolve({ filter: /.*/ }, ({ path }) => {
      lookups.set(path, (lookups.get(path) ?? 0) + 1)
      return undefined
    })
  },
})

registerPlugin(createRuntimePlugin({ additional: { "fixture-runtime": { marker: "runtime" } } }))

try {
  const { result } = (await import(entryPath)) as { result: string }
  const count = (match: (path: string) => boolean) =>
    [...lookups].reduce((sum, [path, calls]) => sum + (match(path) ? calls : 0), 0)

  console.log(
    JSON.stringify({
      result,
      missing: count((path) => path === "missing.ts"),
      acrossLines: count((path) => path.includes("\n")),
      dotted: count((path) => path.includes("dotted.pkg")),
    }),
  )
} finally {
  registerPlugin.clearAll()
  rmSync(tempRoot, { recursive: true, force: true })
}
