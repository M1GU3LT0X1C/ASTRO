"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { buscarMe, garantirOng, garantirTutor } from "@/lib/perfil";
import { acordarServidor } from "@/lib/api";
import { alerta } from "@/lib/alerta";
import { traduzirErroAuth } from "@/lib/errosAuth";
import type { User } from "@supabase/supabase-js";

type PerfilOpcao = "explorador" | "guardiao" | "base-estelar" | "estacao";

type ComplementoCadastro = {
  documento: string;
  cep: string;
  crmv?: string;
};

const UFS_BRASIL = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO",
  "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI",
  "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
] as const;

function validarCPF(valor: string): boolean {
  const cpf = valor.replace(/\D/g, "");
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  let soma = 0;
  for (let i = 0; i < 9; i++) soma += Number(cpf[i]) * (10 - i);
  let resto = (soma * 10) % 11;
  if (resto === 10) resto = 0;
  if (resto !== Number(cpf[9])) return false;
  soma = 0;
  for (let i = 0; i < 10; i++) soma += Number(cpf[i]) * (11 - i);
  resto = (soma * 10) % 11;
  if (resto === 10) resto = 0;
  return resto === Number(cpf[10]);
}

function validarCNPJ(valor: string): boolean {
  const cnpj = valor.replace(/\D/g, "");
  if (cnpj.length !== 14 || /^(\d)\1{13}$/.test(cnpj)) return false;
  const calc = (base: string, pesos: number[]) => {
    const soma = pesos.reduce((acc, p, i) => acc + Number(base[i]) * p, 0);
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  const p1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const p2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  return calc(cnpj.slice(0, 12), p1) === Number(cnpj[12]) && calc(cnpj.slice(0, 13), p2) === Number(cnpj[13]);
}

function validarCRMV(valor: string): boolean {
  const limpo = valor.trim().toUpperCase();
  return /^\d{3,7}(-?PJ)?$/.test(limpo) && !/^0+$/.test(limpo.replace(/\D/g, ""));
}

function maskCPF(v: string) {
  return v.replace(/\D/g, "").slice(0, 11)
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d{1,2})$/, "$1-$2");
}

function maskCNPJ(v: string) {
  return v.replace(/\D/g, "").slice(0, 14)
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d)/, "$1-$2");
}

function maskCEP(v: string) {
  return v.replace(/\D/g, "").slice(0, 8).replace(/(\d{5})(\d)/, "$1-$2");
}

function maskCRMV(v: string) {
  const limpo = v.toUpperCase().replace(/[^0-9PJ-]/g, "");
  const numeros = limpo.replace(/\D/g, "").slice(0, 7);
  const temPJ = limpo.includes("P") || limpo.includes("J");
  return numeros ? `${numeros}${temPJ ? "-PJ" : ""}` : "";
}

const OPCOES_PERFIL: {
  id: PerfilOpcao;
  titulo: string;
  subtitulo: string;
  icone: string;
}[] = [
  {
    id: "explorador",
    titulo: "Explorador",
    subtitulo: "Tutor / Adotante — Adotar pets e encontrar clínicas",
    icone: "/cadastro/explorador-rosa.svg",
  },
  {
    id: "guardiao",
    titulo: "Guardião de Órbita",
    subtitulo: "Protetor Independente — Resgates e lares temporários",
    icone: "/cadastro/guardiao-rosa.svg",
  },
  {
    id: "base-estelar",
    titulo: "Base Estelar",
    subtitulo: "ONG / Abrigo — Cadastrar pets e gerenciar abrigo",
    icone: "/cadastro/base-estelar-rosa.svg",
  },
  {
    id: "estacao",
    titulo: "Estação de Cuidado",
    subtitulo: "Clínica / Vet — Serviços veterinários e cupons",
    icone: "/cadastro/estacao-rosa.svg",
  },
];

