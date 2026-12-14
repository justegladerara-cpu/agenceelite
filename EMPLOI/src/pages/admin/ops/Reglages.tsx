// Réglages : étapes du parcours, automatisations, documents demandés, campagnes.
import { useState } from 'react'
import { Plus, Zap } from 'lucide-react'
import { useApp } from '../../../lib/contexte'
import { messageErreur, supabase } from '../../../lib/supabase'
import { PASTILLE } from '../../../components/ui'
import { PHASES, useOps, type Etape } from './donnees'
import { Section } from './ui'

export default function Reglages() {
  const [onglet, setOnglet] = useState<'etapes' | 'auto' | 'documents' | 'campagnes'>('etapes')
  return (
    <div>
      <div className="mb-4 flex gap-1 overflow-x-auto rounded-2xl bg-slate-100 p-1 w-fit">
        {([['etapes', 'Étapes du parcours'], ['auto', 'Automatisations'], ['documents', 'Documents demandés'], ['campagnes', 'Campagnes']] as const).map(([k, l]) => <button key={k} onClick={() => setOnglet(k)} className={`onglet ${onglet === k ? 'onglet-actif' : 'onglet-inactif'}`}>{l}</button>)}
      </div>
      {onglet === 'etapes' && <Etapes />}
      {onglet === 'auto' && <Automatisations />}
      {onglet === 'documents' && <Documents />}
      {onglet === 'campagnes' && <Campagnes />}
    </div>
  )
}

function useMaj() {
  const { recharger } = useOps()
  const { toast } = useApp()
  return async (table: string, cle: string, id: string, valeurs: Record<string, unknown>, msg = 'Enregistré.') => {
    const { error } = await supabase.from(table).update(valeurs).eq(cle, id)
    if (error) return toast(messageErreur(error), 'erreur')
    toast(msg); recharger()
  }
}

function Etapes() {
  const { etapes, candidats, reglages } = useOps()
  const maj = useMaj()
  const types = (reglages.types_recrutement as { code: string; libelle: string }[] | undefined) ?? []
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">Changez le nom des étapes, ce que voit le candidat, le délai avant alerte « en retard », et pour quels types de recrutement elles servent. Une étape désactivée n’est plus proposée (les candidats qui y sont déjà restent visibles).</p>
      {PHASES.map((p) => (
        <Section key={p.code} titre={p.libelle}>
          <div className="space-y-2">
            {etapes.filter((e) => e.phase === p.code).map((e) => <LigneEtape key={e.code} e={e} n={candidats.filter((c) => c.etape === e.code).length} types={types} maj={maj} />)}
          </div>
        </Section>
      ))}
    </div>
  )
}

function LigneEtape({ e, n, types, maj }: { e: Etape; n: number; types: { code: string; libelle: string }[]; maj: ReturnType<typeof useMaj> }) {
  const [f, setF] = useState({ libelle: e.libelle, libelle_candidat: e.libelle_candidat, delai: e.delai_alerte_jours ?? '', couleur: e.couleur })
  const change = f.libelle !== e.libelle || f.libelle_candidat !== e.libelle_candidat || String(f.delai) !== String(e.delai_alerte_jours ?? '') || f.couleur !== e.couleur
  return (
    <div className={`rounded-xl border border-slate-200 p-3 ${e.actif ? '' : 'opacity-60'}`}>
      <div className="grid gap-2 md:grid-cols-[1fr_1fr_110px_110px_auto] items-end">
        <div><label className="text-xs text-slate-500">Nom (recruteur)</label><input className="champ py-1.5" value={f.libelle} onChange={(x) => setF({ ...f, libelle: x.target.value })} /></div>
        <div><label className="text-xs text-slate-500">Ce que voit le candidat</label><input className="champ py-1.5" value={f.libelle_candidat} onChange={(x) => setF({ ...f, libelle_candidat: x.target.value })} /></div>
        <div><label className="text-xs text-slate-500">Alerte après (jours)</label><input type="number" min={1} className="champ py-1.5" value={f.delai} onChange={(x) => setF({ ...f, delai: x.target.value })} placeholder="jamais" /></div>
        <div><label className="text-xs text-slate-500">Couleur</label><select className="champ py-1.5" value={f.couleur} onChange={(x) => setF({ ...f, couleur: x.target.value })}>{Object.keys(PASTILLE).map((c) => <option key={c}>{c}</option>)}</select></div>
        <div className="flex gap-1.5">
          {change && <button className="btn-primaire py-1.5" onClick={() => maj('emploi_etapes', 'code', e.code, { libelle: f.libelle.trim() || e.libelle, libelle_candidat: f.libelle_candidat.trim() || e.libelle_candidat, delai_alerte_jours: f.delai === '' ? null : Number(f.delai), couleur: f.couleur })}>OK</button>}
          <button className="btn-clair py-1.5" disabled={e.actif && n > 0} title={e.actif && n > 0 ? `${n} candidat(s) à cette étape` : ''} onClick={() => maj('emploi_etapes', 'code', e.code, { actif: !e.actif })}>{e.actif ? 'Désactiver' : 'Activer'}</button>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
        <span>{n} candidat(s) · pour :</span>
        {types.map((t) => {
          const coche = e.types.length === 0 || e.types.includes(t.code)
          return (
            <label key={t.code} className="inline-flex items-center gap-1">
              <input type="checkbox" className="accent-rouge-600" checked={coche} onChange={(x) => {
                const base = e.types.length === 0 ? types.map((y) => y.code) : e.types
                const suivant = x.target.checked ? [...new Set([...base, t.code])] : base.filter((y) => y !== t.code)
                maj('emploi_etapes', 'code', e.code, { types: suivant.length === types.length ? [] : suivant })
              }} />{t.libelle}
            </label>
          )
        })}
      </div>
    </div>
  )
}

