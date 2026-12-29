// ホスト決着: the host's button for ending the match now. Two presses — a
// stray tap must never cut everyone's game short.
import { useEffect, useState } from "react";
import { useT } from "../i18n";
import styles from "./RoomGame.module.css";

const ARMED_MS = 4000;

export function HostEnd({ onEnd }: { readonly onEnd: () => Promise<unknown> | undefined }) {
  const t = useT();
  const [step, setStep] = useState<"idle" | "armed" | "sent">("idle");
  useEffect(() => {
    if (step !== "armed") return;
    const timer = setTimeout(() => setStep("idle"), ARMED_MS);
    return () => clearTimeout(timer);
  }, [step]);
  return (
    <button
      type="button"
      className={styles.hostEnd}
      data-testid="host-end"
      data-armed={step === "armed" || undefined}
      disabled={step === "sent"}
      onClick={() => {
        if (step === "idle") return setStep("armed");
        const sent = onEnd();
        if (sent === undefined) return setStep("idle"); // offline right now
        setStep("sent");
        // A refusal means the match is closing anyway; if it is not, the
        // button comes back.
        void sent.catch(() => setStep("idle"));
      }}
    >
      {step === "armed" ? t("もういちど押すと決着") : t("ここで決着")}
    </button>
  );
}
