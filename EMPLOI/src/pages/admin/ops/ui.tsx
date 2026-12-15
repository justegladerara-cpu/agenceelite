// Petits composants des écrans recruteur : pastille d'étape, panneau latéral, sélection.
import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { X } from 'lucide-react'
import { Pastille } from '../../../components/ui'
import { PHASES, useOps } from './donnees'

export function PuceEtape({ code }: { code: string }) {
  const { etape } = useOps()
  const e = etape(code)
  return <Pastille couleur={e?.couleur ?? 'slate'}>{e?.libelle ?? code}</Pastille>
}

/** Liste des étapes groupées par phase (pour un <select>). */
export function OptionsEtapes({ type }: { type?: string }) {
  const { etapes } = useOps()
  return (
    <>
      {PHASES.map((p) => {
        const liste = etapes.filter((e) => e.phase === p.code && e.actif && (!type || e.types.length === 0 || e.types.includes(type)))
        if (liste.length === 0) return null
        return <optgroup key={p.code} label={p.libelle}>{liste.map((e) => <option key={e.code} value={e.code}>{e.libelle}</option>)}</optgroup>
      })}
    </>
  )
}

/** Panneau qui glisse depuis la droite (fiche candidat, fiche entreprise…). */
export function Tiroir({ ouvert, onFermer, titre, sousTitre, actions, children }: {
  ouvert: boolean; onFermer: () => void; titre: ReactNode; sousTitre?: ReactNode; actions?: ReactNode; children: ReactNode
}) {
  useEffect(() => {
    if (!ouvert) return
    const f = (e: KeyboardEvent) => e.key === 'Escape' && onFermer()
    window.addEventListener('keydown', f)
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', f); document.body.style.overflow = '' }
  }, [ouvert, onFermer])
  return createPortal(
    <AnimatePresence>
      {ouvert && (
        <motion.div className="fixed inset-0 z-50 flex justify-end" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-encre-900/40 backdrop-blur-[2px]" onClick={onFermer} />
          <motion.aside role="dialog" aria-modal="true"
            className="relative h-full w-full max-w-3xl bg-ivoire shadow-2xl flex flex-col"
            initial={{ x: 60, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 60, opacity: 0 }} transition={{ type: 'spring', damping: 30, stiffness: 320 }}>
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-white px-5 py-4">
              <div className="min-w-0">
                <h2 className="text-xl font-extrabold text-encre-900 truncate">{titre}</h2>
                {sousTitre && <div className="mt-1 text-sm text-slate-500">{sousTitre}</div>}
              </div>
              <button onClick={onFermer} className="p-2 -mr-2 rounded-xl hover:bg-slate-100" aria-label="Fermer"><X size={20} /></button>
            </div>
            {actions && <div className="flex flex-wrap gap-2 border-b border-slate-200 bg-white px-5 py-3">{actions}</div>}
            <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

export function Case({ coche, onChange, label }: { coche: boolean; onChange: (v: boolean) => void; label: string }) {
  return <input type="checkbox" className="h-4 w-4 accent-rouge-600 cursor-pointer" checked={coche} onChange={(e) => onChange(e.target.checked)} aria-label={label} />
}

/** Barre qui apparaît en bas quand des lignes sont cochées. */
export function BarreSelection({ nombre, onVider, children }: { nombre: number; onVider: () => void; children: ReactNode }) {
  return createPortal(
    <AnimatePresence>
      {nombre > 0 && (
        <motion.div initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }}
          className="fixed bottom-20 md:bottom-6 inset-x-3 md:inset-x-auto md:left-1/2 md:-translate-x-1/2 z-[55] md:max-w-5xl">
          <div className="rounded-2xl bg-encre-900 text-white shadow-2xl p-2.5 flex items-center gap-2 overflow-x-auto">
            <span className="whitespace-nowrap px-2 text-sm font-bold">{nombre} choisi{nombre > 1 ? 's' : ''}</span>
            <div className="flex gap-1.5">{children}</div>
            <button onClick={onVider} className="ml-auto whitespace-nowrap rounded-lg px-3 py-1.5 text-sm text-white/70 hover:bg-white/10">Tout décocher</button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

export function BoutonBarre({ onClick, icone, children }: { onClick: () => void; icone?: ReactNode; children: ReactNode }) {
  return <button onClick={onClick} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-white/10 px-3 py-1.5 text-sm font-semibold hover:bg-white/20">{icone}{children}</button>
}

export function Section({ titre, action, children, className = '' }: { titre: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`carte p-4 md:p-5 ${className}`}>
      <div className="mb-3 flex items-center justify-between gap-2"><h3 className="font-bold text-encre-800">{titre}</h3>{action}</div>
      {children}
    </section>
  )
}

export function Ligne({ label, children }: { label: string; children: ReactNode }) {
  if (children == null || children === '' || children === false) return null
  return <div className="flex gap-2 text-sm"><span className="w-36 shrink-0 text-slate-500">{label}</span><span className="text-encre-800 min-w-0">{children}</span></div>
}

/** Petit compteur rond (menus). */
export function Bulle({ n, alerte }: { n: number; alerte?: boolean }) {
  if (!n) return null
  return <span className={`ml-auto min-w-[1.4rem] rounded-full px-1.5 text-center text-[11px] font-bold leading-5 ${alerte ? 'bg-rouge-600 text-white' : 'bg-slate-200 text-slate-700'}`}>{n}</span>
}
