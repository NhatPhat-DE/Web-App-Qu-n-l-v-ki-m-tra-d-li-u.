import { createContext, useContext, useLayoutEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { normalizeTheme, themeColorScheme, THEME_STORAGE_KEY } from './themeModel'
import type { AppTheme } from './themeModel'

export type ThemePreference = AppTheme
export type ResolvedTheme = AppTheme
export interface ThemeContextValue {
  themePreference: ThemePreference
  resolvedTheme: ResolvedTheme
  setTheme: (theme: ThemePreference) => void
}
const ThemeContext = createContext<ThemeContextValue | null>(null)

function storedTheme(): AppTheme {
  try { return normalizeTheme(localStorage.getItem(THEME_STORAGE_KEY)) }
  catch { return 'light' }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [themePreference, setThemePreference] = useState<AppTheme>(storedTheme)
  useLayoutEffect(() => {
    const root = document.documentElement
    root.setAttribute('data-theme', themePreference)
    root.setAttribute('data-theme-preference', themePreference)
    root.style.colorScheme = themeColorScheme(themePreference)
    const backgrounds = { light: '#f8fafc', dark: '#0b100f', galaxy: '#090b21' }
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', backgrounds[themePreference])
    try { localStorage.setItem(THEME_STORAGE_KEY, themePreference) } catch { /* Session choice still works when storage is unavailable. */ }
  }, [themePreference])
  return <ThemeContext.Provider value={{ themePreference, resolvedTheme: themePreference, setTheme: next => setThemePreference(normalizeTheme(next)) }}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext)
  if (!context) throw new Error('useTheme must be used within a ThemeProvider')
  return context
}
