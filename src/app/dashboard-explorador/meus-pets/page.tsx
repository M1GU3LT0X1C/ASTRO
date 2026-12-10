"use client";
import { formatarIdade, buscarAnimal, CONVIVENCIAS, TEMPERAMENTOS } from "@/lib/animais";
import { useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from "react";
import Link from "next/link";
import { PawPrint, Plus, Trash2, CalendarDays, Pencil, Camera, Move } from "lucide-react";
import { alerta } from "@/lib/alerta";
import { acordarServidor } from "@/lib/api";
import { minhasSolicitacoes } from "@/lib/adocoes";
import { garantirTutor } from "@/lib/perfil";
import {
  adicionarRegistroSaude, atualizarPetTutor, cadastrarPetTutor, excluirPetTutor, listarPetsTutor, removerRegistroSaude, type PetExplorador,
} from "@/lib/explorador";
import { enviarImagemPublica } from "@/lib/upload";
import Carregamento from "@/components/carregamento/Carregamento";
import styles from "../painel-interno.module.css";

const ESPECIE: Record<string, string> = { cachorro: "Canino", gato: "Felino", outro: "Outro" };
const PORTE: Record<string, string> = { pequeno: "Pequeno", medio: "Médio", grande: "Grande" };
const SEXO: Record<string, string> = { macho: "Macho", femea: "Fêmea" };
const CHAVE_POSICAO_FOTO = "astro_pet_foto_pos_v1";
const CHAVE_ADOCOES_SINCRONIZADAS = "astro_adocoes_sincronizadas_v1";

function lerAdocoesSincronizadas(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(CHAVE_ADOCOES_SINCRONIZADAS);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function marcarAdocaoSincronizada(petId: string) {
  if (typeof window === "undefined") return;
  try {
    const atual = lerAdocoesSincronizadas();
    if (!atual.includes(petId)) {
      localStorage.setItem(CHAVE_ADOCOES_SINCRONIZADAS, JSON.stringify([...atual, petId]));
    }
  } catch {
    // ignora erro de armazenamento
  }
}

type PosicaoFoto = { x: number; y: number };

function lerPosicoesFoto(): Record<string, PosicaoFoto> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(CHAVE_POSICAO_FOTO);
    return raw ? (JSON.parse(raw) as Record<string, PosicaoFoto>) : {};
  } catch {
    return {};
  }
}

