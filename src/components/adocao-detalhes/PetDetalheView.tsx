"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Heart, House, MessageCircle, PawPrint } from "lucide-react";
import { alerta } from "@/lib/alerta";
import { ErroApi } from "@/lib/api";
import {
  CONVIVENCIAS,
  STATUS_PET,
  TEMPERAMENTOS,
  URGENCIAS,
  buscarAnimal,
  type AnimalTela,
} from "@/lib/animais";
import { minhasSolicitacoes, solicitarAdocao, EM_ANDAMENTO } from "@/lib/adocoes";
import { useConta } from "@/lib/conta";
import { buscarQuestionario, questionarioCompleto } from "@/lib/explorador";
import { registrarVisualizacao } from "@/lib/ong";
import { adicionarFavorito, listarFavoritos, removerFavorito } from "@/lib/painel";
import Carregamento from "@/components/carregamento/Carregamento";
import styles from "@/app/adocao-clinicas/perfil-publico.module.css";

const ESPECIE: Record<string, string> = { cachorro: "Canino", gato: "Felino", outro: "Outro" };
const PORTE: Record<string, string> = {
  pequeno: "Pequeno porte",
  medio: "Médio porte",
  grande: "Grande porte",
};

type Props = {
  id: string;
  modo: "explorador" | "publico";
};

