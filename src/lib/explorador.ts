import { api, ErroApi } from "@/lib/api";
import { garantirTutor } from "@/lib/perfil";
import { supabase } from "@/lib/supabase";

const PERFIS_NAO_EXPLORADOR = new Set(["ong", "guardiao", "base-estelar", "estacao"]);
let promessaPerfilEmAndamento: Promise<PerfilExplorador> | null = null;
let cachePerfilRecente: { valor: PerfilExplorador; expiraEm: number } | null = null;

export function limparCachePerfil() {
  promessaPerfilEmAndamento = null;
  cachePerfilRecente = null;
}

async function resolverNomeExploradorSessao(): Promise<{
  ehExplorador: boolean;
  nome: string;
}> {
  const { data } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
  const user = data.session?.user;
  if (!user) return { ehExplorador: false, nome: "Explorador" };

  const perfilMeta = (user.user_metadata?.perfil as string | undefined)?.trim().toLowerCase() || "";
  const tipoLocal =
    typeof window !== "undefined" ? (localStorage.getItem("tipo_usuario") || "").trim().toLowerCase() : "";
  const perfil = perfilMeta || tipoLocal;

  if (perfil && PERFIS_NAO_EXPLORADOR.has(perfil)) {
    return { ehExplorador: false, nome: "Explorador" };
  }

  const nomeLocal =
    typeof window !== "undefined" ? (localStorage.getItem("pessoa_nome") || "").trim() : "";
  const nome =
    (user.user_metadata?.nome as string | undefined)?.trim() ||
    (user.user_metadata?.full_name as string | undefined)?.trim() ||
    (user.user_metadata?.name as string | undefined)?.trim() ||
    nomeLocal ||
    user.email?.split("@")[0] ||
    "Explorador";

  return { ehExplorador: true, nome };
}

// Dados do Explorador: perfil, questionario de adocao e prontuario dos pets dele.

export type PerfilExplorador = {
  nome: string;
  email: string;
  telefone: string | null;
  nascimento: string | null; // yyyy-mm-dd
  endereco: string | null;
  biografia: string | null;
  fotoUrl: string | null;
};

export type Questionario = {
  moradia: string; condicao: string; redes: string; quintal: string; acessoRua: string;
  modeloTrabalho: string; tempoSozinho: string; pessoasCasa: string; moradoresConcordam: string;
  petsResidencia: string; tiposPets: string[]; atualizadoEm?: string | null;
};

export type RegistroSaude = { id: string; descricao: string; criadoEm: string };

export type PetExplorador = {
  id: string; nome: string; microchip: string | null; peso: string | null; castrado: string;
  alergias: string | null; condicao: string | null; foto: string | null;
  vacinas: RegistroSaude[]; exames: RegistroSaude[];
  idade: string | null; raca: string | null; porte: string | null; sexo: string | null; especie: string | null;
  vacinado: boolean; vermifugado: boolean; cuidadosEspeciais: boolean; sobre: string | null;
  personalidade: string[]; reatividade: string[];
  corPelagem?: string | null;
  deficiencia?: boolean;
  descricaoDeficiencia?: string | null;
};

/** Os campos opcionais vem do formulario completo (Novo Pet); ausentes = o back mantem o valor atual. */
export type PetExploradorForm = {
  nome: string; microchip: string; peso: string; castrado: string; alergias: string; condicao: string; fotoUrl: string;
  idade?: string; raca?: string; porte?: string; sexo?: string; especie?: string;
  vacinado?: boolean; vermifugado?: boolean; cuidadosEspeciais?: boolean; sobre?: string;
  personalidade?: string[]; reatividade?: string[];
  corPelagem?: string;
  deficiencia?: boolean;
  descricaoDeficiencia?: string;
};

const PREFIXO_PELAGEM = "pelagem:";
const TAG_DEFICIENCIA = "deficiencia";
const PREFIXO_DEFICIENCIA = "deficiencia:";
const CHAVE_EXTRAS_TUTOR = "astro_pet_tutor_extras_v1";

type ExtrasPetTutor = {
  corPelagem?: string;
  deficiencia?: boolean;
  descricaoDeficiencia?: string;
};

