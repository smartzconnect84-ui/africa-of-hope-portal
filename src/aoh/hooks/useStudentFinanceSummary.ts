import { useEffect, useState } from "react";
import { useApp } from "@/aoh/context/AppContext";
import { getMyFinanceSummary, type StudentFinanceSummary } from "@/aoh/lib/financeDocuments";

/** One database source for every student fees and financials area. */
export function useStudentFinanceSummary() {
  const { currentUser, reloadKey } = useApp();
  const [summary, setSummary] = useState<StudentFinanceSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    if (!currentUser || currentUser.role !== "Student") {
      setSummary(null);
      setLoading(false);
      setError("");
      return;
    }
    setLoading(true);
    setError("");
    getMyFinanceSummary()
      .then((value) => { if (active) setSummary(value); })
      .catch((err) => {
        if (active) {
          setSummary(null);
          setError(err instanceof Error ? err.message : "Financial data could not be loaded.");
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [currentUser?.id, currentUser?.role, reloadKey]);

  return { summary, loading, error };
}