export function PetDetalheView({ id, modo }: Props) {
  const router = useRouter();
  const conta = useConta();
  const [pet, setPet] = useState<AnimalTela | null>(null);
  const [erro, setErro] = useState("");
  const [favorito, setFavorito] = useState(false);
  const [formAberto, setFormAberto] = useState(false);
  const [mensagem, setMensagem] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [verificandoAcao, setVerificandoAcao] = useState(false);
  const [jaSolicitou, setJaSolicitou] = useState(false);
  const [questionarioOk, setQuestionarioOk] = useState(true);

  const rotaBase = modo === "explorador" ? "/dashboard-explorador" : "/adocao-clinicas";
  const rotaFallback = modo === "explorador" ? "/dashboard-explorador/explorar" : "/adocao-clinicas";

  useEffect(() => {
    let ativo = true;
    buscarAnimal(id)
      .then((dados) => {
        if (ativo) setPet(dados);
      })
      .catch(() => {
        if (ativo) setErro("Pet não encontrado.");
      });
    registrarVisualizacao("pet", id);
    return () => {
      ativo = false;
    };
  }, [id]);

  const podeCarregarDadosTutor = modo === "explorador" || conta.ehExplorador;
  useEffect(() => {
    if (!podeCarregarDadosTutor) return;
    let ativo = true;
    listarFavoritos()
      .then((lista) => {
        if (ativo) setFavorito(lista.some((f) => f.tipo === "pet" && f.alvoId === id));
      })
      .catch(() => {});
    minhasSolicitacoes()
      .then((lista) => {
        if (ativo) {
          setJaSolicitou(lista.some((s) => s.petId === id && EM_ANDAMENTO.includes(s.status)));
        }
      })
      .catch(() => {});
    buscarQuestionario()
      .then((q) => {
        if (ativo) setQuestionarioOk(questionarioCompleto(q));
      })
      .catch(() => {});
    return () => {
      ativo = false;
    };
  }, [podeCarregarDadosTutor, conta.me?.tutor, id]);

  async function exigirExplorador(acao: string): Promise<boolean> {
    if (verificandoAcao) return false;
    setVerificandoAcao(true);
    try {
      const resultado = await conta.garantirContaExplorador();
      if (resultado.ok) return true;

      if (resultado.motivo === "deslogado") {
        const ok = await alerta.confirmar({
          title: "Entre na sua conta",
          text: `Para ${acao}, faça login ou crie sua conta de Explorador.`,
          confirmText: "Fazer login",
        });
        if (ok) router.push("/login");
        return false;
      }

      alerta.info("Disponível para Exploradores", `Somente contas de Explorador podem ${acao}.`);
      return false;
    } finally {
      setVerificandoAcao(false);
    }
  }

  async function alternarFavorito() {
    if (!(await exigirExplorador("salvar favoritos"))) return;
    try {
      if (favorito) await removerFavorito("pet", id);
      else await adicionarFavorito("pet", id);
      setFavorito(!favorito);
    } catch (err) {
      if (err instanceof ErroApi && (err.status === 403 || err.status === 404)) {
        const rec = await conta.garantirContaExplorador();
        if (rec.ok) {
          try {
            if (favorito) await removerFavorito("pet", id);
            else await adicionarFavorito("pet", id);
            setFavorito(!favorito);
            return;
          } catch {
            // cai na mensagem de erro abaixo
          }
        }
      }
      alerta.erro("Não foi possível atualizar o favorito");
    }
  }

  async function abrirFormAdocao() {
    if (!(await exigirExplorador("pedir adoção"))) return;
    setFormAberto(true);
  }

  async function abrirChatOng() {
    if (!pet?.ong_usuario_id) return;
    if (!(await exigirExplorador("conversar com a ONG"))) return;
    router.push(`/dashboard-explorador/mensagens?destinatario=${encodeURIComponent(pet.ong_usuario_id)}`);
  }

  async function enviarSolicitacao(e: FormEvent) {
    e.preventDefault();
    if (!(await exigirExplorador("pedir adoção"))) return;
    setEnviando(true);
    try {
      try {
        await solicitarAdocao(id, mensagem.trim() || undefined);
      } catch (err) {
        if (err instanceof ErroApi && (err.status === 403 || err.status === 404)) {
          const rec = await conta.garantirContaExplorador();
          if (rec.ok) {
            await solicitarAdocao(id, mensagem.trim() || undefined);
          } else {
            throw err;
          }
        } else {
          throw err;
        }
      }
      setJaSolicitou(true);
      setFormAberto(false);
      const ver = await alerta.confirmar({
        title: "Solicitação enviada! 🎉",
        text: `A ONG vai analisar seu pedido para adotar ${pet?.nome}. Acompanhe o andamento em Minhas adoções.`,
        confirmText: "Ver minhas adoções",
        cancelText: "Continuar aqui",
        icon: "success",
      });
      if (ver) router.push("/dashboard-explorador/adocoes");
    } catch (err) {
      alerta.erro("Não foi possível enviar", err instanceof Error ? err.message : undefined);
    } finally {
      setEnviando(false);
    }
  }

  function voltar() {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
      return;
    }
    router.push(rotaFallback);
  }

  const disponivel = pet?.status === "disponivel";

  return (
    <div className={modo === "explorador" ? styles.interno : undefined}>
      <div className={modo === "explorador" ? styles.containerInterno : styles.container}>
        <button
          type="button"
          className={styles.voltar}
          onClick={voltar}
          style={{ background: "none", border: "none", cursor: "pointer", padding: 0 }}
        >
          ← Voltar
        </button>

        {erro ? (
          <div className={styles.estado}>
            {erro} <Link href={rotaFallback}>Buscar outros pets</Link>
          </div>
        ) : !pet ? (
          <Carregamento
            titulo="Carregando detalhes do pet"
            descricao="Buscando informações e histórico de saúde..."
          />
        ) : (
          <div className={styles.topo}>
            <div className={styles.cartao}>
              <div className={styles.fotoGrande}>
                {pet.foto_url ? <img src={pet.foto_url} alt={pet.nome} /> : <PawPrint size={64} />}
              </div>
              {pet.ong_id && (
                <Link href={`${rotaBase}/ong/${pet.ong_id}`} className={styles.ongMini}>
                  <span>
                    {pet.logo_ong ? <img src={pet.logo_ong} alt="" /> : <House size={22} />}
                  </span>
                  <span>
                    <strong>{pet.nome_ong}</strong>
                    <br />
                    <small>{[pet.cidade, pet.estado].filter(Boolean).join(" - ") || "Ver perfil"}</small>
                  </span>
                </Link>
              )}
            </div>

            <div className={styles.cartao}>
              <h1 className={styles.nome}>
                {pet.nome}
                {!disponivel && (
                  <span className={`${styles.chip} ${styles.chipAmarelo}`}>
                    {STATUS_PET[pet.status] || pet.status}
                  </span>
                )}
              </h1>
              <p className={styles.sub}>
                {[
                  ESPECIE[pet.especie],
                  pet.raca,
                  pet.sexo === "femea" ? "Fêmea" : "Macho",
                  pet.idade_texto ? pet.idade_texto : null,
                  PORTE[pet.porte],
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>

              <div className={styles.chips}>
                {pet.castrado && <span className={`${styles.chip} ${styles.chipVerde}`}>Castrado(a)</span>}
                {pet.vacinado && <span className={`${styles.chip} ${styles.chipVerde}`}>Vacinado(a)</span>}
                {pet.vermifugado && <span className={`${styles.chip} ${styles.chipVerde}`}>Vermifugado(a)</span>}
                {pet.cuidados_especiais && (
                  <span className={`${styles.chip} ${styles.chipRosa}`}>Precisa de cuidados especiais</span>
                )}
                {pet.urgencia !== "normal" && (
                  <span
                    className={`${styles.chip} ${
                      pet.urgencia === "critica" ? styles.chipRosa : styles.chipAmarelo
                    }`}
                  >
                    {URGENCIAS[pet.urgencia]}
                  </span>
                )}
                {pet.tempo_abrigo && <span className={styles.chip}>No abrigo há {pet.tempo_abrigo}</span>}
              </div>
              {pet.cor_pelagem && <p className={styles.texto}>Cores e pelagem: {pet.cor_pelagem}</p>}
              {pet.deficiencia && (
                <p className={styles.texto}>
                  Possui deficiência{pet.descricao_deficiencia ? `: ${pet.descricao_deficiencia}` : ""}
                </p>
              )}
              {pet.detalhes_cuidados && (
                <>
                  <h2 className={styles.secaoTitulo}>Cuidados especiais</h2>
                  <p className={styles.texto}>{pet.detalhes_cuidados}</p>
                </>
              )}

              {pet.temperamentos.length > 0 && (
                <>
                  <h2 className={styles.secaoTitulo}>Personalidade</h2>
                  <div className={styles.chips}>
                    {pet.temperamentos.map((t) => (
                      <span key={t} className={styles.chip}>
                        {TEMPERAMENTOS[t] || t}
                      </span>
                    ))}
                  </div>
                </>
              )}
              {pet.convivencia.length > 0 && (
                <>
                  <h2 className={styles.secaoTitulo}>Convivência</h2>
                  <div className={styles.chips}>
                    {pet.convivencia.map((c) => (
                      <span key={c} className={styles.chip}>
                        {CONVIVENCIAS[c] || c}
                      </span>
                    ))}
                  </div>
                </>
              )}
              {pet.historia && (
                <>
                  <h2 className={styles.secaoTitulo}>História</h2>
                  <p className={styles.texto}>{pet.historia}</p>
                </>
              )}
              {pet.recomendacoes && (
                <>
                  <h2 className={styles.secaoTitulo}>Recomendações da ONG</h2>
                  <p className={styles.texto}>{pet.recomendacoes}</p>
                </>
              )}

              <div className={styles.acoes}>
                {disponivel && (
                  <button
                    type="button"
                    className={styles.botao}
                    disabled={jaSolicitou || verificandoAcao}
                    onClick={abrirFormAdocao}
                  >
                    {jaSolicitou ? "Solicitação em andamento" : "Quero adotar"}
                  </button>
                )}
                <button
                  type="button"
                  className={styles.botaoSecundario}
                  aria-pressed={favorito}
                  disabled={verificandoAcao}
                  onClick={alternarFavorito}
                >
                  <Heart size={16} fill={favorito ? "currentColor" : "none"} />{" "}
                  {favorito ? "Favoritado" : "Favoritar"}
                </button>
                {pet.ong_usuario_id && (
                  <button
                    type="button"
                    className={styles.botaoSecundario}
                    disabled={verificandoAcao}
                    onClick={abrirChatOng}
                  >
                    <MessageCircle size={16} /> Conversar com a ONG
                  </button>
                )}
              </div>

              {formAberto && (
                <form className={styles.formulario} onSubmit={enviarSolicitacao}>
                  <strong>Pedido de adoção de {pet.nome}</strong>
                  {!questionarioOk && (
                    <p className={styles.aviso}>
                      Dica: responda o <Link href="/perfil-explorador">questionário de adoção</Link> no seu
                      perfil. A ONG usa essas respostas para analisar o pedido.
                    </p>
                  )}
                  <textarea
                    value={mensagem}
                    onChange={(e) => setMensagem(e.target.value)}
                    maxLength={1000}
                    placeholder="Conte um pouco sobre você e por que quer adotar (opcional)"
                  />
                  <div className={styles.acoes}>
                    <button type="submit" className={styles.botao} disabled={enviando}>
                      {enviando ? "Enviando..." : "Enviar solicitação"}
                    </button>
                    <button
                      type="button"
                      className={styles.botaoSecundario}
                      onClick={() => setFormAberto(false)}
                    >
                      Cancelar
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