function lerExtrasLocais(): Record<string, ExtrasPetTutor> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(CHAVE_EXTRAS_TUTOR);
    return raw ? (JSON.parse(raw) as Record<string, ExtrasPetTutor>) : {};
  } catch {
    return {};
  }
}

function salvarExtrasLocais(petId: string, extras: ExtrasPetTutor) {
  if (typeof window === "undefined") return;
  try {
    const mapa = lerExtrasLocais();
    mapa[petId] = extras;
    localStorage.setItem(CHAVE_EXTRAS_TUTOR, JSON.stringify(mapa));
  } catch {
    // ignora falha de armazenamento
  }
}

function extrairExtrasDoPet(pet: PetExplorador): PetExplorador {
  const listaBruta = Array.isArray(pet.reatividade) ? pet.reatividade : [];
  const pelagemTag = listaBruta.find((t) => t.startsWith(PREFIXO_PELAGEM))?.slice(PREFIXO_PELAGEM.length) || "";
  const defTag = listaBruta.includes(TAG_DEFICIENCIA);
  const descDefTag = listaBruta.find((t) => t.startsWith(PREFIXO_DEFICIENCIA))?.slice(PREFIXO_DEFICIENCIA.length) || "";

  const reatividadeLimpa = listaBruta.filter(
    (t) => t !== TAG_DEFICIENCIA && !t.startsWith(PREFIXO_PELAGEM) && !t.startsWith(PREFIXO_DEFICIENCIA)
  );

  const local = lerExtrasLocais()[pet.id];
  const corPelagem = pet.corPelagem || pelagemTag || local?.corPelagem || "";
  const deficiencia = Boolean(pet.deficiencia || defTag || local?.deficiencia);
  const descricaoDeficiencia = pet.descricaoDeficiencia || descDefTag || local?.descricaoDeficiencia || "";

  return {
    ...pet,
    reatividade: reatividadeLimpa,
    corPelagem: corPelagem || null,
    deficiencia,
    descricaoDeficiencia: descricaoDeficiencia || null,
  };
}

function empacotarFormularioTutor(form: PetExploradorForm, incluirTagsExtras = true) {
  const { corPelagem, deficiencia, descricaoDeficiencia, ...payloadBase } = form;
  const reatividadeBase = (payloadBase.reatividade || []).filter(
    (t) => t !== TAG_DEFICIENCIA && !t.startsWith(PREFIXO_PELAGEM) && !t.startsWith(PREFIXO_DEFICIENCIA)
  );
  const tagsExtras: string[] = incluirTagsExtras
    ? [
        ...(corPelagem?.trim() ? [`${PREFIXO_PELAGEM}${corPelagem.trim()}`] : []),
        ...(deficiencia
          ? [
              TAG_DEFICIENCIA,
              ...(descricaoDeficiencia?.trim()
                ? [`${PREFIXO_DEFICIENCIA}${descricaoDeficiencia.trim()}`]
                : []),
            ]
          : []),
      ]
    : [];

  return {
    ...payloadBase,
    reatividade: [...reatividadeBase, ...tagsExtras],
  };
}

export const buscarPetTutor = async (id: string) =>
  (await listarPetsTutor()).find((p) => p.id === id) ?? null;

export const buscarPerfil = (opcoes?: { forcar?: boolean }): Promise<PerfilExplorador> => {
  if (!opcoes?.forcar && cachePerfilRecente && Date.now() < cachePerfilRecente.expiraEm) {
    return Promise.resolve(cachePerfilRecente.valor);
  }
  if (!opcoes?.forcar && promessaPerfilEmAndamento) {
    return promessaPerfilEmAndamento;
  }

  const requisicao = (async () => {
    try {
      const perfil = await api<PerfilExplorador>("/api/me/perfil");
      cachePerfilRecente = { valor: perfil, expiraEm: Date.now() + 30000 };
      return perfil;
    } catch (err) {
      if (err instanceof ErroApi && (err.status === 404 || err.status === 403)) {
        const sessao = await resolverNomeExploradorSessao();
        if (sessao.ehExplorador) {
          const meRecuperado = await garantirTutor(sessao.nome).catch(() => null);
          if (meRecuperado?.tutor) {
            const perfilRecuperado = await api<PerfilExplorador>("/api/me/perfil");
            cachePerfilRecente = { valor: perfilRecuperado, expiraEm: Date.now() + 30000 };
            return perfilRecuperado;
          }
        }
      }
      throw err;
    }
  })().finally(() => {
    if (promessaPerfilEmAndamento === requisicao) {
      promessaPerfilEmAndamento = null;
    }
  });

  promessaPerfilEmAndamento = requisicao;
  return requisicao;
};

