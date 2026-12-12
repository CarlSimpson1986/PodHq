import { TRIAL_STATUS_LABELS, type TrialStatus } from "@/lib/trial-status";

const TONES: Record<TrialStatus, string> = {
  pending: "bg-muted-foreground/10 text-muted-foreground",
  active: "bg-accent/10 text-accent",
  expired: "bg-danger/10 text-danger",
  converted: "bg-success/10 text-success",
};

export function TrialTag({ status }: { status: TrialStatus }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${TONES[status]}`}>{TRIAL_STATUS_LABELS[status]}</span>
  );
}
