import { Wallet } from "lucide-react";
import { Modal } from "@/components/ui-kit";
import { OwedLine } from "@/lib/dues";
import { formatMoney } from "@/lib/types";

/** « Doit 13 000 F » : ce qui s'additionne, ligne par ligne, et le total. */
export function OwedWindow({ name, lines, total, onCollect, onClose }: { name: string; lines: OwedLine[]; total: number; onCollect?: () => void; onClose: () => void }) {
  return (
    <Modal title="À payer aujourd'hui" onClose={onClose}>
      <div className="entity-form">
        <p className="quiet-note">{name}</p>
        <ul className="due-lines owed-lines">
          {lines.map((line) => <li key={line.key}><span><strong>{line.label}</strong>{line.detail && <small>{line.detail}</small>}</span><b>{formatMoney(line.montant)}</b></li>)}
          <li className="total"><span><strong>Total</strong></span><b className="tone-bad">{formatMoney(total)}</b></li>
        </ul>
        <div className="form-actions">
          <button type="button" className="secondary-button" onClick={onClose}>Fermer</button>
          {onCollect && <button type="button" className="primary-button compact" onClick={onCollect}><Wallet size={18} aria-hidden="true" /> Encaisser</button>}
        </div>
      </div>
    </Modal>
  );
}
