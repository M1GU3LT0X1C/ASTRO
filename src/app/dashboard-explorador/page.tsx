"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { PawPrint, CalendarDays } from "lucide-react";
import { listarPetsTutor, type PetExplorador } from "@/lib/explorador";
import { horaCurta, listarAgenda, proximosCompromissos, type Compromisso } from "@/lib/painel";
import Carregamento from "@/components/carregamento/Carregamento";
import styles from "./Painel.module.css";

const acoes = [
  { titulo: "Adicionar Pet", href: "/dashboard-explorador/novo", icone: "/add-pet.svg", cor: "azul" },
  { titulo: "Agendar Consulta", href: "/dashboard-explorador/agenda", icone: "/agendar.svg", cor: "rosa" },
  { titulo: "Cupons Ativos", href: "/dashboard-explorador/recompensas", icone: "/cupom-ativo.svg", cor: "azul" },
  { titulo: "Explorar Próximos", href: "/dashboard-explorador/explorar", icone: "/ver-estacao.svg", cor: "rosa" },
] as const;

export default function DashboardExploradorPage() {
  const [pets, setPets] = useState<PetExplorador[]>([]);
  const [agenda, setAgenda] = useState<Compromisso[]>([]);
  const [carregou, setCarregou] = useState(false);

  useEffect(() => {
    const atualizar = () => {
      Promise.all([listarPetsTutor().catch(() => []), listarAgenda().catch(() => [])])
        .then(([listaPets, listaAgenda]) => { setPets(listaPets); setAgenda(listaAgenda); })
        .finally(() => setCarregou(true));
    };
    atualizar();
    window.addEventListener("focus", atualizar);
    return () => window.removeEventListener("focus", atualizar);
  }, []);

  const proximos = proximosCompromissos(agenda);

  return (
    <div className={styles.pagina}>
      <section className={styles.boasVindas}>
        <h1>Olá, Explorador! Que bom te ver no centro de controle!</h1>
        <p>Acompanhe seus pets e compromissos em um só lugar.</p>
      </section>
      <section className={styles.acoesRapidas}>
        <h2>Acesso rápido</h2>
        <div className={styles.acoesGrid}>
          {acoes.map((a) => (
            <Link key={a.titulo} href={a.href} className={`${styles.acao} ${a.cor === "azul" ? styles.acaoAzul : styles.acaoRosa}`}>
              <img src={a.icone} alt="" className={styles.iconeAcao} aria-hidden="true" />{a.titulo}
            </Link>
          ))}
        </div>
      </section>
      <div className={styles.cardsGrid}>
        <section className={styles.cardSaude}>
          <h2>Saúde dos meus pets</h2>
          <div className={styles.conteudoSaude}>
            {!carregou ? <Carregamento compacto titulo="Carregando seus pets" descricao="Consultando prontuários e vacinas..." /> : pets.length === 0 ? (
              <div className={styles.estadoVazio}><PawPrint size={34} /><strong>Nenhum pet cadastrado</strong><p>Cadastre seu pet para começar a acompanhar suas informações de saúde.</p></div>
            ) : (
              <div className={styles.listaDinamica}>
                {pets.map((p) => (
                  <div key={p.id} className={styles.petResumo}>
                    <strong>{p.nome}</strong>
                    <span>{p.microchip ? `Microchip: ${p.microchip}` : "Microchip não informado"}</span>
                    <span>{p.vacinas.length} vacina(s) registrada(s) · {p.exames.length} exame(s)</span>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className={styles.botoesCard}><Link className={styles.botaoAzul} href="/dashboard-explorador/meus-pets">{pets.length ? "Ver prontuários" : "Cadastrar pet"}</Link></div>
        </section>
        <section className={styles.cardCompromisso}>
          <h2>Próximo compromisso</h2>
          <div className={styles.conteudoCompromisso}>
            {!carregou ? <Carregamento compacto titulo="Carregando agenda" descricao="Buscando seus próximos compromissos..." /> : proximos.length === 0 ? (
              <div className={styles.estadoVazio}><CalendarDays size={34} /><strong>Nenhum compromisso agendado</strong><p>Seus próximos atendimentos aparecerão aqui quando forem cadastrados.</p></div>
            ) : (
              <div className={styles.listaDinamica}>
                <strong>{proximos[0].descricao}</strong>
                <p>{proximos[0].pet || "Pet não informado"}</p>
                <p>{new Date(proximos[0].data + "T12:00:00").toLocaleDateString("pt-BR")}{proximos[0].hora ? ` às ${horaCurta(proximos[0].hora)}` : ""}</p>
                {proximos[0].local && <p>{proximos[0].local}</p>}
                {proximos.length > 1 && <p>+ {proximos.length - 1} compromisso(s) futuro(s)</p>}
              </div>
            )}
          </div>
          <div className={styles.botoesCard}><Link className={styles.botaoRosa} href="/dashboard-explorador/agenda">Ver agenda</Link></div>
        </section>
      </div>
    </div>
  );
}
