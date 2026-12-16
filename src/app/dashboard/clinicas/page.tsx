import { Suspense } from "react";
import { ProcurarClinicasView } from "@/components/clinicas-compra/ProcurarClinicasView";
import Carregamento from "@/components/carregamento/Carregamento";

export default function ProcurarClinicasOngPage() {
  return (
    <Suspense
      fallback={
        <Carregamento
          titulo="Carregando clínicas"
          descricao="Buscando clínicas parceiras disponíveis..."
        />
      }
    >
      <ProcurarClinicasView basePath="/dashboard" />
    </Suspense>
  );
}
