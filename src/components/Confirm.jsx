import Modal from './Modal.jsx'
import { useT } from '../i18n/index.jsx'

// Asks before a destructive action. onConfirm may be async; the dialog closes after it.
export default function Confirm({ title, message, confirmLabel, onConfirm, onClose }) {
  const { t } = useT()
  return (
    <Modal title={title} onClose={onClose}>
      <p className="text-sm text-slate-600">{message}</p>
      <div className="mt-6 flex justify-end gap-2">
        <button type="button" onClick={onClose} className="rounded-md border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">{t("Cancel")}</button>
        <button type="button" onClick={async () => { await onConfirm(); onClose() }}
          className="rounded-md bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700">{confirmLabel}</button>
      </div>
    </Modal>
  )
}
