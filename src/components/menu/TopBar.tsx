import { Menu, LayoutDashboard } from "lucide-react";
import { BRAND } from "@/data/menu";
import { useSiteSettings } from "@/lib/menu-data";
import { NotificationsBell } from "./NotificationsBell";
import { Link } from "@tanstack/react-router";
import { useIsAdmin } from "@/lib/menu-data";


export function TopBar({ onOpenCategories }: { onOpenCategories: () => void }) {
  const { data: settings } = useSiteSettings();
  const { data: isAdmin } = useIsAdmin();
  const logo = settings?.logo || BRAND.logo;
  const name = settings?.name || BRAND.name;

  return (
    <header
      className="sticky top-0 z-40 bg-transparent"
      style={{ paddingTop: "env(safe-area-inset-top)" }}
    >
      <div
        className="relative flex items-center justify-between py-3"
        style={{
          paddingLeft: "max(1rem, env(safe-area-inset-left))",
          paddingRight: "max(1rem, env(safe-area-inset-right))",
        }}
      >

        <button
          onClick={onOpenCategories}
          aria-label="Categorias"
          className="grid h-11 w-11 place-items-center rounded-2xl bg-neon-pink text-white glow-pink active:scale-95 transition"
        >
          <Menu className="h-5 w-5" />
        </button>



        <div className="flex items-center gap-2">
          <img
            src={logo}
            alt={`${name} — Sorveteria e Açaí`}
            width={200}
            height={80}
            decoding="async"
            fetchPriority="high"
            className="h-20 w-auto drop-shadow-[0_4px_10px_rgba(0,0,0,0.5)]"

          />

        </div>

        <div className="flex items-center gap-2">
          {isAdmin && (
            <Link
              to="/admin"
              search={{ edit: undefined, tab: undefined }}
              className="grid h-10 w-10 place-items-center rounded-xl bg-white/10 text-neon-yellow ring-1 ring-white/20 hover:bg-white/20 transition"
              title="Painel Administrativo"
            >
              <LayoutDashboard className="h-5 w-5" />
            </Link>
          )}
          <NotificationsBell />
        </div>


      </div>
    </header>
  );
}

