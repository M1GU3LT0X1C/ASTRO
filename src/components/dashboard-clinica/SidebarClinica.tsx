
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, LogOut } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { buscarMe } from "@/lib/perfil";
import { sair } from "@/lib/sair";
import styles from "./SidebarClinica.module.css";

const menu = [
  { label: "Painel", href: "/dashboard-clinica", icon: "/painel-vetor.png" },
  { label: "Cupons", href: "/dashboard-clinica/cupons", icon: "/cupom-ativo.svg" },
  { label: "Métricas", href: "/dashboard-clinica/metricas", icon: "/metricas.png" },
  { label: "Serviços", href: "/dashboard-clinica/servicos", icon: "/servicos.svg" },
  { label: "Configurações", href: "/dashboard-clinica/config", icon: "/configuracao.png" },
];

export function SidebarClinica() {
  const pathname = usePathname();

  const [aberto, setAberto] = useState(true);
  const [isMobile, setIsMobile] = useState(false);
  const [fotoClinica, setFotoClinica] = useState<string>("");

  useEffect(() => {
    let ativo = true;

    function lerCacheLocal() {
      try {
        const brutoPerfil = localStorage.getItem("astro_clinica_perfil_v1");
        const perfilLocal = brutoPerfil ? (JSON.parse(brutoPerfil) as { foto?: string }) : null;
        const fotoFinal = perfilLocal?.foto || localStorage.getItem("ong_foto") || "";
        if (ativo && fotoFinal) setFotoClinica(fotoFinal);
      } catch {
        // ignora
      }
    }

    queueMicrotask(lerCacheLocal);

    supabase.auth
      .getSession()
      .then(({ data }) => {
        const avatarMeta = data.session?.user?.user_metadata?.avatar_url as string | undefined;
        if (ativo && avatarMeta) setFotoClinica((atual) => atual || avatarMeta);
      })
      .catch(() => null);

    buscarMe()
      .then((me) => {
        if (ativo && me.parceiro?.logoUrl) {
          setFotoClinica((atual) => atual || me.parceiro!.logoUrl || "");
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
  }, []);

  useEffect(() => {
    function verificarTela() {
      const mobile = window.innerWidth <= 768;

      setIsMobile(mobile);

      if (mobile) {
        setAberto(false);
      }
    }

    verificarTela();

    window.addEventListener("resize", verificarTela);

    return () => {
      window.removeEventListener("resize", verificarTela);
    };
  }, []);

  function fecharMobile() {
    if (isMobile) {
      setAberto(false);
    }
  }

  return (
    <>
      {isMobile && aberto && (
        <div
          className={styles.overlay}
          onClick={() => setAberto(false)}
        />
      )}

      <aside
        className={`${styles.sidebar} ${
          aberto ? styles.aberto : styles.fechado
        }`}
      >
        {/* TOPO DO SIDEBAR */}

        <div className={styles.topo}>
          <Link
            href="/dashboard-clinica/config/perfil"
            className={styles.avatarLink}
            aria-label="Acessar perfil da clínica"
            title="Perfil da clínica"
            onClick={fecharMobile}
          >
            {fotoClinica ? (
              <img src={fotoClinica} alt="Logo da clínica" className={styles.avatarTopo} />
            ) : (
              <span className={styles.avatar} />
            )}
          </Link>

          <button
            type="button"
            className={styles.hamburger}
            onClick={() => setAberto(!aberto)}
            aria-label={
              aberto ? "Recolher menu" : "Expandir menu"
            }
            aria-expanded={aberto}
          >
            <Menu size={22} />
          </button>
        </div>

        {/* MENU DE NAVEGAÇÃO */}

        <nav className={styles.nav} aria-label="Menu do painel da Clínica">
          {menu.map((item) => {

            const ativo =
              pathname === item.href ||
              (item.href !== "/dashboard-clinica" &&
                pathname.startsWith(item.href + "/"));

            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={ativo ? "page" : undefined}
                title={!aberto ? item.label : undefined}
                onClick={fecharMobile}
                className={`${styles.item} ${
                  ativo ? styles.ativo : ""
                }`}
              >
                <span
                  className={styles.iconeVetor}
                  style={{ maskImage: `url("${item.icon}")`, WebkitMaskImage: `url("${item.icon}")` }}
                  aria-hidden="true"
                />

                {aberto && (
                  <span className={styles.label}>
                    {item.label}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* RODAPÉ DO SIDEBAR */}

        <div className={styles.rodape}>
          <Link
            href="/"
            className={styles.voltar}
            onClick={fecharMobile}
            title="Voltar para o site"
          >
            {aberto ? "Voltar para o site" : "←"}
          </Link>

          <button
            type="button"
            onClick={sair}
            className={styles.sair}
            title="Sair da conta"
          >
            {aberto ? (
              <>
                <LogOut size={16} />
                Sair
              </>
            ) : (
              <LogOut size={18} />
            )}
          </button>
        </div>
      </aside>
    </>
  );
}

export default SidebarClinica;
