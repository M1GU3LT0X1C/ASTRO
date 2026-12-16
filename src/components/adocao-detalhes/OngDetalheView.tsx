"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Heart, House, MapPin, MessageCircle, PawPrint, Stethoscope } from "lucide-react";
import { alerta } from "@/lib/alerta";
import { ErroApi } from "@/lib/api";
import { listarDisponiveis, type AnimalTela } from "@/lib/animais";
import { useConta } from "@/lib/conta";
import {
  ROTULO_TIPO_PERFIL,
  avaliarOng,
  buscarOng,
  listarAvaliacoes,
  localizacaoOng,
  registrarVisualizacao,
  type Avaliacao,
  type Ong,
} from "@/lib/ong";
import { adicionarFavorito, listarFavoritos, removerFavorito } from "@/lib/painel";
import Carregamento from "@/components/carregamento/Carregamento";
import styles from "@/app/adocao-clinicas/perfil-publico.module.css";

const VAGAS: Record<string, { texto: string; classe: string }> = {
  com: { texto: "Com vagas", classe: "chipVerde" },
  lotado: { texto: "Lotado", classe: "chipAmarelo" },
  superlotado: { texto: "Superlotado", classe: "chipRosa" },
};
const MORADIA: Record<string, string> = {
  qualquer: "Casa ou apartamento",
  casa: "Somente casa",
  apartamento: "Somente apartamento",
};

function Estrelas({ nota, onEscolher }: { nota: number; onEscolher?: (n: number) => void }) {
  return (
    <span className={styles.estrelas} aria-label={`${nota} de 5 estrelas`}>
      {[1, 2, 3, 4, 5].map((n) =>
        onEscolher ? (
          <button
            key={n}
            type="button"
            className={`${styles.estrela} ${n <= nota ? styles.estrelaAtiva : ""}`}
            onClick={() => onEscolher(n)}
            aria-label={`${n} estrela${n > 1 ? "s" : ""}`}
          >
            ★
          </button>
        ) : (
          <span
            key={n}
            className={`${styles.estrela} ${n <= Math.round(nota) ? styles.estrelaAtiva : ""}`}
            style={{ fontSize: 16, cursor: "default" }}
            aria-hidden="true"
          >
            ★
          </span>
        )
      )}
    </span>
  );
}

type Props = {
  id: string;
  modo: "explorador" | "publico";
};

