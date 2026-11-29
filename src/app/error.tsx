"use client";
import { ErrorView } from "@/components/ErrorView";

/** Sign-in, setup, invitations and print pages */
export default function RootError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <div className="min-h-dvh bg-canvas"><ErrorView {...props} home="/" /></div>;
}
