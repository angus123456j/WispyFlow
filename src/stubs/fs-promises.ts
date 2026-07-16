export async function readFile(): Promise<never> {
  throw new Error('fs/promises is not available in the extension')
}

export async function writeFile(): Promise<never> {
  throw new Error('fs/promises is not available in the extension')
}

export default { readFile, writeFile }
