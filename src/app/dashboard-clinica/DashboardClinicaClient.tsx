"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { SidebarClinica } from "@/components/dashboard-clinica/SidebarClinica";
import { supabase } from "@/lib/supabase";
import { buscarMe, garantirOng } from "@/lib/perfil";
import styles from "./dashboard.module.css";

export default function DashboardClinicaClient({
  children,
  nomeClinica,
}: {
  children: React.ReactNode;
  nomeClinica?: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const ocultarCabecalho =
    pathname === "/dashboard-clinica/cupons" ||
    pathname === "/dashboard-clinica/metricas" ||
    pathname === "/dashboard-clinica/servicos/novo" ||
    pathname === "/dashboard-clinica/config" ||
    pathname.startsWith("/dashboard-clinica/config/");

  const [fotoClinica, setFotoClinica] = useState<string>("");
  const [nomeExibido, setNomeExibido] = useState<string>(nomeClinica || "Clínica");

  useEffect(() => {
    if (nomeClinica) {
      queueMicrotask(() => setNomeExibido((atual) => (atual && atual !== "Clínica" ? atual : nomeClinica)));
    }
  }, [nomeClinica]);

  useEffect(() => {
    let ativo = true;

    function lerCacheLocal() {
      try {
        const brutoPerfil = localStorage.getItem("astro_clinica_perfil_v1");
        const perfilLocal = brutoPerfil ? (JSON.parse(brutoPerfil) as { nome?: string; foto?: string }) : null;
        const fotoSalva = perfilLocal?.foto || localStorage.getItem("ong_foto") || "";
        const nomeSalvo = perfilLocal?.nome || localStorage.getItem("ong_nome") || nomeClinica || "Clínica";
        if (ativo) {
          if (fotoSalva) setFotoClinica(fotoSalva);
          if (nomeSalvo) setNomeExibido(nomeSalvo);
        }
      } catch {
        // ignora erro de leitura
      }
    }

    queueMicrotask(lerCacheLocal);

    supabase.auth
      .getSession()
      .then(({ data }) => {
        const user = data.session?.user;
        if (!ativo || !user) return;
        const avatarMeta = user.user_metadata?.avatar_url as string | undefined;
        if (avatarMeta) {
          setFotoClinica((atual) => atual || avatarMeta);
        }
      })
      .catch(() => null);

    buscarMe()
      .then(async (me) => {
        if (!ativo) return;
        if (!me.ong && (me.tutor || me.tipo === "EXPLORADOR")) {
          router.replace("/dashboard-explorador");
          return;
        }
        const ehClinica = me.tipo === "ESTACAO" || me.ong?.tipoPerfil === "estacao";
        if (me.ong && !ehClinica) {
          router.replace("/dashboard");
          return;
        }

        try {
          localStorage.setItem("tipo_usuario", "estacao");
        } catch {
          // ignora
        }

        let meAtual = me;
        if (!meAtual.ong && !meAtual.tutor) {
          const recuperado = await garantirOng(nomeClinica || "Minha Clínica", "estacao").catch(() => null);
          if (recuperado) meAtual = recuperado;
        }

        if (!ativo) return;

        if (meAtual.parceiro?.logoUrl) {
          setFotoClinica((atual) => atual || meAtual.parceiro!.logoUrl || "");
          try {
            localStorage.setItem("ong_foto", meAtual.parceiro.logoUrl);
          } catch {
            // ignora
          }
        }
        if (meAtual.ong?.nomeOrganizacao) {
          setNomeExibido((atual) => {
            try {
              const local = JSON.parse(localStorage.getItem("astro_clinica_perfil_v1") || "{}") as { nome?: string };
              if (local.nome?.trim()) return local.nome;
            } catch {
              // ignora
            }
            return meAtual.ong!.nomeOrganizacao || atual;
          });
          try {
            localStorage.setItem("ong_nome", meAtual.ong.nomeOrganizacao);
          } catch {
            // ignora
          }
        }
      })
      .catch(() => null);

    window.addEventListener("astro-perfil-atualizado", lerCacheLocal);
    window.addEventListener("storage", lerCacheLocal);
    window.addEventListener("focus", lerCacheLocal);
    return () => {
      ativo = false;
      window.removeEventListener("astro-perfil-atualizado", lerCacheLocal);
      window.removeEventListener("storage", lerCacheLocal);
      window.removeEventListener("focus", lerCacheLocal);
    };
  }, [nomeClinica, router]);

  return (
    <div className={styles.container}>
      <SidebarClinica />
      <div className={styles.main}>
        <div className={styles.painel}>
          {!ocultarCabecalho && (
            <header className={styles.topbar}>
              <div className={styles.direita}>
                <Link
                  href="/dashboard-clinica/config/perfil"
                  className={styles.avatarLink}
                  aria-label="Abrir perfil da clínica"
                  title="Perfil da clínica"
                >
                  {fotoClinica ? (
                    <img src={fotoClinica} alt={nomeExibido} className={styles.fotoBolinha} />
                  ) : (
                    <span className={styles.bolinha} aria-hidden="true" />
                  )}
                </Link>
                <strong className={styles.nomeTopo}>{nomeExibido}</strong>
              </div>
            </header>
          )}
          <main id="conteudo-principal" tabIndex={-1} className={styles.conteudo}>
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
