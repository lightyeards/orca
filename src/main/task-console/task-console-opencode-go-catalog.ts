function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export async function listTaskConsoleOpenCodeGoModels(): Promise<string[]> {
  // The public catalog needs no credentials. Claude can only use the listed Messages models.
  const response = await fetch('https://opencode.ai/inference/go/v1/models', {
    redirect: 'error',
    signal: AbortSignal.timeout(4000)
  })
  if (!response.ok) {
    return []
  }
  const catalog: unknown = await response.json()
  if (!isObject(catalog) || !Array.isArray(catalog.data)) {
    return []
  }
  return catalog.data.slice(0, 500).flatMap((row: unknown) => {
    return isObject(row) &&
      typeof row.id === 'string' &&
      /^[a-z0-9][a-z0-9._-]{0,199}$/i.test(row.id) &&
      isObject(row.api) &&
      isObject(row.api.messages)
      ? [row.id]
      : []
  })
}
