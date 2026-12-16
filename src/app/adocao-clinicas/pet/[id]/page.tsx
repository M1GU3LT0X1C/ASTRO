"use client";

import { useParams } from "next/navigation";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { PetDetalheView } from "@/components/adocao-detalhes/PetDetalheView";
import styles from "../../perfil-publico.module.css";

export default function PetPublico() {
  const { id } = useParams<{ id: string }>();

  return (
    <>
      <Header />
      <main id="conteudo-principal" tabIndex={-1} className={styles.main}>
        <PetDetalheView id={id} modo="publico" />
      </main>
      <Footer />
    </>
  );
}