function lerCookie(nome: string): string | null {
  if (typeof document === "undefined") return null;
  const escaped = nome.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${escaped}=([^;]+)`));
  return match ? decodeURIComponent(match[1]) : null;
}

function limparCookie(nome: string) {
  if (typeof document === "undefined") return;
  document.cookie = `${nome}=; path=/; max-age=0; SameSite=Lax`;
}

function lerCookiePerfil(): string | null {
  return lerCookie("astro_perfil_pendente");
}

function limparCookiePerfil() {
  limparCookie("astro_perfil_pendente");
}

function limparEstadoAuxiliarGoogle() {
  localStorage.removeItem("astro_google_login");
  localStorage.removeItem("astro_origem_google");
  localStorage.removeItem("astro_perfil_pendente");
  localStorage.removeItem("temp_ong_nome");
  limparCookiePerfil();
  limparCookie("astro_origem_google");
}

function tokenTemAmrRecovery(accessToken?: string): boolean {
  if (!accessToken) return false;
  try {
    const partes = accessToken.split(".");
    if (partes.length < 2) return false;
    const base64 = partes[1].replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(base64));
    if (Array.isArray(payload?.amr)) {
      return payload.amr.some(
        (item: { method?: string } | string) =>
          (typeof item === "string" && (item === "recovery" || item === "otp")) ||
          (typeof item === "object" &&
            item !== null &&
            (item.method === "recovery" || item.method === "otp"))
      );
    }
  } catch {
    // ignora erro de decode
  }
  return false;
}

async function aguardarUsuarioSessao(): Promise<{ user: User | null; recuperacao: boolean }> {
  let recuperacao = false;

  if (typeof window !== "undefined") {
    const params = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    if (
      params.get("reset") === "true" ||
      params.get("type") === "recovery" ||
      hashParams.get("type") === "recovery" ||
      lerCookie("astro_reset_pendente") === "true"
    ) {
      recuperacao = true;
    }

    const tokenHash = params.get("token_hash");
    const tipoOtp = params.get("type");
    if (tokenHash && tipoOtp === "recovery") {
      recuperacao = true;
      const verificado = await supabase.auth
        .verifyOtp({ token_hash: tokenHash, type: "recovery" })
        .catch(() => null);
      if (verificado?.data?.session?.user) {
        return { user: verificado.data.session.user, recuperacao: true };
      }
    }

    const resetPendente = localStorage.getItem("astro_reset_pendente");
    const googleLogin = localStorage.getItem("astro_google_login");
    const perfilPendente = localStorage.getItem("astro_perfil_pendente") || lerCookiePerfil();
    if (resetPendente && !googleLogin && !perfilPendente) {
      const ts = Number(resetPendente);
      if (!Number.isNaN(ts) && Date.now() - ts < 60 * 60 * 1000) {
        recuperacao = true;
      } else {
        localStorage.removeItem("astro_reset_pendente");
      }
    }
  }

  const inicial = await supabase.auth.getSession();
  if (inicial.data.session?.user) {
    if (tokenTemAmrRecovery(inicial.data.session.access_token)) {
      recuperacao = true;
    }
    return { user: inicial.data.session.user, recuperacao };
  }

  if (typeof window !== "undefined") {
    const code = new URLSearchParams(window.location.search).get("code");
    if (code) {
      const trocado = await supabase.auth.exchangeCodeForSession(code).catch(() => null);
      if (trocado?.data?.session?.user) {
        if (tokenTemAmrRecovery(trocado.data.session.access_token)) {
          recuperacao = true;
        }
        return { user: trocado.data.session.user, recuperacao };
      }
    }
  }

  return new Promise((resolve) => {
    let finalizado = false;
    const finalizar = (user: User | null) => {
      if (finalizado) return;
      finalizado = true;
      clearInterval(intervalo);
      clearTimeout(limite);
      subscription.unsubscribe();
      resolve({ user, recuperacao });
    };

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((evento, session) => {
      if (evento === "PASSWORD_RECOVERY" || tokenTemAmrRecovery(session?.access_token)) {
        recuperacao = true;
      }
      if (session?.user) {
        finalizar(session.user);
      }
    });

    const intervalo = setInterval(async () => {
      const { data } = await supabase.auth.getSession();
      if (data.session?.user) {
        if (tokenTemAmrRecovery(data.session.access_token)) {
          recuperacao = true;
        }
        finalizar(data.session.user);
      }
    }, 400);

    const limite = setTimeout(async () => {
      const { data } = await supabase.auth.getSession();
      if (tokenTemAmrRecovery(data.session?.access_token)) {
        recuperacao = true;
      }
      finalizar(data.session?.user ?? null);
    }, 5500);
  });
}

export default function CallbackPage() {
  const router = useRouter();
  const iniciou = useRef(false);
  const [usuarioAguardandoPerfil, setUsuarioAguardandoPerfil] = useState<User | null>(null);
  const [finalizandoEscolha, setFinalizandoEscolha] = useState(false);

  // Etapa obrigatória de complemento (CPF/CNPJ, CEP e CRMV para clínicas) ao criar conta com Google
  const [etapaComplemento, setEtapaComplemento] = useState<{
    user: User;
    perfil: PerfilOpcao;
  } | null>(null);
  const [docInput, setDocInput] = useState("");
  const [cepInput, setCepInput] = useState("");
  const [crmvUfInput, setCrmvUfInput] = useState("SP");
  const [crmvNumInput, setCrmvNumInput] = useState("");
  const [salvandoComplemento, setSalvandoComplemento] = useState(false);

  function abrirComplemento(user: User, perfil: PerfilOpcao) {
    let docInicial = (user.user_metadata?.documento as string | undefined) || "";
    let cepInicial = (user.user_metadata?.cep as string | undefined) || "";
    let ufInicial = "SP";
    let numInicial = "";

    try {
      const rascunhoBruto = sessionStorage.getItem("astro_google_rascunho");
      if (rascunhoBruto) {
        const rascunho = JSON.parse(rascunhoBruto) as {
          documento?: string;
          cep?: string;
          crmvUf?: string;
          crmvNumero?: string;
        };
        if (!docInicial && rascunho.documento) docInicial = rascunho.documento;
        if (!cepInicial && rascunho.cep) cepInicial = rascunho.cep;
        if (rascunho.crmvUf) ufInicial = rascunho.crmvUf;
        if (rascunho.crmvNumero) numInicial = rascunho.crmvNumero;
      }
    } catch {
      // ignora erro de leitura
    }

    setDocInput(docInicial);
    setCepInput(cepInicial);
    setCrmvUfInput(ufInicial);
    setCrmvNumInput(numInicial);
    setUsuarioAguardandoPerfil(null);
    setFinalizandoEscolha(false);
    setEtapaComplemento({ user, perfil });
  }

  async function finalizarComPerfil(
    user: User,
    perfilEscolhido: string,
    complemento?: ComplementoCadastro
  ) {
    const MSG_ESPERA = "O servidor está iniciando, isso pode levar até 2 minutos.";
    alerta.carregando("Entrando...");
    const aviso = setTimeout(() => alerta.carregando("Entrando...", MSG_ESPERA), 3000);

    const origemGoogle =
      localStorage.getItem("astro_origem_google") || lerCookie("astro_origem_google");
    const nomeOngTemp = localStorage.getItem("temp_ong_nome");
    const nomePessoa =
      user.user_metadata?.full_name ||
      user.user_metadata?.name ||
      user.user_metadata?.nome ||
      user.email?.split("@")[0] ||
      "Explorador";

    const ehExplorador = perfilEscolhido === "explorador";

    // Consulta o perfil real já cadastrado no banco para impedir múltiplas contas/perfis com o mesmo e-mail.
    const me = await buscarMe({ timeoutMs: 6000 }).catch(() => null);
    const jaEhExplorador = Boolean(me && (me.tutor || me.tipo === "EXPLORADOR") && !me.ong);
    const jaEhOng = Boolean(me && (me.ong || (me.tipo && me.tipo !== "EXPLORADOR")));
    const jaPossuiConta = jaEhExplorador || jaEhOng;

    if (origemGoogle === "cadastro" && jaPossuiConta) {
      clearTimeout(aviso);
      alerta.fechar();
      limparEstadoAuxiliarGoogle();
      await supabase.auth.signOut().catch(() => null);
      await alerta.erro(
        "E-mail já utilizado",
        "Este e-mail já está vinculado a uma conta no Astro. Só é permitido criar uma única conta por e-mail. Faça login com a conta existente."
      );
      router.replace("/login");
      return;
    }

    if (ehExplorador && jaEhOng) {
      clearTimeout(aviso);
      alerta.fechar();
      const perfilReal =
        me?.tipo === "ESTACAO" || me?.ong?.tipoPerfil === "estacao"
          ? "estacao"
          : me?.ong?.tipoPerfil ||
            (user.user_metadata?.perfil && user.user_metadata.perfil !== "explorador"
              ? String(user.user_metadata.perfil)
              : "ong");
      limparEstadoAuxiliarGoogle();
      localStorage.setItem("ultimo_user_id", user.id);
      localStorage.setItem("pessoa_nome", nomePessoa);
      localStorage.setItem("tipo_usuario", perfilReal);
      localStorage.setItem("ong_nome", me?.ong?.nomeOrganizacao || nomePessoa || "Minha ONG");
      await alerta.aviso(
        "E-mail já cadastrado em outro perfil",
        "Este e-mail já possui uma conta institucional/clínica. Só é permitida uma conta por e-mail; redirecionando para o seu painel."
      );
      router.replace(perfilReal === "estacao" ? "/dashboard-clinica" : "/dashboard");
      return;
    }

    if (!ehExplorador && jaEhExplorador) {
      clearTimeout(aviso);
      alerta.fechar();
      limparEstadoAuxiliarGoogle();
      localStorage.setItem("ultimo_user_id", user.id);
      localStorage.setItem("pessoa_nome", nomePessoa);
      localStorage.setItem("tipo_usuario", "explorador");
      await alerta.aviso(
        "E-mail já cadastrado em outro perfil",
        "Este e-mail já possui uma conta de Explorador. Só é permitida uma conta por e-mail; redirecionando para o seu painel."
      );
      router.replace("/dashboard-explorador");
      return;
    }

    const docExistente =
      complemento?.documento || (user.user_metadata?.documento as string | undefined) || "";
    const cepExistente =
      complemento?.cep || (user.user_metadata?.cep as string | undefined) || "";
    const crmvExistente =
      complemento?.crmv || (user.user_metadata?.crmv as string | undefined) || "";

    const precisaComplemento =
      !jaPossuiConta &&
      (!docExistente.trim() ||
        !cepExistente.trim() ||
        (perfilEscolhido === "estacao" && !crmvExistente.trim()));

    if (precisaComplemento) {
      clearTimeout(aviso);
      alerta.fechar();
      const perfilValido: PerfilOpcao =
        perfilEscolhido === "guardiao" ||
        perfilEscolhido === "base-estelar" ||
        perfilEscolhido === "estacao"
          ? perfilEscolhido
          : "explorador";
      abrirComplemento(user, perfilValido);
      return;
    }

    await supabase.auth
      .updateUser({
        data: {
          perfil: perfilEscolhido,
          nome: nomePessoa,
          ...(docExistente && { documento: docExistente }),
          ...(cepExistente && { cep: cepExistente }),
          ...(crmvExistente && { crmv: crmvExistente }),
        },
      })
      .catch(() => null);

    try {
      sessionStorage.removeItem("astro_google_rascunho");
    } catch {
      // ignora
    }

    try {
      if (ehExplorador) {
        if (!jaEhExplorador) {
          await garantirTutor(nomePessoa, { timeoutMs: 5000 });
        }
      } else if (!jaEhOng) {
        await garantirOng(nomeOngTemp || nomePessoa || "Minha ONG", perfilEscolhido, { timeoutMs: 5000 });
      }
    } catch {
      // Se o back estiver dormindo, prossegue para o painel escolhido
    } finally {
      clearTimeout(aviso);
      alerta.fechar();
    }

    limparEstadoAuxiliarGoogle();
    localStorage.setItem("ultimo_user_id", user.id);
    localStorage.setItem("pessoa_nome", nomePessoa);
    if (user.user_metadata?.avatar_url) {
      localStorage.setItem("ong_foto", user.user_metadata.avatar_url);
    }

    if (ehExplorador) {
      localStorage.setItem("tipo_usuario", "explorador");
      router.replace("/dashboard-explorador");
    } else {
      const ehClinica =
        perfilEscolhido === "estacao" ||
        me?.tipo === "ESTACAO" ||
        me?.ong?.tipoPerfil === "estacao";
      localStorage.setItem("tipo_usuario", ehClinica ? "estacao" : perfilEscolhido);
      localStorage.setItem("ong_nome", me?.ong?.nomeOrganizacao || nomeOngTemp || nomePessoa || "Minha ONG");
      router.replace(ehClinica ? "/dashboard-clinica" : "/dashboard");
    }
  }

  useEffect(() => {
    if (iniciou.current) return;
    iniciou.current = true;

    acordarServidor();

    const MSG_ESPERA = "O servidor está iniciando, isso pode levar até 2 minutos.";
    alerta.carregando("Entrando...");
    const aviso = setTimeout(() => alerta.carregando("Entrando...", MSG_ESPERA), 3000);

    async function concluir() {
      if (typeof window !== "undefined") {
        const params = new URLSearchParams(window.location.search);
        const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
        const erroOAuth =
          params.get("error_description") ||
          hashParams.get("error_description") ||
          params.get("error") ||
          hashParams.get("error");

        if (erroOAuth) {
          clearTimeout(aviso);
          alerta.fechar();
          limparEstadoAuxiliarGoogle();
          await alerta.erro("Não foi possível concluir a autenticação", traduzirErroAuth(erroOAuth));
          router.replace("/login");
          return;
        }
      }

      const { user, recuperacao } = await aguardarUsuarioSessao();

      if (recuperacao) {
        clearTimeout(aviso);
        alerta.fechar();
        router.replace("/recuperar-senha?reset=true");
        return;
      }

      if (!user) {
        clearTimeout(aviso);
        alerta.fechar();
        limparEstadoAuxiliarGoogle();
        router.replace("/login");
        return;
      }

      localStorage.removeItem("astro_google_login");
      localStorage.removeItem("astro_reset_pendente");
      limparCookie("astro_reset_pendente");

      const perfilPendente =
        localStorage.getItem("astro_perfil_pendente") || lerCookiePerfil();

      if (perfilPendente) {
        clearTimeout(aviso);
        await finalizarComPerfil(user, perfilPendente);
        return;
      }

      const perfilMeta = user.user_metadata?.perfil as string | undefined;
      const origemGoogle =
        localStorage.getItem("astro_origem_google") || lerCookie("astro_origem_google");

      if (perfilMeta && origemGoogle !== "cadastro") {
        clearTimeout(aviso);
        alerta.fechar();
        limparEstadoAuxiliarGoogle();
        localStorage.setItem("ultimo_user_id", user.id);
        localStorage.setItem("tipo_usuario", perfilMeta);
        if (perfilMeta === "explorador") {
          router.replace("/dashboard-explorador");
        } else if (perfilMeta === "estacao") {
          router.replace("/dashboard-clinica");
        } else {
          router.replace("/dashboard");
        }
        return;
      }

      // Verifica se a conta já possui perfil cadastrado antes de perguntar qual perfil escolher
      const me = await buscarMe({ timeoutMs: 6000 }).catch(() => null);
      if (me && (me.tutor || me.tipo === "EXPLORADOR") && !me.ong) {
        clearTimeout(aviso);
        alerta.fechar();
        localStorage.setItem("tipo_usuario", "explorador");
        router.replace("/dashboard-explorador");
        return;
      }
      if (me && (me.ong || (me.tipo && me.tipo !== "EXPLORADOR"))) {
        clearTimeout(aviso);
        alerta.fechar();
        const ehClinica = me.tipo === "ESTACAO" || me.ong?.tipoPerfil === "estacao";
        localStorage.setItem("tipo_usuario", ehClinica ? "estacao" : me.ong?.tipoPerfil || "ong");
        if (me.ong?.nomeOrganizacao) {
          localStorage.setItem("ong_nome", me.ong.nomeOrganizacao);
        }
        router.replace(ehClinica ? "/dashboard-clinica" : "/dashboard");
        return;
      }

      // Conta nova sem perfil pré-selecionado: pergunta qual perfil deseja criar
      clearTimeout(aviso);
      alerta.fechar();
      setUsuarioAguardandoPerfil(user);
    }

    concluir().finally(() => clearTimeout(aviso));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  async function enviarComplemento(e: React.FormEvent) {
    e.preventDefault();
    if (!etapaComplemento || salvandoComplemento) return;
    const { user, perfil } = etapaComplemento;
    const ehPessoaFisica = perfil === "explorador" || perfil === "guardiao";
    const ehOng = perfil === "base-estelar";
    const ehEstacao = perfil === "estacao";

    const docDigitos = docInput.replace(/\D/g, "");
    const docValido = ehPessoaFisica
      ? validarCPF(docDigitos)
      : ehOng
      ? validarCNPJ(docDigitos)
      : docDigitos.length <= 11
      ? validarCPF(docDigitos)
      : validarCNPJ(docDigitos);

    if (!docValido) {
      alerta.aviso(
        ehPessoaFisica ? "CPF inválido" : ehOng ? "CNPJ inválido" : "CPF/CNPJ inválido",
        ehPessoaFisica
          ? "Informe um CPF válido com 11 dígitos."
          : ehOng
          ? "Informe um CNPJ válido com 14 dígitos."
          : "Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido."
      );
      return;
    }

    const cepDigitos = cepInput.replace(/\D/g, "");
    if (cepDigitos.length !== 8) {
      alerta.aviso("CEP inválido", "Informe um CEP válido com 8 dígitos.");
      return;
    }

    if (ehEstacao && (!crmvUfInput || !validarCRMV(crmvNumInput))) {
      alerta.aviso(
        "CRMV obrigatório",
        "Informe a UF e o número do CRMV da clínica (ex.: 12345 ou 12345-PJ)."
      );
      return;
    }

    setSalvandoComplemento(true);
    try {
      // Valida CEP rapidamente via BrasilAPI (timeout curto, não bloqueia se a API externa oscilar)
      try {
        const resCep = await fetch(`https://brasilapi.com.br/api/cep/v1/${cepDigitos}`, {
          signal: AbortSignal.timeout(4500),
        });
        if (resCep.status === 404) {
          alerta.aviso("CEP não encontrado", "Verifique os 8 dígitos do CEP informado.");
          setSalvandoComplemento(false);
          return;
        }
      } catch {
        // segue com o CEP validado localmente se a BrasilAPI oscilar
      }

      if ((ehOng || (ehEstacao && docDigitos.length === 14)) && docDigitos.length === 14) {
        try {
          const resCnpj = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${docDigitos}`, {
            signal: AbortSignal.timeout(4500),
          });
          if (resCnpj.status === 404) {
            alerta.aviso("CNPJ não encontrado", "CNPJ não localizado na Receita Federal.");
            setSalvandoComplemento(false);
            return;
          }
        } catch {
          // segue se a BrasilAPI oscilar
        }
      }

      const crmvFormatado = ehEstacao ? `CRMV-${crmvUfInput} ${crmvNumInput.trim()}` : undefined;
      await finalizarComPerfil(user, perfil, {
        documento: docInput,
        cep: cepInput,
        ...(crmvFormatado && { crmv: crmvFormatado }),
      });
    } finally {
      setSalvandoComplemento(false);
    }
  }

  if (etapaComplemento) {
    const { perfil } = etapaComplemento;
    const ehPessoaFisica = perfil === "explorador" || perfil === "guardiao";
    const ehOng = perfil === "base-estelar";
    const ehEstacao = perfil === "estacao";
    const tituloPerfil = OPCOES_PERFIL.find((o) => o.id === perfil)?.titulo || "Astro";

    return (
      <main
        style={{
          minHeight: "100dvh",
          background: "#160877",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px",
          color: "#ffffff",
        }}
      >
        <form
          onSubmit={enviarComplemento}
          style={{
            width: "100%",
            maxWidth: "430px",
            background: "#ffffff",
            color: "#160877",
            borderRadius: "24px",
            padding: "28px 24px",
            display: "flex",
            flexDirection: "column",
            gap: "14px",
            boxShadow: "0 18px 40px rgba(0,0,0,0.28)",
          }}
        >
          <div>
            <span
              style={{
                display: "inline-block",
                fontSize: "11px",
                fontWeight: 800,
                textTransform: "uppercase",
                letterSpacing: "0.04em",
                color: "#e63d68",
                marginBottom: "4px",
              }}
            >
              Cadastro com Google · {tituloPerfil}
            </span>
            <h1 style={{ margin: 0, fontSize: "21px", fontWeight: 800 }}>
              Complete seus dados obrigatórios
            </h1>
            <p style={{ margin: "6px 0 0", fontSize: "13px", color: "#5f577f" }}>
              Precisamos dessas informações para validar sua conta e localizar pets e clínicas perto de você.
            </p>
          </div>

          <label style={{ display: "flex", flexDirection: "column", gap: "6px", fontSize: "13px", fontWeight: 700 }}>
            <span>
              {ehPessoaFisica
                ? "CPF *"
                : ehOng
                ? "CNPJ *"
                : "CNPJ ou CPF *"}
            </span>
            <input
              type="text"
              required
              placeholder={
                ehPessoaFisica
                  ? "000.000.000-00"
                  : ehOng
                  ? "00.000.000/0000-00"
                  : "CNPJ ou CPF"
              }
              value={docInput}
              onChange={(e) => {
                const limpo = e.target.value.replace(/\D/g, "");
                if (ehOng) setDocInput(maskCNPJ(limpo));
                else if (ehEstacao) setDocInput(limpo.length <= 11 ? maskCPF(limpo) : maskCNPJ(limpo));
                else setDocInput(maskCPF(limpo));
              }}
              style={{
                height: "44px",
                padding: "0 14px",
                borderRadius: "12px",
                border: "1.5px solid #d5d0e6",
                fontSize: "14px",
                color: "#160877",
              }}
            />
          </label>

          {ehEstacao && (
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <span style={{ fontSize: "13px", fontWeight: 700 }}>CRMV da Clínica / Vet *</span>
              <div style={{ display: "flex", gap: "10px" }}>
                <select
                  aria-label="UF do CRMV"
                  value={crmvUfInput}
                  onChange={(e) => setCrmvUfInput(e.target.value)}
                  style={{
                    height: "44px",
                    padding: "0 10px",
                    borderRadius: "12px",
                    border: "1.5px solid #d5d0e6",
                    fontSize: "13.5px",
                    fontWeight: 700,
                    color: "#160877",
                    background: "#f8f6ff",
                  }}
                >
                  {UFS_BRASIL.map((uf) => (
                    <option key={uf} value={uf}>
                      CRMV-{uf}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  placeholder="Nº CRMV (ex: 12345 ou 12345-PJ)"
                  value={crmvNumInput}
                  onChange={(e) => setCrmvNumInput(maskCRMV(e.target.value))}
                  style={{
                    flex: 1,
                    height: "44px",
                    padding: "0 14px",
                    borderRadius: "12px",
                    border: "1.5px solid #d5d0e6",
                    fontSize: "14px",
                    color: "#160877",
                  }}
                />
              </div>
            </div>
          )}

          <label style={{ display: "flex", flexDirection: "column", gap: "6px", fontSize: "13px", fontWeight: 700 }}>
            <span>CEP *</span>
            <input
              type="text"
              required
              placeholder="00000-000"
              value={cepInput}
              onChange={(e) => setCepInput(maskCEP(e.target.value))}
              style={{
                height: "44px",
                padding: "0 14px",
                borderRadius: "12px",
                border: "1.5px solid #d5d0e6",
                fontSize: "14px",
                color: "#160877",
              }}
            />
          </label>

          <button
            type="submit"
            disabled={salvandoComplemento}
            style={{
              height: "46px",
              marginTop: "6px",
              borderRadius: "999px",
              border: "none",
              background: "#e63d68",
              color: "#ffffff",
              fontSize: "15px",
              fontWeight: 800,
              cursor: salvandoComplemento ? "wait" : "pointer",
            }}
          >
            {salvandoComplemento ? "Concluindo cadastro..." : "Concluir cadastro"}
          </button>

          <button
            type="button"
            disabled={salvandoComplemento}
            onClick={async () => {
              limparEstadoAuxiliarGoogle();
              await supabase.auth.signOut().catch(() => null);
              router.replace("/cadastro");
            }}
            style={{
              background: "transparent",
              border: "none",
              color: "#6b628c",
              fontSize: "13px",
              fontWeight: 600,
              cursor: "pointer",
              padding: "4px",
            }}
          >
            Cancelar e voltar ao cadastro
          </button>
        </form>
      </main>
    );
  }

  if (!usuarioAguardandoPerfil) {
    return null;
  }

  return (
    <main
      style={{
        minHeight: "100dvh",
        background: "#160877",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px",
        color: "#ffffff",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: "400px",
          display: "flex",
          flexDirection: "column",
          gap: "12px",
        }}
      >
        <h1 style={{ margin: 0, fontSize: "20px", fontWeight: 700 }}>
          Com qual perfil você quer entrar?
        </h1>
        <p style={{ margin: "0 0 8px", fontSize: "13px", color: "rgba(255,255,255,0.8)" }}>
          Escolha o perfil que deseja acessar com sua conta Google:
        </p>

        {OPCOES_PERFIL.map((opcao) => (
          <button
            key={opcao.id}
            type="button"
            disabled={finalizandoEscolha}
            onClick={async () => {
              setFinalizandoEscolha(true);
              await finalizarComPerfil(usuarioAguardandoPerfil, opcao.id);
            }}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
              padding: "12px 14px",
              borderRadius: "16px",
              border: "1.5px solid rgba(255,255,255,0.35)",
              background: "rgba(255,255,255,0.08)",
              color: "#ffffff",
              textAlign: "left",
              cursor: finalizandoEscolha ? "wait" : "pointer",
            }}
          >
            <span
              style={{
                width: "40px",
                height: "40px",
                borderRadius: "12px",
                background: "rgba(255,255,255,0.92)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
                padding: "6px",
                boxSizing: "border-box",
              }}
            >
              <img
                src={opcao.icone}
                alt=""
                style={{ width: "100%", height: "100%", objectFit: "contain" }}
              />
            </span>
            <span style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
              <strong style={{ fontSize: "14px" }}>{opcao.titulo}</strong>
              <span style={{ fontSize: "11px", color: "rgba(255,255,255,0.78)" }}>
                {opcao.subtitulo}
              </span>
            </span>
          </button>
        ))}
      </div>
    </main>
  );
}
