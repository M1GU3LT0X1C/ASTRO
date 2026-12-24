"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import styles from "./Header.module.css";
import { supabase } from "@/lib/supabase";
import { buscarMe } from "@/lib/perfil";
import { sair } from "@/lib/sair";

type Sessao = { logado: boolean; destino: "/dashboard-explorador" | "/dashboard-clinica" | "/dashboard" };

export function Header() {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  const [sessao, setSessao] = useState<Sessao>({ logado: false, destino: "/dashboard" });

  useEffect(() => {
    if (typeof window !== "undefined" && pathname !== "/login" && pathname !== "/recuperar-senha") {
      const hash = window.location.hash;
      if (hash.includes("type=recovery")) {
        router.replace(`/recuperar-senha?reset=true${hash}`);
        return;
      }
    }

    async function atualizar(userId?: string, perfilMeta?: string) {
      if (!userId) return setSessao({ logado: false, destino: "/dashboard" });
      const tipoLocal =
        typeof window !== "undefined" ? localStorage.getItem("tipo_usuario") : null;
      const perfilConhecido = perfilMeta || tipoLocal;

      if (perfilConhecido === "explorador") {
        setSessao({ logado: true, destino: "/dashboard-explorador" });
        return;
      }

      if (perfilConhecido === "estacao") {
        setSessao({ logado: true, destino: "/dashboard-clinica" });
        return;
      }

      if (
        perfilConhecido === "guardiao" ||
        perfilConhecido === "base-estelar" ||
        perfilConhecido === "ong"
      ) {
        setSessao({ logado: true, destino: "/dashboard" });
        return;
      }

      // Mostra imediatamente como logado sem esperar o servidor do Render
      setSessao({ logado: true, destino: "/dashboard-explorador" });
      const destino = await buscarMe({ timeoutMs: 4000 })
        .then((me): Sessao["destino"] => {
          if (me.tipo === "ESTACAO" || me.ong?.tipoPerfil === "estacao") {
            try { localStorage.setItem("tipo_usuario", "estacao"); } catch { /* ignora */ }
            return "/dashboard-clinica";
          }
          if ((me.tutor || me.tipo === "EXPLORADOR") && !me.ong) {
            try { localStorage.setItem("tipo_usuario", "explorador"); } catch { /* ignora */ }
            return "/dashboard-explorador";
          }
          if (me.ong) {
            try { localStorage.setItem("tipo_usuario", me.ong.tipoPerfil || "ong"); } catch { /* ignora */ }
          }
          return "/dashboard";
        })
        .catch((): Sessao["destino"] => "/dashboard-explorador");
      setSessao({ logado: true, destino });
    }

    supabase.auth.getSession().then(({ data }) =>
      atualizar(
        data.session?.user?.id,
        data.session?.user?.user_metadata?.perfil as string | undefined
      )
    );
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((evento, s) => {
      if (evento === "PASSWORD_RECOVERY" && pathname !== "/login" && pathname !== "/recuperar-senha") {
        router.replace("/recuperar-senha?reset=true");
        return;
      }
      atualizar(s?.user.id, s?.user?.user_metadata?.perfil as string | undefined);
    });
    return () => subscription.unsubscribe();
  }, [pathname, router]);

  useEffect(() => {
    queueMicrotask(() => setOpen(false));
    // destrava o scroll se travou
    document.body.style.overflow = "auto";
  }, [pathname]);

  useEffect(() => {
    if (open) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "auto";
    }
    return () => {
      document.body.style.overflow = "auto";
    };
  }, [open]);

  const goTo = (path: string) => {
    setOpen(false);
    // espera o menu fechar pra navegar - é isso que destrava
    setTimeout(() => {
      router.push(path);
    }, 50);
  };

  return (
    <header className={styles.header}>
      <Link href="/" className={styles.logoLink} aria-label="Página inicial da Astro">
        <img src="/logo-gato.png" alt="Logo Astro" className={styles.logo} />
      </Link>

      <nav className={styles.nav} aria-label="Navegação principal">
        <Link href="/" aria-current={pathname === "/" ? "page" : undefined}>Início</Link>
        <Link href="/sobre-nos" aria-current={pathname === "/sobre-nos" ? "page" : undefined}>Sobre nós</Link>
        <Link href="/adocao-clinicas" aria-current={pathname.startsWith("/adocao-clinicas") ? "page" : undefined}>Adoção &amp; Clínicas</Link>
        <Link href="/ajuda" aria-current={pathname === "/ajuda" ? "page" : undefined}>Ajuda</Link>
      </nav>

      <div className={styles.acoes}>
        <div className={styles.botoes}>
          {sessao.logado ? (
            <>
              <Link href={sessao.destino} className={styles.btnEntrar}>Painel</Link>
              <button type="button" onClick={sair} className={styles.btnCadastro}>Sair</button>
            </>
          ) : (
            <>
              <Link href="/login" className={styles.btnEntrar}>Entrar</Link>
              <Link href="/cadastro" className={styles.btnCadastro}>Cadastro</Link>
            </>
          )}
        </div>
      </div>

      <button
        className={styles.menuBtn}
        onClick={() => setOpen(!open)}
        type="button"
        aria-label={open ? "Fechar menu de navegação" : "Abrir menu de navegação"}
        aria-expanded={open}
      >
        <span aria-hidden="true">{open ? "✕" : "☰"}</span>
      </button>

      {open && (
        <nav className={styles.mobileMenu} aria-label="Menu mobile">
          <button type="button" onClick={() => goTo("/")} className={styles.mobileLink}>Início</button>
          <button type="button" onClick={() => goTo("/sobre-nos")} className={styles.mobileLink}>Sobre nós</button>
          <button type="button" onClick={() => goTo("/adocao-clinicas")} className={styles.mobileLink}>Adoção &amp; Clínicas</button>
          <button type="button" onClick={() => goTo("/ajuda")} className={styles.mobileLink}>Ajuda</button>

          <div className={styles.mobileAcoes}>
            <div className={styles.botoes}>
              {sessao.logado ? (
                <>
                  <button type="button" onClick={() => goTo(sessao.destino)} className={styles.btnEntrar}>Painel</button>
                  <button type="button" onClick={() => { setOpen(false); sair(); }} className={styles.btnCadastro}>Sair</button>
                </>
              ) : (
                <>
                  <button type="button" onClick={() => goTo("/login")} className={styles.btnEntrar}>Entrar</button>
                  <button type="button" onClick={() => goTo("/cadastro")} className={styles.btnCadastro}>Cadastro</button>
                </>
              )}
            </div>
          </div>
        </nav>
      )}
    </header>
  );
}

export default Header;
