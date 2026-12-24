"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { mensagensRepository, type Contato, type Conversa, type Mensagem } from "@/lib/mensagens/repository";
import { ErroApi } from "@/lib/api";
import { garantirTutor } from "@/lib/perfil";
import { alerta } from "@/lib/alerta";
import { enviarImagemPublica } from "@/lib/upload";
import Carregamento from "@/components/carregamento/Carregamento";
import {
  Archive,
  ArrowLeft,
  Check,
  CheckCheck,
  EllipsisVertical,
  FileText,
  Info,
  MessageCircle,
  Paperclip,
  Phone,
  Search,
  Send,
  Smile,
} from "lucide-react";
import styles from "./Mensagens.module.css";

type Tipo = "ong" | "explorador";
const INTERVALO_ATUALIZACAO_MS = 5000;

const EMOJIS_RAPIDOS = [
  "🐾", "🐶", "🐱", "❤️", "😊", "🥰",
  "😁", "😂", "🙏", "👍", "🎉", "✨",
  "📍", "🏥", "🩺", "📅", "📸", "💬",
  "🤗", "😍", "🥺", "🤩", "👏", "⭐",
];

type ConteudoParseado =
  | { tipo: "texto"; texto: string }
  | { tipo: "imagem"; url: string; nome: string }
  | { tipo: "arquivo"; url: string; nome: string };

function parsearMensagem(texto: string): ConteudoParseado {
  const matchImg = texto.match(/^\[anexo:img\|([^|\]]+)\|([^\]]*)\]$/);
  if (matchImg) {
    return { tipo: "imagem", url: matchImg[1], nome: matchImg[2] || "Imagem" };
  }
  const matchArq = texto.match(/^\[anexo:arq\|([^|\]]+)\|([^\]]*)\]$/);
  if (matchArq) {
    return { tipo: "arquivo", url: matchArq[1], nome: matchArq[2] || "Arquivo" };
  }
  return { tipo: "texto", texto };
}

function resumirMensagem(texto: string): string {
  const parsed = parsearMensagem(texto);
  if (parsed.tipo === "imagem") return `📷 ${parsed.nome}`;
  if (parsed.tipo === "arquivo") return `📎 ${parsed.nome}`;
  return parsed.texto;
}

