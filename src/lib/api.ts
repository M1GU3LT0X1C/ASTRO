import { supabase } from "@/lib/supabase";
import { chamarApi, ErroApi, montarUrl, type OpcoesApi } from "@/lib/api-base";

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
// Se o access_token estiver expirado (401), tenta renovar a sessao uma vez automaticamente.
export async function api<T>(caminho: string, opcoes?: OpcoesApi): Promise<T> {
  const baseUrl = process.env.NEXT_PUBLIC_API_URL!;
  const token = await tokenAtual();

  try {
    return await chamarApi<T>(baseUrl, caminho, token, opcoes);
  } catch (err) {
    if (err instanceof ErroApi && err.status === 401) {
      const { data } = await supabase.auth.refreshSession().catch(() => ({ data: { session: null } }));
      const novoToken = data.session?.access_token;
      if (novoToken && novoToken !== token) {
        return chamarApi<T>(baseUrl, caminho, novoToken, opcoes);
      }
    }
    throw err;
  }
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