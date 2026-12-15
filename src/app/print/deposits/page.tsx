import { redirect } from "next/navigation";

/** Deposits now print with the whole monthly sheet */
export default async function PrintDeposits({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const { month } = await searchParams;
  redirect(`/print/offerings${month ? `?month=${encodeURIComponent(month)}` : ""}`);
}
