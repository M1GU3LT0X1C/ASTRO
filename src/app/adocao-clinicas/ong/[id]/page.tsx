"use client";

import { useParams } from "next/navigation";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { OngDetalheView } from "@/components/adocao-detalhes/OngDetalheView";
import styles from "../../perfil-publico.module.css";

export default function OngPublica() {
  const { id } = useParams<{ id: string }>();

  return (
    <>
      <Header />
      <main id="conteudo-principal" tabIndex={-1} className={styles.main}>
        <OngDetalheView id={id} modo="publico" />
      </main>
      <Footer />
    </>
  );
}