export const salvarPerfil = async (perfil: Omit<PerfilExplorador, "email">) => {
  const salvo = await api<PerfilExplorador>("/api/me/perfil", { method: "PUT", body: perfil });
  cachePerfilRecente = { valor: salvo, expiraEm: Date.now() + 30000 };
  return salvo;
};

export const buscarQuestionario = () => api<Questionario>("/api/me/questionario");
export const salvarQuestionario = (q: Questionario) =>
  api<Questionario>("/api/me/questionario", { method: "PUT", body: q });

/** O questionario esta completo quando todas as perguntas obrigatorias tem resposta. */
export function questionarioCompleto(q: Questionario | null) {
  if (!q) return false;
  const obrigatorias: (keyof Questionario)[] = ["moradia", "condicao", "redes", "quintal", "acessoRua",
    "modeloTrabalho", "tempoSozinho", "pessoasCasa", "moradoresConcordam", "petsResidencia"];
  return obrigatorias.every((campo) => !!q[campo]);
}

export const listarPetsTutor = async () => {
  const lista = await api<PetExplorador[]>("/api/tutor/pets");
  return lista.map(extrairExtrasDoPet);
};

export const cadastrarPetTutor = async (form: PetExploradorForm) => {
  let salvo: PetExplorador;
  try {
    salvo = await api<PetExplorador>("/api/tutor/pets", {
      method: "POST",
      body: empacotarFormularioTutor(form, true),
    });
  } catch (err) {
    if (err instanceof ErroApi && (err.status === 400 || err.status === 422)) {
      salvo = await api<PetExplorador>("/api/tutor/pets", {
        method: "POST",
        body: empacotarFormularioTutor(form, false),
      });
    } else {
      throw err;
    }
  }
  salvarExtrasLocais(salvo.id, {
    corPelagem: form.corPelagem?.trim() || "",
    deficiencia: Boolean(form.deficiencia),
    descricaoDeficiencia: form.deficiencia ? form.descricaoDeficiencia?.trim() || "" : "",
  });
  return extrairExtrasDoPet(salvo);
};

export const atualizarPetTutor = async (id: string, form: PetExploradorForm) => {
  let salvo: PetExplorador;
  try {
    salvo = await api<PetExplorador>(`/api/tutor/pets/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: empacotarFormularioTutor(form, true),
    });
  } catch (err) {
    if (err instanceof ErroApi && (err.status === 400 || err.status === 422)) {
      salvo = await api<PetExplorador>(`/api/tutor/pets/${encodeURIComponent(id)}`, {
        method: "PUT",
        body: empacotarFormularioTutor(form, false),
      });
    } else {
      throw err;
    }
  }
  salvarExtrasLocais(salvo.id, {
    corPelagem: form.corPelagem?.trim() || "",
    deficiencia: Boolean(form.deficiencia),
    descricaoDeficiencia: form.deficiencia ? form.descricaoDeficiencia?.trim() || "" : "",
  });
  return extrairExtrasDoPet(salvo);
};

export const excluirPetTutor = (id: string) =>
  api<void>(`/api/tutor/pets/${encodeURIComponent(id)}`, { method: "DELETE" });

export const adicionarRegistroSaude = async (petId: string, tipo: "vacina" | "exame", descricao: string) =>
  extrairExtrasDoPet(
    await api<PetExplorador>(`/api/tutor/pets/${encodeURIComponent(petId)}/registros`, {
      method: "POST",
      body: { tipo, descricao },
    })
  );

export const removerRegistroSaude = async (petId: string, registroId: string) =>
  extrairExtrasDoPet(
    await api<PetExplorador>(
      `/api/tutor/pets/${encodeURIComponent(petId)}/registros/${encodeURIComponent(registroId)}`,
      { method: "DELETE" }
    )
  );
