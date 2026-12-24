"use client";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { Sidebar } from "@/components/dashboard/Sidebar";
import { supabase } from "@/lib/supabase";
import { buscarMe } from "@/lib/perfil";
import styles from "./dashboard.module.css";

export default function DashboardClient({ children, nomeOng }: { children: React.ReactNode; nomeOng: string }) {
  const [busca, setBusca] = useState("");
  const [fotoOng, setFotoOng] = useState<string>("");
  const [nomeExibido, setNomeExibido] = useState(nomeOng);
  const router = useRouter();
  const pathname = usePathname();
  const emMensagens = pathname === "/dashboard/mensagens";
  const emPerfil = pathname === "/dashboard/perfil";
  const emClinicas = pathname === "/dashboard/clinicas" || pathname.startsWith("/dashboard/clinicas/");
  const semCabecalho = emMensagens || emPerfil || pathname === "/dashboard/config" || pathname.startsWith("/dashboard/config/") || pathname === "/dashboard/metricas" || pathname.startsWith("/dashboard/metricas/");

  useEffect(() => {
    queueMicrotask(() => setNomeExibido(nomeOng));
  }, [nomeOng]);

  useEffect(() => {
    let ativo = true;

    function lerCacheLocal() {
      try {
        const fotoSalva = localStorage.getItem("ong_foto") || "";
        const nomeSalvo = localStorage.getItem("ong_nome") || nomeOng;
        if (ativo) {
          if (fotoSalva) setFotoOng(fotoSalva);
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
          setFotoOng((atual) => atual || avatarMeta);
        }
      })
      .catch(() => null);

    buscarMe()
      .then((me) => {
        if (!ativo) return;
        if (!me.ong && (me.tutor || me.tipo === "EXPLORADOR")) {
          router.replace("/dashboard-explorador");
          return;
        }
        if (me.tipo === "ESTACAO" || me.ong?.tipoPerfil === "estacao") {
          router.replace("/dashboard-clinica");
          return;
        }
        if (me.parceiro?.logoUrl) {
          setFotoOng(me.parceiro.logoUrl);
          try {
            localStorage.setItem("ong_foto", me.parceiro.logoUrl);
          } catch {
            // ignora
          }
        }
        if (me.ong?.nomeOrganizacao) {
          setNomeExibido(me.ong.nomeOrganizacao);
          try {
            localStorage.setItem("ong_nome", me.ong.nomeOrganizacao);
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
  }, [nomeOng, router]);

  const fazerBusca = () => {
    const termo = busca.trim();
    if (emClinicas) {
      router.push(termo ? `/dashboard/clinicas?busca=${encodeURIComponent(termo)}` : "/dashboard/clinicas");
      return;
    }
    if (!termo) return;
    router.push(`/dashboard/meus-pets?busca=${encodeURIComponent(termo)}`);
  };

  return (
    <div className={styles.container}>
      <Sidebar />
      <div className={styles.main}>
        <div className={`${styles.painel} ${semCabecalho ? styles.painelSemCabecalho : ""}`}>
          {!semCabecalho && (
            <header className={styles.topbar}>
              <div className={styles.busca} role="search">
                <button
                  type="button"
                  onClick={fazerBusca}
                  aria-label={emClinicas ? "Pesquisar clínicas" : "Pesquisar pets"}
                  style={{ background: "none", border: 0, padding: 0, cursor: "pointer", display: "inline-flex" }}
                >
                  <img src="/lupa.svg" alt="" className={styles.lupaIcone} aria-hidden="true" />
                </button>
                <input
                  type="search"
                  placeholder={
                    emClinicas
                      ? "Buscar clínica por nome, bairro ou cidade..."
                      : "Buscar pet por nome, espécie, porte ou status..."
                  }
                  aria-label={
                    emClinicas
                      ? "Buscar clínica por nome, bairro ou cidade"
                      : "Buscar pet por nome, espécie, porte ou status"
                  }
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && fazerBusca()}
                />
              </div>
              <div className={styles.direita}>
                <Link
                  href="/dashboard/perfil"
                  aria-label="Abrir perfil da ONG"
                  title="Perfil da ONG"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    textDecoration: "none",
                    cursor: "pointer",
                  }}
                >
                  {fotoOng ? (
                    <img src={fotoOng} alt={nomeExibido} className={styles.fotoBolinha} />
                  ) : (
                    <div className={styles.bolinha}></div>
                  )}
                </Link>
                <strong className={styles.nomeTopo}>{nomeExibido}</strong>
              </div>
            </header>
          )}
          <main id="conteudo-principal" tabIndex={-1} className={styles.conteudo}>{children}</main>
        </div>
      </div>
    </div>
  );
}
