// Rapports de pilotage : indicateurs, taux de passage, délais, performance par recruteur, campagne et entreprise.
import { useCallback, useEffect, useState } from 'react'
import { Download, Printer } from 'lucide-react'
import { Compteur } from '../../../components/ui'
import { useApp } from '../../../lib/contexte'
import { messageErreur, supabase } from '../../../lib/supabase'
import { exporterCsv, useOps } from './donnees'
import { echapper as h, entete, imprimer } from './impression'

type Rapport = {
  indicateurs: Record<string, number>
  entonnoir: { ordre: number; etape: string; n: number }[]
  delais: Record<string, number | null>
  recruteurs: { nom: string; suivis: number; actions: number; valides: number; presentes: number; recrutes: number }[]
  campagnes: { nom: string; statut: string; candidats: number; valides: number; presentes: number; recrutes: number }[]
  entreprises: { nom: string; besoins_ouverts: number; presentes: number; acceptes: number; refuses: number; recrutes: number }[]
}

const INDICATEURS: [string, string][] = [
  ['inscrits', 'Candidats inscrits'], ['candidatures_traitees', 'Candidatures traitées'], ['tests', 'Tests passés'], ['preselectionnes', 'Présélectionnés'],
  ['valides', 'Candidats validés'], ['proposes', 'Proposés aux clients'], ['acceptes', 'Acceptés par les clients'], ['refuses', 'Refusés par les clients'],
  ['recrutes', 'Recrutements finalisés'], ['integres', 'Candidats intégrés'], ['bloques', 'Dossiers bloqués (maintenant)'], ['demandes_ouvertes', 'Demandes clients ouvertes'],
  ['postes_a_pourvoir', 'Postes à pourvoir'],
]
const DELAIS: [string, string][] = [
  ['inscription_validation', 'De l’inscription à la validation'], ['validation_presentation', 'De la validation à la présentation'],
  ['presentation_reponse', 'De la présentation à la réponse du client'], ['acceptation_prise_poste', 'De l’acceptation à la prise de poste'],
]

const iso = (d: Date) => d.toISOString().slice(0, 10)

