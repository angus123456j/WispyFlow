export function join(...parts: string[]): string {
  return parts.join('/')
}

export function dirname(path: string): string {
  const i = path.lastIndexOf('/')
  return i === -1 ? '.' : path.slice(0, i)
}

export function basename(path: string): string {
  const i = path.lastIndexOf('/')
  return i === -1 ? path : path.slice(i + 1)
}

export default { join, dirname, basename }
