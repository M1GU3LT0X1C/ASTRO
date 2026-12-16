import { Suspense } from "react";
import Mensagens from "@/components/mensagens/Mensagens";
import Carregamento from "@/components/carregamento/Carregamento";

export default function PaginaMensagens() {
  return (
    <Suspense
      fallback={
        <Carregamento
          titulo="Carregando mensagens"
          descricao="Preparando sua caixa de entrada..."
        />
      }
    >
      <Mensagens tipo="explorador" />
    </Suspense>
  );
}
