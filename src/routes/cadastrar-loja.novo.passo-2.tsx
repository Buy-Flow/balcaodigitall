import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Loader2, MapPin, Sparkles } from "lucide-react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/cadastrar-loja/novo/passo-2")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Nova loja — Passo 2: Contato e Endereço | Balcão Digital" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: WizardPasso2,
});

const STORAGE_KEY_STEP1 = "wizard-nova-loja-v1";
const STORAGE_KEY = "wizard-nova-loja-v1-step2";

type Step2Data = {
  whatsapp: string; // dígitos apenas
  cep: string; // dígitos apenas
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  city: string;
  state: string;
};

const emptyStep2: Step2Data = {
  whatsapp: "",
  cep: "",
  street: "",
  number: "",
  complement: "",
  neighborhood: "",
  city: "",
  state: "",
};

const step2Schema = z.object({
  whatsapp: z
    .string()
    .regex(/^\d{10,11}$/, "Informe WhatsApp com DDD (10 ou 11 dígitos)"),
  cep: z.string().regex(/^\d{8}$/, "CEP deve ter 8 dígitos"),
  street: z.string().trim().min(2, "Rua obrigatória").max(120),
  number: z.string().trim().min(1, "Número obrigatório").max(10),
  complement: z.string().trim().max(60).optional().or(z.literal("")),
  neighborhood: z.string().trim().min(2, "Bairro obrigatório").max(80),
  city: z.string().trim().min(2, "Cidade obrigatória").max(80),
  state: z.string().trim().length(2, "UF com 2 letras"),
});

function onlyDigits(v: string) {
  return v.replace(/\D+/g, "");
}

function maskPhone(digits: string) {
  const d = digits.slice(0, 11);
  if (d.length === 0) return "";
  if (d.length <= 2) return `(${d}`;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10)
    return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

function maskCep(digits: string) {
  const d = digits.slice(0, 8);
  if (d.length <= 5) return d;
  return `${d.slice(0, 5)}-${d.slice(5)}`;
}