function Automatisations() {
  const { automatisations, reglages, recharger } = useOps()
  const { toast } = useApp()
  const maj = useMaj()
  const [seuil, setSeuil] = useState(String(reglages.seuil_signalement ?? 70))
  const [relance, setRelance] = useState(String(reglages.relance_documents_jours ?? 3))
  const reglage = async (cle: string, v: string) => {
    const { error } = await supabase.from('emploi_reglages').upsert({ cle, valeur: Number(v) })
    if (error) return toast(messageErreur(error), 'erreur')
    toast('Réglage enregistré.'); recharger()
  }
  return (
    <div className="space-y-4">
      <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600"><Zap size={14} className="inline mr-1 text-rouge-600" />Les automatisations font le travail répétitif : mettre à jour un dossier, créer une tâche, demander un document, prévenir le recruteur. <b>Elles ne décident jamais à votre place</b> de valider, refuser ou recruter un candidat.</p>
      <div className="carte divide-y divide-slate-100">
        {automatisations.map((a) => (
          <label key={a.code} className="flex items-start gap-3 p-4 cursor-pointer">
            <input type="checkbox" className="mt-1 h-5 w-5 accent-rouge-600" checked={a.actif} onChange={(x) => maj('emploi_automatisations', 'code', a.code, { actif: x.target.checked }, x.target.checked ? 'Automatisation activée.' : 'Automatisation arrêtée.')} />
            <div><div className="font-semibold text-encre-800">{a.libelle}</div><div className="text-sm text-slate-500">{a.description}</div></div>
          </label>
        ))}
      </div>
      <Section titre="Réglages des automatisations">
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="etiquette">Score aux tests qui déclenche le signalement (%)</label><div className="flex gap-2"><input type="number" min={0} max={100} className="champ" value={seuil} onChange={(e) => setSeuil(e.target.value)} /><button className="btn-noir" onClick={() => reglage('seuil_signalement', seuil)}>OK</button></div></div>
          <div><label className="etiquette">Relancer pour les documents après (jours)</label><div className="flex gap-2"><input type="number" min={1} max={60} className="champ" value={relance} onChange={(e) => setRelance(e.target.value)} /><button className="btn-noir" onClick={() => reglage('relance_documents_jours', relance)}>OK</button></div></div>
        </div>
      </Section>
    </div>
  )
}