export default function Mensagens({ tipo }: { tipo: Tipo }) {
  const [conversas, setConversas] = useState<Conversa[]>([]);
  const [mensagens, setMensagens] = useState<Mensagem[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [resultados, setResultados] = useState<Contato[]>([]);
  const [selecionada, setSelecionada] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<"todas" | "naolidas" | "arquivadas">("todas");
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [enviandoAnexo, setEnviandoAnexo] = useState(false);
  const [mostrarEmojis, setMostrarEmojis] = useState(false);
  const [mostrarChatMobile, setMostrarChatMobile] = useState(false);
  const [menuAberto, setMenuAberto] = useState(false);
  const fimRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const anexoInputRef = useRef<HTMLInputElement>(null);
  const emojiWrapRef = useRef<HTMLDivElement>(null);
  const params = useSearchParams();
  const destinatario = params.get("destinatario");

  const carregarConversas = useCallback(async () => {
    try {
      setConversas(await mensagensRepository.listarConversas(tipo));
    } catch {
      setErro("Não foi possível carregar as conversas.");
    } finally {
      setCarregando(false);
    }
  }, [tipo]);

  const carregarMensagens = useCallback(async (id: string) => {
    try {
      setMensagens(await mensagensRepository.listarMensagens(id));
      // abrir marca como lidas as mensagens recebidas no servidor
      setConversas((prev) => prev.map((c) => (c.id === id ? { ...c, naoLidas: 0 } : c)));
    } catch {
      setErro("Não foi possível carregar as mensagens.");
    }
  }, []);

  useEffect(() => {
    let ativo = true;
    mensagensRepository.listarConversas(tipo)
      .then((dados) => { if (ativo) { setErro(""); setConversas(dados); } })
      .catch(async (err) => {
        if (tipo === "explorador" && err instanceof ErroApi && (err.status === 403 || err.status === 404)) {
          const nome = (typeof window !== "undefined" && localStorage.getItem("pessoa_nome")) || "Explorador";
          await garantirTutor(nome).catch(() => null);
          try {
            const dadosRetry = await mensagensRepository.listarConversas(tipo);
            if (ativo) { setErro(""); setConversas(dadosRetry); }
            return;
          } catch {
            // cai no erro abaixo
          }
        }
        if (ativo) setErro("Não foi possível carregar as conversas.");
      })
      .finally(() => { if (ativo) setCarregando(false); });
    return () => { ativo = false; };
  }, [tipo]);

  // atualizacao periodica (lista e conversa aberta) enquanto a aba estiver visivel
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      carregarConversas();
      if (selecionada) carregarMensagens(selecionada);
    }, INTERVALO_ATUALIZACAO_MS);
    return () => window.clearInterval(timer);
  }, [carregarConversas, carregarMensagens, selecionada]);

  // Fecha o seletor de emojis ao clicar fora ou pressionar Escape
  useEffect(() => {
    if (!mostrarEmojis) return;
    function aoClicarFora(e: PointerEvent) {
      if (!emojiWrapRef.current?.contains(e.target as Node)) {
        setMostrarEmojis(false);
      }
    }
    function aoTeclar(e: KeyboardEvent) {
      if (e.key === "Escape") setMostrarEmojis(false);
    }
    document.addEventListener("pointerdown", aoClicarFora);
    document.addEventListener("keydown", aoTeclar);
    return () => {
      document.removeEventListener("pointerdown", aoClicarFora);
      document.removeEventListener("keydown", aoTeclar);
    };
  }, [mostrarEmojis]);

  // link vindo de um perfil: /mensagens?destinatario=<id da conta>
  const ultimoDestinatario = useRef<string | null>(null);
  useEffect(() => {
    if (!destinatario || ultimoDestinatario.current === destinatario) return;
    ultimoDestinatario.current = destinatario;
    iniciarConversa(destinatario);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destinatario]);

  useEffect(() => {
    let ativo = true;
    const timer = window.setTimeout(() => {
      mensagensRepository.buscarContatos(busca, tipo)
        .then((dados) => { if (ativo) setResultados(dados); })
        .catch(() => { if (ativo) setResultados([]); });
    }, 300);
    return () => { ativo = false; window.clearTimeout(timer); };
  }, [busca, tipo]);

  useEffect(() => { fimRef.current?.scrollIntoView({ block: "end" }); }, [mensagens.length, selecionada]);

  const lista = useMemo(() => {
    const termo = busca.toLowerCase();
    return conversas.filter((c) =>
      (filtro === "arquivadas" ? c.arquivada : !c.arquivada)
      && (filtro !== "naolidas" || c.naoLidas > 0)
      && (c.nome.toLowerCase().includes(termo) || resumirMensagem(c.ultimaMensagem).toLowerCase().includes(termo)));
  }, [conversas, filtro, busca]);
  const contatosNovos = resultados.filter((r) => !conversas.some((c) => c.contatoId === r.id));
  const ativa = conversas.find((c) => c.id === selecionada);

  // Índice da última mensagem recebida do outro participante: garante que mensagens nossas anteriores a ela já foram vistas.
  const ultimoIndiceRecebido = useMemo(() => {
    let idx = -1;
    mensagens.forEach((m, i) => {
      if (!m.minha) idx = i;
    });
    return idx;
  }, [mensagens]);

  function abrir(id: string) {
    setSelecionada(id);
    setMensagens([]);
    carregarMensagens(id);
    setMostrarChatMobile(true);
    setMenuAberto(false);
    setMostrarEmojis(false);
  }

  function inserirEmoji(emoji: string) {
    setTexto((atual) => `${atual}${emoji}`);
    inputRef.current?.focus();
  }

  async function enviarConteudo(conteudo: string) {
    if (!selecionada || !conteudo || enviando) return;
    setEnviando(true);
    try {
      const nova = await mensagensRepository.enviarMensagem(selecionada, conteudo);
      setMensagens((prev) => [...prev, { ...nova, lida: false }]);
      setConversas((prev) => prev.map((c) => (c.id === selecionada
        ? { ...c, ultimaMensagem: nova.texto, hora: nova.hora, arquivada: false } : c)));
      return true;
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : "Não foi possível enviar a mensagem.");
      return false;
    } finally {
      setEnviando(false);
    }
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    const conteudo = texto.trim();
    if (!conteudo) return;
    setMostrarEmojis(false);
    const ok = await enviarConteudo(conteudo);
    if (ok) setTexto("");
  }

  async function enviarAnexo(arquivo?: File) {
    if (!arquivo || !selecionada || enviandoAnexo) return;
    const ehImagem = arquivo.type.startsWith("image/");
    const ehPdf = arquivo.type === "application/pdf";
    if (!ehImagem && !ehPdf) {
      alerta.aviso("Formato não suportado", "Envie uma imagem (JPG, PNG, WEBP) ou arquivo PDF.");
      return;
    }
    if (arquivo.size > 4 * 1024 * 1024) {
      alerta.aviso("Arquivo muito grande", "O limite para anexos nas mensagens é de 4 MB.");
      return;
    }

    setEnviandoAnexo(true);
    try {
      const url = await enviarImagemPublica(arquivo, "mensagens");
      const nomeLimpo = arquivo.name.replace(/[|\]]/g, "").slice(0, 80);
      const marcador = ehImagem ? `[anexo:img|${url}|${nomeLimpo}]` : `[anexo:arq|${url}|${nomeLimpo}]`;
      await enviarConteudo(marcador);
    } catch (err) {
      alerta.erro("Não foi possível enviar o anexo", err instanceof Error ? err.message : undefined);
    } finally {
      setEnviandoAnexo(false);
      if (anexoInputRef.current) anexoInputRef.current.value = "";
    }
  }

  async function iniciarConversa(id: string) {
    try {
      setErro("");
      const conversa = await mensagensRepository.iniciarConversa(id, tipo).catch(async (err) => {
        if (tipo === "explorador" && err instanceof ErroApi && (err.status === 403 || err.status === 404)) {
          const nome = (typeof window !== "undefined" && localStorage.getItem("pessoa_nome")) || "Explorador";
          await garantirTutor(nome).catch(() => null);
          return mensagensRepository.iniciarConversa(id, tipo);
        }
        throw err;
      });
      if (conversa) {
        setConversas((prev) => (prev.some((c) => c.id === conversa!.id) ? prev : [conversa!, ...prev]));
        setBusca("");
        abrir(conversa.id);
      }
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : "Não foi possível iniciar a conversa.");
    }
  }

  async function arquivar() {
    if (!ativa) return;
    try {
      await mensagensRepository.arquivarConversa(ativa.id, !ativa.arquivada);
      setConversas((prev) => prev.map((c) => (c.id === ativa.id ? { ...c, arquivada: !c.arquivada } : c)));
      setMenuAberto(false);
      setMostrarChatMobile(false);
      setSelecionada(null);
    } catch {
      setErro("Não foi possível arquivar a conversa.");
    }
  }

  return (
    <section className={styles.pagina} aria-label="Caixa de mensagens">
      <header className={styles.cabecalho}>
        <div className={styles.tituloBloco}><MessageCircle size={32} strokeWidth={2.4} aria-hidden="true"/><div><h1>Caixa de Entrada</h1><p>Veja as suas conversas</p></div></div>
        <label className={styles.pesquisa}><Search size={17} aria-hidden="true"/><input value={busca} onChange={e => setBusca(e.target.value)} placeholder={tipo === "explorador" ? "Buscar conversas ou ONGs..." : "Buscar conversas ou contatos..."} aria-label="Buscar mensagens" /></label>
      </header>
      <div className={styles.corpo}>
        <aside className={`${styles.lista} ${mostrarChatMobile ? styles.ocultaMobile : ""}`} aria-label="Lista de conversas">
          <div className={styles.abas} role="tablist" aria-label="Filtrar conversas">
            <button type="button" role="tab" aria-selected={filtro === "todas"} className={filtro === "todas" ? styles.abaAtiva : ""} onClick={() => setFiltro("todas")}>Todas</button>
            <button type="button" role="tab" aria-selected={filtro === "naolidas"} className={filtro === "naolidas" ? styles.abaAtiva : ""} onClick={() => setFiltro("naolidas")}>Não lidas</button>
            <button type="button" role="tab" aria-selected={filtro === "arquivadas"} className={filtro === "arquivadas" ? styles.abaAtiva : ""} onClick={() => setFiltro("arquivadas")}>Arquivadas</button>
          </div>
          <div className={styles.itens}>
            {carregando ? (
              <div style={{ padding: 10 }}>
                <Carregamento compacto titulo="Carregando conversas" descricao="Buscando suas mensagens..." />
              </div>
            ) : lista.length ? lista.map(c => (
              <button type="button" key={c.id} className={`${styles.contato} ${selecionada === c.id ? styles.contatoAtivo : ""}`} onClick={() => abrir(c.id)}>
                <span className={styles.avatar} aria-hidden="true">{c.nome.slice(0,1)}</span>
                <span className={styles.contatoTexto}><strong>{c.nome}</strong><small>{c.descricao}</small><span className={styles.resumo}>{resumirMensagem(c.ultimaMensagem)}</span></span>
                <span className={styles.hora}>{c.hora}{c.naoLidas > 0 && <i className={styles.ponto} aria-label={`${c.naoLidas} não lida(s)`} />}</span>
              </button>
            )) : <p className={styles.semConversas}>{busca.trim() ? "Nenhuma conversa encontrada." : "Nenhuma conversa ainda."}</p>}
            {busca.trim().length >= 2 && contatosNovos.length > 0 && <p className={styles.semConversas}>Iniciar nova conversa:</p>}
            {busca.trim().length >= 2 && contatosNovos.map(contato => (
              <button key={contato.id} className={styles.contato} type="button" onClick={() => iniciarConversa(contato.id)}>
                <span className={styles.avatar} aria-hidden="true">{contato.nome.slice(0,1)}</span>
                <span className={styles.contatoTexto}><strong>{contato.nome}</strong><small>{contato.descricao}</small></span>
              </button>
            ))}
          </div>
        </aside>
        <div className={`${styles.chat} ${mostrarChatMobile ? styles.chatMobile : ""}`}>
          {ativa ? <>
            <div className={styles.chatTopo}>
              <button type="button" className={styles.voltarMobile} onClick={() => setMostrarChatMobile(false)} aria-label="Voltar às conversas"><ArrowLeft size={20}/></button>
              <span className={styles.avatar} aria-hidden="true">{ativa.nome.slice(0,1)}</span>
              <div className={styles.chatIdentidade}><strong>{ativa.nome}</strong><small>{ativa.descricao}</small></div>
              <div className={styles.acoes}>
                <button type="button" title="Chamada (indisponível)" aria-label="Chamada indisponível" disabled><Phone size={18}/></button>
                <button type="button" title="Informações da conversa" aria-label="Informações da conversa" onClick={() => setMenuAberto(v => !v)}><Info size={18}/></button>
                <button type="button" title="Mais opções" aria-label="Mais opções da conversa" onClick={() => setMenuAberto(v => !v)}><EllipsisVertical size={18}/></button>
                {menuAberto && <div className={styles.menu}><button type="button" onClick={arquivar}><Archive size={15}/>{ativa.arquivada ? "Desarquivar" : "Arquivar"} conversa</button></div>}
              </div>
            </div>
            <div className={styles.mensagens} aria-live="polite">
              {mensagens.length === 0 && <p className={styles.semConversas}>Nenhuma mensagem ainda. Diga olá!</p>}
              {mensagens.map((m, idx) => {
                const conteudo = parsearMensagem(m.texto);
                const foiLida = m.minha && (m.lida || idx < ultimoIndiceRecebido);

                return (
                  <div key={m.id} className={`${styles.balao} ${m.minha ? styles.minha : styles.outra}`}>
                    {conteudo.tipo === "imagem" ? (
                      <a
                        href={conteudo.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={styles.anexoImagemLink}
                        aria-label={`Abrir imagem ${conteudo.nome}`}
                      >
                        <img src={conteudo.url} alt={conteudo.nome} className={styles.anexoImagem} />
                        <small className={styles.anexoLegenda}>{conteudo.nome}</small>
                      </a>
                    ) : conteudo.tipo === "arquivo" ? (
                      <a
                        href={conteudo.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={styles.anexoArquivo}
                      >
                        <FileText size={16} aria-hidden="true" />
                        <span>{conteudo.nome}</span>
                      </a>
                    ) : (
                      <p className={styles.textoMensagem}>{conteudo.texto}</p>
                    )}

                    <span
                      className={styles.metaMensagem}
                      title={m.minha ? (foiLida ? "Mensagem lida" : "Enviada — aguardando leitura") : undefined}
                    >
                      {m.hora}
                      {m.minha &&
                        (foiLida ? (
                          <CheckCheck size={13} className={styles.checkLida} aria-label="Lida" />
                        ) : (
                          <Check size={13} className={styles.checkEnviada} aria-label="Enviada" />
                        ))}
                    </span>
                  </div>
                );
              })}
              <div ref={fimRef} />
            </div>
            <form className={styles.compositor} onSubmit={enviar}>
              <input
                ref={anexoInputRef}
                type="file"
                accept="image/*,.pdf"
                hidden
                onChange={(e) => enviarAnexo(e.target.files?.[0])}
              />
              <button
                type="button"
                title="Anexar imagem ou PDF"
                aria-label="Anexar imagem ou PDF"
                disabled={enviando || enviandoAnexo}
                onClick={() => anexoInputRef.current?.click()}
                className={styles.btnCompositor}
              >
                <Paperclip size={19}/>
              </button>

              <div className={styles.emojiWrap} ref={emojiWrapRef}>
                <button
                  type="button"
                  title="Inserir emoji"
                  aria-label="Inserir emoji"
                  aria-expanded={mostrarEmojis}
                  disabled={enviando}
                  onClick={() => setMostrarEmojis((v) => !v)}
                  className={styles.btnCompositor}
                >
                  <Smile size={19}/>
                </button>
                {mostrarEmojis && (
                  <div className={styles.emojiPopover} role="dialog" aria-label="Selecionar emoji">
                    {EMOJIS_RAPIDOS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        className={styles.emojiOpcao}
                        onClick={() => inserirEmoji(emoji)}
                        aria-label={`Inserir emoji ${emoji}`}
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <input
                ref={inputRef}
                value={texto}
                onChange={e => setTexto(e.target.value)}
                placeholder={enviandoAnexo ? "Enviando anexo..." : "Digite sua mensagem..."}
                aria-label="Digite sua mensagem"
                maxLength={2000}
                disabled={enviando || enviandoAnexo}
              />
              <button
                type="submit"
                disabled={enviando || enviandoAnexo || !texto.trim()}
                aria-label="Enviar mensagem"
                title="Enviar mensagem"
                className={styles.enviar}
              >
                <Send size={22}/>
              </button>
            </form>
          </> : <div className={styles.estadoVazio}><MessageCircle size={35} aria-hidden="true"/><p>Selecione uma conversa para visualizar as mensagens.</p></div>}
        </div>
      </div>
      {erro && <p className={styles.aviso} role="alert" onClick={() => setErro("")}>{erro}</p>}
    </section>
  );
}
