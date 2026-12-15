import { redirect } from "next/navigation";

/** Deposits now live on the monthly sheet */
export default async function Deposits({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const { month } = await searchParams;
  redirect(`/offerings${month ? `?month=${encodeURIComponent(month)}` : ""}#deposits`);
}
