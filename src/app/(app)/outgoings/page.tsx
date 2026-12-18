import { createSessionClient } from "@/lib/supabase/server";
import { getGymScope } from "@/lib/auth/gym-scope";
import { getInitialGym } from "@/lib/auth/initial-gym";
import { getPnlSummary, getOutgoingsHistory, getOutgoingTransactions, getOutgoingsMonthlyHistory } from "@/lib/data/outgoings";
import { getOtherIncomeHistory, getOtherIncomeMonthlyHistory } from "@/lib/data/other-income";
import { getDefaultReportMonth } from "@/lib/data/dashboard";
import { OutgoingsView } from "@/components/outgoings/outgoings-view";

export default async function OutgoingsPage() {
  const supabase = await createSessionClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return (
      <main className="flex min-h-screen items-center justify-center px-4">
        <p className="text-sm text-danger">Not signed in.</p>
      </main>
    );
  }

  const scope = await getGymScope(user.id);
  if (!scope) {
    return (
      <main className="flex min-h-screen items-center justify-center px-4 text-center">
        <p className="text-sm text-danger">
          No gym or role is assigned to this account. Contact your admin.
        </p>
      </main>
    );
  }

  // Admin opens on the gym they last picked, or "All gyms" (no filter).
  const month = getDefaultReportMonth();
  const historyGym = await getInitialGym(scope);
  const summary = await getPnlSummary(scope, historyGym, month);
  const [history, transactions, monthlyHistory, otherIncomeHistory, otherIncomeMonthlyHistory] = historyGym
    ? await Promise.all([
        getOutgoingsHistory(historyGym),
        getOutgoingTransactions(historyGym),
        getOutgoingsMonthlyHistory(historyGym),
        getOtherIncomeHistory(historyGym),
        getOtherIncomeMonthlyHistory(historyGym),
      ])
    : [null, null, null, null, null];

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <OutgoingsView
        role={scope.role}
        initialMonth={month}
        initialGym={historyGym}
        initialSummary={summary}
        initialHistory={history}
        initialTransactions={transactions}
        initialMonthlyHistory={monthlyHistory}
        initialOtherIncomeHistory={otherIncomeHistory}
        initialOtherIncomeMonthlyHistory={otherIncomeMonthlyHistory}
      />
    </div>
  );
}
