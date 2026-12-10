"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { SidebarClinica } from "@/components/dashboard-clinica/SidebarClinica";
import { buscarMe } from "@/lib/perfil";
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
  const ocultarCabecalho = pathname === "/dashboard-clinica/cupons" || pathname === "/dashboard-clinica/metricas" || pathname === "/dashboard-clinica/servicos/novo" || pathname === "/dashboard-clinica/config" || pathname.startsWith("/dashboard-clinica/config/");

  useEffect(() => {
    let ativo = true;
    buscarMe()
      .then((me) => {
        if (!ativo) return;
        if (!me.ong && (me.tutor || me.tipo === "EXPLORADOR")) {
          router.replace("/dashboard-explorador");
          return;
        }
        const ehClinica = me.tipo === "ESTACAO" || me.ong?.tipoPerfil === "estacao";
        if (me.ong && !ehClinica) {
          router.replace("/dashboard");
        }
      })
      .catch(() => null);
    return () => {
      ativo = false;
    };
  }, [router]);

  return (
    <div className={styles.container}>
      <SidebarClinica />
      <div className={styles.main}>
        <div className={styles.painel}>
          {!ocultarCabecalho && (
            <header className={styles.topbar}>
              <div className={styles.direita}>
                <span className={styles.bolinha} aria-hidden="true" />
                <strong className={styles.nomeTopo}>{nomeClinica || "Clínica"}</strong>
              </div>
            </header>
          )}
          <main id="conteudo-principal" tabIndex={-1} className={styles.conteudo}>{children}</main>
        </div>
      </div>
    </div>
  );
}
