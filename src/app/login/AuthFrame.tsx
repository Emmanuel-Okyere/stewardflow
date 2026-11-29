import { Logo } from "@/components/Logo";
import { CheckCircle2, PenLine, Workflow } from "lucide-react";

export function AuthFrame({ children, orgName, tagline }: { children: React.ReactNode; orgName?: string; tagline?: string | null }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <section className="hero-bg relative hidden overflow-hidden p-12 text-white lg:flex lg:flex-col">
        <div className="absolute -right-24 top-24 h-80 w-80 rotate-12 rounded-[3rem] border border-white/15 bg-white/5 backdrop-blur-sm" />
        <div className="absolute -left-10 bottom-24 h-56 w-56 -rotate-12 rounded-full border-[10px] border-[#2a9d8f]/30" />
        <div className="absolute right-40 bottom-10 h-40 w-40 rotate-45 rounded-3xl bg-gradient-to-br from-[#1f4e8c]/45 to-[#2a9d8f]/40 blur-[1px]" />
        <Logo light />
        <div className="relative mt-auto max-w-md">
          {orgName && <p className="mb-3 text-sm font-semibold uppercase tracking-[.18em] text-[#8fd8c0]">{orgName}</p>}
          <h2 className="text-5xl font-extrabold leading-[1.05] tracking-tight">
            Requests and approvals for your church.
          </h2>
          <p className="mt-4 text-white/70">{tagline || "Raise, review and sign off church requests in one place."}</p>
          <ul className="mt-8 space-y-3 text-sm text-white/85">
            {[
              [Workflow, "Approval steps you set"],
              [PenLine, "Signatures on every approval"],
              [CheckCircle2, "Viewed before approved"],
            ].map(([Icon, t], i) => {
              const I = Icon as typeof Workflow;
              return (
                <li key={i} className="flex items-center gap-3">
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/10"><I size={16} /></span>
                  {t as string}
                </li>
              );
            })}
          </ul>
        </div>
      </section>
      <section className="flex items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-md">
          <div className="mb-10 lg:hidden"><Logo /></div>
          {children}
        </div>
      </section>
    </div>
  );
}
