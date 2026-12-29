import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import type { Plugin } from 'vite'

/** Builds sw.ts into `sw.js`, with a list of the build's files and a version from their contents. */
export function serviceWorker(): Plugin {
  let publicDir = ''
  return {
    name: 'service-worker',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      publicDir = config.publicDir
    },
    buildStart() {
      this.emitFile({ type: 'chunk', id: join(import.meta.dirname, 'sw.ts'), fileName: 'sw.js' })
    },
    generateBundle: {
      // After Vite has written the page.
      order: 'post',
      handler(_, bundle) {
        const worker = bundle['sw.js']
        if (worker?.type !== 'chunk') throw new Error('sw.js was not built')
        if (worker.imports.length > 0) throw new Error('sw.js must not import anything')
        const files = new Map<string, string | Uint8Array>()
        for (const [name, file] of Object.entries(bundle)) {
          if (file === worker || name.endsWith('.map')) continue
          files.set(name === 'index.html' ? '/' : `/${name}`, file.type === 'chunk' ? file.code : file.source)
        }
        for (const name of readdirSync(publicDir)) {
          files.set(`/${name}`, readFileSync(join(publicDir, name)))
        }
        if (!files.has('/')) throw new Error('The page is missing from the build')
        const paths = [...files.keys()].sort()
        const hash = createHash('sha256').update(worker.code)
        for (const path of paths) hash.update(`\n${path}\n`).update(files.get(path)!)
        worker.code = worker.code
          .replace('__FILES__', JSON.stringify(paths))
          .replace('__VERSION__', JSON.stringify(hash.digest('hex').slice(0, 16)))
      },
    },
  }
}
