// Tâches et rappels : en retard, aujourd'hui, à venir. Création manuelle depuis n'importe quelle fiche.
import { useMemo, useState } from 'react'
import { Check, Plus, Zap } from 'lucide-react'
import { Pastille, Vide } from '../../../components/ui'
import { useApp } from '../../../lib/contexte'
import { messageErreur, supabase } from '../../../lib/supabase'
import { PRIORITES, dateHeure, useOps, type Tache } from './donnees'

const TYPES: Record<string, string> = { appel: 'Appel', examen: 'Examiner', entretien: 'Entretien', documents: 'Documents', presentation: 'Présentation', relance: 'Relance', dossier: 'Dossier', integration: 'Intégration', autre: 'Autre' }

export function LigneTache({ t, avecLien }: { t: Tache; avecLien?: boolean }) {
  const { recharger, candidat, entreprise, ouvrirCandidat, ouvrirEntreprise } = useOps()
  const { toast } = useApp()
  const retard = t.echeance && new Date(t.echeance).getTime() < Date.now()
  const finir = async () => {
    const { error } = await supabase.from('emploi_taches').update({ statut: 'faite', faite_le: new Date().toISOString() }).eq('id', t.id)
    if (error) return toast(messageErreur(error), 'erreur')
    toast('Tâche faite.'); recharger()
  }
  const c = candidat(t.candidat_id)
  const e = entreprise(t.entreprise_id)
  return (
    <div className="flex items-start gap-3 p-3">
      <button onClick={finir} className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 border-slate-300 text-transparent hover:border-emerald-500 hover:text-emerald-600" aria-label="Marquer comme faite"><Check size={14} /></button>
      <div className="min-w-0 flex-1">
        <div className="font-semibold text-encre-800">{t.titre}</div>
        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
          <Pastille couleur={PRIORITES[t.priorite]?.couleur}>{TYPES[t.type] ?? t.type}</Pastille>
          {t.priorite === 'haute' && <Pastille couleur="rose">Urgent</Pastille>}
          {t.echeance && <span className={retard ? 'font-semibold text-rouge-600' : ''}>{retard ? 'En retard · ' : ''}{dateHeure(t.echeance)}</span>}
          {t.origine !== 'manuel' && <span className="inline-flex items-center gap-0.5"><Zap size={11} />automatique</span>}
          {avecLien && c && <button className="underline" onClick={() => ouvrirCandidat(c.id)}>{c.nom}</button>}
          {avecLien && e && <button className="underline" onClick={() => ouvrirEntreprise(e.id)}>{e.nom}</button>}
        </div>
        {t.details && <p className="mt-1 text-sm text-slate-600">{t.details}</p>}
      </div>
    </div>
  )
}

export function FormTache({ candidat, entreprise }: { candidat?: string; entreprise?: string }) {
  const { recharger, responsables } = useOps()
  const { toast, profil } = useApp()
  const [titre, setTitre] = useState('')
  const [echeance, setEcheance] = useState('')
  const [priorite, setPriorite] = useState('normale')
  const ajouter = async () => {
    if (!titre.trim()) return
    const { error } = await supabase.from('emploi_taches').insert({
      titre: titre.trim(), echeance: echeance ? new Date(echeance).toISOString() : null, priorite, candidat_id: candidat ?? null, entreprise_id: entreprise ?? null,
      responsable_id: profil?.id ?? responsables[0]?.id ?? null, cree_par: profil?.id, type: 'autre',
    })
    if (error) return toast(messageErreur(error), 'erreur')
    setTitre(''); setEcheance(''); toast('Tâche ajoutée.'); recharger()
  }
  return (
    <div className="carte p-3 grid gap-2 md:grid-cols-[1fr_200px_130px_auto]">
      <input className="champ" placeholder="Nouvelle tâche (ex. : rappeler pour le contrat)" value={titre} onChange={(e) => setTitre(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ajouter()} />
      <input type="datetime-local" className="champ" value={echeance} onChange={(e) => setEcheance(e.target.value)} aria-label="Pour quand" />
      <select className="champ" value={priorite} onChange={(e) => setPriorite(e.target.value)} aria-label="Priorité">{Object.entries(PRIORITES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
      <button className="btn-primaire" onClick={ajouter}><Plus size={16} />Ajouter</button>
    </div>
  )
}

export default function Taches() {
  const { taches, responsables } = useOps()
  const { profil } = useApp()
  const [qui, setQui] = useState<string>('')
  const ouvertes = useMemo(() => taches.filter((t) => t.statut === 'a_faire' && (!qui || t.responsable_id === qui || (qui === profil?.id && !t.responsable_id))), [taches, qui, profil])
  const fin = new Date(); fin.setHours(23, 59, 59, 999)
  const groupes: [string, Tache[]][] = [
    ['En retard', ouvertes.filter((t) => t.echeance && new Date(t.echeance).getTime() < Date.now())],
    ['Aujourd’hui', ouvertes.filter((t) => t.echeance && new Date(t.echeance).getTime() >= Date.now() && new Date(t.echeance) <= fin)],
    ['Plus tard', ouvertes.filter((t) => t.echeance && new Date(t.echeance) > fin)],
    ['Sans date', ouvertes.filter((t) => !t.echeance)],
  ]
  return (
    <div className="space-y-4">
      <FormTache />
      <div className="flex flex-wrap items-center gap-2">
        <select className="champ w-auto" value={qui} onChange={(e) => setQui(e.target.value)} aria-label="Responsable"><option value="">Toutes les tâches ({taches.filter((t) => t.statut === 'a_faire').length})</option>{responsables.map((r) => <option key={r.id} value={r.id}>{r.nom}</option>)}</select>
      </div>
      {ouvertes.length === 0 ? <Vide texte="Aucune tâche ouverte. Tout est à jour." /> : groupes.filter(([, l]) => l.length).map(([titre, l]) => (
        <section key={titre}>
          <h3 className={`mb-2 font-bold ${titre === 'En retard' ? 'text-rouge-600' : 'text-encre-800'}`}>{titre} ({l.length})</h3>
          <div className="carte divide-y divide-slate-100">{l.map((t) => <LigneTache key={t.id} t={t} avecLien />)}</div>
        </section>
      ))}
    </div>
  )
}
