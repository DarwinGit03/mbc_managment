import type { Metadata } from "next";
import { ThemeProvider } from "./components/theme-provider";
import { UppercaseTextInputs } from "./components/uppercase-text-inputs";
import "./globals.css";

export const metadata: Metadata = {
  title: "MBC Management | Church Workspace",
  description: "A secure workspace for church members, events, and invitations.",
  icons: {
    icon: "/mbc-logo.jpg",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <body className="min-h-full flex flex-col">
        <ThemeProvider>
          <UppercaseTextInputs>{children}</UppercaseTextInputs>
        </ThemeProvider>
      </body>
    </html>
  );
}