function useStep2State(): [Step2Data, (patch: Partial<Step2Data>) => void] {
  const [state, setState] = useState<Step2Data>(() => {
    if (typeof window === "undefined") return emptyStep2;
    try {
      const raw = window.sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return emptyStep2;
      return { ...emptyStep2, ...(JSON.parse(raw) as Partial<Step2Data>) };
    } catch {
      return emptyStep2;
    }
  });

  const update = (patch: Partial<Step2Data>) => {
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

function WizardPasso2() {
  const navigate = useNavigate();
  const [authChecked, setAuthChecked] = useState(false);
  const [step1Ok, setStep1Ok] = useState(false);
  const [data, update] = useStep2State();
  const [errors, setErrors] = useState<Partial<Record<keyof Step2Data, string>>>({});
  const [cepLoading, setCepLoading] = useState(false);
  const [cepError, setCepError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Auth gate
  useEffect(() => {
    let cancelled = false;
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (cancelled) return;
      if (!user) {
        navigate({
          to: "/auth",
          search: { next: "/cadastrar-loja/novo/passo-2" },
        });
        return;
      }
      setAuthChecked(true);
    });
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  // Step 1 gate — precisa ter passado pelo passo 1
  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(STORAGE_KEY_STEP1);
      if (!raw) {
        navigate({ to: "/cadastrar-loja/novo" });
        return;
      }
      const parsed = JSON.parse(raw) as { name?: string; slug?: string };
      if (!parsed.name || !parsed.slug) {
        navigate({ to: "/cadastrar-loja/novo" });
        return;
      }
      setStep1Ok(true);
    } catch {
      navigate({ to: "/cadastrar-loja/novo" });
    }
  }, [navigate]);

  // ViaCEP auto-fill quando CEP tiver 8 dígitos
  useEffect(() => {
    if (data.cep.length !== 8) return;
    let cancelled = false;
    setCepLoading(true);
    setCepError(null);
    const controller = new AbortController();
    fetch(`https://viacep.com.br/ws/${data.cep}/json/`, {
      signal: controller.signal,
    })
      .then((r) => r.json())
      .then((json: Record<string, string> & { erro?: boolean }) => {
        if (cancelled) return;
        if (json.erro) {
          setCepError("CEP não encontrado");
          return;
        }
        update({
          street: json.logradouro ?? data.street,
          neighborhood: json.bairro ?? data.neighborhood,
          city: json.localidade ?? data.city,
          state: (json.uf ?? data.state).toUpperCase(),
        });
      })
      .catch((err) => {
        if (cancelled || err.name === "AbortError") return;
        setCepError("Falha ao consultar CEP");
      })
      .finally(() => {
        if (!cancelled) setCepLoading(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.cep]);

  const canAdvance = useMemo(() => {
    return (
      !submitting &&
      !cepLoading &&
      step2Schema.safeParse(data).success
    );
  }, [data, submitting, cepLoading]);

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    const parsed = step2Schema.safeParse(data);
    if (!parsed.success) {
      const map: Partial<Record<keyof Step2Data, string>> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof Step2Data;
        if (!map[key]) map[key] = issue.message;
      }
      setErrors(map);
      return;
    }
    setSubmitting(true);
    // Micro-passo 2: apenas persiste. Passo 3 virá no próximo micro-passo.
    window.setTimeout(() => {
      setSubmitting(false);
      alert(
        "Passo 2 salvo com sucesso.\n\nO Passo 3 (plano) será construído no próximo micro-passo do protocolo.",
      );
    }, 300);
  };

  if (!authChecked || !step1Ok) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-neon-pink" />
      </div>
    );
  }

  const inputBase =
    "w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 py-3 text-base outline-none transition-colors placeholder:text-muted-foreground focus:border-neon-pink";
  const inputError = "border-neon-pink/60";

  return (
    <main className="min-h-screen bg-background text-foreground">
      <header className="border-b border-white/10">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-4">
          <Link
            to="/cadastrar-loja/novo"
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

      <div className="mx-auto max-w-2xl px-4 pb-24 pt-8">
        {/* Progress */}
        <div className="mb-8">
          <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
            <span className="font-medium text-foreground">Passo 2 de 4</span>
            <span>Contato e endereço</span>
          </div>
          <div className="flex gap-1.5">
            <div className="h-1.5 flex-1 rounded-full bg-neon-pink" />
            <div className="h-1.5 flex-1 rounded-full bg-neon-pink" />
            <div className="h-1.5 flex-1 rounded-full bg-white/10" />
            <div className="h-1.5 flex-1 rounded-full bg-white/10" />
          </div>
        </div>

        <h1 className="text-3xl font-bold">Como o cliente vai te encontrar?</h1>
        <p className="mt-2 text-muted-foreground">
          WhatsApp para contato e suporte, e o endereço base da sua loja. Você ajusta depois.
        </p>

        <form onSubmit={onSubmit} className="mt-8 space-y-6">
          {/* WhatsApp */}
          <div>
            <label htmlFor="wpp" className="mb-1.5 block text-sm font-medium">
              WhatsApp de contato <span className="text-neon-pink">*</span>
            </label>
            <input
              id="wpp"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              placeholder="(11) 98888-7777"
              value={maskPhone(data.whatsapp)}
              onChange={(e) =>
                update({ whatsapp: onlyDigits(e.target.value).slice(0, 11) })
              }
              className={`${inputBase} ${errors.whatsapp ? inputError : ""}`}
            />
            {errors.whatsapp && (
              <p className="mt-1.5 text-sm text-neon-pink">{errors.whatsapp}</p>
            )}
          </div>

          {/* CEP */}
          <div>
            <label htmlFor="cep" className="mb-1.5 block text-sm font-medium">
              CEP <span className="text-neon-pink">*</span>
            </label>
            <div
              className={`flex items-center rounded-xl border bg-white/[0.04] transition-colors focus-within:border-neon-pink ${
                errors.cep || cepError ? "border-neon-pink/60" : "border-white/15"
              }`}
            >
              <MapPin className="ml-4 h-4 w-4 shrink-0 text-muted-foreground" />
              <input
                id="cep"
                type="tel"
                inputMode="numeric"
                autoComplete="postal-code"
                placeholder="00000-000"
                value={maskCep(data.cep)}
                onChange={(e) =>
                  update({ cep: onlyDigits(e.target.value).slice(0, 8) })
                }
                className="min-w-0 flex-1 bg-transparent py-3 pl-3 pr-3 text-base outline-none placeholder:text-muted-foreground"
              />
              <div className="flex w-9 items-center justify-center pr-3">
                {cepLoading && (
                  <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                )}
              </div>
            </div>
            {(errors.cep || cepError) && (
              <p className="mt-1.5 text-sm text-neon-pink">
                {errors.cep ?? cepError}
              </p>
            )}
            {!errors.cep && !cepError && (
              <p className="mt-1.5 text-sm text-muted-foreground">
                Preenchemos rua, bairro, cidade e UF automaticamente.
              </p>
            )}
          </div>

          {/* Rua + Número */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_120px]">
            <div>
              <label htmlFor="street" className="mb-1.5 block text-sm font-medium">
                Rua <span className="text-neon-pink">*</span>
              </label>
              <input
                id="street"
                type="text"
                autoComplete="address-line1"
                maxLength={120}
                value={data.street}
                onChange={(e) => update({ street: e.target.value })}
                placeholder="Ex: Av. Paulista"
                className={`${inputBase} ${errors.street ? inputError : ""}`}
              />
              {errors.street && (
                <p className="mt-1.5 text-sm text-neon-pink">{errors.street}</p>
              )}
            </div>
            <div>
              <label htmlFor="number" className="mb-1.5 block text-sm font-medium">
                Nº <span className="text-neon-pink">*</span>
              </label>
              <input
                id="number"
                type="text"
                inputMode="numeric"
                autoComplete="address-line2"
                maxLength={10}
                value={data.number}
                onChange={(e) => update({ number: e.target.value })}
                placeholder="123"
                className={`${inputBase} ${errors.number ? inputError : ""}`}
              />
              {errors.number && (
                <p className="mt-1.5 text-sm text-neon-pink">{errors.number}</p>
              )}
            </div>
          </div>

          {/* Complemento */}
          <div>
            <label htmlFor="comp" className="mb-1.5 block text-sm font-medium">
              Complemento <span className="text-muted-foreground">(opcional)</span>
            </label>
            <input
              id="comp"
              type="text"
              maxLength={60}
              value={data.complement}
              onChange={(e) => update({ complement: e.target.value })}
              placeholder="Sala, loja, andar..."
              className={inputBase}
            />
          </div>

          {/* Bairro */}
          <div>
            <label
              htmlFor="neighborhood"
              className="mb-1.5 block text-sm font-medium"
            >
              Bairro <span className="text-neon-pink">*</span>
            </label>
            <input
              id="neighborhood"
              type="text"
              autoComplete="address-level3"
              maxLength={80}
              value={data.neighborhood}
              onChange={(e) => update({ neighborhood: e.target.value })}
              placeholder="Ex: Bela Vista"
              className={`${inputBase} ${errors.neighborhood ? inputError : ""}`}
            />
            {errors.neighborhood && (
              <p className="mt-1.5 text-sm text-neon-pink">{errors.neighborhood}</p>
            )}
          </div>

          {/* Cidade + UF */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_100px]">
            <div>
              <label htmlFor="city" className="mb-1.5 block text-sm font-medium">
                Cidade <span className="text-neon-pink">*</span>
              </label>
              <input
                id="city"
                type="text"
                autoComplete="address-level2"
                maxLength={80}
                value={data.city}
                onChange={(e) => update({ city: e.target.value })}
                placeholder="Ex: São Paulo"
                className={`${inputBase} ${errors.city ? inputError : ""}`}
              />
              {errors.city && (
                <p className="mt-1.5 text-sm text-neon-pink">{errors.city}</p>
              )}
            </div>
            <div>
              <label htmlFor="state" className="mb-1.5 block text-sm font-medium">
                UF <span className="text-neon-pink">*</span>
              </label>
              <input
                id="state"
                type="text"
                autoComplete="address-level1"
                maxLength={2}
                value={data.state}
                onChange={(e) =>
                  update({
                    state: e.target.value.toUpperCase().replace(/[^A-Z]/g, ""),
                  })
                }
                placeholder="SP"
                className={`${inputBase} uppercase ${
                  errors.state ? inputError : ""
                }`}
              />
              {errors.state && (
                <p className="mt-1.5 text-sm text-neon-pink">{errors.state}</p>
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={!canAdvance}
            className="group inline-flex w-full items-center justify-center gap-2 rounded-xl bg-neon-pink px-6 py-4 text-base font-semibold text-white shadow-[0_0_40px_-8px_oklch(0.62_0.26_355)] transition-all hover:scale-[1.01] disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-muted-foreground disabled:shadow-none"
          >
            {submitting || cepLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {cepLoading ? "Buscando CEP…" : "Salvando…"}
              </>
            ) : (
              <>
                Continuar para plano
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
