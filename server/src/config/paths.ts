import fs from 'node:fs';
import path from 'node:path';

/**
 * Finds the `server/` package root from either `src/config` (tsx dev) or `dist` (tsup bundle).
 */
export function findServerRoot(startDir: string = __dirname): string {
  let dir = startDir;
  for (let depth = 0; depth < 6; depth += 1) {
    if (
      fs.existsSync(path.join(dir, 'prisma', 'schema.prisma')) &&
      fs.existsSync(path.join(dir, 'package.json'))
    ) {
      return dir;
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      break;
    }
    dir = parent;
  }
  return process.cwd();
}

/** Resolves the local PDF upload directory (default: `<server>/uploads`, gitignored). */
export function resolveUploadsDir(override?: string): string {
  const serverRoot = findServerRoot();
  if (override && override.trim().length > 0) {
    return path.isAbsolute(override) ? override : path.resolve(serverRoot, override);
  }
  return path.join(serverRoot, 'uploads');
}
