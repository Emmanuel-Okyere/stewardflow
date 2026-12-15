import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { requireOrg } from "@/lib/org";
import { creatableTypesWhere } from "@/lib/access";
import { departmentsFor, typeInfo } from "@/lib/forms";
import { maxRequestBytes, maxUploadBytes } from "@/lib/storage";
import { Empty, PageHeader, TypeIcon } from "@/components/ui";
import { RequestForm } from "@/components/RequestForm";
import { allDepartments, formPeople } from "@/lib/forms";

export const metadata = { title: "New request" };

export default async function NewRequest({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const user = await requireUser();
  const org = await requireOrg();
  const { type: key } = await searchParams;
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
        <RequestForm type={await typeInfo(chosen.id, org.lineManagerLabel)} departments={departments} everyDepartment={await allDepartments()} people={await formPeople()} me={user.name} currency={org.currency} thresholds={{ voucherLimit: org.voucherLimit, sdaThreshold: org.sdaThreshold }} maxFileMb={maxUploadBytes() / 1024 / 1024} maxTotalMb={maxRequestBytes() / 1024 / 1024} />
      )}
    </>
  );
}
