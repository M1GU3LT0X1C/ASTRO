import { supabase } from "@/lib/supabase";
import { chamarApi, ErroApi, montarUrl, type OpcoesApi } from "@/lib/api-base";

export { ErroApi } from "@/lib/api-base";

// Chamada ao back-end a partir do navegador, com o token da sessao atual.
// Se o access_token estiver expirado (401), tenta renovar a sessao uma vez automaticamente.
export async function api<T>(caminho: string, opcoes?: OpcoesApi): Promise<T> {
  const baseUrl = process.env.NEXT_PUBLIC_API_URL!;
  const {
    data: { session },
  } = await supabase.auth.getSession();

  try {
    return await chamarApi<T>(baseUrl, caminho, session?.access_token, opcoes);
  } catch (err) {
    if (err instanceof ErroApi && err.status === 401) {
      const { data } = await supabase.auth.refreshSession().catch(() => ({ data: { session: null } }));
      const novoToken = data.session?.access_token;
      if (novoToken && novoToken !== session?.access_token) {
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
