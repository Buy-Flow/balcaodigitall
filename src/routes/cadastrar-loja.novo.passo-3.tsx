import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, ArrowRight, Check, CreditCard, Loader2, Sparkles, Zap } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { createStore } from "@/lib/stores.functions";

export const Route = createFileRoute("/cadastrar-loja/novo/passo-3")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Nova loja — Passo 3: Escolha do plano | Balcão Digital" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: WizardPasso3,
});

const STORAGE_KEY_STEP1 = "wizard-nova-loja-v1";
const STORAGE_KEY_STEP2 = "wizard-nova-loja-v1-step2";
const STORAGE_KEY = "wizard-nova-loja-v1-step3";

type PlanId = "free" | "pro" | "premium";

type PlanDef = {
  id: PlanId;
  name: string;
  price: string;
  period: string;
  tagline: string;
  badge?: string;
  highlight?: boolean;
  features: string[];
};

const PLANS: PlanDef[] = [
  {
    id: "free",
    name: "Grátis",
    price: "R$ 0",
    period: "para sempre",
    tagline: "Comece sem custos e teste na prática.",
    features: [
      "Cardápio digital ilimitado",
      "Link exclusivo /loja/sua-marca",
      "Checkout Nativo com PIX (sem WhatsApp)",
      "Até 50 pedidos/mês",
      "Painel de pedidos em tempo real",
    ],
  },
  {
    id: "pro",
    name: "Pro",
    price: "R$ 99",
    period: "/mês",
    tagline: "Para quem vende todo dia.",
    badge: "Mais escolhido",
    highlight: true,
    features: [
      "Pedidos ilimitados",
      "Checkout Nativo (PIX + Cartão de crédito)",
      "PDV e comanda de mesa",
      "Cupons e programa de fidelidade",
      "Relatórios financeiros",
      "Suporte prioritário",
    ],
  },
  {
    id: "premium",
    name: "Premium",
    price: "R$ 199",
    period: "/mês",
    tagline: "Máximo crescimento e automação.",
    features: [
      "Tudo do Pro",
      "Copiloto de IA e insights diários",
      "Análise de concorrência",
      "Rotas de entrega otimizadas",
      "Automação de WhatsApp (recuperação)",
      "Multi-unidades",
    ],
  },
];

type Step3Data = { plan: PlanId };

