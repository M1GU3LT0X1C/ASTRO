"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ChevronDown,
  ChevronRight,
  Heart,
  House,
  MapPin,
  PawPrint,
  SlidersHorizontal,
  Star,
  Stethoscope,
  X,
} from "lucide-react";
import {
  CONVIVENCIAS,
  TEMPERAMENTOS,
  listarDisponiveis,
  type AnimalTela,
} from "@/lib/animais";
import { buscarPerfil } from "@/lib/explorador";
import { listarOngs, localizacaoOng, type Ong } from "@/lib/ong";
import {
  adicionarFavorito,
  listarFavoritos,
  removerFavorito,
} from "@/lib/painel";
import { alternarClinicaFavorita } from "@/lib/clinicasCarrinho";
import { acordarServidor, ErroApi } from "@/lib/api";
import { garantirTutor } from "@/lib/perfil";
import { alerta } from "@/lib/alerta";
import Carregamento from "@/components/carregamento/Carregamento";
import styles from "./ExplorarProximosView.module.css";

type CategoriaFiltro =
  | "porte"
  | "sexo"
  | "especie"
  | "saude"
  | "personalidade"
  | "convivencia";

type FiltrosPet = Record<CategoriaFiltro, string[]>;

type AbaVisualizacao = "todos" | "pets" | "bases" | "clinicas";

const GRUPOS_FILTRO: { id: CategoriaFiltro; titulo: string; opcoes: string[] }[] = [
  { id: "especie", titulo: "Espécie", opcoes: ["Canino", "Felino"] },
  { id: "sexo", titulo: "Sexo", opcoes: ["Macho", "Fêmea"] },
  { id: "porte", titulo: "Porte", opcoes: ["Pequeno", "Médio", "Grande"] },
  {
    id: "saude",
    titulo: "Saúde e Cuidados",
    opcoes: [
      "Castrado(a)",
      "Vacinado(a)",
      "Vermifugado(a)",
      "Cuidados especiais",
      "Possui deficiência",
    ],
  },
  {
    id: "personalidade",
    titulo: "Personalidade",
    opcoes: [
      "Energético",
      "Tímido",
      "Preguiçoso",
      "Medroso",
      "Sociável",
      "Carinhoso",
      "Apegado",
      "Curioso",
      "Protetor",
      "Independente",
    ],
  },
  {
    id: "convivencia",
    titulo: "Convivência",
    opcoes: [
      "Se dá bem com cães",
      "Se dá bem com gatos",
      "Se dá bem com crianças",
      "Precisa ser o único pet da casa",
    ],
  },
];

const FILTROS_INICIAIS: FiltrosPet = {
  porte: [],
  sexo: [],
  especie: [],
  saude: [],
  personalidade: [],
  convivencia: [],
};

const ROTULO_ESPECIE: Record<string, string> = {
  cachorro: "Canino",
  gato: "Felino",
};

const ROTULO_PORTE: Record<string, string> = {
  pequeno: "Pequeno",
  medio: "Médio",
  grande: "Grande",
};

const CAPACIDADE_CLASSE: Record<string, "disponivel" | "lotada" | "superlotada"> = {
  com: "disponivel",
  lotado: "lotada",
  superlotado: "superlotada",
};

const CAPACIDADE_ROTULO: Record<string, string> = {
  disponivel: "Base com vagas disponíveis",
  lotada: "Base próxima da lotação",
  superlotada: "Base superlotada — precisa de apoio",
};

const STORAGE_ENDERECO = "astro_explorar_endereco";

