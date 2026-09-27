// Marks for the tools Muse reads from, used only to say which tool something came
// from or can connect to. Simple Icons marks come from components/marketing/brand-icons;
// tools Simple Icons doesn’t carry (Microsoft’s, Google’s “G”, a few others) are drawn
// here as simplified glyphs in the vendor’s colour, not reproductions of their logos.
import { HashIcon } from "lucide-react"
import type { SVGProps } from "react"

import { BrandIcon, SlackMark } from "@/components/marketing/brand-icons"
import type { AppId, ConnectorId } from "@/lib/demo/providers"
import { cn } from "@/lib/utils"

type IconProps = Omit<SVGProps<SVGSVGElement>, "children"> & { className?: string }

function Svg({
  label,
  className,
  children,
  viewBox = "0 0 24 24",
  ...props
}: IconProps & { label: string; children: React.ReactNode; viewBox?: string }) {
  return (
    <svg
      viewBox={viewBox}
      role="img"
      aria-label={label}
      className={cn("size-3.5 shrink-0", className)}
      {...props}
    >
      {children}
    </svg>
  )
}

export function GoogleG(props: IconProps) {
  return (
    <Svg label="Google" viewBox="0 0 48 48" {...props}>
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </Svg>
  )
}

export function MicrosoftLogo(props: IconProps) {
  return (
    <Svg label="Microsoft" viewBox="0 0 23 23" {...props}>
      <path fill="#F25022" d="M1 1h10v10H1z" />
      <path fill="#7FBA00" d="M12 1h10v10H12z" />
      <path fill="#00A4EF" d="M1 12h10v10H1z" />
      <path fill="#FFB900" d="M12 12h10v10H12z" />
    </Svg>
  )
}

/** A simplified Teams glyph: a violet tile with a T and a person’s head. */
export function TeamsMark(props: IconProps) {
  return (
    <Svg label="Microsoft Teams" {...props}>
      <circle cx="18.2" cy="6.2" r="2.6" fill="#7B83EB" />
      <path
        fill="#7B83EB"
        d="M15.2 10h6.1c.9 0 1.7.8 1.7 1.7v5.1a3.9 3.9 0 0 1-3.9 3.9h-.2a3.9 3.9 0 0 1-3.7-2.7Z"
      />
      <rect x="1" y="5" width="15" height="15" rx="2.4" fill="#5059C9" />
      <path fill="#fff" d="M4.6 8.7h7.8v2.1H9.6v6.4H7.4v-6.4H4.6z" />
    </Svg>
  )
}

function Tile({
  label,
  fill,
  children,
  ...props
}: IconProps & { label: string; fill: string; children: React.ReactNode }) {
  return (
    <Svg label={label} {...props}>
      <rect x="1.5" y="1.5" width="21" height="21" rx="5" fill={fill} />
      {children}
    </Svg>
  )
}

export function OutlookMark(props: IconProps) {
  return (
    <Tile label="Outlook" fill="#0F6CBD" {...props}>
      <ellipse cx="12" cy="12" rx="4.6" ry="5.4" fill="none" stroke="#fff" strokeWidth="2.4" />
    </Tile>
  )
}

export function SharePointMark(props: IconProps) {
  return (
    <Svg label="SharePoint" {...props}>
      <circle cx="11" cy="9" r="7.5" fill="#036C70" />
      <circle cx="16.5" cy="14.5" r="5.5" fill="#1A9BA1" />
      <circle cx="11" cy="19" r="4" fill="#37C6D0" />
      <path
        fill="#fff"
        d="M8.4 12.6c.5.4 1.3.7 2.1.7.8 0 1.2-.3 1.2-.8s-.4-.7-1.4-1.1c-1.4-.5-2.1-1.2-2.1-2.4 0-1.4 1.1-2.4 2.9-2.4.9 0 1.6.2 2.1.5l-.4 1.3a3.1 3.1 0 0 0-1.7-.5c-.7 0-1.1.3-1.1.7 0 .5.4.7 1.5 1.1 1.4.5 2 1.2 2 2.4 0 1.4-1 2.5-3.1 2.5-.9 0-1.8-.2-2.3-.6Z"
      />
    </Svg>
  )
}

export function ConfluenceMark(props: IconProps) {
  return (
    <Tile label="Confluence" fill="#1868DB" {...props}>
      <path
        d="M6 15.5c2.7-1.9 5.3-2.1 8.6-.5l2.9 1.4M18 8.5c-2.7 1.9-5.3 2.1-8.6.5L6.5 7.6"
        fill="none"
        stroke="#fff"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </Tile>
  )
}

export function SalesforceMark(props: IconProps) {
  return (
    <Svg label="Salesforce" {...props}>
      <path
        fill="#00A1E0"
        d="M9.9 5.6a4.2 4.2 0 0 1 6.6.9 5 5 0 0 1 6.5 4.8 5 5 0 0 1-6 4.9 3.8 3.8 0 0 1-5 1.6 4.3 4.3 0 0 1-8-.3 3.9 3.9 0 0 1-2.9-6.6A4.4 4.4 0 0 1 9.9 5.6Z"
      />
    </Svg>
  )
}

export function ZoomMark(props: IconProps) {
  return (
    <Tile label="Zoom" fill="#0B5CFF" {...props}>
      <rect x="5" y="8.5" width="9.5" height="7" rx="1.8" fill="#fff" />
      <path fill="#fff" d="m15.5 11 3.5-2.2v6.4L15.5 13Z" />
    </Tile>
  )
}

