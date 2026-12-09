import React, { useState } from "react";
import { Check, MailOpen, X } from "lucide-react";
import { api, ApiError, type AuthMeResponse, type ClinicInvite } from "../lib/api";
import { SPACES, type Access } from "../lib/spaces";

/**
 * Convites para trabalhar em outra clínica. Quem já tem conta só entra numa equipe nova
 * quando aceita aqui; até lá a clínica que convidou não vê nem mexe na conta.
 */
export const ConvitesPendentes: React.FC<{
  invites: ClinicInvite[];
  onRespondido: (payload: AuthMeResponse, aceitouClinicId: string | null) => void | Promise<void>;
}> = ({ invites, onRespondido }) => {
  const [busy, setBusy] = useState<string | null>(null);
  const [erro, setErro] = useState("");

  const responder = async (inv: ClinicInvite, acao: "aceitar" | "recusar") => {
    setBusy(inv.clinicId);
    setErro("");
    try {
      const payload = await api.auth.responderConvite(inv.clinicId, acao);
      await onRespondido(payload, acao === "aceitar" ? inv.clinicId : null);
    } catch (err) {
      setErro(err instanceof ApiError ? err.message : "Não deu certo. Tente de novo.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      {invites.map((inv) => {
        const equipes = inv.accesses
          .filter((a): a is Access => a in SPACES)
          .map((a) => SPACES[a].label)
          .join(", ");
        return (
          <div key={inv.clinicId} className="ver-como-bar" role="status">
            <MailOpen size={16} aria-hidden="true" />
            <span>
              {inv.invitedBy ? <strong>{inv.invitedBy}</strong> : "A gestão"} convidou você para a equipe de{" "}
              <strong>{inv.clinicName}</strong>
              {equipes ? ` (${equipes})` : ""}. Você só entra se aceitar; sua senha continua a mesma.
            </span>
            <button type="button" className="btn btn-sm btn-ghost" disabled={busy === inv.clinicId} onClick={() => void responder(inv, "recusar")}>
              <X size={14} /> Recusar
            </button>
            <button type="button" className="btn btn-sm btn-primary" disabled={busy === inv.clinicId} onClick={() => void responder(inv, "aceitar")}>
              <Check size={14} /> Aceitar
            </button>
          </div>
        );
      })}
      {erro && (
        <div className="auth-error" role="alert">
          {erro}
        </div>
      )}
    </>
  );
};
