"use client";

import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { buscarMe, garantirTutor, type Me } from "@/lib/perfil";

const PERFIS_NAO_EXPLORADOR = new Set(["ong", "guardiao", "base-estelar", "estacao"]);

export type Conta = {
  carregando: boolean;
  logado: boolean;
  me: Me | null;
  ehExplorador: boolean;
  perfilMeta: string | null;
  garantirContaExplorador: () => Promise<{ ok: boolean; motivo?: "deslogado" | "nao_explorador" }>;
};

function lerPerfilLocal(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem("tipo_usuario");
  } catch {
    return null;
  }
}

function salvarTipoUsuarioLocal(tipo: string) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem("tipo_usuario", tipo);
  } catch {
    // ignora falha de armazenamento
  }
}

function resolverNomeSessao(session: Session | null): string {
  const user = session?.user;
  const nomeLocal =
    typeof window !== "undefined" ? (localStorage.getItem("pessoa_nome") || "").trim() : "";
  return (
    (user?.user_metadata?.nome as string | undefined)?.trim() ||
    (user?.user_metadata?.full_name as string | undefined)?.trim() ||
    (user?.user_metadata?.name as string | undefined)?.trim() ||
    nomeLocal ||
    user?.email?.split("@")[0] ||
    "Explorador"
  );
}

function inferirExplorador(me: Me | null, perfilConhecido: string | null): boolean {
  const perfilNorm = (perfilConhecido || "").trim().toLowerCase();
  if (me) {
    if (me.ong) return false;
    if (me.tutor || me.tipo === "EXPLORADOR") return true;
    if (me.tipo) return false;
    return perfilNorm === "explorador";
  }
  return perfilNorm === "explorador";
}

/** Quem esta vendo a pagina (publica ou interna): visitante, Explorador, ONG ou Clinica. */
export function useConta(): Conta {
  const [estado, setEstado] = useState<{
    carregando: boolean;
    logado: boolean;
    me: Me | null;
    ehExplorador: boolean;
    perfilMeta: string | null;
  }>({
    carregando: true,
    logado: false,
    me: null,
    ehExplorador: false,
    perfilMeta: null,
  });

  useEffect(() => {
    let ativo = true;

    async function sincronizar(session: Session | null) {
      if (!session?.user) {
        if (ativo) {
          setEstado({
            carregando: false,
            logado: false,
            me: null,
            ehExplorador: false,
            perfilMeta: null,
          });
        }
        return;
      }

      const perfilMeta =
        (session.user.user_metadata?.perfil as string | undefined)?.trim().toLowerCase() || null;
      const perfilConhecido = perfilMeta || lerPerfilLocal()?.trim().toLowerCase() || null;
      const otimistaExplorador = perfilConhecido === "explorador";

      // Marca imediatamente como logado para não bloquear cliques enquanto o back-end responde.
      if (ativo) {
        setEstado((anterior) => ({
          carregando: true,
          logado: true,
          me: anterior.me,
          ehExplorador: anterior.me
            ? inferirExplorador(anterior.me, perfilConhecido)
            : otimistaExplorador,
          perfilMeta: perfilConhecido,
        }));
      }

      let me = await buscarMe().catch(() => null);

      // Se é Explorador mas ainda não tem linha em `tutores` no back-end, cria automaticamente.
      const deveGarantirTutor =
        !PERFIS_NAO_EXPLORADOR.has(perfilConhecido || "") &&
        ((me && !me.ong && !me.tutor && (me.tipo === "EXPLORADOR" || (!me.tipo && otimistaExplorador))) ||
          (!me && otimistaExplorador));

      if (deveGarantirTutor) {
        const recuperado = await garantirTutor(resolverNomeSessao(session)).catch(() => null);
        if (recuperado) {
          me = recuperado;
        }
      }

      if (me) {
        if (me.tipo === "ESTACAO" || me.ong?.tipoPerfil === "estacao") {
          salvarTipoUsuarioLocal("estacao");
        } else if (me.ong) {
          salvarTipoUsuarioLocal(me.ong.tipoPerfil || "ong");
        } else if (me.tutor || me.tipo === "EXPLORADOR") {
          salvarTipoUsuarioLocal("explorador");
        }
      }

      if (ativo) {
        setEstado({
          carregando: false,
          logado: true,
          me,
          ehExplorador: inferirExplorador(me, perfilConhecido),
          perfilMeta: perfilConhecido,
        });
      }
    }

    supabase.auth.getSession().then(({ data: { session } }) => {
      void sincronizar(session);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_evento, session) => {
      void sincronizar(session);
    });

    return () => {
      ativo = false;
      subscription.unsubscribe();
    };
  }, []);

  const garantirContaExplorador = useCallback(async (): Promise<{
    ok: boolean;
    motivo?: "deslogado" | "nao_explorador";
  }> => {
    const {
      data: { session },
    } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));

    if (!session?.user) {
      return { ok: false, motivo: "deslogado" };
    }

    const perfilMeta =
      (session.user.user_metadata?.perfil as string | undefined)?.trim().toLowerCase() || null;
    const perfilConhecido = perfilMeta || lerPerfilLocal()?.trim().toLowerCase() || null;

    if (perfilConhecido && PERFIS_NAO_EXPLORADOR.has(perfilConhecido)) {
      return { ok: false, motivo: "nao_explorador" };
    }

    let meAtual = estado.me;
    if (!meAtual) {
      meAtual = await buscarMe().catch(() => null);
    }

    if (meAtual?.ong || (meAtual?.tipo && meAtual.tipo !== "EXPLORADOR")) {
      return { ok: false, motivo: "nao_explorador" };
    }

    if (!meAtual?.tutor) {
      const recuperado = await garantirTutor(resolverNomeSessao(session)).catch(() => null);
      if (recuperado) {
        meAtual = recuperado;
      }
    }

    if (meAtual?.ong) {
      return { ok: false, motivo: "nao_explorador" };
    }

    const autorizado = Boolean(
      meAtual?.tutor || meAtual?.tipo === "EXPLORADOR" || perfilConhecido === "explorador"
    );

    if (autorizado) {
      salvarTipoUsuarioLocal("explorador");
      setEstado({
        carregando: false,
        logado: true,
        me: meAtual,
        ehExplorador: true,
        perfilMeta: "explorador",
      });
      return { ok: true };
    }

    return { ok: false, motivo: "nao_explorador" };
  }, [estado.me]);

  return {
    ...estado,
    garantirContaExplorador,
  };
}
