import { supabase } from "@/lib/supabase";
import { chamarApi, montarUrl, type OpcoesApi } from "@/lib/api-base";

import { ErroApi } from "@/lib/api-base";

export { ErroApi };

// getSession() do supabase-js pode ficar pendurado para sempre quando o lock interno da sessao trava
// (renovacao de token, varias abas abertas...). Sem limite, a tela fica "Salvando..." eternamente.
const LIMITE_SESSAO_MS = 10_000;

async function tokenAtual(): Promise<string | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<never>((_, rejeitar) => {
    timer = setTimeout(() => rejeitar(new ErroApi(0,
      "Não foi possível ler sua sessão. Recarregue a página (F5) e tente novamente.")), LIMITE_SESSAO_MS);
  });
  try {
    const { data: { session } } = await Promise.race([supabase.auth.getSession(), limite]);
    return session?.access_token;
  } finally {
    clearTimeout(timer);
  }
}

// Chamada ao back-end a partir do navegador, com o token da sessao atual.
export async function api<T>(caminho: string, opcoes?: OpcoesApi): Promise<T> {
  return chamarApi<T>(process.env.NEXT_PUBLIC_API_URL!, caminho, await tokenAtual(), opcoes);
}

// Dispara uma chamada leve so para o back comecar a acordar (Render gratuito dorme sem uso).
// Usado no login/cadastro: enquanto a pessoa preenche ou escolhe a conta Google, o back ja vai subindo.
export function acordarServidor() {
  const baseUrl = process.env.NEXT_PUBLIC_API_URL;
  if (!baseUrl?.trim()) return;

  fetch(montarUrl(baseUrl, "/api/pets"), { method: "HEAD", mode: "no-cors" }).catch(() => {
    // so um aquecimento; erro aqui nao importa
  });
}
