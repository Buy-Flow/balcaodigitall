import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, ArrowRight, Check, Loader2, Sparkles, X } from "lucide-react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { checkSlugAvailable } from "@/lib/stores.functions";

export const Route = createFileRoute("/cadastrar-loja/novo")({
  ssr: false, // depende de sessão do usuário no browser
  head: () => ({
    meta: [
      { title: "Nova loja — Passo 1: Identidade | Quero Bis" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: WizardNovoLoja,
});

const STORAGE_KEY = "wizard-nova-loja-v1";
const SLUG_REGEX = /^[a-z0-9][a-z0-9-]{1,49}$/;

type WizardData = {
  name: string;
  slug: string;
  city: string;
};

const step1Schema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Nome muito curto")
    .max(60, "Máximo 60 caracteres"),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, "Mínimo 3 caracteres")
    .max(50, "Máximo 50 caracteres")
    .regex(SLUG_REGEX, "Só letras minúsculas, números e hífen"),
  city: z.string().trim().max(80, "Máximo 80 caracteres").optional().or(z.literal("")),
});

function slugify(input: string) {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 50);
}

function useWizardState(): [WizardData, (patch: Partial<WizardData>) => void] {
  const [state, setState] = useState<WizardData>(() => {
    if (typeof window === "undefined") return { name: "", slug: "", city: "" };
    try {
      const raw = window.sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return { name: "", slug: "", city: "" };
      const parsed = JSON.parse(raw) as Partial<WizardData>;
      return {
        name: parsed.name ?? "",
        slug: parsed.slug ?? "",
        city: parsed.city ?? "",
      };
    } catch {
      return { name: "", slug: "", city: "" };
    }
  });

  const update = (patch: Partial<WizardData>) => {
    setState((prev) => {
      const next = { ...prev, ...patch };
      try {
        window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  return [state, update];
}

function WizardNovoLoja() {
  const navigate = useNavigate();
  const [authChecked, setAuthChecked] = useState(false);
  const [data, update] = useWizardState();
  const [nameError, setNameError] = useState<string | null>(null);
  const [slugTouched, setSlugTouched] = useState(false);
  const [slugStatus, setSlugStatus] = useState<
    | { state: "idle" }
    | { state: "checking" }
    | { state: "ok" }
    | { state: "invalid"; message: string }
    | { state: "taken" }
    | { state: "reserved" }
  >({ state: "idle" });
  const [submitting, setSubmitting] = useState(false);
  const check = useServerFn(checkSlugAvailable);

  // Gate de auth
  useEffect(() => {
    let cancelled = false;
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (cancelled) return;
      if (!user) {
        navigate({
          to: "/auth",
          search: { next: "/cadastrar-loja/novo" },
        });
        return;
      }
      setAuthChecked(true);
    });
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  // Auto-sugere slug a partir do nome (se o usuário ainda não editou o slug)
  useEffect(() => {
    if (slugTouched) return;
    const suggested = slugify(data.name);
    if (suggested !== data.slug) update({ slug: suggested });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.name, slugTouched]);

  // Debounced slug availability check
  useEffect(() => {
    if (!data.slug) {
      setSlugStatus({ state: "idle" });
      return;
    }
    if (!SLUG_REGEX.test(data.slug)) {
      setSlugStatus({
        state: "invalid",
        message: "Só letras minúsculas, números e hífen (min. 3)",
      });
      return;
    }
    setSlugStatus({ state: "checking" });
    const handle = window.setTimeout(async () => {
      try {
        const res = await check({ data: { slug: data.slug } });
        if (res.available) setSlugStatus({ state: "ok" });
        else if (res.reason === "reserved") setSlugStatus({ state: "reserved" });
        else setSlugStatus({ state: "taken" });
      } catch (err) {
        setSlugStatus({
          state: "invalid",
          message: err instanceof Error ? err.message : "Erro ao validar",
        });
      }
    }, 450);
    return () => window.clearTimeout(handle);
  }, [data.slug, check]);

  const previewUrl = useMemo(() => {
    if (!data.slug) return "seu-endereco";
    return `queurobis.app/loja/${data.slug}`;
  }, [data.slug]);

  const canAdvance =
    slugStatus.state === "ok" &&
    data.name.trim().length >= 2 &&
    !submitting;

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setNameError(null);
    const parsed = step1Schema.safeParse(data);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      if (first.path[0] === "name") setNameError(first.message);
      return;
    }
    if (slugStatus.state !== "ok") return;
    setSubmitting(true);
    // Passo 2 vem no próximo micro-passo. Aqui só travamos o estado e simulamos avanço.
    // (Ainda não navegamos porque a rota /cadastrar-loja/novo/passo-2 será criada no próximo passo.)
    window.setTimeout(() => {
      setSubmitting(false);
      // TODO próximo passo: navigate({ to: "/cadastrar-loja/novo/passo-2" });
      alert(
        "Passo 1 salvo com sucesso.\n\nO passo 2 (contato) será construído no próximo micro-passo do protocolo.",
      );
    }, 400);
  };

  if (!authChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-neon-pink" />
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-background text-foreground">
      <header className="border-b border-white/10">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-4">
          <Link
            to="/cadastrar-loja"
            className="flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar
          </Link>
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Sparkles className="h-4 w-4 text-neon-pink" />
            Quero Bis
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-2xl px-4 pb-24 pt-8">
        {/* Progress */}
        <div className="mb-8">
          <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
            <span className="font-medium text-foreground">Passo 1 de 4</span>
            <span>Identidade</span>
          </div>
          <div className="flex gap-1.5">
            <div className="h-1.5 flex-1 rounded-full bg-neon-pink" />
            <div className="h-1.5 flex-1 rounded-full bg-white/10" />
            <div className="h-1.5 flex-1 rounded-full bg-white/10" />
            <div className="h-1.5 flex-1 rounded-full bg-white/10" />
          </div>
        </div>

        <h1 className="text-3xl font-bold">Vamos começar pela identidade</h1>
        <p className="mt-2 text-muted-foreground">
          Escolha o nome da sua loja e o endereço público onde ela vai viver.
        </p>

        <form onSubmit={onSubmit} className="mt-8 space-y-6">
          {/* Nome */}
          <div>
            <label htmlFor="store-name" className="mb-1.5 block text-sm font-medium">
              Nome da loja <span className="text-neon-pink">*</span>
            </label>
            <input
              id="store-name"
              type="text"
              autoComplete="organization"
              autoFocus
              maxLength={60}
              value={data.name}
              onChange={(e) => {
                setNameError(null);
                update({ name: e.target.value });
              }}
              placeholder="Ex: Sorveteria da Ana"
              className="w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 py-3 text-base outline-none transition-colors placeholder:text-muted-foreground focus:border-neon-pink"
            />
            {nameError && (
              <p className="mt-1.5 text-sm text-neon-pink">{nameError}</p>
            )}
          </div>

          {/* Slug */}
          <div>
            <label htmlFor="store-slug" className="mb-1.5 block text-sm font-medium">
              Endereço da loja <span className="text-neon-pink">*</span>
            </label>
            <div
              className={`flex items-center rounded-xl border bg-white/[0.04] transition-colors focus-within:border-neon-pink ${
                slugStatus.state === "taken" ||
                slugStatus.state === "reserved" ||
                slugStatus.state === "invalid"
                  ? "border-neon-pink/60"
                  : "border-white/15"
              }`}
            >
              <span className="select-none pl-4 text-sm text-muted-foreground">
                queurobis.app/loja/
              </span>
              <input
                id="store-slug"
                type="text"
                inputMode="url"
                autoComplete="off"
                autoCapitalize="none"
                maxLength={50}
                value={data.slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  update({ slug: slugify(e.target.value) });
                }}
                placeholder="sua-loja"
                className="min-w-0 flex-1 bg-transparent py-3 pl-1 pr-3 text-base outline-none placeholder:text-muted-foreground"
              />
              <div className="flex w-9 items-center justify-center pr-3">
                {slugStatus.state === "checking" && (
                  <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                )}
                {slugStatus.state === "ok" && (
                  <Check className="h-4 w-4 text-emerald-400" />
                )}
                {(slugStatus.state === "taken" ||
                  slugStatus.state === "reserved" ||
                  slugStatus.state === "invalid") && (
                  <X className="h-4 w-4 text-neon-pink" />
                )}
              </div>
            </div>
            {slugStatus.state === "ok" && (
              <p className="mt-1.5 text-sm text-emerald-400">
                Disponível! Sua loja vai ficar em <span className="font-medium">{previewUrl}</span>
              </p>
            )}
            {slugStatus.state === "taken" && (
              <p className="mt-1.5 text-sm text-neon-pink">
                Esse endereço já está em uso. Tenta outro.
              </p>
            )}
            {slugStatus.state === "reserved" && (
              <p className="mt-1.5 text-sm text-neon-pink">
                Esse nome é reservado pela plataforma. Escolhe outro.
              </p>
            )}
            {slugStatus.state === "invalid" && (
              <p className="mt-1.5 text-sm text-neon-pink">{slugStatus.message}</p>
            )}
            {slugStatus.state === "idle" && (
              <p className="mt-1.5 text-sm text-muted-foreground">
                Preview: <span className="font-medium text-foreground">{previewUrl}</span>
              </p>
            )}
          </div>

          {/* Cidade */}
          <div>
            <label htmlFor="store-city" className="mb-1.5 block text-sm font-medium">
              Cidade <span className="text-muted-foreground">(opcional)</span>
            </label>
            <input
              id="store-city"
              type="text"
              autoComplete="address-level2"
              maxLength={80}
              value={data.city}
              onChange={(e) => update({ city: e.target.value })}
              placeholder="Ex: São Paulo — SP"
              className="w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 py-3 text-base outline-none transition-colors placeholder:text-muted-foreground focus:border-neon-pink"
            />
          </div>

          {/* CTA */}
          <button
            type="submit"
            disabled={!canAdvance}
            className="group inline-flex w-full items-center justify-center gap-2 rounded-xl bg-neon-pink px-6 py-4 text-base font-semibold text-white shadow-[0_0_40px_-8px_oklch(0.62_0.26_355)] transition-all hover:scale-[1.01] disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-muted-foreground disabled:shadow-none"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Salvando…
              </>
            ) : (
              <>
                Continuar para contato
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </>
            )}
          </button>

          <p className="text-center text-xs text-muted-foreground">
            Seus dados são salvos localmente até o passo final.
          </p>
        </form>
      </div>
    </main>
  );
}
