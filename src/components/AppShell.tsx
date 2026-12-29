"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  LayoutDashboard, Wallet, Inbox, FileStack, PlusCircle, Users, Network, Workflow, ShieldCheck, Mail, Settings, FileSearch, Landmark, TableProperties, HandCoins,
  LogOut, Menu, X, UserCircle2, CalendarClock, Church, ClipboardList, FileBarChart2, BarChart3, CalendarRange, UsersRound, Type, KeyRound,
} from "lucide-react";
import { Logo } from "./Logo";
import { Avatar } from "./ui";
import { InstallButton } from "./InstallApp";

type Props = {
  children: React.ReactNode;
  user: { name: string; email: string; roles: string[]; isAdmin: boolean; hasSignature: boolean; canViewReports: boolean; canAudit?: boolean; canFinance?: boolean; hasDepartment?: boolean };
  org: { name: string; logoUrl: string | null };
  pendingCount: number;
  logout: () => Promise<void>;
};

export function AppShell({ children, user, org, pendingCount, logout }: Props) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  useEffect(() => setOpen(false), [path]);

  const main = [
    { href: "/dashboard", label: "Dashboard", Icon: LayoutDashboard },
    { href: "/approvals", label: "My approvals", Icon: Inbox, badge: pendingCount },
    { href: "/requests", label: "Requests", Icon: FileStack },
    { href: "/requests/new", label: "New request", Icon: PlusCircle },
  ];
  const planning = [
    ...(user.hasDepartment ? [{ href: "/my-department", label: "My department", Icon: Wallet }] : []),
    { href: "/plans", label: "Budget & Programmes", Icon: ClipboardList },
    { href: "/dept-reports", label: "Dept. reports", Icon: FileBarChart2 },
    ...(user.canViewReports ? [{ href: "/analytics", label: "Analytics", Icon: BarChart3 }] : []),
    ...(user.canFinance || user.canAudit ? [{ href: "/offerings", label: "Offerings", Icon: HandCoins }] : []),
    ...(user.canFinance || user.canAudit ? [{ href: "/accounts", label: "Accounts", Icon: Landmark }] : []),
    ...(user.canViewReports ? [{ href: "/reports", label: "Reports", Icon: TableProperties }] : []),
    ...(user.canAudit ? [{ href: "/audit", label: "Audit", Icon: FileSearch }] : []),
  ];
  const admin = [
    { href: "/admin/members", label: "Members", Icon: Users },
    { href: "/admin/departments", label: "Departments", Icon: Network },
    { href: "/admin/church-year", label: "Church year", Icon: CalendarClock },
    { href: "/admin/cycles", label: "Planning cycles", Icon: CalendarRange },
    { href: "/admin/committees", label: "Committees", Icon: UsersRound },
    { href: "/admin/workflows", label: "Workflows", Icon: Workflow },
    { href: "/admin/roles", label: "Roles & offices", Icon: ShieldCheck },
    { href: "/admin/two-step", label: "Two-step sign-in", Icon: KeyRound },
    { href: "/admin/accounts", label: "Payment accounts", Icon: Landmark },
    { href: "/admin/offering-items", label: "Offering items", Icon: HandCoins },
    { href: "/admin/titles", label: "Request titles", Icon: Type },
    { href: "/admin/outbox", label: "Message outbox", Icon: Mail },
    { href: "/admin/settings", label: "Church settings", Icon: Settings },
  ];
  const isActive = (href: string) =>
    href === "/requests" ? path === "/requests" || (path.startsWith("/requests/") && !path.startsWith("/requests/new")) : path.startsWith(href);

  const NavLink = ({ href, label, Icon, badge }: { href: string; label: string; Icon: typeof Inbox; badge?: number }) => (
    <Link
      href={href}
      className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
        isActive(href) ? "bg-white/12 text-white shadow-inner" : "text-white/65 hover:bg-white/6 hover:text-white"
      }`}
    >
      <Icon size={18} className={isActive(href) ? "text-[#8fd8c0]" : ""} />
      <span className="flex-1">{label}</span>
      {!!badge && <span className="brand-gradient rounded-full px-2 py-0.5 text-[11px] font-bold text-white">{badge}</span>}
    </Link>
  );

  const sidebar = (
    <div className="sidebar-bg flex h-full flex-col text-white">
      <div className="flex items-center justify-between px-5 pb-4 pt-5">
        <Logo light small />
        <button className="rounded-lg p-1.5 text-white/70 hover:bg-white/10 lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu">
          <X size={20} />
        </button>
      </div>
      <div className="mx-4 mb-4 flex items-center gap-3 rounded-2xl bg-white/6 p-3 ring-1 ring-white/10">
        {org.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={org.logoUrl} alt="" className="h-9 w-9 rounded-lg bg-white object-contain p-0.5" />
        ) : (
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-white/10"><Church size={18} /></span>
        )}
        <span className="text-xs font-semibold leading-tight text-white/85">{org.name}</span>
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3">
        {main.map((n) => <NavLink key={n.href} {...n} />)}
        <p className="px-3 pb-1 pt-5 text-[10px] font-bold uppercase tracking-[.14em] text-white/40">Planning</p>
        {planning.map((n) => <NavLink key={n.href} {...n} />)}
        {user.isAdmin && (
          <>
            <p className="px-3 pb-1 pt-5 text-[10px] font-bold uppercase tracking-[.14em] text-white/40">Administration</p>
            {admin.map((n) => <NavLink key={n.href} {...n} />)}
          </>
        )}
      </nav>
      <div className="border-t border-white/10 p-3">
        <Link href="/profile" className="flex items-center gap-3 rounded-xl p-2 hover:bg-white/6">
          <Avatar name={user.name} size={36} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-bold">{user.name}</span>
            <span className="block truncate text-[11px] text-white/55">{user.roles.join(" · ") || "Member"}</span>
          </span>
          <UserCircle2 size={18} className="text-white/50" />
        </Link>
        <InstallButton className="mt-1 flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold text-white/60 hover:bg-white/6 hover:text-white" />
        <form action={logout}>
          <button className="mt-1 flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold text-white/60 hover:bg-white/6 hover:text-white">
            <LogOut size={17} /> Log out
          </button>
        </form>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh lg:pl-72">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-72 lg:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-ink/50 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[82%] max-w-xs shadow-2xl">{sidebar}</aside>
        </div>
      )}
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-line bg-canvas/85 px-4 py-3 backdrop-blur lg:hidden">
        <button className="brand-gradient rounded-xl p-2 text-white" onClick={() => setOpen(true)} aria-label="Open menu">
          <Menu size={20} />
        </button>
        <Logo small />
        <Link href="/approvals" className="relative ml-auto rounded-xl p-2 text-muted hover:bg-white">
          <Inbox size={22} />
          {pendingCount > 0 && (
            <span className="brand-gradient absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full px-1 text-[10px] font-bold text-white">
              {pendingCount}
            </span>
          )}
        </Link>
      </header>
      {!user.hasSignature && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-center text-sm text-amber-800">
          Add your signature to approve requests.{" "}
          <Link href="/profile#signature" className="font-bold underline">Add signature</Link>
        </div>
      )}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-10 lg:py-10">{children}</main>
    </div>
  );
}
