import { SettingsNav } from "@/components/app/settings/settings-nav"

export default function SettingsLayout({ children }: LayoutProps<"/[workspace]/settings">) {
  return (
    <div className="mx-auto grid w-full max-w-[1240px] grid-cols-1 gap-6 px-4 pt-6 pb-16 sm:px-6 lg:grid-cols-[190px_minmax(0,1fr)] lg:gap-10 lg:px-8 lg:pt-8">
      <SettingsNav />
      <div className="min-w-0">{children}</div>
    </div>
  )
}