export function OngDetalheView({ id, modo }: Props) {
  const router = useRouter();
  const conta = useConta();
  const [ong, setOng] = useState<Ong | null>(null);
  const [erro, setErro] = useState("");
  const [pets, setPets] = useState<AnimalTela[]>([]);
  const [avaliacoes, setAvaliacoes] = useState<Avaliacao[]>([]);
  const [favorito, setFavorito] = useState(false);
  const [nota, setNota] = useState(0);
  const [comentario, setComentario] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [verificandoAcao, setVerificandoAcao] = useState(false);

  const rotaBase = modo === "explorador" ? "/dashboard-explorador" : "/adocao-clinicas";
  const rotaFallback = modo === "explorador" ? "/dashboard-explorador/explorar" : "/adocao-clinicas";

  useEffect(() => {
    let ativo = true;
    buscarOng(id)
      .then((dados) => {
        if (ativo) setOng(dados);
      })
      .catch(() => {
        if (ativo) setErro("Perfil não encontrado.");
      });
    listarAvaliacoes(id)
      .then((lista) => {
        if (ativo) setAvaliacoes(lista);
      })
      .catch(() => {});
    listarDisponiveis()
      .then((lista) => {
        if (ativo) setPets(lista.filter((p) => p.ong_id === id));
      })
      .catch(() => {});
    registrarVisualizacao("ong", id);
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
        if (ativo) setFavorito(lista.some((f) => f.tipo === "ong" && f.alvoId === id));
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
      if (favorito) await removerFavorito("ong", id);
      else await adicionarFavorito("ong", id);
      setFavorito(!favorito);
    } catch (err) {
      if (err instanceof ErroApi && (err.status === 403 || err.status === 404)) {
        const rec = await conta.garantirContaExplorador();
        if (rec.ok) {
          try {
            if (favorito) await removerFavorito("ong", id);
            else await adicionarFavorito("ong", id);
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

  async function abrirChat() {
    if (!ong?.usuarioId) return;
    if (!(await exigirExplorador("enviar mensagens"))) return;
    router.push(`/dashboard-explorador/mensagens?destinatario=${encodeURIComponent(ong.usuarioId)}`);
  }

  async function avaliar(e: FormEvent) {
    e.preventDefault();
    if (!(await exigirExplorador("avaliar"))) return;
    if (nota < 1) {
      alerta.aviso("Escolha uma nota", "Clique nas estrelas para dar sua nota.");
      return;
    }
    setEnviando(true);
    try {
      try {
        await avaliarOng(id, nota, comentario.trim() || undefined);
      } catch (err) {
        if (err instanceof ErroApi && (err.status === 403 || err.status === 404)) {
          const rec = await conta.garantirContaExplorador();
          if (rec.ok) {
            await avaliarOng(id, nota, comentario.trim() || undefined);
          } else {
            throw err;
          }
        } else {
          throw err;
        }
      }
      const [atualizada, lista] = await Promise.all([buscarOng(id), listarAvaliacoes(id)]);
      setOng(atualizada);
      setAvaliacoes(lista);
      setComentario("");
      alerta.sucesso("Obrigado pela avaliação!");
    } catch (err) {
      alerta.erro("Não foi possível avaliar", err instanceof Error ? err.message : undefined);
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

  const estacao = ong?.tipoPerfil === "estacao";
  const vagas = ong ? VAGAS[ong.statusVagas] : null;
  const instagram = ong?.instagram?.replace(/^@/, "");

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
            {erro} <Link href={rotaFallback}>Voltar para a busca</Link>
          </div>
        ) : !ong ? (
          <Carregamento
            titulo="Carregando perfil"
            descricao="Buscando informações, contatos e pets disponíveis..."
          />
        ) : (
          <>
            <div
              className={styles.capa}
              style={ong.capaUrl ? { backgroundImage: `url(${ong.capaUrl})` } : undefined}
            />
            <div className={styles.cartao}>
              <div className={styles.logo}>
                {ong.logoUrl ? (
                  <img src={ong.logoUrl} alt={ong.nomeOrganizacao} />
                ) : estacao ? (
                  <Stethoscope size={40} />
                ) : (
                  <House size={40} />
                )}
              </div>
              <h1 className={styles.nome}>
                {ong.nomeOrganizacao}
                {ong.verificada && <span className={styles.selo}>✓ Verificada</span>}
              </h1>
              <p className={styles.sub}>
                {ROTULO_TIPO_PERFIL[ong.tipoPerfil || ""] || "Base Estelar"} ·{" "}
                <MapPin size={14} aria-hidden="true" /> {ong.endereco || localizacaoOng(ong)}
                {ong.ocultarEndereco && <small>(endereço exato oculto)</small>}
              </p>
              <div className={styles.chips}>
                {!estacao && vagas && (
                  <span className={`${styles.chip} ${styles[vagas.classe]}`}>{vagas.texto}</span>
                )}
                {ong.raioAtuacao && (
                  <span className={styles.chip}>Atua num raio de {ong.raioAtuacao} km</span>
                )}
                {ong.totalAvaliacoes > 0 && (
                  <span className={styles.chip}>
                    ★ {ong.mediaAvaliacao.toFixed(1)} ({ong.totalAvaliacoes} avaliação
                    {ong.totalAvaliacoes > 1 ? "ões" : ""})
                  </span>
                )}
              </div>
              {ong.descricao && <p className={styles.texto}>{ong.descricao}</p>}
              <div className={styles.acoes}>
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
                {ong.usuarioId && (
                  <button
                    type="button"
                    className={styles.botao}
                    disabled={verificandoAcao}
                    onClick={abrirChat}
                  >
                    <MessageCircle size={16} /> Enviar mensagem
                  </button>
                )}
              </div>
            </div>

            <div className={styles.topo}>
              <div className={styles.cartao}>
                <h2 className={styles.secaoTitulo}>Contatos</h2>
                <div className={styles.contatos}>
                  {ong.whatsapp && (
                    <a
                      href={`https://wa.me/55${ong.whatsapp.replace(/\D/g, "")}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      WhatsApp: {ong.whatsapp}
                    </a>
                  )}
                  {ong.emailPublico && <a href={`mailto:${ong.emailPublico}`}>{ong.emailPublico}</a>}
                  {instagram && (
                    <a
                      href={`https://instagram.com/${encodeURIComponent(instagram)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Instagram: @{instagram}
                    </a>
                  )}
                  {ong.facebook && <span>Facebook: {ong.facebook}</span>}
                  {ong.site && /^https?:\/\//.test(ong.site) && (
                    <a href={ong.site} target="_blank" rel="noopener noreferrer">
                      {ong.site}
                    </a>
                  )}
                  {!ong.whatsapp && !ong.emailPublico && !instagram && !ong.facebook && !ong.site && (
                    <span>Nenhum contato público informado.</span>
                  )}
                </div>
                {!estacao && (
                  <>
                    <h2 className={styles.secaoTitulo}>Critérios para adoção</h2>
                    <div className={styles.contatos}>
                      <span>Idade mínima: {ong.idadeMinima ?? 18} anos</span>
                      <span>Moradia: {MORADIA[ong.moradiaAceita] || "Casa ou apartamento"}</span>
                      {ong.exigeEntrevista && <span>✓ Entrevista com o adotante</span>}
                      {ong.exigeVisita && <span>✓ Visita ao lar</span>}
                      {ong.exigeTermo && <span>✓ Termo de responsabilidade</span>}
                    </div>
                  </>
                )}
              </div>

              <div className={styles.cartao}>
                <h2 className={styles.secaoTitulo}>Avaliações</h2>
                <form className={styles.formulario} onSubmit={avaliar}>
                  <span>
                    Sua nota: <Estrelas nota={nota} onEscolher={setNota} />
                  </span>
                  <textarea
                    value={comentario}
                    onChange={(e) => setComentario(e.target.value)}
                    maxLength={1000}
                    placeholder="Conte como foi sua experiência (opcional)"
                  />
                  <div className={styles.acoes}>
                    <button type="submit" className={styles.botao} disabled={enviando || verificandoAcao}>
                      {enviando ? "Enviando..." : "Avaliar"}
                    </button>
                  </div>
                </form>
                {avaliacoes.length === 0 ? (
                  <p className={styles.aviso}>Nenhuma avaliação ainda.</p>
                ) : (
                  avaliacoes.map((a) => (
                    <div key={a.id} className={styles.avaliacao}>
                      <strong>{a.autor}</strong> <Estrelas nota={a.nota} />{" "}
                      <small>{new Date(a.criadoEm).toLocaleDateString("pt-BR")}</small>
                      {a.comentario && <p>{a.comentario}</p>}
                    </div>
                  ))
                )}
              </div>
            </div>

            {!estacao && (
              <div className={styles.cartao}>
                <h2 className={styles.secaoTitulo}>Astros para adoção</h2>
                {pets.length === 0 ? (
                  <p className={styles.aviso}>Nenhum pet disponível para adoção no momento.</p>
                ) : (
                  <div className={styles.lista}>
                    {pets.map((p) => (
                      <Link key={p.id} href={`${rotaBase}/pet/${p.id}`} className={styles.petCard}>
                        <span>{p.foto_url ? <img src={p.foto_url} alt="" /> : <PawPrint size={30} />}</span>
                        <strong>{p.nome}</strong>
                        <small>
                          {p.sexo === "femea" ? "Fêmea" : "Macho"}
                          {p.idade_texto ? ` · ${p.idade_texto}` : ""}
                        </small>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
