import { Church } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { requireOrg } from "@/lib/org";
import { fileUrl, storageProvider } from "@/lib/storage";
import { db } from "@/lib/db";
import { HardDrive } from "lucide-react";
import { PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { saveSettings } from "../actions";

export const metadata = { title: "Church settings" };

export default async function Settings() {
  await requireAdmin();
  const org = await requireOrg();
  // Only speak up when there's something to do: files kept in the database are getting large
  const usedMb = storageProvider() === "database"
    ? ((await db.storedFile.aggregate({ _sum: { size: true } }))._sum.size ?? 0) / 1024 / 1024
    : 0;
  return (
    <>
      <PageHeader title="Church settings" subtitle="Shown on emails and printed vouchers" />
      {usedMb > 250 && (
        <div className="mb-6 flex max-w-3xl gap-3 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">
          <HardDrive size={18} className="mt-0.5 shrink-0" />
          <p>
            Uploaded files are using {Math.round(usedMb)} MB of database space. Ask whoever manages your hosting to
            connect file storage (a Vercel Blob store) so the database doesn&apos;t fill up.
          </p>
        </div>
      )}
      <ActionForm action={saveSettings} submit="Save settings" className="card max-w-3xl space-y-4 p-5 sm:p-6">
        <div className="flex items-center gap-4">
          {org.logoKey ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={fileUrl(org.logoKey)!} alt="Logo" className="h-16 w-16 rounded-xl border border-line object-contain p-1" />
          ) : (
            <span className="grid h-16 w-16 place-items-center rounded-xl bg-brand-50 text-brand-600"><Church size={28} /></span>
          )}
          <div className="flex-1"><label className="label">Logo</label><input name="logo" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="input" /></div>
        </div>
        <div className="grid gap-4 sm:grid-cols-[1fr_220px]">
          <div><label className="label">Church name</label><input name="name" defaultValue={org.name} required className="input" /></div>
          <div><label className="label">Short name</label><input name="shortName" defaultValue={org.shortName ?? ""} className="input" /></div>
        </div>
        <div>
          <label className="label">Form letterhead</label>
          <textarea name="letterhead" rows={3} defaultValue={org.letterhead ?? ""} className="input font-mono uppercase" placeholder={"ACCRA CITY CONFERENCE OF S.D.A\nODORKOR DISTRICT\nAWOSHIE"} />
          <p className="mt-1 text-xs text-muted">One line each, printed on the request form, vouchers and honour certificate</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">Small expenses below</label>
            <input name="voucherLimit" type="number" step="0.01" min="1" defaultValue={org.voucherLimit} className="input" />
            <p className="mt-1 text-xs text-muted">Payment Voucher + Honour Certificate. From this amount: Request Form + Honour Certificate</p>
          </div>
          <div>
            <label className="label">SDA voucher from</label>
            <input name="sdaThreshold" type="number" step="0.01" min="1" defaultValue={org.sdaThreshold} className="input" />
            <p className="mt-1 text-xs text-muted">Request Form + SDA voucher. Treasurer records the payment first</p>
          </div>
        </div>
        <div><label className="label">Tagline</label><input name="tagline" defaultValue={org.tagline ?? ""} className="input" placeholder="Shown on the sign-in page" /></div>
        <div><label className="label">Address</label><input name="address" defaultValue={org.address ?? ""} className="input" /></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label">Phone</label><input name="phone" defaultValue={org.phone ?? ""} className="input" /></div>
          <div><label className="label">Email</label><input name="email" type="email" defaultValue={org.email ?? ""} className="input" /></div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">Currency</label>
            <select name="currency" defaultValue={org.currency} className="input">{["GHS", "NGN", "KES", "ZAR", "UGX", "XOF", "USD", "GBP", "EUR", "CAD"].map((c) => <option key={c}>{c}</option>)}</select>
          </div>
          <div><label className="label">Line-manager label</label><input name="lineManagerLabel" defaultValue={org.lineManagerLabel} className="input" placeholder="Elder in Charge" /></div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">Default phone country</label>
            <select name="phoneCountry" defaultValue={org.phoneCountry} className="input">
              {[["GH", "Ghana (+233)"], ["NG", "Nigeria (+234)"], ["KE", "Kenya (+254)"], ["UG", "Uganda (+256)"], ["ZA", "South Africa (+27)"], ["CI", "Côte d'Ivoire (+225)"], ["TG", "Togo (+228)"], ["US", "United States (+1)"], ["GB", "United Kingdom (+44)"], ["CA", "Canada (+1)"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <p className="mt-1 text-xs text-muted">For numbers typed without a country code</p>
          </div>
        </div>
      </ActionForm>
    </>
  );
}
