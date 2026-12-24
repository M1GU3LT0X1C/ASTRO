export type ResultadoValidacaoEndereco =
  | {
      valido: true;
      fonte: "cep" | "mapa";
      enderecoFormatado: string;
      cidade?: string;
      estado?: string;
      mapsUrl: string;
    }
  | {
      valido: false;
      mensagem: string;
    };

/**
 * Valida um endereço físico ou CEP consultando a BrasilAPI (CEP) e/ou OpenStreetMap (Nominatim).
 * Retorna cidade/estado quando disponíveis e link direto para conferência no mapa.
 */
export async function validarEnderecoFisico(
  endereco: string,
  cidadeAtual?: string,
  estadoAtual?: string
): Promise<ResultadoValidacaoEndereco> {
  const texto = endereco.trim();
  if (!texto) {
    return { valido: false, mensagem: "Digite um endereço físico ou CEP para validar." };
  }

  // 1. Se houver um CEP de 8 dígitos no texto, valida primeiro na BrasilAPI de CEPs
  const matchCep = texto.match(/\b(\d{5})-?(\d{3})\b/);
  if (matchCep) {
    const cepDigitos = `${matchCep[1]}${matchCep[2]}`;
    try {
      const res = await fetch(`https://brasilapi.com.br/api/cep/v1/${cepDigitos}`, {
        signal: AbortSignal.timeout(6000),
      });
      if (res.ok) {
        const dados = (await res.json()) as {
          street?: string;
          neighborhood?: string;
          city?: string;
          state?: string;
        };
        const partes = [
          dados.street,
          dados.neighborhood,
          dados.city && dados.state ? `${dados.city} - ${dados.state}` : dados.city,
        ].filter(Boolean);
        const formatado = partes.join(", ") || `CEP ${matchCep[1]}-${matchCep[2]}`;
        return {
          valido: true,
          fonte: "cep",
          enderecoFormatado: formatado,
          cidade: dados.city || undefined,
          estado: dados.state || undefined,
          mapsUrl: `https://www.openstreetmap.org/search?query=${encodeURIComponent(formatado)}`,
        };
      }
      if (res.status === 404 && texto.replace(/\D/g, "").length === 8) {
        return {
          valido: false,
          mensagem: "CEP não encontrado na base dos Correios/BrasilAPI. Confira os 8 dígitos.",
        };
      }
    } catch {
      // Se a BrasilAPI oscilar, tenta validar no mapa abaixo
    }
  }

  // 2. Valida endereço completo no OpenStreetMap (Nominatim) restrito ao Brasil
  const consulta = [texto, cidadeAtual?.trim(), estadoAtual?.trim(), "Brasil"]
    .filter(Boolean)
    .join(", ");

  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&countrycodes=br&limit=1&q=${encodeURIComponent(consulta)}`,
      {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(6500),
      }
    );

    if (!res.ok) {
      return {
        valido: false,
        mensagem: "Serviço de mapas temporariamente indisponível. Tente informar o CEP (8 dígitos).",
      };
    }

    const resultados = (await res.json()) as Array<{
      display_name?: string;
      lat?: string;
      lon?: string;
      address?: {
        city?: string;
        town?: string;
        municipality?: string;
        village?: string;
        state?: string;
        "ISO3166-2-lvl4"?: string;
      };
    }>;

    if (!Array.isArray(resultados) || resultados.length === 0) {
      return {
        valido: false,
        mensagem: "Endereço não localizado no mapa. Tente incluir rua, bairro, cidade ou CEP.",
      };
    }

    const primeiro = resultados[0];
    const cidade =
      primeiro.address?.city ||
      primeiro.address?.town ||
      primeiro.address?.municipality ||
      primeiro.address?.village;
    const isoUf = primeiro.address?.["ISO3166-2-lvl4"];
    const estado = isoUf?.startsWith("BR-") ? isoUf.slice(3) : primeiro.address?.state;
    const mapsUrl =
      primeiro.lat && primeiro.lon
        ? `https://www.openstreetmap.org/?mlat=${primeiro.lat}&mlon=${primeiro.lon}#map=16/${primeiro.lat}/${primeiro.lon}`
        : `https://www.openstreetmap.org/search?query=${encodeURIComponent(consulta)}`;

    return {
      valido: true,
      fonte: "mapa",
      enderecoFormatado: primeiro.display_name || texto,
      cidade,
      estado,
      mapsUrl,
    };
  } catch {
    return {
      valido: false,
      mensagem: "Não foi possível consultar o mapa agora. Tente novamente ou informe o CEP.",
    };
  }
}
