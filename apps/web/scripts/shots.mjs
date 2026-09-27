// Full-page screenshots at the widths we design for, plus an overflow check.
//   pnpm shots                      # against http://localhost:3000
//   SHOTS_URL=https://… pnpm shots  # against a deployed preview
// Browsers: `pnpm exec playwright install chromium` once, or point
// PLAYWRIGHT_CHROMIUM_EXECUTABLE at an existing Chromium.
import { mkdir } from "node:fs/promises"

import { chromium } from "@playwright/test"

const url = process.env.SHOTS_URL ?? "http://localhost:3000"
const outDir = new URL("../.shots/", import.meta.url)
const widths = [360, 390, 768, 1024, 1440]

await mkdir(outDir, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
})

let failed = false
for (const width of widths) {
  const page = await browser.newPage({ viewport: { width, height: 900 } })
  // Capture final states, not frames from the middle of an entrance animation.
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.goto(url, { waitUntil: "networkidle" })

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  if (overflow > 0) {
    failed = true
    console.error(`✗ ${width}px: page scrolls horizontally by ${overflow}px`)
  }

  const file = new URL(`home-${width}.png`, outDir)
  await page.screenshot({ path: file.pathname, fullPage: true })
  console.log(`✓ ${width}px → ${file.pathname}`)
  await page.close()
}

await browser.close()
process.exit(failed ? 1 : 0)
