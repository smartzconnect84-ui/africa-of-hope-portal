import { useEffect, useState } from "react";
import { useApp } from "@/aoh/context/AppContext";
import { getAcademicFinanceReport, type AcademicFinanceReport } from "@/aoh/lib/financeDocuments";

/** Live finance figures for the Academic Report, read from the database RPC. */
export function useAcademicFinanceReport(enabled = true) {
  const { currentUser, reloadKey } = useApp();
  const [summary, setSummary] = useState<AcademicFinanceReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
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
    getAcademicFinanceReport()
      .then((value) => { if (active) setSummary(value); })
      .catch((err) => {
        if (active) {
          setSummary(null);
          setError(err instanceof Error ? err.message : "Financial data could not be loaded.");
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [canLoad, currentUser?.id, currentUser?.role, currentUser?.status, reloadKey]);

  return { summary, loading, error };
}
