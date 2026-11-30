import { redirect } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase-server";
import DashboardClinicaClient from "./DashboardClinicaClient";

export default async function DashboardClinicaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const modoTesteClinica =
    process.env.NODE_ENV === "development" &&
    process.env.MODO_TESTE_CLINICA === "true";

  if (modoTesteClinica) {
    return (
      <DashboardClinicaClient nomeClinica="Clínica Teste">
        {children}
      </DashboardClinicaClient>
    );
  }

  // Autenticação já validada pelo middleware; lê sessão do cookie sem bloquear SSR no Render.
  const supabase = await createServerSupabase();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  const user =
    session?.user ??
    (await supabase.auth.getUser().then((r) => r.data.user).catch(() => null));

  if (!user) {
    redirect("/login");
  }

  const perfilMeta = user.user_metadata?.perfil as string | undefined;

  if (perfilMeta === "explorador") {
    redirect("/dashboard-explorador");
  }

  if (
    perfilMeta === "guardiao" ||
    perfilMeta === "base-estelar" ||
    perfilMeta === "ong"
  ) {
    redirect("/dashboard");
  }

  const nomeFallback =
    user.user_metadata?.nome ||
    user.user_metadata?.full_name ||
    user.user_metadata?.name ||
    user.email?.split("@")[0] ||
    "Clínica";

  return (
    <DashboardClinicaClient nomeClinica={nomeFallback}>
      {children}
    </DashboardClinicaClient>
  );
}
