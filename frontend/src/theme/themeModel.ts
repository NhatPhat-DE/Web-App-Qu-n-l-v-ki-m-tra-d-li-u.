export const SUPPORTED_THEMES = ['light', 'dark', 'galaxy'] as const
export type AppTheme = typeof SUPPORTED_THEMES[number]
export const THEME_STORAGE_KEY = 'dataguard-theme'

/** Retire device/warm preferences without changing a saved dark preference. */
export function normalizeTheme(value: unknown): AppTheme {
  return value === 'dark' || value === 'galaxy' ? value : 'light'
}

export function themeColorScheme(theme: AppTheme): 'light' | 'dark' {
  return theme === 'light' ? 'light' : 'dark'
}
