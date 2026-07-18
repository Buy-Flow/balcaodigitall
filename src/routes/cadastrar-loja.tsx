import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Check, Rocket, Sparkles, Store, Zap } from "lucide-react";

export const Route = createFileRoute("/cadastrar-loja")({
  head: () => ({
    meta: [
      { title: "Crie sua loja online grátis — Balcão Digital" },
      {
        name: "description",
        content:
          "Cadastre sua loja em 2 minutos. Cardápio digital, checkout nativo com PIX e cartão, PDV e delivery — tudo em um só lugar. Comece grátis.",
      },
      { property: "og:title", content: "Crie sua loja online grátis — Balcão Digital" },
      {
        property: "og:description",
        content:
          "Cardápio digital, checkout nativo PIX e cartão, PDV e delivery — tudo em um só lugar.",
      },
      { property: "og:type", content: "website" },
    ],
  }),
  component: CadastrarLojaLanding,
});

const PLANS = [
  {
    id: "free",
    name: "Grátis",
    price: "R$ 0",
    period: "para sempre",
    tagline: "Ideal para começar hoje",
    highlight: false,
    features: [
      "Cardápio digital ilimitado",
      "Link exclusivo /loja/sua-marca",
      "Checkout nativo com PIX",
      "Até 50 pedidos/mês",
    ],
  },
  {
    id: "pro",
    name: "Pro",
    price: "R$ 99",
    period: "/mês",
    tagline: "Para quem já vende todo dia",
    highlight: true,
    features: [
      "Pedidos ilimitados",
      "Checkout com PIX e cartão de crédito",
      "PDV e comanda de mesa",
      "Cupons e programa de fidelidade",
      "Suporte prioritário",
    ],
  },
  {
    id: "premium",
    name: "Premium",
    price: "R$ 199",
    period: "/mês",
    tagline: "Máximo crescimento",
    highlight: false,
    features: [
      "Tudo do Pro",
      "Copiloto de IA e insights diários",
      "Análise de concorrência",
      "Rotas de entrega otimizadas",
      "Multi-unidades",
    ],
  },
];

function CadastrarLojaLanding() {
  return (
    <main className="min-h-screen bg-background text-foreground">
      {/* Nav minimal */}
      <header className="border-b border-white/10">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <Link to="/" className="flex items-center gap-2 text-lg font-bold">
            <Sparkles className="h-5 w-5 text-neon-pink" />
            <span>Balcão Digital</span>
          </Link>
          <Link
            to="/auth"
            className="text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            Já tenho conta
          </Link>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden px-4 py-16 sm:py-24">
        <div
          className="pointer-events-none absolute inset-0 opacity-40"
          style={{
            background:
              "radial-gradient(ellipse at top, oklch(0.55 0.28 340 / 0.35), transparent 60%)",
          }}
        />
        <div className="relative mx-auto max-w-3xl text-center">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-4 py-1.5 text-xs font-medium text-neon-pink">
            <Rocket className="h-3.5 w-3.5" />
            Plataforma nova — vagas iniciais grátis
          </div>
          <h1 className="text-balance text-4xl font-bold leading-tight sm:text-6xl">
            Crie sua loja online <span className="text-neon-pink">em 2 minutos</span>
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-balance text-lg text-muted-foreground">
            Cardápio digital, checkout nativo com PIX e cartão, PDV e delivery integrados. Sem taxa
            de setup, sem cartão de crédito no plano grátis.
          </p>
          <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
            <Link
              to="/cadastrar-loja/novo"
              className="group inline-flex w-full items-center justify-center gap-2 rounded-xl bg-neon-pink px-8 py-4 text-base font-semibold text-white shadow-[0_0_40px_-8px_oklch(0.62_0.26_355)] transition-transform hover:scale-[1.02] sm:w-auto"
            >
              Criar minha loja grátis
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
            <a
              href="#planos"
              className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              Ver planos
            </a>
          </div>

          <div className="mt-10 grid grid-cols-3 gap-3 text-center text-xs text-muted-foreground sm:gap-6 sm:text-sm">
            <div className="flex flex-col items-center gap-1">
              <Store className="h-4 w-4 text-neon-cyan" />
              Cardápio ilimitado
            </div>
            <div className="flex flex-col items-center gap-1">
              <Zap className="h-4 w-4 text-neon-cyan" />
              Setup em 2 min
            </div>
            <div className="flex flex-col items-center gap-1">
              <Check className="h-4 w-4 text-neon-cyan" />
              Grátis para começar
            </div>
          </div>
        </div>
      </section>

      {/* Planos */}
      <section id="planos" className="px-4 py-16 sm:py-20">
        <div className="mx-auto max-w-6xl">
          <div className="mb-10 text-center">
            <h2 className="text-3xl font-bold sm:text-4xl">Escolha depois</h2>
            <p className="mt-2 text-muted-foreground">
              Comece no plano grátis. Faz upgrade quando quiser, sem burocracia.
            </p>
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            {PLANS.map((plan) => (
              <div
                key={plan.id}
                className={`relative flex flex-col rounded-2xl border p-6 transition-transform ${
                  plan.highlight
                    ? "border-neon-pink/60 bg-gradient-to-b from-neon-pink/10 to-transparent shadow-[0_0_60px_-20px_oklch(0.62_0.26_355)] md:-translate-y-2"
                    : "border-white/10 bg-white/[0.03]"
                }`}
              >
                {plan.highlight && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-neon-pink px-3 py-0.5 text-xs font-semibold text-white">
                    Mais popular
                  </div>
                )}
                <div className="mb-4">
                  <h3 className="text-xl font-bold">{plan.name}</h3>
                  <p className="text-sm text-muted-foreground">{plan.tagline}</p>
                </div>
                <div className="mb-6 flex items-baseline gap-1">
                  <span className="text-4xl font-bold">{plan.price}</span>
                  <span className="text-sm text-muted-foreground">{plan.period}</span>
                </div>
                <ul className="mb-6 flex-1 space-y-2.5 text-sm">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-neon-cyan" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
                <Link
                  to="/cadastrar-loja/novo"
                  className={`inline-flex items-center justify-center rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors ${
                    plan.highlight
                      ? "bg-neon-pink text-white hover:bg-neon-pink/90"
                      : "border border-white/15 bg-white/[0.04] hover:bg-white/[0.08]"
                  }`}
                >
                  Começar com {plan.name}
                </Link>
              </div>
            ))}
          </div>

          <p className="mt-8 text-center text-xs text-muted-foreground">
            Você pode mudar de plano ou cancelar a qualquer momento.
          </p>
        </div>
      </section>

      {/* CTA final */}
      <section className="border-t border-white/10 px-4 py-14">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-2xl font-bold sm:text-3xl">Pronto pra colocar sua loja no ar?</h2>
          <p className="mt-2 text-muted-foreground">Leva 2 minutos. Zero risco.</p>
          <Link
            to="/cadastrar-loja/novo"
            className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-neon-pink px-8 py-4 text-base font-semibold text-white shadow-[0_0_40px_-8px_oklch(0.62_0.26_355)] transition-transform hover:scale-[1.02]"
          >
            Criar minha loja agora
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>
    </main>
  );
}
