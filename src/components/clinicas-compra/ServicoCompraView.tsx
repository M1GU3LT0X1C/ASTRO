"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MessageCircle } from "lucide-react";
import {
  buscarServicoClinica,
  formatarMoeda,
  type ServicoClinica,
  type AdicionalServico,
} from "@/lib/clinicasCarrinho";
import { buscarOng, type Ong } from "@/lib/ong";
import { alerta } from "@/lib/alerta";
import Carregamento from "@/components/carregamento/Carregamento";
import styles from "./ClinicasCompra.module.css";

interface ServicoCompraViewProps {
  clinicaId: string;
  servicoId: string;
  basePath: "/dashboard-explorador" | "/dashboard";
}

export function ServicoCompraView({
  clinicaId,
  servicoId,
  basePath,
}: ServicoCompraViewProps) {
  const router = useRouter();
  const [clinica, setClinica] = useState<Ong | null>(null);
  const [servico, setServico] = useState<ServicoClinica | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [selecionadosIds, setSelecionadosIds] = useState<string[]>([]);

  useEffect(() => {
    let ativo = true;

    async function carregar() {
      const [dadosOng, dadosServico] = await Promise.all([
        buscarOng(clinicaId).catch(() => null),
        buscarServicoClinica(clinicaId, servicoId).catch(() => null),
      ]);
      if (!ativo) return;
      setClinica(dadosOng);
      setServico(dadosServico);
      setCarregando(false);
    }

    carregar();
    return () => {
      ativo = false;
    };
  }, [clinicaId, servicoId]);

  if (carregando) {
    return (
      <div className={styles.wrapper}>
        <Carregamento
          titulo="Carregando serviço"
          descricao="Buscando detalhes e valores do atendimento presencial..."
        />
      </div>
    );
  }

  if (!servico) {
    return (
      <div className={styles.wrapper}>
        <div
          className={styles.painelBorda}
          style={{
            textAlign: "center",
            padding: "48px 24px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 12,
          }}
        >
          <strong style={{ fontSize: 17, color: "#0d0062" }}>
            Serviço não encontrado
          </strong>
          <p style={{ margin: 0, color: "#666", fontSize: 14 }}>
            Este serviço não está mais disponível ou ainda não foi cadastrado.
          </p>
          <Link
            href={`${basePath}/clinicas/${clinicaId}`}
            className={styles.btnContinuarComprando}
          >
            Voltar ao perfil da clínica
          </Link>
        </div>
      </div>
    );
  }

  const adicionaisSelecionados = (servico.adicionais || []).filter((a) =>
    selecionadosIds.includes(a.id)
  );
  const valorEstimado =
    servico.precoBase +
    adicionaisSelecionados.reduce((acc, item) => acc + item.preco, 0);

  function handleAgendarPresencialmente() {
    if (clinica?.usuarioId) {
      router.push(
        `${basePath}/mensagens?destinatario=${encodeURIComponent(clinica.usuarioId)}`
      );
      return;
    }
    const whatsappLimpo = clinica?.whatsapp?.replace(/\D/g, "");
    if (whatsappLimpo) {
      window.open(
        `https://wa.me/55${whatsappLimpo}`,
        "_blank",
        "noopener,noreferrer"
      );
      return;
    }
    alerta.info(
      "Atendimento presencial",
      "Os serviços são realizados presencialmente na clínica. Consulte os contatos no perfil da estação."
    );
  }

  function handleAlternarAdicional(adicional: AdicionalServico) {
    setSelecionadosIds((atual) =>
      atual.includes(adicional.id)
        ? atual.filter((id) => id !== adicional.id)
        : [...atual, adicional.id]
    );
  }

  return (
    <div className={styles.wrapper} data-node-id="1487:96">
      <div className={styles.containerCompraServico}>
        <div className={styles.bannerServicoCompra}>
          {(servico.bannerUrl || clinica?.capaUrl) && (
            <img
              src={(servico.bannerUrl || clinica?.capaUrl)!}
              alt={servico.titulo}
            />
          )}

          <div className={styles.pilulaVerCarrinhoWrap}>
            <Link
              href={`${basePath}/clinicas/${clinicaId}`}
              className={styles.btnVerCarrinhoRosa}
            >
              <span>← Voltar à clínica</span>
            </Link>
          </div>
        </div>

        <div className={styles.cardCorpoCompra}>
          <div className={styles.cabecalhoServicoPrincipal}>
            <div className={styles.infoServicoTexto}>
              <h3>{servico.titulo}</h3>
              <p>{servico.descricao}</p>
            </div>

            <button
              type="button"
              className={styles.btnPrecoServico}
              onClick={handleAgendarPresencialmente}
              title="Conversar com a clínica para agendar presencialmente"
            >
              <MessageCircle size={16} aria-hidden="true" />
              <span>
                {servico.tipoPrecificacao === "fixo"
                  ? `Agendar · ${formatarMoeda(valorEstimado)}`
                  : `A partir de ${formatarMoeda(valorEstimado)}`}
              </span>
            </button>
          </div>

          {servico.adicionais && servico.adicionais.length > 0 && (
            <>
              <h4 className={styles.tituloAdicioneServicos}>
                Adicionais disponíveis no atendimento presencial
              </h4>

              <div className={styles.listaAdicionais}>
                {servico.adicionais.map((adicional) => {
                  const selecionado = selecionadosIds.includes(adicional.id);
                  return (
                    <div key={adicional.id} className={styles.cardAdicional}>
                      <div className={styles.cardAdicionalTexto}>
                        <h4>{adicional.titulo}</h4>
                        <p>{adicional.descricao}</p>
                      </div>

                      <button
                        type="button"
                        aria-pressed={selecionado}
                        onClick={() => handleAlternarAdicional(adicional)}
                        className={`${styles.btnAdicionarExtra} ${
                          selecionado ? styles.btnAdicionarExtraAtivo : ""
                        }`}
                      >
                        {selecionado ? "✓ " : "+ "}
                        {formatarMoeda(adicional.preco)}
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
