import path from 'node:path'
import { promisify } from 'node:util'

const scratchDirectory = /(?:^|[\\/])\.tmp(?:[\\/]|$)/
const layoutChunk = /^static\/chunks\/app\/layout-[a-f0-9]+\.js$/
const retainedLayouts = 4

// Next freezes watchOptions. Keep its exclusions (including node_modules) when
// excluding local screenshots and logs that would otherwise trigger Fast Refresh.
export function ignoreDevArtifacts(options = {}) {
  const previous = options.ignored
  const ignored = previous instanceof RegExp
    ? new RegExp('(?:' + previous.source + ')|' + scratchDirectory.source, previous.flags)
    : [...(previous ? [previous].flat() : []), '**/.tmp/**']
  return { ...options, ignored }
}

// Next may still be reading the previous layout while webpack rebuilds it.
// Give each version its own URL, including between stat and opening the file.
export function versionDevLayout(config) {
  const original = config.output.filename
  config.output.filename = (data, info) => {
    const name = typeof original === 'function' ? original(data, info) : original
    return data.chunk?.name === 'app/layout' ? name.replace('[name]', '[name]-[contenthash]') : name
  }

  config.plugins.push({
    apply(compiler) {
      const recent = new Set()
      compiler.hooks.afterEmit.tapPromise('RetainDevLayouts', async (compilation) => {
        const current = compilation.entrypoints.get('app/layout')?.getFiles().find(file => layoutChunk.test(file))
        if (!current) return
        recent.delete(current)
        recent.add(current)

        // Keep a short history for pages that already received their HTML.
        // Only retire layout versions observed by this compiler, never scan the directory.
        const fs = compiler.outputFileSystem
        const unlink = promisify(fs.unlink.bind(fs))
        for (const file of [...recent].slice(0, -retainedLayouts)) {
          try {
            await unlink(path.join(compiler.outputPath, file))
          } catch (error) {
            // Windows may still have a reader. Retry on a later emit.
            if (error.code !== 'ENOENT') continue
          }
          recent.delete(file)
        }
      })
    },
  })
}