export function ZendeskMark(props: IconProps) {
  return (
    <Tile label="Zendesk" fill="#03363D" {...props}>
      <path
        fill="#fff"
        d="M11 9.5v7H5.5Zm0-3a3 3 0 0 1-5.5 0Zm2 10a3 3 0 0 1 5.5 0Zm0-3V6.5h5.5Z"
      />
    </Tile>
  )
}

export function IntercomMark(props: IconProps) {
  return (
    <Tile label="Intercom" fill="#1F8DED" {...props}>
      <path
        d="M7.5 8v5M10.5 7v7M13.5 7v7M16.5 8v5M7.5 16.2c2.8 1.6 6.2 1.6 9 0"
        fill="none"
        stroke="#fff"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </Tile>
  )
}

export function AsanaMark(props: IconProps) {
  return (
    <Svg label="Asana" {...props}>
      <circle cx="12" cy="7.5" r="4.2" fill="#F06A6A" />
      <circle cx="6.3" cy="16" r="4.2" fill="#F06A6A" />
      <circle cx="17.7" cy="16" r="4.2" fill="#F06A6A" />
    </Svg>
  )
}

/** A page glyph in the Google Docs / Sheets colours. */
function PageMark({
  label,
  fill,
  lines,
  ...props
}: IconProps & { label: string; fill: string; lines: "text" | "grid" }) {
  return (
    <Svg label={label} {...props}>
      <path
        fill={fill}
        d="M5 1.5h9.5L20 7v14.2c0 .7-.6 1.3-1.3 1.3H5.3c-.7 0-1.3-.6-1.3-1.3V2.8c0-.7.6-1.3 1.3-1.3Z"
      />
      <path fill="#fff" fillOpacity=".55" d="M14.5 1.5V7H20Z" />
      {lines === "text" ? (
        <path
          d="M7.5 11h9M7.5 14h9M7.5 17h6"
          stroke="#fff"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      ) : (
        <path d="M7.5 10.5h9v7h-9Zm0 3.5h9M12 10.5v7" fill="none" stroke="#fff" strokeWidth="1.4" />
      )}
    </Svg>
  )
}

export function AppIcon({
  app,
  className,
  mono = false,
}: {
  app: AppId
  className?: string
  mono?: boolean
}) {
  switch (app) {
    case "slack":
      return mono ? (
        <HashIcon
          role="img"
          aria-label="Slack"
          strokeWidth={2.25}
          className={cn("size-3.5 shrink-0 text-ink-2", className)}
        />
      ) : (
        <SlackMark className={className} />
      )
    case "teams":
      return <TeamsMark className={className} />
    case "gmail":
      return <BrandIcon slug="gmail" className={className} mono={mono} />
    case "drive":
      return <BrandIcon slug="googledrive" className={className} mono={mono} />
    case "docs":
      return <PageMark label="Google Docs" fill="#4285F4" lines="text" className={className} />
    case "sheets":
      return <PageMark label="Google Sheets" fill="#0F9D58" lines="grid" className={className} />
    case "slides":
      return <BrandIcon slug="googleslides" className={className} mono={mono} />
    case "calendar":
      return <BrandIcon slug="googlecalendar" className={className} mono={mono} />
    case "meet":
      return <BrandIcon slug="googlemeet" className={className} mono={mono} />
    case "notion":
      return <BrandIcon slug="notion" className={cn("text-ink", className)} mono />
    case "linear":
      return <BrandIcon slug="linear" className={className} mono={mono} />
    case "github":
      return <BrandIcon slug="github" className={cn("text-ink", className)} mono />
    case "hubspot":
      return <BrandIcon slug="hubspot" className={className} mono={mono} />
  }
}

export function ConnectorLogo({ id, className }: { id: ConnectorId; className?: string }) {
  switch (id) {
    case "slack":
      return <SlackMark className={className} />
    case "google":
      return <GoogleG className={className} />
    case "teams":
      return <TeamsMark className={className} />
    case "notion":
      return <BrandIcon slug="notion" className={cn("text-ink", className)} mono />
    case "linear":
      return <BrandIcon slug="linear" className={className} />
    case "github":
      return <BrandIcon slug="github" className={cn("text-ink", className)} mono />
    case "hubspot":
      return <BrandIcon slug="hubspot" className={className} />
    case "jira":
      return <BrandIcon slug="jira" className={className} />
    case "outlook":
      return <OutlookMark className={className} />
    case "sharepoint":
      return <SharePointMark className={className} />
    case "confluence":
      return <ConfluenceMark className={className} />
    case "salesforce":
      return <SalesforceMark className={className} />
    case "zoom":
      return <ZoomMark className={className} />
    case "zendesk":
      return <ZendeskMark className={className} />
    case "intercom":
      return <IntercomMark className={className} />
    case "asana":
      return <AsanaMark className={className} />
  }
}

/** A tool logo on its own raised square, for grids and lists of connectors. */
export function LogoTile({
  id,
  size = "md",
  className,
}: {
  id: ConnectorId
  size?: "sm" | "md" | "lg"
  className?: string
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-md border border-rule bg-paper-raised",
        size === "sm" && "size-7 [&_svg]:size-3.5",
        size === "md" && "size-9 [&_svg]:size-[18px]",
        size === "lg" && "size-12 rounded-lg [&_svg]:size-6",
        className,
      )}
    >
      <ConnectorLogo id={id} />
    </span>
  )
}
