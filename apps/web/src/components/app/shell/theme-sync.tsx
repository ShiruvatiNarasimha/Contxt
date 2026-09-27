"use client"

import { useEffect } from "react"

import { Toaster } from "@/components/ui/sonner"
import { useStore } from "@/lib/demo/store"

/**
 * Applies the product app’s theme to <html> while the app is mounted, and puts it back
 * on the way out so the marketing site always renders in its own light scheme.
 */
export function ThemeSync() {
  const theme = useStore((s) => s.theme)
  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle("dark", theme === "dark")
    root.style.colorScheme = theme
    return () => {
      root.classList.remove("dark")
      root.style.colorScheme = ""
    }
  }, [theme])
  return null
}

export function AppToaster() {
  const theme = useStore((s) => s.theme)
  return <Toaster position="bottom-right" theme={theme} />
}
