import { cleanLocationId } from "@/lib/http";
import { OnboardingForm } from "./_components/OnboardingForm";

export default async function Page({ searchParams }: { searchParams: Promise<{ loc?: string }> }) {
  const loc = cleanLocationId((await searchParams).loc);
  return (
    <main>
      {loc ? <OnboardingForm locationId={loc} /> : (
        <div className="card"><h1>Enlace incompleto</h1><p className="muted">Abre el enlace de onboarding que recibiste en tu cuenta.</p></div>
      )}
    </main>
  );
}
