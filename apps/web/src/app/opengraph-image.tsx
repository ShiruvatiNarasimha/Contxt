import { readFile } from "node:fs/promises"
import { join } from "node:path"

import { ImageResponse } from "next/og"

import { site } from "@/lib/site"

export const alt = `${site.name} — ${site.tagline}`
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"

// Static instances of Newsreader (OFL, see assets/og/OFL.txt). Satori can't
// read the woff2 files next/font serves, so the OG image carries its own copy.
const fontsDir = join(process.cwd(), "assets/og")
const [regular, italic] = await Promise.all([
  readFile(join(fontsDir, "Newsreader-Regular.ttf")),
  readFile(join(fontsDir, "Newsreader-Italic.ttf")),
])

export default function OpengraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "72px 80px",
        background: "#f5f2ea",
        color: "#1c1a16",
        fontFamily: "Newsreader",
      }}
    >
      <div style={{ display: "flex", fontSize: 44, letterSpacing: "-0.02em" }}>{site.name}</div>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          fontSize: 104,
          lineHeight: 0.98,
          letterSpacing: "-0.03em",
          maxWidth: 980,
        }}
      >
        <span>Your company&nbsp;</span>
        <span style={{ fontStyle: "italic" }}>already&nbsp;</span>
        <span>knows the answer.</span>
      </div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          borderTop: "2px solid #ddd7ca",
          paddingTop: 24,
          fontSize: 28,
          color: "#6a645a",
        }}
      >
        <span>Shared memory for your company</span>
        <span style={{ color: "#b33a19" }}>Early access</span>
      </div>
    </div>,
    {
      ...size,
      fonts: [
        { name: "Newsreader", data: regular, style: "normal", weight: 400 },
        { name: "Newsreader", data: italic, style: "italic", weight: 400 },
      ],
    },
  )
}
