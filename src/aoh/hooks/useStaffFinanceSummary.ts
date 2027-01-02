import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/aoh/context/AppContext";
import { getStaffFinanceSummary, type StaffFinanceSummary } from "@/aoh/lib/financeDocuments";

/** One database source for every staff Finance Ledger and Invoices & Receipts card. */
export function useStaffFinanceSummary(enabled = true) {
  const { currentUser, reloadKey } = useApp();
  const [summary, setSummary] = useState<StaffFinanceSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((value) => value + 1), []);
  const canLoad = enabled && !!currentUser && currentUser.role !== "Student" && currentUser.status === "Active";

  useEffect(() => {
    let active = true;
    if (!canLoad) {
      setSummary(null);
      setLoading(false);
      setError("");
      return;
    }
    setLoading(true);
    setError("");
    getStaffFinanceSummary()
      .then((value) => { if (active) setSummary(value); })
      .catch((err) => {
        if (active) {
          setSummary(null);
          setError(err instanceof Error ? err.message : "Financial data could not be loaded.");
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [canLoad, currentUser?.id, currentUser?.role, currentUser?.status, reloadKey, tick]);

  return { summary, loading, error, reload };
}
