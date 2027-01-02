import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { requireOrg } from "@/lib/org";
import { creatableTypesWhere } from "@/lib/access";
import { departmentsFor, formBudgets, typeInfo } from "@/lib/forms";
import { maxRequestBytes, maxUploadBytes } from "@/lib/storage";
import { Empty, PageHeader, TypeIcon } from "@/components/ui";
import { RequestForm } from "@/components/RequestForm";
import { allDepartments, formPeople } from "@/lib/forms";
import { titleOptions } from "@/lib/request-titles";

export const metadata = { title: "New request" };

export default async function NewRequest({ searchParams }: { searchParams: Promise<{ type?: string; district?: string; conference?: string; amount?: string }> }) {
  const user = await requireUser();
  const org = await requireOrg();
  const { type: key, district, conference, amount: presetAmount } = await searchParams;
  const types = await db.requestType.findMany({ where: creatableTypesWhere(user), orderBy: { sortOrder: "asc" } });
  const chosen = key ? types.find((t) => t.key === key) : null;

  if (!chosen) {
    return (
      <>
        <PageHeader title="New request" subtitle="Choose a type" />
        {types.length === 0 ? (
          <div className="card"><Empty title="No request types yet">Ask an administrator for access.</Empty></div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {types.map((t) => (
              <Link key={t.id} href={`/requests/new?type=${t.key}`} className="card group relative overflow-hidden p-6 transition hover:-translate-y-1 hover:shadow-xl">
                <span className="absolute -right-8 -top-8 h-28 w-28 rounded-full opacity-10" style={{ background: t.color }} />
                <TypeIcon name={t.icon} color={t.color} size="lg" />
                <h3 className="mt-4 text-lg font-bold">{t.name}</h3>
                <p className="mt-1 text-sm text-muted">{t.description}</p>
                <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-brand-600">
                  Start <ArrowRight size={15} className="transition group-hover:translate-x-1" />
                </span>
              </Link>
            ))}
          </div>
        )}
      </>
    );
  }

  const departments = await departmentsFor(user, chosen.category);
  return (
    <>
      <PageHeader title={`New ${chosen.name.toLowerCase()}`} back={{ href: "/requests/new", label: "Request types" }} />
      {departments.length === 0 ? (
        <div className="card"><Empty title="You're not in a department yet">Ask an administrator to add you to one.</Empty></div>
      ) : (
        <RequestForm type={await typeInfo(chosen.id, org.lineManagerLabel)} departments={departments} preset={await remitPreset(departments, conference ? "Conference" : "District", conference ?? district, presetAmount)} everyDepartment={await allDepartments()} people={await formPeople()} titleOptions={await titleOptions(chosen.category)} me={user.name} currency={org.currency} budgets={chosen.category === "EXPENSE" ? await formBudgets(departments) : undefined} maxFileMb={maxUploadBytes() / 1024 / 1024} maxTotalMb={maxRequestBytes() / 1024 / 1024} />
      )}
    </>
  );
}

/** "Raise payment" from the Accounts page: Administration, who is paid, the month, and what is owed */
async function remitPreset(departments: { id: string; name: string; spendsForOthers?: boolean }[], body: "District" | "Conference", month?: string, amount?: string) {
  if (!month || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return undefined;
  const admin = departments.find((d) => d.spendsForOthers);
  const label = new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  const amt = Number(amount);
  return {
    departmentId: admin?.id,
    remitFor: `${body.toLowerCase()}:${month}`,
    title: `${body} funds for ${label}`,
    amount: amt > 0 ? Math.round(amt * 100) / 100 : undefined,
    description: body === "District" ? `District's share of the offerings for ${label}.` : `Conference's tithe and share of the offerings for ${label}.`,
  };
}