function Documents() {
  const { typesDocuments, recharger } = useOps()
  const { toast } = useApp()
  const maj = useMaj()
  const [n, setN] = useState({ libelle: '', obligatoire: false })
  const ajouter = async () => {
    if (!n.libelle.trim()) return
    const code = n.libelle.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40)
    const { error } = await supabase.from('emploi_types_documents').insert({ code, libelle: n.libelle.trim(), obligatoire: n.obligatoire, ordre: (typesDocuments[typesDocuments.length - 1]?.ordre ?? 0) + 10 })
    if (error) return toast(messageErreur(error), 'erreur')
    setN({ libelle: '', obligatoire: false }); recharger()
  }
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">Les documents marqués « obligatoire » sont demandés automatiquement à l’ouverture d’un dossier administratif. On demande ces documents seulement après la présélection : l’inscription reste courte.</p>
      <div className="carte divide-y divide-slate-100">
        {typesDocuments.map((t) => (
          <div key={t.code} className={`flex flex-wrap items-center justify-between gap-2 p-3 ${t.actif ? '' : 'opacity-60'}`}>
            <div><b className="text-encre-800">{t.libelle}</b>{t.aide && <div className="text-xs text-slate-500">{t.aide}</div>}</div>
            <div className="flex gap-2">
              <label className="inline-flex items-center gap-1.5 text-sm"><input type="checkbox" className="accent-rouge-600" checked={t.obligatoire} onChange={(x) => maj('emploi_types_documents', 'code', t.code, { obligatoire: x.target.checked })} />Obligatoire</label>
              <button className="btn-clair py-1" onClick={() => maj('emploi_types_documents', 'code', t.code, { actif: !t.actif })}>{t.actif ? 'Retirer' : 'Remettre'}</button>
            </div>
          </div>
        ))}
      </div>
      <div className="carte p-3 flex flex-wrap gap-2">
        <input className="champ flex-1 min-w-[200px]" placeholder="Nouveau document (ex. : Permis de conduire)" value={n.libelle} onChange={(e) => setN({ ...n, libelle: e.target.value })} />
        <label className="inline-flex items-center gap-1.5 text-sm"><input type="checkbox" className="accent-rouge-600" checked={n.obligatoire} onChange={(e) => setN({ ...n, obligatoire: e.target.checked })} />Obligatoire</label>
        <button className="btn-primaire" onClick={ajouter}><Plus size={15} />Ajouter</button>
      </div>
    </div>
  )
}

function Campagnes() {
  const { campagnes, candidats, entreprises, recharger } = useOps()
  const { toast } = useApp()
  const maj = useMaj()
  const [n, setN] = useState({ nom: '', entreprise_id: '' })
  const ajouter = async () => {
    if (!n.nom.trim()) return
    const { error } = await supabase.from('emploi_campagnes').insert({ nom: n.nom.trim(), entreprise_id: n.entreprise_id || null, debut: new Date().toISOString().slice(0, 10) })
    if (error) return toast(messageErreur(error), 'erreur')
    setN({ nom: '', entreprise_id: '' }); recharger()
  }
  return (
    <div className="space-y-3">
      <div className="carte p-3 flex flex-wrap gap-2">
        <input className="champ flex-1 min-w-[200px]" placeholder="Nom de la campagne (ex. : Recrutement chauffeurs janvier)" value={n.nom} onChange={(e) => setN({ ...n, nom: e.target.value })} />
        <select className="champ w-auto" value={n.entreprise_id} onChange={(e) => setN({ ...n, entreprise_id: e.target.value })} aria-label="Entreprise"><option value="">Pour Agence Elite</option>{entreprises.map((e) => <option key={e.id} value={e.id}>{e.nom}</option>)}</select>
        <button className="btn-primaire" onClick={ajouter}><Plus size={15} />Créer</button>
      </div>
      <div className="carte divide-y divide-slate-100">
        {campagnes.length === 0 ? <p className="p-4 text-sm text-slate-500">Aucune campagne.</p> : campagnes.map((c) => (
          <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
            <div><b className="text-encre-800">{c.nom}</b><div className="text-xs text-slate-500">{candidats.filter((x) => x.campagnes.includes(c.id)).length} candidat(s){c.entreprise_id && ` · ${entreprises.find((e) => e.id === c.entreprise_id)?.nom}`}</div></div>
            <button className="btn-clair py-1" onClick={() => maj('emploi_campagnes', 'id', c.id, { statut: c.statut === 'active' ? 'terminee' : 'active' })}>{c.statut === 'active' ? 'Terminer' : 'Rouvrir'}</button>
          </div>
        ))}
      </div>
    </div>
  )
}