export function ExplorarProximosView({ abaPadrao = "todos" }: { abaPadrao?: AbaVisualizacao } = {}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const termoUrl = searchParams.get("busca") || "";
  const abaInicial = (searchParams.get("aba") as AbaVisualizacao | null) || abaPadrao;

  const [aba, setAba] = useState<AbaVisualizacao>(
    ["todos", "pets", "bases", "clinicas"].includes(abaInicial) ? abaInicial : "todos"
  );
  const [enderecoAtivo, setEnderecoAtivo] = useState("");
  const [enderecoInput, setEnderecoInput] = useState("");
  const [editandoLocal, setEditandoLocal] = useState(false);

  const [pets, setPets] = useState<AnimalTela[]>([]);
  const [bases, setBases] = useState<Ong[]>([]);
  const [clinicas, setClinicas] = useState<Ong[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(false);
  const [tentativa, setTentativa] = useState(0);

  const [mostrarFiltros, setMostrarFiltros] = useState(false);
  const [filtros, setFiltros] = useState<FiltrosPet>(FILTROS_INICIAIS);
  const [ordenacao, setOrdenacao] = useState<"relevancia" | "recentes" | "avaliacao" | "nome">(
    "relevancia"
  );

  const [favoritosPets, setFavoritosPets] = useState<string[]>([]);
  const [favoritosOngs, setFavoritosOngs] = useState<string[]>([]);

  // Pré-carrega localização salva do Explorador (localStorage ou perfil)
  useEffect(() => {
    let ativo = true;
    acordarServidor();

    try {
      const salvo = localStorage.getItem(STORAGE_ENDERECO) || "";
      if (salvo && ativo) {
        queueMicrotask(() => {
          setEnderecoAtivo(salvo);
          setEnderecoInput(salvo);
        });
      }
    } catch {
      // ignora erro do localStorage
    }

    buscarPerfil()
      .then((perfil) => {
        if (!ativo || !perfil.endereco) return;
        setEnderecoAtivo((atual) => {
          if (atual) return atual;
          setEnderecoInput(perfil.endereco || "");
          return perfil.endereco || "";
        });
      })
      .catch(() => null);

    listarFavoritos()
      .then((lista) => {
        if (!ativo) return;
        setFavoritosPets(lista.filter((f) => f.tipo === "pet").map((f) => f.alvoId));
        setFavoritosOngs(lista.filter((f) => f.tipo === "ong").map((f) => f.alvoId));
      })
      .catch(() => null);

    return () => {
      ativo = false;
    };
  }, []);

  // Carrega pets disponíveis, bases (ONGs/protetores) e clínicas próximas
  useEffect(() => {
    let ativo = true;

    async function carregarDados() {
      try {
        const filtroEndereco = enderecoAtivo.trim() || undefined;
        const [listaPets, listaBases, listaClinicas] = await Promise.all([
          listarDisponiveis(filtroEndereco),
          listarOngs({ tipo: "bases", endereco: filtroEndereco, ordem: "visitas" }),
          listarOngs({ tipo: "clinicas", endereco: filtroEndereco, ordem: "avaliacao" }),
        ]);

        if (!ativo) return;
        setErro(false);
        setPets(listaPets);
        setBases(listaBases);
        setClinicas(listaClinicas);
      } catch (e) {
        console.error("[Explorar Próximos] Erro ao buscar dados:", e);
        if (ativo) setErro(true);
      } finally {
        if (ativo) setCarregando(false);
      }
    }

    carregarDados();
    return () => {
      ativo = false;
    };
  }, [enderecoAtivo, tentativa]);

  function aplicarLocalizacao(e: React.FormEvent) {
    e.preventDefault();
    const valor = enderecoInput.trim();
    setCarregando(true);
    setErro(false);
    setEnderecoAtivo(valor);
    setEditandoLocal(false);
    try {
      if (valor) localStorage.setItem(STORAGE_ENDERECO, valor);
      else localStorage.removeItem(STORAGE_ENDERECO);
    } catch {
      // ignora
    }
  }

  function limparLocalizacao() {
    setCarregando(true);
    setErro(false);
    setEnderecoAtivo("");
    setEnderecoInput("");
    setEditandoLocal(false);
    try {
      localStorage.removeItem(STORAGE_ENDERECO);
    } catch {
      // ignora
    }
  }

  function alternarFiltro(categoria: CategoriaFiltro, opcao: string) {
    setFiltros((atual) => {
      const jaTem = atual[categoria].includes(opcao);
      return {
        ...atual,
        [categoria]: jaTem
          ? atual[categoria].filter((item) => item !== opcao)
          : [...atual[categoria], opcao],
      };
    });
  }

  const totalFiltrosAtivos = useMemo(
    () => Object.values(filtros).reduce((acc, lista) => acc + lista.length, 0),
    [filtros]
  );

  function limparFiltros() {
    setFiltros(FILTROS_INICIAIS);
    if (termoUrl) {
      const url = new URL(window.location.href);
      url.searchParams.delete("busca");
      router.replace(url.pathname + url.search);
    }
  }

  async function alternarFavoritoPet(petId: string) {
    const jaFav = favoritosPets.includes(petId);
    setFavoritosPets((lista) =>
      jaFav ? lista.filter((id) => id !== petId) : [...lista, petId]
    );
    const executar = () =>
      jaFav ? removerFavorito("pet", petId) : adicionarFavorito("pet", petId);

    try {
      await executar();
    } catch (err) {
      if (err instanceof ErroApi && (err.status === 403 || err.status === 404)) {
        const nome =
          (typeof window !== "undefined" && localStorage.getItem("pessoa_nome")) || "Explorador";
        const me = await garantirTutor(nome).catch(() => null);
        if (me?.tutor) {
          try {
            await executar();
            return;
          } catch {
            // reverte abaixo
          }
        }
      }
      setFavoritosPets((lista) =>
        jaFav ? [...lista, petId] : lista.filter((id) => id !== petId)
      );
      alerta.erro("Não foi possível atualizar o favorito");
    }
  }

  async function alternarFavoritoOng(ongId: string, ehClinica: boolean) {
    const jaFav = favoritosOngs.includes(ongId);
    setFavoritosOngs((lista) =>
      jaFav ? lista.filter((id) => id !== ongId) : [...lista, ongId]
    );
    if (ehClinica) {
      alternarClinicaFavorita(ongId);
    }
    const executar = () =>
      jaFav ? removerFavorito("ong", ongId) : adicionarFavorito("ong", ongId);

    try {
      await executar();
    } catch (err) {
      if (err instanceof ErroApi && (err.status === 403 || err.status === 404)) {
        const nome =
          (typeof window !== "undefined" && localStorage.getItem("pessoa_nome")) || "Explorador";
        const me = await garantirTutor(nome).catch(() => null);
        if (me?.tutor) {
          try {
            await executar();
            return;
          } catch {
            // reverte abaixo
          }
        }
      }
      setFavoritosOngs((lista) =>
        jaFav ? [...lista, ongId] : lista.filter((id) => id !== ongId)
      );
      if (ehClinica) {
        alternarClinicaFavorita(ongId);
      }
      alerta.erro("Não foi possível atualizar o favorito");
    }
  }

  const petsFiltrados = useMemo(() => {
    const termo = termoUrl.trim().toLowerCase();
    const filtrados = pets.filter((pet) => {
      const especieRotulo = ROTULO_ESPECIE[pet.especie] || "";
      const porteRotulo = ROTULO_PORTE[pet.porte] || "";
      const sexoRotulo = pet.sexo === "femea" ? "Fêmea" : pet.sexo === "macho" ? "Macho" : "";

      if (termo) {
        const texto = [
          pet.nome,
          pet.raca,
          especieRotulo,
          porteRotulo,
          pet.nome_ong,
          pet.cidade,
          pet.estado,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!texto.includes(termo)) return false;
      }

      if (filtros.especie.length > 0 && !filtros.especie.includes(especieRotulo)) {
        return false;
      }
      if (filtros.porte.length > 0 && !filtros.porte.includes(porteRotulo)) {
        return false;
      }
      if (filtros.sexo.length > 0 && !filtros.sexo.includes(sexoRotulo)) {
        return false;
      }
      if (filtros.saude.length > 0) {
        const saudePet: string[] = [];
        if (pet.castrado) saudePet.push("Castrado(a)");
        if (pet.vacinado) saudePet.push("Vacinado(a)");
        if (pet.vermifugado) saudePet.push("Vermifugado(a)");
        if (pet.cuidados_especiais) saudePet.push("Cuidados especiais");
        if (pet.deficiencia) saudePet.push("Possui deficiência");
        if (!filtros.saude.every((item) => saudePet.includes(item))) return false;
      }
      if (filtros.personalidade.length > 0) {
        const temps = pet.temperamentos.map((t) => TEMPERAMENTOS[t] || t);
        if (!filtros.personalidade.some((p) => temps.includes(p))) return false;
      }
      if (filtros.convivencia.length > 0) {
        const convs = pet.convivencia.map((c) => CONVIVENCIAS[c] || c);
        if (!filtros.convivencia.every((c) => convs.includes(c))) return false;
      }
      return true;
    });

    return [...filtrados].sort((a, b) => {
      if (ordenacao === "nome") return a.nome.localeCompare(b.nome, "pt-BR");
      if (ordenacao === "recentes") {
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      }
      return 0;
    });
  }, [pets, termoUrl, filtros, ordenacao]);

  const basesFiltradas = useMemo(() => {
    const termo = termoUrl.trim().toLowerCase();
    const filtradas = bases.filter((ong) => {
      if (!termo) return true;
      const texto = [ong.nomeOrganizacao, localizacaoOng(ong), ong.endereco, ong.regiao]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return texto.includes(termo);
    });

    return [...filtradas].sort((a, b) => {
      if (ordenacao === "nome") {
        return a.nomeOrganizacao.localeCompare(b.nomeOrganizacao, "pt-BR");
      }
      if (ordenacao === "avaliacao") {
        return (b.mediaAvaliacao || 0) - (a.mediaAvaliacao || 0);
      }
      return (b.visualizacoes || 0) - (a.visualizacoes || 0);
    });
  }, [bases, termoUrl, ordenacao]);

  const clinicasFiltradas = useMemo(() => {
    const termo = termoUrl.trim().toLowerCase();
    const filtradas = clinicas.filter((clinica) => {
      if (!termo) return true;
      const texto = [
        clinica.nomeOrganizacao,
        localizacaoOng(clinica),
        clinica.endereco,
        clinica.regiao,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return texto.includes(termo);
    });

    return [...filtradas].sort((a, b) => {
      if (ordenacao === "nome") {
        return a.nomeOrganizacao.localeCompare(b.nomeOrganizacao, "pt-BR");
      }
      if (ordenacao === "avaliacao") {
        return (b.mediaAvaliacao || 0) - (a.mediaAvaliacao || 0);
      }
      return (b.visualizacoes || 0) - (a.visualizacoes || 0);
    });
  }, [clinicas, termoUrl, ordenacao]);

  const mostrarPets = aba === "todos" || aba === "pets";
  const mostrarBases = aba === "todos" || aba === "bases";
  const mostrarClinicas = aba === "todos" || aba === "clinicas";

  const limitePorSecao = aba === "todos" ? 8 : undefined;

  return (
    <div className={styles.wrapper} data-node-id="2006:55">
      {/* TOPO + PÍLULA DE LOCALIZAÇÃO (estilo Figma 2006:55) */}
      <div className={styles.cabecalho}>
        <div className={styles.tituloGrupo}>
          <h1 className={styles.titulo}>Explorar Astros &amp; Clínicas</h1>
          <p className={styles.subtitulo}>
            Encontre pets para adoção, ONGs (Bases Estelares) e clínicas parceiras perto de você.
          </p>
        </div>

        <div className={styles.localizacao}>
          <MapPin size={17} className={styles.localizacaoIcone} aria-hidden="true" />
          <span className={styles.localizacaoTexto} title={enderecoAtivo || "Todas as regiões"}>
            {enderecoAtivo || "Todas as regiões"}
          </span>
          <button
            type="button"
            className={styles.localizacaoBotao}
            onClick={() => setEditandoLocal((v) => !v)}
          >
            {editandoLocal ? "Fechar" : "Alterar"}
          </button>
        </div>
      </div>

      {editandoLocal && (
        <form className={styles.formLocalizacao} onSubmit={aplicarLocalizacao}>
          <input
            type="text"
            className={styles.inputLocalizacao}
            placeholder="Digite bairro, cidade, estado ou CEP (ex: Cordeiro, Recife - PE)"
            value={enderecoInput}
            onChange={(e) => setEnderecoInput(e.target.value)}
            maxLength={160}
            aria-label="Endereço ou cidade para buscar próximos"
          />
          <button type="submit" className={styles.btnAplicarLocal}>
            Mapear região
          </button>
          {enderecoAtivo && (
            <button
              type="button"
              className={styles.btnLimparLocal}
              onClick={limparLocalizacao}
            >
              Ver todas as regiões
            </button>
          )}
        </form>
      )}

      {/* ABAS + BOTÃO DE FILTRO + ORDENAÇÃO */}
      <div className={styles.abasBarra}>
        <div className={styles.abasGrupo} role="tablist" aria-label="Filtrar categoria">
          <button
            type="button"
            role="tab"
            aria-selected={aba === "todos"}
            className={`${styles.abaBotao} ${aba === "todos" ? styles.abaAtiva : ""}`}
            onClick={() => setAba("todos")}
          >
            Todos
            <span className={styles.abaContagem}>
              {petsFiltrados.length + basesFiltradas.length + clinicasFiltradas.length}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={aba === "pets"}
            className={`${styles.abaBotao} ${aba === "pets" ? styles.abaAtiva : ""}`}
            onClick={() => setAba("pets")}
          >
            <PawPrint size={15} />
            Astros para adoção
            <span className={styles.abaContagem}>{petsFiltrados.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={aba === "bases"}
            className={`${styles.abaBotao} ${aba === "bases" ? styles.abaAtiva : ""}`}
            onClick={() => setAba("bases")}
          >
            <House size={15} />
            Bases Estelares
            <span className={styles.abaContagem}>{basesFiltradas.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={aba === "clinicas"}
            className={`${styles.abaBotao} ${aba === "clinicas" ? styles.abaAtiva : ""}`}
            onClick={() => setAba("clinicas")}
          >
            <Stethoscope size={15} />
            Clínicas
            <span className={styles.abaContagem}>{clinicasFiltradas.length}</span>
          </button>
        </div>

        <div className={styles.controlesDireita}>
          <button
            type="button"
            className={styles.btnFiltroBox}
            aria-expanded={mostrarFiltros}
            onClick={() => setMostrarFiltros((v) => !v)}
          >
            <SlidersHorizontal size={15} />
            <span>Filtro</span>
            {totalFiltrosAtivos > 0 && (
              <span className={styles.badgeFiltro}>{totalFiltrosAtivos}</span>
            )}
          </button>

          {(totalFiltrosAtivos > 0 || termoUrl) && (
            <button
              type="button"
              className={styles.btnLimparFiltro}
              onClick={limparFiltros}
            >
              Limpar filtro
            </button>
          )}

          <div className={styles.ordenarWrap}>
            <select
              className={styles.ordenarSelect}
              value={ordenacao}
              onChange={(e) => setOrdenacao(e.target.value as typeof ordenacao)}
              aria-label="Ordenar resultados"
            >
              <option value="relevancia">Mais relevantes</option>
              <option value="recentes">Mais recentes</option>
              <option value="avaliacao">Melhor avaliação</option>
              <option value="nome">Ordem alfabética</option>
            </select>
            <ChevronDown size={15} className={styles.ordenarIcone} />
          </div>
        </div>
      </div>

      {/* TAGS DE FILTROS ATIVOS */}
      {(totalFiltrosAtivos > 0 || termoUrl) && (
        <div className={styles.tagsSelecionadasBar}>
          {termoUrl && (
            <button
              type="button"
              className={styles.tagSelecionada}
              onClick={() => {
                const url = new URL(window.location.href);
                url.searchParams.delete("busca");
                router.replace(url.pathname + url.search);
              }}
            >
              Busca: &ldquo;{termoUrl}&rdquo;
              <X size={13} />
            </button>
          )}
          {(Object.entries(filtros) as [CategoriaFiltro, string[]][]).flatMap(
            ([cat, opcoes]) =>
              opcoes.map((opcao) => (
                <button
                  key={`${cat}-${opcao}`}
                  type="button"
                  className={styles.tagSelecionada}
                  onClick={() => alternarFiltro(cat, opcao)}
                >
                  {opcao}
                  <X size={13} />
                </button>
              ))
          )}
        </div>
      )}

      {/* PAINEL EXPANSÍVEL DE FILTROS PARA PETS */}
      {mostrarFiltros && (
        <section className={styles.painelFiltros} aria-label="Filtros de busca de animais">
          {GRUPOS_FILTRO.map((grupo) => (
            <div key={grupo.id} className={styles.grupoFiltro}>
              <h3 className={styles.grupoTitulo}>{grupo.titulo}</h3>
              <div className={styles.opcoesLista}>
                {grupo.opcoes.map((opcao) => {
                  const ativo = filtros[grupo.id].includes(opcao);
                  return (
                    <button
                      key={opcao}
                      type="button"
                      className={`${styles.tagPill} ${ativo ? styles.tagPillAtiva : ""}`}
                      onClick={() => alternarFiltro(grupo.id, opcao)}
                    >
                      {opcao}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </section>
      )}

      {/* CONTEÚDO PRINCIPAL */}
      {carregando ? (
        <Carregamento
          titulo="Mapeando sua órbita"
          descricao="Buscando Astros para adoção, ONGs e clínicas perto de você..."
        />
      ) : erro ? (
        <div className={styles.estadoBox} role="alert">
          <strong>Não foi possível carregar os resultados</strong>
          <p>O servidor pode estar iniciando. Tente novamente em instantes.</p>
          <button
            type="button"
            className={styles.btnAplicarLocal}
            onClick={() => {
              setCarregando(true);
              setErro(false);
              setTentativa((v) => v + 1);
            }}
          >
            Tentar novamente
          </button>
        </div>
      ) : (
        <>
          {/* ===== SEÇÃO 1: ASTROS PERTO DE VOCÊ ===== */}
          {mostrarPets && (
            <section className={styles.secao} aria-label="Astros perto de você">
              <div className={styles.secaoTopo}>
                <h2 className={styles.secaoTitulo}>Astros perto de você</h2>
                {aba === "todos" && petsFiltrados.length > 8 && (
                  <button
                    type="button"
                    className={styles.secaoAcao}
                    onClick={() => setAba("pets")}
                  >
                    Ver todos ({petsFiltrados.length}) <ChevronRight size={16} />
                  </button>
                )}
              </div>

              {petsFiltrados.length === 0 ? (
                <div className={styles.estadoBox}>
                  <PawPrint size={34} color="#160877" />
                  <strong>Nenhum pet encontrado</strong>
                  <p>
                    {enderecoAtivo || totalFiltrosAtivos > 0 || termoUrl
                      ? "Tente alterar a região ou limpar os filtros para ver mais Astros disponíveis."
                      : "Ainda não há pets disponíveis para adoção cadastrados no momento."}
                  </p>
                </div>
              ) : (
                <div className={styles.gridCards}>
                  {(limitePorSecao ? petsFiltrados.slice(0, limitePorSecao) : petsFiltrados).map(
                    (pet) => {
                      const ehFav = favoritosPets.includes(pet.id);
                      const localPet = [pet.cidade, pet.estado].filter(Boolean).join(" - ");
                      const detalhes = [
                        ROTULO_ESPECIE[pet.especie],
                        ROTULO_PORTE[pet.porte],
                        pet.sexo === "femea" ? "Fêmea" : pet.sexo === "macho" ? "Macho" : "",
                      ]
                        .filter(Boolean)
                        .join(" · ");

                      return (
                        <article key={pet.id} className={styles.cardPerfil}>
                          <button
                            type="button"
                            className={styles.btnFavorito}
                            aria-label={
                              ehFav
                                ? `Remover ${pet.nome} dos favoritos`
                                : `Favoritar ${pet.nome}`
                            }
                            onClick={() => alternarFavoritoPet(pet.id)}
                          >
                            <Heart
                              size={21}
                              fill={ehFav ? "#e43968" : "none"}
                              stroke="#e43968"
                            />
                          </button>

                          <div className={styles.fotoArea}>
                            <div className={styles.fotoCircular}>
                              {pet.foto_url ? (
                                <img src={pet.foto_url} alt={pet.nome} />
                              ) : (
                                <PawPrint size={38} />
                              )}
                            </div>
                          </div>

                          <div className={styles.informacoes}>
                            <h3 className={styles.nome}>{pet.nome}</h3>
                            {pet.idade_texto && (
                              <span className={styles.idade}>{pet.idade_texto}</span>
                            )}
                            {detalhes && <span className={styles.detalhesPet}>{detalhes}</span>}
                            <span className={styles.local}>
                              <MapPin size={12} aria-hidden="true" />
                              <span>
                                {localPet ? `${pet.nome_ong} · ${localPet}` : pet.nome_ong}
                              </span>
                            </span>
                          </div>

                          <Link
                            href={`/dashboard-explorador/pet/${pet.id}`}
                            className={styles.botaoPerfil}
                          >
                            Adoção
                          </Link>
                        </article>
                      );
                    }
                  )}
                </div>
              )}
            </section>
          )}

          {/* ===== SEÇÃO 2: BASES ESTELARES NA SUA ÓRBITA ===== */}
          {mostrarBases && (
            <section className={styles.secao} aria-label="Bases Estelares na sua órbita">
              <div className={styles.secaoTopo}>
                <h2 className={styles.secaoTitulo}>Bases Estelares na sua órbita</h2>
                {aba === "todos" && basesFiltradas.length > 8 && (
                  <button
                    type="button"
                    className={styles.secaoAcao}
                    onClick={() => setAba("bases")}
                  >
                    Ver todas ({basesFiltradas.length}) <ChevronRight size={16} />
                  </button>
                )}
              </div>

              {basesFiltradas.length === 0 ? (
                <div className={styles.estadoBox}>
                  <House size={34} color="#160877" />
                  <strong>Nenhuma Base Estelar encontrada</strong>
                  <p>
                    {enderecoAtivo || termoUrl
                      ? "Nenhuma ONG ou protetor encontrado para essa busca ou região."
                      : "Ainda não há ONGs ou protetores cadastrados na plataforma."}
                  </p>
                </div>
              ) : (
                <div className={styles.gridCards}>
                  {(limitePorSecao ? basesFiltradas.slice(0, limitePorSecao) : basesFiltradas).map(
                    (ong) => {
                      const ehFav = favoritosOngs.includes(ong.id);
                      const cap = CAPACIDADE_CLASSE[ong.statusVagas] || "disponivel";

                      return (
                        <article key={ong.id} className={styles.cardPerfil}>
                          <button
                            type="button"
                            className={styles.btnFavorito}
                            aria-label={
                              ehFav
                                ? `Remover ${ong.nomeOrganizacao} dos favoritos`
                                : `Favoritar ${ong.nomeOrganizacao}`
                            }
                            onClick={() => alternarFavoritoOng(ong.id, false)}
                          >
                            <Heart
                              size={21}
                              fill={ehFav ? "#e43968" : "none"}
                              stroke="#e43968"
                            />
                          </button>

                          <div className={styles.fotoArea}>
                            <div className={styles.fotoCircular}>
                              {ong.logoUrl ? (
                                <img src={ong.logoUrl} alt={ong.nomeOrganizacao} />
                              ) : (
                                <House size={38} />
                              )}
                            </div>
                            <span
                              className={`${styles.statusOng} ${styles[cap]}`}
                              title={CAPACIDADE_ROTULO[cap]}
                              aria-label={CAPACIDADE_ROTULO[cap]}
                            >
                              !
                            </span>
                          </div>

                          <div className={styles.informacoes}>
                            <h3 className={styles.nome}>{ong.nomeOrganizacao}</h3>
                            <span className={styles.local}>
                              <MapPin size={12} aria-hidden="true" />
                              <span>{localizacaoOng(ong)}</span>
                            </span>
                          </div>

                          <Link
                            href={`/dashboard-explorador/ong/${ong.id}`}
                            className={styles.botaoPerfil}
                          >
                            Acessar perfil
                          </Link>
                        </article>
                      );
                    }
                  )}
                </div>
              )}
            </section>
          )}

          {/* ===== SEÇÃO 3: ESTAÇÕES DE APOIO NA SUA ÓRBITA ===== */}
          {mostrarClinicas && (
            <section className={styles.secao} aria-label="Estações de Apoio na sua órbita">
              <div className={styles.secaoTopo}>
                <h2 className={styles.secaoTitulo}>Estações de Apoio na sua órbita</h2>
                {aba === "todos" && clinicasFiltradas.length > 8 && (
                  <button
                    type="button"
                    className={styles.secaoAcao}
                    onClick={() => setAba("clinicas")}
                  >
                    Ver todas ({clinicasFiltradas.length}) <ChevronRight size={16} />
                  </button>
                )}
              </div>

              {clinicasFiltradas.length === 0 ? (
                <div className={styles.estadoBox}>
                  <Stethoscope size={34} color="#160877" />
                  <strong>Nenhuma clínica encontrada</strong>
                  <p>
                    {enderecoAtivo || termoUrl
                      ? "Nenhuma clínica corresponde à busca ou região selecionada."
                      : "Estamos credenciando as primeiras clínicas parceiras da sua região."}
                  </p>
                </div>
              ) : (
                <div className={styles.gridCards}>
                  {(limitePorSecao
                    ? clinicasFiltradas.slice(0, limitePorSecao)
                    : clinicasFiltradas
                  ).map((clinica) => {
                    const ehFav = favoritosOngs.includes(clinica.id);
                    const estrelasCheias = Math.round(clinica.mediaAvaliacao || 0);

                    return (
                      <article key={clinica.id} className={styles.cardPerfil}>
                        <button
                          type="button"
                          className={styles.btnFavorito}
                          aria-label={
                            ehFav
                              ? `Remover ${clinica.nomeOrganizacao} dos favoritos`
                              : `Favoritar ${clinica.nomeOrganizacao}`
                          }
                          onClick={() => alternarFavoritoOng(clinica.id, true)}
                        >
                          <Heart
                            size={21}
                            fill={ehFav ? "#e43968" : "none"}
                            stroke="#e43968"
                          />
                        </button>

                        <div className={styles.fotoArea}>
                          <div className={styles.fotoCircular}>
                            {clinica.logoUrl ? (
                              <img src={clinica.logoUrl} alt={clinica.nomeOrganizacao} />
                            ) : (
                              <Stethoscope size={38} />
                            )}
                          </div>
                        </div>

                        <div className={styles.informacoes}>
                          <h3 className={styles.nome}>{clinica.nomeOrganizacao}</h3>
                          <span className={styles.local}>
                            <MapPin size={12} aria-hidden="true" />
                            <span>{localizacaoOng(clinica)}</span>
                          </span>
                          <div
                            className={styles.estrelas}
                            aria-label={`Avaliação ${clinica.mediaAvaliacao || 0} de 5`}
                          >
                            {[1, 2, 3, 4, 5].map((indice) => (
                              <Star
                                key={indice}
                                size={18}
                                fill={indice <= estrelasCheias ? "#e53868" : "#d5d5d5"}
                                stroke={indice <= estrelasCheias ? "#e53868" : "#d5d5d5"}
                              />
                            ))}
                          </div>
                        </div>

                        <Link
                          href={`/dashboard-explorador/clinicas/${clinica.id}`}
                          className={styles.botaoPerfil}
                        >
                          Acessar perfil
                        </Link>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
