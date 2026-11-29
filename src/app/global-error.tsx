"use client";
import "./globals.css";
import { ErrorView } from "@/components/ErrorView";

/** Last resort: the root layout itself failed, so this page brings its own <html> */
export default function GlobalError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body className="min-h-dvh bg-canvas font-sans antialiased">
        <ErrorView {...props} home="/" />
      </body>
    </html>
  );
}
