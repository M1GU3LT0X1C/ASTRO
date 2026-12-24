import { Suspense } from "react";
import { ExplorarProximosView } from "@/components/dashboard-explorador/ExplorarProximosView";
import Carregamento from "@/components/carregamento/Carregamento";

export default function ExplorarProximosPage() {
  return (
    <Suspense
      fallback={
        <Carregamento
          titulo="Carregando Astros e clínicas próximos"
          descricao="Buscando pets para adoção, ONGs e clínicas na sua região..."
        />
      }
    >
      <ExplorarProximosView />
    </Suspense>
  );
}