export default function Rapports() {
  const { entreprises, campagnes, responsables } = useOps()
  const { toast } = useApp()
  const auj = new Date()
  const [f, setF] = useState({ debut: iso(new Date(auj.getFullYear(), auj.getMonth(), 1)), fin: iso(auj), entreprise: '', campagne: '', responsable: '', poste: '' })
  const [r, setR] = useState<Rapport | null>(null)
  const charger = useCallback(() => {
    supabase.rpc('emploi_rapport', { p_debut: f.debut, p_fin: f.fin, p_entreprise: f.entreprise || null, p_campagne: f.campagne || null, p_responsable: f.responsable || null, p_poste: f.poste.trim() || null })
      .then(({ data, error }) => { if (error) toast(messageErreur(error), 'erreur'); else setR(data as Rapport) })
  }, [f, toast])
  useEffect(() => { charger() }, [charger])
  const periodes: [string, () => void][] = [
    ['Ce mois', () => setF({ ...f, debut: iso(new Date(auj.getFullYear(), auj.getMonth(), 1)), fin: iso(auj) })],
    ['Mois dernier', () => setF({ ...f, debut: iso(new Date(auj.getFullYear(), auj.getMonth() - 1, 1)), fin: iso(new Date(auj.getFullYear(), auj.getMonth(), 0)) })],
    ['3 derniers mois', () => setF({ ...f, debut: iso(new Date(auj.getFullYear(), auj.getMonth() - 2, 1)), fin: iso(auj) })],
    ['Cette année', () => setF({ ...f, debut: iso(new Date(auj.getFullYear(), 0, 1)), fin: iso(auj) })],
  ]
  const max = Math.max(1, ...(r?.entonnoir ?? []).map((x) => x.n))
  const filtresTexte = [f.entreprise && entreprises.find((e) => e.id === f.entreprise)?.nom, f.campagne && campagnes.find((c) => c.id === f.campagne)?.nom,
    f.responsable && responsables.find((x) => x.id === f.responsable)?.nom, f.poste && `poste « ${f.poste} »`].filter(Boolean).join(' · ')

  const pdf = () => {
    if (!r) return
    const periode = `Du ${new Date(f.debut).toLocaleDateString('fr-FR')} au ${new Date(f.fin).toLocaleDateString('fr-FR')}${filtresTexte ? ' · ' + filtresTexte : ''}`
    const tab = (titres: string[], lignes: (string | number)[][]) => `<table><tr>${titres.map((t) => `<th style="width:auto">${h(t)}</th>`).join('')}</tr>${lignes.map((l) => `<tr>${l.map((x) => `<td>${h(x)}</td>`).join('')}</tr>`).join('')}</table>`
    imprimer('Rapport de recrutement', `${entete('RAPPORT DE RECRUTEMENT', h(periode))}
      <h2>Indicateurs</h2><div class="kpi">${INDICATEURS.map(([k, l]) => `<div><b>${r.indicateurs[k] ?? 0}</b>${h(l)}</div>`).join('')}</div>
      <h2>Parcours des candidats inscrits sur la période</h2>${tab(['Étape', 'Candidats', 'Taux depuis l’étape précédente'], r.entonnoir.map((x, i) => [x.etape, x.n, i === 0 ? '—' : taux(x.n, r.entonnoir[i - 1].n)]))}
      <h2>Délais moyens</h2>${tab(['Passage', 'Jours'], DELAIS.map(([k, l]) => [l, r.delais[k] ?? '—']))}
      <h2>Par recruteur</h2>${tab(['Recruteur', 'Suivis', 'Actions', 'Validés', 'Présentés', 'Recrutés'], r.recruteurs.map((x) => [x.nom, x.suivis, x.actions, x.valides, x.presentes, x.recrutes]))}
      ${r.campagnes.length ? `<h2>Par campagne</h2>${tab(['Campagne', 'Candidats', 'Validés', 'Présentés', 'Recrutés'], r.campagnes.map((x) => [x.nom, x.candidats, x.valides, x.presentes, x.recrutes]))}` : ''}
      ${r.entreprises.length ? `<h2>Par entreprise cliente</h2>${tab(['Entreprise', 'Besoins ouverts', 'Présentés', 'Acceptés', 'Refusés', 'Recrutés'], r.entreprises.map((x) => [x.nom, x.besoins_ouverts, x.presentes, x.acceptes, x.refuses, x.recrutes]))}` : ''}`)
  }
  const excel = () => {
    if (!r) return
    exporterCsv('rapport-recrutement', [
      ...INDICATEURS.map(([k, l]) => ({ Rubrique: 'Indicateur', Libellé: l, Valeur: r.indicateurs[k] ?? 0 })),
      ...r.entonnoir.map((x) => ({ Rubrique: 'Parcours', Libellé: x.etape, Valeur: x.n })),
      ...DELAIS.map(([k, l]) => ({ Rubrique: 'Délai moyen (jours)', Libellé: l, Valeur: r.delais[k] ?? '' })),
      ...r.recruteurs.map((x) => ({ Rubrique: 'Recruteur', Libellé: x.nom, Valeur: `${x.valides} validés, ${x.presentes} présentés, ${x.recrutes} recrutés` })),
      ...r.campagnes.map((x) => ({ Rubrique: 'Campagne', Libellé: x.nom, Valeur: `${x.candidats} candidats, ${x.valides} validés, ${x.presentes} présentés, ${x.recrutes} recrutés` })),
      ...r.entreprises.map((x) => ({ Rubrique: 'Entreprise', Libellé: x.nom, Valeur: `${x.presentes} présentés, ${x.acceptes} acceptés, ${x.refuses} refusés, ${x.recrutes} recrutés` })),
    ])
  }
  return (
    <div className="space-y-5">
      <div className="carte p-3 space-y-2">
        <div className="flex flex-wrap gap-2">{periodes.map(([l, fn]) => <button key={l} className="btn-clair py-1.5" onClick={fn}>{l}</button>)}</div>
        <div className="grid gap-2 grid-cols-2 md:grid-cols-6">
          <input type="date" className="champ" value={f.debut} onChange={(e) => setF({ ...f, debut: e.target.value })} aria-label="Début" />
          <input type="date" className="champ" value={f.fin} onChange={(e) => setF({ ...f, fin: e.target.value })} aria-label="Fin" />
          <select className="champ" value={f.entreprise} onChange={(e) => setF({ ...f, entreprise: e.target.value })} aria-label="Entreprise"><option value="">Toutes les entreprises</option>{entreprises.map((e) => <option key={e.id} value={e.id}>{e.nom}</option>)}</select>
          <select className="champ" value={f.campagne} onChange={(e) => setF({ ...f, campagne: e.target.value })} aria-label="Campagne"><option value="">Toutes les campagnes</option>{campagnes.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}</select>
          <select className="champ" value={f.responsable} onChange={(e) => setF({ ...f, responsable: e.target.value })} aria-label="Responsable"><option value="">Tous les responsables</option>{responsables.map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}</select>
          <input className="champ" placeholder="Poste" value={f.poste} onChange={(e) => setF({ ...f, poste: e.target.value })} />
        </div>
        <div className="flex gap-2 justify-end"><button className="btn-clair" onClick={excel}><Download size={15} />Excel (CSV)</button><button className="btn-primaire" onClick={pdf}><Printer size={15} />Rapport PDF</button></div>
      </div>
      {!r ? <p className="text-slate-500">Calcul…</p> : <>
        <div className="grid gap-3 grid-cols-2 md:grid-cols-4 xl:grid-cols-5">
          {INDICATEURS.map(([k, l]) => (
            <div key={k} className={`carte p-4 ${k === 'bloques' && r.indicateurs[k] > 0 ? 'ring-2 ring-rouge-300' : ''}`}>
              <div className="text-2xl font-extrabold text-encre-900"><Compteur valeur={r.indicateurs[k] ?? 0} /></div><div className="text-xs text-slate-500">{l}</div>
            </div>
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="carte p-5">
            <h3 className="font-bold text-encre-800">Taux de passage d’une étape à l’autre</h3>
            <p className="text-xs text-slate-500 mb-3">Candidats inscrits sur la période, et jusqu’où ils sont allés.</p>
            <div className="space-y-2.5">
              {r.entonnoir.map((x, i) => (
                <div key={x.etape}>
                  <div className="flex justify-between text-sm"><span>{x.etape}</span><span><b>{x.n}</b>{i > 0 && <span className="ml-2 text-xs text-slate-500">{taux(x.n, r.entonnoir[i - 1].n)}</span>}</span></div>
                  <div className="mt-1 h-3 rounded-full bg-slate-100 overflow-hidden"><div className="h-full rounded-full bg-gradient-to-r from-rouge-600 to-rouge-400" style={{ width: `${(x.n / max) * 100}%` }} /></div>
                </div>
              ))}
            </div>
          </section>
          <section className="carte p-5">
            <h3 className="font-bold text-encre-800 mb-3">Délais moyens (en jours)</h3>
            <div className="space-y-3">{DELAIS.map(([k, l]) => <div key={k} className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-4 py-3"><span className="text-sm">{l}</span><b className="text-xl text-encre-900">{r.delais[k] ?? '—'}</b></div>)}</div>
          </section>
        </div>
        <Tableau titre="Performance par recruteur" titres={['Recruteur', 'Candidats suivis', 'Actions', 'Validés', 'Présentés', 'Recrutés']} lignes={r.recruteurs.map((x) => [x.nom, x.suivis, x.actions, x.valides, x.presentes, x.recrutes])} />
        <Tableau titre="Performance par campagne" titres={['Campagne', 'Candidats', 'Validés', 'Présentés', 'Recrutés']} lignes={r.campagnes.map((x) => [x.nom, x.candidats, x.valides, x.presentes, x.recrutes])} vide="Aucune campagne." />
        <Tableau titre="Performance par entreprise cliente" titres={['Entreprise', 'Besoins ouverts', 'Présentés', 'Acceptés', 'Refusés', 'Recrutés']} lignes={r.entreprises.map((x) => [x.nom, x.besoins_ouverts, x.presentes, x.acceptes, x.refuses, x.recrutes])} vide="Aucune activité avec les clients sur la période." />
      </>}
    </div>
  )
}

const taux = (n: number, avant: number) => (avant ? `${Math.round((n / avant) * 100)} %` : '—')

function Tableau({ titre, titres, lignes, vide = 'Rien à afficher.' }: { titre: string; titres: string[]; lignes: (string | number)[][]; vide?: string }) {
  return (
    <section className="carte p-5 overflow-x-auto">
      <h3 className="font-bold text-encre-800 mb-3">{titre}</h3>
      {lignes.length === 0 ? <p className="text-sm text-slate-500">{vide}</p> : (
        <table className="w-full text-sm">
          <thead><tr>{titres.map((t, i) => <th key={t} className={`border-b border-slate-200 py-2 font-semibold text-slate-600 ${i ? 'text-right' : 'text-left'}`}>{t}</th>)}</tr></thead>
          <tbody>{lignes.map((l, j) => <tr key={j} className="border-b border-slate-100">{l.map((x, i) => <td key={i} className={`py-2 ${i ? 'text-right tabular-nums' : 'font-semibold text-encre-800'}`}>{x}</td>)}</tr>)}</tbody>
        </table>
      )}
    </section>
  )
}
