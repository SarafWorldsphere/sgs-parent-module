import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { Geist, Geist_Mono, Noto_Sans_Devanagari, Noto_Sans_Telugu } from "next/font/google";
import { TenantProvider, loadSchoolConfig, themeName } from "@saraswati/tenant-kit";
import "@saraswati/tenant-kit/themes.css";
import I18nProvider from "@/components/I18nProvider";
import { LANGUAGE_STORAGE_KEY, readLocalePreference } from "@/i18n/locales";
import { timeZoneFromSchoolConfig } from "@/lib/clientConfig";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const notoDevanagari = Noto_Sans_Devanagari({
  variable: "--font-noto-devanagari",
  subsets: ["devanagari"],
  weight: ["400", "500", "600", "700"],
});

const notoTelugu = Noto_Sans_Telugu({
  variable: "--font-noto-telugu",
  subsets: ["telugu"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Parent Dashboard",
  description: "Parent dashboard for tracking student progress",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const host = (await headers()).get("host") ?? "";
  const config = await loadSchoolConfig(host);
  const cookieStore = await cookies();
  const locale = readLocalePreference(cookieStore.get(LANGUAGE_STORAGE_KEY)?.value);
  const timeZone = timeZoneFromSchoolConfig(config);

  return (
    <html
      lang={locale}
      data-theme={themeName(config.theme)}
      className={`${geistSans.variable} ${geistMono.variable} ${notoDevanagari.variable} ${notoTelugu.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        <TenantProvider config={config}>
          <I18nProvider initialLocale={locale} initialTimeZone={timeZone}>
            {children}
          </I18nProvider>
        </TenantProvider>
      </body>
    </html>
  );
}
