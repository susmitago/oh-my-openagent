import { afterEach, describe, expect, test } from "bun:test"
import { mkdtemp } from "node:fs/promises"
import { realpathSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { removeTree } from "../../../../test-support/remove-tree"
import { createNodeGitExec } from "./exec"
import { GitMemoryRepo } from "./repo"

const roots: string[] = []
const exec = createNodeGitExec()

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => removeTree(root)))
})

async function openRepository(dir?: string): Promise<GitMemoryRepo> {
  if (dir === undefined) {
    const root = realpathSync.native(await mkdtemp(join(tmpdir(), "memory-crash-safety-")))
    roots.push(root)
    dir = join(root, "memory")
  }
  const repo = new GitMemoryRepo({ dir, agentId: "agent" })
  await repo.init({ installHooks: async () => {} })
  return repo
}

async function setLocalFsync(repo: GitMemoryRepo, argv: readonly string[]): Promise<void> {
  const result = await exec.run(["config", "--local", ...argv], { cwd: repo.dir, timeoutMs: 30_000, env: process.env })
  if (result.code !== 0) throw new Error(`git config ${argv.join(" ")} failed: ${result.stderr}`)
}

describe("memory repository crash safety (#17983)", () => {
  test("#given a new memory repository #when it is initialized #then git flushes committed objects", async () => {
    const repo = await openRepository()

    expect(await repo.configGet("core.fsync")).toBe("committed")
  })

  test("#given a repository from an older build #when it is opened #then git flushes committed objects from then on", async () => {
    const repo = await openRepository()
    await setLocalFsync(repo, ["--unset", "core.fsync"])

    expect(await (await openRepository(repo.dir)).configGet("core.fsync")).toBe("committed")
  })

  test("#given a fsync setting the user chose #when the repository is opened #then it is kept", async () => {
    const repo = await openRepository()
    await setLocalFsync(repo, ["core.fsync", "all"])

    expect(await (await openRepository(repo.dir)).configGet("core.fsync")).toBe("all")
  })
})