export default function MeusPets() {
  const [pets, setPets] = useState<PetExplorador[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [atual, setAtual] = useState("");
  const [registro, setRegistro] = useState("");
  const [tipo, setTipo] = useState<"vacina" | "exame">("vacina");
  const [enviandoFoto, setEnviandoFoto] = useState(false);
  const [ajustandoFoto, setAjustandoFoto] = useState(false);
  const [posicoesFoto, setPosicoesFoto] = useState<Record<string, PosicaoFoto>>({});
  const fotoInputRef = useRef<HTMLInputElement>(null);
  const arrasteRef = useRef<{ inicioX: number; inicioY: number; baseX: number; baseY: number } | null>(null);

  useEffect(() => {
    queueMicrotask(() => setPosicoesFoto(lerPosicoesFoto()));
  }, []);

  useEffect(() => {
    let ativo = true;
    acordarServidor();

    async function carregar() {
      let listaBase: PetExplorador[] = [];
      try {
        listaBase = await listarPetsTutor();
      } catch {
        const nome =
          (typeof window !== "undefined" && localStorage.getItem("pessoa_nome")) || "Explorador";
        await garantirTutor(nome).catch(() => null);
        listaBase = await listarPetsTutor().catch(() => []);
      }

      // Sincroniza pets cuja adoção foi concluída pela plataforma para aparecerem em Meus Pets
      try {
        const solicitacoes = await minhasSolicitacoes().catch(() => []);
        const concluidas = solicitacoes.filter((s) => s.status === "ADOCAO_CONCLUIDA");
        const sincronizadas = lerAdocoesSincronizadas();
        const novosPets: PetExplorador[] = [];

        for (const sol of concluidas) {
          const jaExisteNaLista = listaBase.some(
            (p) =>
              p.nome.trim().toLowerCase() === (sol.nomePet || "").trim().toLowerCase() &&
              ((sol.fotoPet && p.foto === sol.fotoPet) ||
                (p.sobre || "").includes(`adotado via Astro`) ||
                sincronizadas.includes(sol.petId))
          );
          if (jaExisteNaLista) {
            marcarAdocaoSincronizada(sol.petId);
            continue;
          }

          const detalhesAnimal = await buscarAnimal(sol.petId).catch(() => null);
          const nomePet = detalhesAnimal?.nome || sol.nomePet || "Pet adotado";
          const sobreBase = detalhesAnimal?.historia
            ? `${detalhesAnimal.historia}\n\n(Pet adotado via Astro — ${sol.nomeOng})`
            : `Pet adotado via Astro (${sol.nomeOng}).`;

          const formAdotado = {
            nome: nomePet,
            microchip: detalhesAnimal?.microchip || "",
            peso: "",
            castrado: detalhesAnimal?.castrado ? "Sim" : "Não",
            alergias: "",
            condicao: detalhesAnimal?.detalhes_cuidados || "",
            fotoUrl: detalhesAnimal?.foto_url || sol.fotoPet || "",
            idade: detalhesAnimal?.idade_texto || undefined,
            raca: detalhesAnimal?.raca || undefined,
            porte: detalhesAnimal?.porte || undefined,
            sexo: detalhesAnimal?.sexo || undefined,
            especie: detalhesAnimal?.especie || undefined,
            vacinado: Boolean(detalhesAnimal?.vacinado),
            vermifugado: Boolean(detalhesAnimal?.vermifugado),
            cuidadosEspeciais: Boolean(detalhesAnimal?.cuidados_especiais),
            sobre: sobreBase,
            personalidade: (detalhesAnimal?.temperamentos || []).map((t) => TEMPERAMENTOS[t] || t),
            reatividade: detalhesAnimal?.convivencia || [],
            corPelagem: detalhesAnimal?.cor_pelagem || "",
            deficiencia: Boolean(detalhesAnimal?.deficiencia),
            descricaoDeficiencia: detalhesAnimal?.descricao_deficiencia || "",
          };

          const criado = await cadastrarPetTutor(formAdotado).catch(() => null);
          if (criado) {
            marcarAdocaoSincronizada(sol.petId);
            novosPets.push(criado);
          } else {
            // Fallback imediato em memória caso o cadastro automático falhe temporariamente
            novosPets.push({
              id: `adotado-${sol.petId}`,
              nome: formAdotado.nome,
              microchip: formAdotado.microchip || null,
              peso: null,
              castrado: formAdotado.castrado,
              alergias: null,
              condicao: formAdotado.condicao || null,
              foto: formAdotado.fotoUrl || null,
              vacinas: [],
              exames: [],
              idade: formAdotado.idade || null,
              raca: formAdotado.raca || null,
              porte: formAdotado.porte || null,
              sexo: formAdotado.sexo || null,
              especie: formAdotado.especie || null,
              vacinado: formAdotado.vacinado,
              vermifugado: formAdotado.vermifugado,
              cuidadosEspeciais: formAdotado.cuidadosEspeciais,
              sobre: formAdotado.sobre,
              personalidade: formAdotado.personalidade,
              reatividade: formAdotado.reatividade,
              corPelagem: formAdotado.corPelagem || null,
              deficiencia: formAdotado.deficiencia,
              descricaoDeficiencia: formAdotado.descricaoDeficiencia || null,
            });
          }
        }

        if (novosPets.length > 0) {
          listaBase = [...novosPets, ...listaBase];
        }
      } catch {
        // segue com os pets do tutor já carregados
      } finally {
        if (ativo) {
          setPets(listaBase);
          setCarregando(false);
        }
      }
    }

    carregar();
    return () => {
      ativo = false;
    };
  }, []);

  const pet = pets.find((p) => p.id === atual) || pets[0];
  const substituir = (atualizado: PetExplorador) => setPets((lista) => lista.map((p) => (p.id === atualizado.id ? atualizado : p)));
  const posAtual: PosicaoFoto = (pet && posicoesFoto[pet.id]) || { x: 50, y: 50 };

  function salvarPosicao(petId: string, novaPos: PosicaoFoto) {
    setPosicoesFoto((prev) => {
      const proximo = { ...prev, [petId]: novaPos };
      try {
        localStorage.setItem(CHAVE_POSICAO_FOTO, JSON.stringify(proximo));
      } catch {
        // ignora erro de armazenamento
      }
      return proximo;
    });
  }

  function iniciarArrasteFoto(e: ReactPointerEvent<HTMLDivElement>) {
    if (!ajustandoFoto || !pet?.foto) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    arrasteRef.current = {
      inicioX: e.clientX,
      inicioY: e.clientY,
      baseX: posAtual.x,
      baseY: posAtual.y,
    };
  }

  function moverArrasteFoto(e: ReactPointerEvent<HTMLDivElement>) {
    if (!ajustandoFoto || !arrasteRef.current || !pet) return;
    const dx = e.clientX - arrasteRef.current.inicioX;
    const dy = e.clientY - arrasteRef.current.inicioY;
    const x = Math.max(0, Math.min(100, Math.round(arrasteRef.current.baseX - dx * 0.45)));
    const y = Math.max(0, Math.min(100, Math.round(arrasteRef.current.baseY - dy * 0.45)));
    salvarPosicao(pet.id, { x, y });
  }

  function encerrarArrasteFoto() {
    arrasteRef.current = null;
  }

  async function trocarFotoPet(file?: File) {
    if (!file || !pet) return;
    if (!file.type.startsWith("image/")) {
      alerta.aviso("Arquivo inválido", "Selecione uma imagem.");
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      alerta.aviso("Imagem muito grande", "Use uma foto de até 4 MB.");
      return;
    }
    setEnviandoFoto(true);
    try {
      const fotoUrl = await enviarImagemPublica(file, "pets-tutor");
      const atualizado = await atualizarPetTutor(pet.id, {
        nome: pet.nome,
        microchip: pet.microchip || "",
        peso: pet.peso || "",
        castrado: pet.castrado,
        alergias: pet.alergias || "",
        condicao: pet.condicao || "",
        fotoUrl,
        idade: pet.idade || undefined,
        raca: pet.raca || undefined,
        porte: pet.porte || undefined,
        sexo: pet.sexo || undefined,
        especie: pet.especie || undefined,
        vacinado: pet.vacinado,
        vermifugado: pet.vermifugado,
        cuidadosEspeciais: pet.cuidadosEspeciais,
        sobre: pet.sobre || undefined,
        personalidade: pet.personalidade,
        reatividade: pet.reatividade,
        corPelagem: pet.corPelagem || "",
        deficiencia: Boolean(pet.deficiencia),
        descricaoDeficiencia: pet.descricaoDeficiencia || "",
      });
      substituir(atualizado);
      salvarPosicao(pet.id, { x: 50, y: 50 });
      alerta.sucesso("Foto atualizada!", "A nova foto já está salva no prontuário.");
    } catch (e) {
      alerta.erro("Não foi possível atualizar a foto", e instanceof Error ? e.message : undefined);
    } finally {
      setEnviandoFoto(false);
      if (fotoInputRef.current) fotoInputRef.current.value = "";
    }
  }

  async function registrar(e: FormEvent) {
    e.preventDefault();
    if (!pet || !registro.trim()) return;
    try {
      substituir(await adicionarRegistroSaude(pet.id, tipo, registro.trim()));
      setRegistro("");
    } catch {
      alerta.erro("Não foi possível adicionar o registro");
    }
  }

  async function removerRegistro(registroId: string) {
    if (!pet) return;
    try {
      substituir(await removerRegistroSaude(pet.id, registroId));
    } catch {
      alerta.erro("Não foi possível remover o registro");
    }
  }

  async function excluir() {
    if (!pet) return;
    const confirmou = await alerta.confirmar({ title: `Excluir o cadastro de ${pet.nome}?`, text: "Vacinas e exames registrados também serão apagados.", confirmText: "Excluir", icon: "warning" });
    if (!confirmou) return;
    try {
      await excluirPetTutor(pet.id);
      setPets((lista) => lista.filter((p) => p.id !== pet.id));
      setAtual("");
    } catch {
      alerta.erro("Não foi possível excluir o pet");
    }
  }

  const historico = pet ? [
    ...pet.vacinas.map((v) => ({ ...v, tipo: "Vacina" })),
    ...pet.exames.map((v) => ({ ...v, tipo: "Exame" })),
  ].sort((a, b) => b.criadoEm.localeCompare(a.criadoEm)) : [];

  const resumo = pet ? [
    pet.especie && ESPECIE[pet.especie], pet.raca, pet.sexo && SEXO[pet.sexo],
    pet.idade && formatarIdade(pet.idade), pet.porte && `Porte ${PORTE[pet.porte]?.toLowerCase() || pet.porte}`,
  ].filter(Boolean).join(" · ") : "";

  if (carregando) {
    return (
      <div className={styles.pagina}>
        <Carregamento titulo="Carregando seus pets" descricao="Consultando prontuários, vacinas e exames..." />
      </div>
    );
  }

  return (
    <div className={styles.pagina}>
      <div className={styles.linha}>
        <div><h1 className={styles.titulo}>Meus Pets & Saúde</h1><p className={styles.subtitulo}>Prontuário, vacinas e exames dos seus pets cadastrados.</p></div>
        <Link className={styles.botao} href="/dashboard-explorador/novo"><Plus size={16} />Adicionar pet</Link>
      </div>

      {pets.length === 0 ? (
        <div className={styles.vazio}><PawPrint size={36} /><strong>Nenhum pet cadastrado</strong><p>Adicione seu primeiro pet para acompanhar informações de saúde.</p><Link className={styles.botao} href="/dashboard-explorador/novo">Cadastrar primeiro pet</Link></div>
      ) : (
        <>
          <div className={styles.topoPets}>
            <label className={styles.rotulo} htmlFor="petSelecionado">Selecionar pet:</label>
            <select id="petSelecionado" className={styles.seletor} value={pet?.id || ""} onChange={(e) => setAtual(e.target.value)}>
              {pets.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </select>
          </div>
          {pet && (
            <div className={styles.grid}>
              <section className={styles.cartao}>
                <div
                  className={`${styles.foto} ${ajustandoFoto && pet.foto ? styles.fotoAjustando : ""}`}
                  onPointerDown={iniciarArrasteFoto}
                  onPointerMove={moverArrasteFoto}
                  onPointerUp={encerrarArrasteFoto}
                  onPointerCancel={encerrarArrasteFoto}
                >
                  {pet.foto ? (
                    <img
                      src={pet.foto}
                      alt={pet.nome}
                      draggable={false}
                      style={{ objectPosition: `${posAtual.x}% ${posAtual.y}%` }}
                    />
                  ) : (
                    <PawPrint size={48} />
                  )}

                  <input
                    ref={fotoInputRef}
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={(e) => trocarFotoPet(e.target.files?.[0])}
                  />

                  <div className={styles.fotoControles}>
                    <button
                      type="button"
                      className={styles.fotoAcaoBtn}
                      disabled={enviandoFoto}
                      onClick={(e) => {
                        e.stopPropagation();
                        fotoInputRef.current?.click();
                      }}
                    >
                      <Camera size={14} />
                      <span>{enviandoFoto ? "Salvando..." : "Alterar foto"}</span>
                    </button>

                    {pet.foto && (
                      <button
                        type="button"
                        className={`${styles.fotoAcaoBtn} ${ajustandoFoto ? styles.fotoAcaoAtiva : ""}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setAjustandoFoto((v) => !v);
                        }}
                      >
                        <Move size={14} />
                        <span>{ajustandoFoto ? "Concluir ajuste" : "Ajustar posição"}</span>
                      </button>
                    )}
                  </div>

                  {ajustandoFoto && pet.foto && (
                    <span className={styles.fotoDicaArraste}>
                      Arraste a foto para enquadrar
                    </span>
                  )}
                </div>

                <div className={styles.petCabecalho}>
                  <h2 className={styles.petNomePill}>
                    <PawPrint size={15} aria-hidden="true" />
                    <span>{pet.nome}</span>
                  </h2>
                  {resumo && <p className={styles.petResumo}>{resumo}</p>}
                </div>

                <div className={styles.lista}>
                  <div className={styles.cartaoBranco}>
                    <p><strong>Microchip:</strong> {pet.microchip || "Não informado"}</p>
                    <p><strong>Peso:</strong> {pet.peso || "Não informado"}</p>
                    {pet.corPelagem && <p><strong>Cores e pelagem:</strong> {pet.corPelagem}</p>}
                    <p><strong>Castrado:</strong> {pet.castrado}</p>
                    <p><strong>Vacinado:</strong> {pet.vacinado ? "Sim" : "Não"} · <strong>Vermifugado:</strong> {pet.vermifugado ? "Sim" : "Não"}</p>
                    {pet.deficiencia && (
                      <p>
                        <strong>Deficiência:</strong>{" "}
                        {pet.descricaoDeficiencia || "Sim (sem detalhes adicionais)"}
                      </p>
                    )}
                  </div>
                  <div className={styles.cartaoBranco}>
                    <strong>Alergias:</strong><p className={styles.textoMenor}>{pet.alergias || "Nenhuma informação registrada"}</p>
                    <strong>{pet.cuidadosEspeciais ? "Cuidados especiais:" : "Condição / cuidados:"}</strong><p className={styles.textoMenor}>{pet.condicao || "Nenhuma informação registrada"}</p>
                  </div>
                  {(pet.personalidade.length > 0 || pet.reatividade.length > 0 || pet.sobre) && (
                    <div className={styles.cartaoBranco}>
                      {pet.personalidade.length > 0 && <p className={styles.textoMenor}><strong>Personalidade:</strong> {pet.personalidade.join(", ")}</p>}
                      {pet.reatividade.length > 0 && <p className={styles.textoMenor}><strong>Convivência:</strong> {pet.reatividade.map((r) => CONVIVENCIAS[r] || r).join(", ")}</p>}
                      {pet.sobre && <p className={styles.textoMenor}><strong>Sobre:</strong> {pet.sobre}</p>}
                    </div>
                  )}
                </div>

                <div className={styles.acoesPetCard}>
                  <Link className={`${styles.botao} ${styles.botaoAgendar}`} href="/dashboard-explorador/agenda">
                    <CalendarDays size={15} />
                    <span>Agendar atendimento</span>
                  </Link>
                  <div className={styles.acoesSecundariasPet}>
                    <Link
                      className={styles.botaoAcaoTexto}
                      href={`/dashboard-explorador/novo?id=${pet.id}`}
                    >
                      <Pencil size={15} />
                      <span>Editar pet</span>
                    </Link>
                    <button
                      type="button"
                      className={`${styles.botaoAcaoTexto} ${styles.botaoPerigoTexto}`}
                      onClick={excluir}
                    >
                      <Trash2 size={15} />
                      <span>Excluir pet</span>
                    </button>
                  </div>
                </div>
              </section>
              <section className={`${styles.cartao} ${styles.cartaoLilás}`}>
                <h2>Vacinas registradas</h2>
                <div className={styles.cartaoBranco}>
                  {pet.vacinas.length ? pet.vacinas.map((v) => <p key={v.id} className={styles.textoMenor}>{v.descricao}</p>) : <p className={styles.textoMenor}>Nenhuma vacina registrada.</p>}
                </div>
                <hr className={styles.divisao} />
                <h2>Exames registrados</h2>
                <div className={styles.cartaoBranco}>
                  {pet.exames.length ? pet.exames.map((v) => <p key={v.id} className={styles.textoMenor}>{v.descricao}</p>) : <p className={styles.textoMenor}>Nenhum exame registrado.</p>}
                </div>
                <form onSubmit={registrar} className={styles.lista} style={{ marginTop: 18 }}>
                  <label className={styles.campo}>Tipo de registro
                    <select value={tipo} onChange={(e) => setTipo(e.target.value as "vacina" | "exame")}><option value="vacina">Vacina</option><option value="exame">Exame</option></select>
                  </label>
                  <label className={styles.campo}>Descrição e data<input value={registro} maxLength={300} onChange={(e) => setRegistro(e.target.value)} placeholder="Ex.: V10 — 27/10/2026" required /></label>
                  <button className={styles.botaoAzul}>Adicionar registro</button>
                </form>
              </section>
              <section className={styles.cartao}>
                <h2>Histórico de saúde</h2>
                <div className={styles.lista}>
                  {historico.length ? historico.map((r) => (
                    <div className={styles.linhaItem} key={r.id}>
                      <span><strong>{r.tipo}</strong><br />{r.descricao}</span>
                      <button className={styles.botaoSecundario} onClick={() => removerRegistro(r.id)} aria-label={`Remover ${r.tipo.toLowerCase()} ${r.descricao}`}><Trash2 size={14} /></button>
                    </div>
                  )) : <div className={styles.vazio}><CalendarDays size={27} /><p>Nenhum registro de saúde ainda.</p></div>}
                </div>
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}
