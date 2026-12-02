"use client";

import { useEffect, useState } from "react";
import { PawPrint } from "lucide-react";
import styles from "./Carregamento.module.css";

interface CarregamentoProps {
  titulo?: string;
  descricao?: string;
  pagina?: boolean;
  compacto?: boolean;
}

export default function Carregamento({
  titulo = "Preparando seu painel...",
  descricao = "Consultando informações na sua órbita Astro.",
  pagina = false,
  compacto = false,
}: CarregamentoProps) {
  const [demorando, setDemorando] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDemorando(true), 4500);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div
      className={
        pagina
          ? styles.pagina
          : compacto
          ? styles.compacto
          : styles.aviso
      }
      role="status"
      aria-live="polite"
    >
      <div className={styles.orbitaWrap} aria-hidden="true">
        <span className={styles.anelExterno} />
        <span className={styles.anelInterno} />
        <span className={styles.centro}>
          <PawPrint size={compacto ? 14 : pagina ? 22 : 16} />
        </span>
      </div>
      <div className={styles.texto}>
        <strong className={styles.titulo}>
          {titulo}
          <span className={styles.pontinhos} aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        </strong>
        <p className={styles.descricao}>
          {demorando
            ? "O servidor está acordando — aguarde só mais alguns instantes."
            : descricao}
        </p>
      </div>
    </div>
  );
}