function useStep3State(): [Step3Data, (patch: Partial<Step3Data>) => void] {
  const [state, setState] = useState<Step3Data>(() => {
    if (typeof window === "undefined") return { plan: "pro" };
    try {
      const raw = window.sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return { plan: "pro" };
      const parsed = JSON.parse(raw) as Partial<Step3Data>;
      if (parsed.plan === "free" || parsed.plan === "pro" || parsed.plan === "premium") {
        return { plan: parsed.plan };
      }
      return { plan: "pro" };
    } catch {
      return { plan: "pro" };
    }
  });

  const update = (patch: Partial<Step3Data>) => {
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

function WizardPasso3() {
  const navigate = useNavigate();
  const [authChecked, setAuthChecked] = useState(false);
  const [gatesOk, setGatesOk] = useState(false);
  const [data, update] = useStep3State();
  const [submitting, setSubmitting] = useState(false);

  // Auth gate
  useEffect(() => {
    let cancelled = false;
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (cancelled) return;
      if (!user) {
        navigate({
          to: "/auth",
          search: { next: "/cadastrar-loja/novo/passo-3" },
        });
        return;
      }
      setAuthChecked(true);
    });
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  // Steps 1 & 2 gates
  useEffect(() => {
    try {
      const s1 = window.sessionStorage.getItem(STORAGE_KEY_STEP1);
      const s2 = window.sessionStorage.getItem(STORAGE_KEY_STEP2);
      if (!s1) {
        navigate({ to: "/cadastrar-loja/novo" });
        return;
      }
      if (!s2) {
        navigate({ to: "/cadastrar-loja/novo/passo-2" });
        return;
      }
      setGatesOk(true);
    } catch {
      navigate({ to: "/cadastrar-loja/novo" });
    }
  }, [navigate]);

  const selected = useMemo(
    () => PLANS.find((p) => p.id === data.plan) ?? PLANS[1],
    [data.plan],
  );

  const createStoreFn = useServerFn(createStore);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      /* ignore */
    }

    // Recompõe payload dos 3 passos.
    let step1: { name?: string; slug?: string; city?: string } = {};
    let step2:
      | {
          whatsapp?: string;
          cep?: string;
          street?: string;
          number?: string;
          complement?: string;
          neighborhood?: string;
          city?: string;
          state?: string;
        }
      | undefined;
    try {
      step1 = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY_STEP1) ?? "{}");
      step2 = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY_STEP2) ?? "{}");
    } catch {
      toast.error("Dados do cadastro corrompidos. Refaça os passos.");
      setSubmitting(false);
      navigate({ to: "/cadastrar-loja/novo" });
      return;
    }

    if (!step1.name || !step1.slug || !step2 || !step2.whatsapp || !step2.cep) {
      toast.error("Faltam dados dos passos anteriores.");
      setSubmitting(false);
      navigate({ to: "/cadastrar-loja/novo" });
      return;
    }

    try {
      const result = await createStoreFn({
        data: {
          name: step1.name,
          slug: step1.slug,
          city: step1.city ?? "",
          tagline: "",
          plan: data.plan,
          contact: {
            whatsapp: step2.whatsapp!,
            cep: step2.cep!,
            street: step2.street!,
            number: step2.number!,
            complement: step2.complement ?? "",
            neighborhood: step2.neighborhood!,
            city: step2.city!,
            state: step2.state!,
          },
        },
      });

      // Limpa estado do onboarding
      try {
        window.sessionStorage.removeItem(STORAGE_KEY_STEP1);
        window.sessionStorage.removeItem(STORAGE_KEY_STEP2);
        window.sessionStorage.removeItem(STORAGE_KEY);
      } catch {
        /* ignore */
      }

      if (result.alreadyExisted) {
        toast.success("Você já tinha uma loja — abrindo o painel.");
      } else {
        toast.success("Loja criada com sucesso! Bem-vindo ao Balcão Digital 🎉");
      }
      navigate({ to: "/admin", search: { edit: undefined, tab: undefined } });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Não conseguimos criar sua loja. Tente novamente.";
      toast.error(message);
      setSubmitting(false);
    }
  };

  if (!authChecked || !gatesOk) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-neon-pink" />
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-background text-foreground">
      <header className="border-b border-white/10">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4">
          <Link
            to="/cadastrar-loja/novo/passo-2"
            className="flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar
          </Link>
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Sparkles className="h-4 w-4 text-neon-pink" />
            Balcão Digital
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-4xl px-4 pb-28 pt-8">
        {/* Progress */}
        <div className="mb-8">
          <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
            <span className="font-medium text-foreground">Passo 3 de 4</span>
            <span>Plano</span>
          </div>
          <div className="flex gap-1.5">
            <div className="h-1.5 flex-1 rounded-full bg-neon-pink" />
            <div className="h-1.5 flex-1 rounded-full bg-neon-pink" />
            <div className="h-1.5 flex-1 rounded-full bg-neon-pink" />
            <div className="h-1.5 flex-1 rounded-full bg-white/10" />
          </div>
        </div>

        <div className="mb-8 max-w-2xl">
          <h1 className="text-3xl font-bold sm:text-4xl">Escolha o plano ideal</h1>
          <p className="mt-2 text-muted-foreground">
            Todos os planos incluem <span className="font-medium text-foreground">Checkout Nativo</span>{" "}
            (PIX e Cartão direto no site) — nada de fechar pedido no WhatsApp. Muda ou cancela quando
            quiser.
          </p>
        </div>

        <form onSubmit={onSubmit}>
          <fieldset className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <legend className="sr-only">Escolha do plano</legend>
            {PLANS.map((plan) => {
              const isSelected = data.plan === plan.id;
              return (
                <label
                  key={plan.id}
                  htmlFor={`plan-${plan.id}`}
                  className={`relative flex cursor-pointer flex-col rounded-2xl border p-6 transition-all ${
                    isSelected
                      ? "border-neon-pink bg-gradient-to-b from-neon-pink/15 to-transparent shadow-[0_0_50px_-16px_oklch(0.62_0.26_355)]"
                      : plan.highlight
                        ? "border-neon-pink/40 bg-white/[0.03] hover:border-neon-pink/70"
                        : "border-white/10 bg-white/[0.03] hover:border-white/25"
                  } ${plan.highlight && !isSelected ? "md:-translate-y-2" : ""} ${
                    plan.highlight && isSelected ? "md:-translate-y-2" : ""
                  }`}
                >
                  <input
                    id={`plan-${plan.id}`}
                    type="radio"
                    name="plan"
                    value={plan.id}
                    checked={isSelected}
                    onChange={() => update({ plan: plan.id })}
                    className="sr-only"
                  />

                  {plan.badge && (
                    <div className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-neon-pink px-3 py-0.5 text-xs font-semibold text-white">
                      {plan.badge}
                    </div>
                  )}

                  <div className="mb-4 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-xl font-bold">{plan.name}</h3>
                      <p className="text-sm text-muted-foreground">{plan.tagline}</p>
                    </div>
                    <div
                      aria-hidden
                      className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 transition-colors ${
                        isSelected
                          ? "border-neon-pink bg-neon-pink text-white"
                          : "border-white/25 bg-transparent"
                      }`}
                    >
                      {isSelected && <Check className="h-3.5 w-3.5" />}
                    </div>
                  </div>

                  <div className="mb-5 flex items-baseline gap-1">
                    <span className="text-4xl font-bold">{plan.price}</span>
                    <span className="text-sm text-muted-foreground">{plan.period}</span>
                  </div>

                  <ul className="flex-1 space-y-2.5 text-sm">
                    {plan.features.map((f) => {
                      const highlightFeature = /Checkout Nativo/i.test(f);
                      return (
                        <li key={f} className="flex items-start gap-2">
                          {highlightFeature ? (
                            <CreditCard className="mt-0.5 h-4 w-4 shrink-0 text-neon-pink" />
                          ) : (
                            <Check className="mt-0.5 h-4 w-4 shrink-0 text-neon-cyan" />
                          )}
                          <span className={highlightFeature ? "font-medium text-foreground" : ""}>
                            {f}
                          </span>
                        </li>
                      );
                    })}
                  </ul>

                  {isSelected && (
                    <div className="mt-5 inline-flex items-center gap-1.5 self-start rounded-full bg-neon-pink/15 px-3 py-1 text-xs font-semibold text-neon-pink">
                      <Zap className="h-3 w-3" />
                      Selecionado
                    </div>
                  )}
                </label>
              );
            })}
          </fieldset>

          <div className="sticky bottom-4 mt-10">
            <div className="rounded-2xl border border-white/10 bg-background/95 p-4 backdrop-blur sm:p-5">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
                <div className="min-w-0">
                  <p className="text-xs uppercase tracking-wide text-muted-foreground">
                    Plano escolhido
                  </p>
                  <p className="truncate text-base font-semibold">
                    {selected.name} —{" "}
                    <span className="text-neon-pink">
                      {selected.price}
                      <span className="text-xs text-muted-foreground"> {selected.period}</span>
                    </span>
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="group inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-neon-pink px-5 py-3 text-sm font-semibold text-white shadow-[0_0_40px_-8px_oklch(0.62_0.26_355)] transition-all hover:scale-[1.02] disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-muted-foreground disabled:shadow-none sm:px-6 sm:text-base"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Salvando…
                    </>
                  ) : (
                    <>
                      Finalizar cadastro
                      <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                    </>
                  )}
                </button>
              </div>
            </div>
            <p className="mt-3 text-center text-xs text-muted-foreground">
              Sem cartão de crédito para começar no plano Grátis. Você pode trocar de plano quando
              quiser.
            </p>
          </div>
        </form>
      </div>
    </main>
  );
}
