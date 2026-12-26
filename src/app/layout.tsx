import type { Metadata, Viewport } from "next";
import "./globals.css";
import { getOrg } from "@/lib/org";
import { StaleDeployGuard } from "@/components/StaleDeployGuard";
import { InstallSetup } from "@/components/InstallApp";

export async function generateMetadata(): Promise<Metadata> {
  const org = await getOrg().catch(() => null);
  return {
    title: { default: org ? `${org.shortName || org.name} · StewardFlow` : "StewardFlow", template: "%s · StewardFlow" },
    description: "Requisitions, income and approvals for churches",
    icons: { icon: "/icon.svg", apple: "/icons/apple-touch-icon.png" },
    appleWebApp: { capable: true, title: "StewardFlow", statusBarStyle: "default" },
  };
}

export const viewport: Viewport = { themeColor: "#0f2338", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Caveat:wght@600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-dvh font-sans antialiased">
        <StaleDeployGuard />
        <InstallSetup />
        {children}
      </body>
    </html>
  );
}
