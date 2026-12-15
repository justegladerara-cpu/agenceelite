// Besoins en personnel des clients : demandes, avancement, recherche des candidats qui correspondent.
import { useEffect, useMemo, useState } from 'react'
import { CalendarClock, Download, Plus, Search, Send, Sparkles, Star } from 'lucide-react'
import { Fenetre, Pastille, Vide } from '../../../components/ui'
import { useApp } from '../../../lib/contexte'
import { messageErreur, supabase } from '../../../lib/supabase'
import { CONTRATS, METIERS, NIVEAUX, VILLES, argent, dateCourte, type Pays } from '../../../lib/donnees'
import { PRIORITES, STATUTS_BESOIN, exporterCsv, useOps, type Besoin } from './donnees'
import { FenetreAction, type TypeAction } from './Actions'
import { BarreSelection, BoutonBarre, Case, PuceEtape } from './ui'

export default function Besoins() {
  const { besoins, entreprise, dossiers, presentations } = useOps()
  const [statut, setStatut] = useState('actifs')
  const [texte, setTexte] = useState('')
  const [edition, setEdition] = useState<Besoin | 'nouveau' | null>(null)
  const [recherche, setRecherche] = useState<Besoin | null>(null)
  const liste = besoins.filter((b) => (statut === 'actifs' ? ['ouvert', 'en_cours'].includes(b.statut) : !statut || b.statut === statut)
    && (!texte || `${b.poste} ${entreprise(b.entreprise_id)?.nom ?? ''} ${b.ville ?? ''}`.toLowerCase().includes(texte.toLowerCase())))
  const pourvus = (b: Besoin) => dossiers.filter((d) => d.besoin_id === b.id && ['contrat_signe', 'integre', 'essai', 'actif'].includes(d.statut)).length
  const proposes = (b: Besoin) => presentations.filter((p) => p.besoin_id === b.id && p.statut !== 'preparation').length
  const exporter = () => exporterCsv('besoins', liste.map((b) => ({ Entreprise: entreprise(b.entreprise_id)?.nom, Poste: b.poste, Nombre: b.nombre, Pourvus: pourvus(b), Proposés: proposes(b), Ville: b.ville, Contrat: b.contrat ? CONTRATS[b.contrat as keyof typeof CONTRATS] : '', 'Pour le': dateCourte(b.date_souhaitee), Statut: STATUTS_BESOIN[b.statut].label, Priorité: PRIORITES[b.priorite].label })))
  return (
    <div>
      <div className="carte p-3 mb-4 flex flex-wrap gap-2">
        <label className="flex flex-1 min-w-[200px] items-center gap-2 rounded-xl bg-slate-50 px-3"><Search size={17} className="text-slate-400" /><input className="w-full bg-transparent py-2.5 outline-none" placeholder="Poste, entreprise, ville…" value={texte} onChange={(e) => setTexte(e.target.value)} /></label>
        <select className="champ w-auto" value={statut} onChange={(e) => setStatut(e.target.value)} aria-label="Statut"><option value="actifs">Ouverts et en cours</option><option value="">Tous</option>{Object.entries(STATUTS_BESOIN).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
        <button className="btn-clair" onClick={exporter}><Download size={15} />Excel</button>
        <button className="btn-primaire" onClick={() => setEdition('nouveau')}><Plus size={16} />Nouveau besoin</button>
      </div>
      {liste.length === 0 ? <Vide texte="Aucune demande de personnel. Ajoutez le besoin d’un client pour trouver les bons candidats." /> : (
        <div className="grid gap-3 lg:grid-cols-2">
          {liste.map((b) => {
            const p = pourvus(b)
            return (
              <div key={b.id} className="carte p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-lg font-extrabold text-encre-900">{b.nombre} × {b.poste}</div>
                    <div className="text-sm text-slate-500">{entreprise(b.entreprise_id)?.nom} · {[b.ville, b.contrat ? CONTRATS[b.contrat as keyof typeof CONTRATS] : null, b.date_souhaitee && `pour le ${dateCourte(b.date_souhaitee)}`].filter(Boolean).join(' · ')}</div>
                  </div>
                  <div className="flex flex-col items-end gap-1"><Pastille couleur={STATUTS_BESOIN[b.statut].couleur}>{STATUTS_BESOIN[b.statut].label}</Pastille>{b.priorite === 'haute' && <Pastille couleur="rose">Urgent</Pastille>}</div>
                </div>
                <div className="mt-3"><div className="flex justify-between text-xs text-slate-500"><span>{p} pourvu(s) sur {b.nombre} · {proposes(b)} proposé(s)</span><span>{Math.round((p / b.nombre) * 100)} %</span></div>
                  <div className="mt-1 h-2 rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.min(100, (p / b.nombre) * 100)}%` }} /></div></div>
                {b.competences.length > 0 && <div className="mt-2 flex flex-wrap gap-1">{b.competences.map((k) => <Pastille key={k}>{k}</Pastille>)}</div>}
                <div className="mt-3 flex flex-wrap gap-2">
                  <button className="btn-primaire py-1.5" onClick={() => setRecherche(b)}><Sparkles size={15} />Trouver des candidats</button>
                  <button className="btn-clair py-1.5" onClick={() => setEdition(b)}>Modifier</button>
                </div>
              </div>
            )
          })}
        </div>
      )}
      {edition && <FormBesoin besoin={edition === 'nouveau' ? undefined : edition} onFini={() => setEdition(null)} />}
      {recherche && <Correspondances besoin={recherche} onFermer={() => setRecherche(null)} />}
    </div>
  )
}

export function FormBesoin({ besoin, entreprise, onFini }: { besoin?: Besoin; entreprise?: string; onFini: () => void }) {
  const { entreprises, recharger, responsables } = useOps()
  const { toast } = useApp()
  const [f, setF] = useState({
    entreprise_id: besoin?.entreprise_id ?? entreprise ?? '', poste: besoin?.poste ?? '', metier: besoin?.metier ?? '', nombre: besoin?.nombre ?? 1,
    competences: (besoin?.competences ?? []).join(', '), experience_min: besoin?.experience_min ?? '', niveau_etudes: besoin?.niveau_etudes ?? '',
    ville: besoin?.ville ?? 'Pointe-Noire', pays: (besoin?.pays ?? 'CG') as Pays, contrat: besoin?.contrat ?? 'cdi', date_souhaitee: besoin?.date_souhaitee ?? '',
    salaire_min: besoin?.salaire_min ?? '', salaire_max: besoin?.salaire_max ?? '', devise: besoin?.devise ?? 'XAF', description: besoin?.description ?? '',
    statut: besoin?.statut ?? 'ouvert', priorite: besoin?.priorite ?? 'normale', responsable_id: besoin?.responsable_id ?? '',
  })
  const enregistrer = async () => {
    if (!f.entreprise_id || !f.poste.trim()) return toast('Choisissez l’entreprise et le poste.', 'erreur')
    const num = (v: string | number) => (v === '' || v == null ? null : Number(v))
    const valeurs = { ...f, poste: f.poste.trim(), metier: f.metier || null, nombre: Math.max(1, Number(f.nombre)), competences: f.competences.split(',').map((x) => x.trim()).filter(Boolean),
      experience_min: num(f.experience_min), niveau_etudes: f.niveau_etudes || null, ville: f.ville || null, date_souhaitee: f.date_souhaitee || null,
      salaire_min: num(f.salaire_min), salaire_max: num(f.salaire_max), description: f.description || null, responsable_id: f.responsable_id || null }
    const { error } = besoin ? await supabase.from('emploi_besoins').update(valeurs).eq('id', besoin.id) : await supabase.from('emploi_besoins').insert(valeurs)
    if (error) return toast(messageErreur(error), 'erreur')
    toast('Besoin enregistré.'); await recharger(); onFini()
  }
  const champ = (k: keyof typeof f) => ({ value: f[k] as string | number, onChange: (x: { target: { value: string } }) => setF({ ...f, [k]: x.target.value }) })
  return (
    <Fenetre ouverte onFermer={onFini} titre={besoin ? 'Modifier le besoin' : 'Nouveau besoin en personnel'} large
      pied={<><button className="btn-clair" onClick={onFini}>Annuler</button><button className="btn-primaire" onClick={enregistrer}>Enregistrer</button></>}>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="sm:col-span-2"><label className="etiquette">Entreprise</label><select className="champ" {...champ('entreprise_id')}><option value="">Choisir…</option>{entreprises.map((e) => <option key={e.id} value={e.id}>{e.nom}</option>)}</select></div>
        <div><label className="etiquette">Nombre de personnes</label><input type="number" min={1} className="champ" {...champ('nombre')} /></div>
        <div className="sm:col-span-2"><label className="etiquette">Poste recherché</label><input className="champ" placeholder="Ex. : Chauffeur poids lourd" {...champ('poste')} /></div>
        <div><label className="etiquette">Métier</label><select className="champ" {...champ('metier')}><option value="">—</option>{METIERS.map((m) => <option key={m}>{m}</option>)}</select></div>
        <div className="sm:col-span-3"><label className="etiquette">Compétences demandées (séparées par des virgules)</label><input className="champ" placeholder="Permis C, Excel, Anglais…" {...champ('competences')} /></div>
        <div><label className="etiquette">Expérience minimum (années)</label><input type="number" min={0} className="champ" {...champ('experience_min')} /></div>
        <div><label className="etiquette">Niveau d’études</label><select className="champ" {...champ('niveau_etudes')}><option value="">Peu importe</option>{NIVEAUX.map((n) => <option key={n}>{n}</option>)}</select></div>
        <div><label className="etiquette">Contrat</label><select className="champ" {...champ('contrat')}>{Object.entries(CONTRATS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div><label className="etiquette">Ville</label><input className="champ" list="villes-besoin" {...champ('ville')} /><datalist id="villes-besoin">{VILLES[f.pays].map((v) => <option key={v} value={v} />)}</datalist></div>
        <div><label className="etiquette">Disponible pour le</label><input type="date" className="champ" {...champ('date_souhaitee')} /></div>
        <div><label className="etiquette">Priorité</label><select className="champ" {...champ('priorite')}>{Object.entries(PRIORITES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
        <div><label className="etiquette">Salaire minimum (facultatif)</label><input type="number" min={0} className="champ" {...champ('salaire_min')} /></div>
        <div><label className="etiquette">Salaire maximum</label><input type="number" min={0} className="champ" {...champ('salaire_max')} /></div>
        <div><label className="etiquette">Devise</label><select className="champ" {...champ('devise')}><option value="XAF">FCFA</option><option value="EUR">Euro</option></select></div>
        <div><label className="etiquette">Statut</label><select className="champ" {...champ('statut')}>{Object.entries(STATUTS_BESOIN).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
        <div className="sm:col-span-2"><label className="etiquette">Responsable</label><select className="champ" {...champ('responsable_id')}><option value="">Personne</option>{responsables.map((r) => <option key={r.id} value={r.id}>{r.nom}</option>)}</select></div>
        <div className="sm:col-span-3"><label className="etiquette">Précisions</label><textarea className="champ min-h-[80px]" {...champ('description')} /></div>
      </div>
    </Fenetre>
  )
}

type Corr = { candidat_id: string; nom: string; titre: string | null; metier: string | null; ville: string | null; experience_annees: number | null; niveau_etudes: string | null; etape: string; moyenne_tests: number | null; score: number; raisons: string[]; deja_presente: boolean; cv: boolean }

function Correspondances({ besoin, onFermer }: { besoin: Besoin; onFermer: () => void }) {
  const { entreprise, ouvrirCandidat } = useOps()
  const { toast } = useApp()
  const [liste, setListe] = useState<Corr[] | null>(null)
  const [min, setMin] = useState(40)
  const [choix, setChoix] = useState<Set<string>>(new Set())
  const [action, setAction] = useState<TypeAction | null>(null)
  useEffect(() => {
    supabase.rpc('emploi_correspondances', { p_besoin: besoin.id }).then(({ data, error }) => { if (error) toast(messageErreur(error), 'erreur'); setListe((data as Corr[]) ?? []) })
  }, [besoin.id, toast])
  const filtres = useMemo(() => (liste ?? []).filter((c) => c.score >= min), [liste, min])
  const basculer = (id: string, v: boolean) => { const s = new Set(choix); if (v) s.add(id); else s.delete(id); setChoix(s) }
  return (
    <Fenetre ouverte onFermer={onFermer} titre={`Candidats pour : ${besoin.nombre} × ${besoin.poste} (${entreprise(besoin.entreprise_id)?.nom})`} large>
      <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2">Score minimum <input type="range" min={0} max={90} step={10} value={min} onChange={(e) => setMin(Number(e.target.value))} /> <b>{min}</b></label>
        <span className="text-slate-500">{filtres.length} candidat(s)</span>
        {besoin.salaire_min != null && <span className="text-slate-500">· salaire {argent(besoin.salaire_min, besoin.devise)}</span>}
      </div>
      {!liste ? <p className="text-sm text-slate-500">Recherche…</p> : filtres.length === 0 ? <p className="text-sm text-slate-500">Personne au-dessus de ce score. Baissez le score minimum ou ajoutez des candidats.</p> : (
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {filtres.map((c) => (
            <div key={c.candidat_id} className={`flex items-start gap-3 p-3 ${choix.has(c.candidat_id) ? 'bg-rouge-50/60' : ''}`}>
              <div className="pt-1"><Case coche={choix.has(c.candidat_id)} onChange={(v) => basculer(c.candidat_id, v)} label={`Choisir ${c.nom}`} /></div>
              <div className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl font-extrabold text-white ${c.score >= 70 ? 'bg-emerald-600' : c.score >= 50 ? 'bg-amber-500' : 'bg-slate-400'}`}>{c.score}</div>
              <button className="min-w-0 flex-1 text-left" onClick={() => ouvrirCandidat(c.candidat_id)}>
                <div className="font-semibold text-encre-800">{c.nom} <span className="font-normal text-slate-500">· {c.titre ?? c.metier ?? '—'}</span></div>
                <div className="text-xs text-slate-500">{[c.ville, c.experience_annees != null && `${c.experience_annees} an(s)`, c.niveau_etudes, c.moyenne_tests != null && `tests ${c.moyenne_tests} %`].filter(Boolean).join(' · ')}</div>
                <div className="mt-1 flex flex-wrap gap-1"><PuceEtape code={c.etape} />{c.deja_presente && <Pastille couleur="indigo">Déjà présenté à ce client</Pastille>}{c.raisons.map((r) => <Pastille key={r} couleur={r === 'Pas de CV' ? 'amber' : 'emerald'}>{r}</Pastille>)}</div>
              </button>
            </div>
          ))}
        </div>
      )}
      <BarreSelection nombre={choix.size} onVider={() => setChoix(new Set())}>
        <BoutonBarre icone={<Send size={15} />} onClick={() => setAction('presenter')}>Présenter à {entreprise(besoin.entreprise_id)?.nom}</BoutonBarre>
        <BoutonBarre icone={<Star size={15} />} onClick={() => setAction('etape')}>Changer d’étape</BoutonBarre>
        <BoutonBarre icone={<CalendarClock size={15} />} onClick={() => setAction('entretiens')}>Entretiens</BoutonBarre>
        <BoutonBarre icone={<Plus size={15} />} onClick={() => setAction('campagne')}>Campagne</BoutonBarre>
      </BarreSelection>
      <FenetreAction action={action} ids={[...choix]} onFermer={() => { setAction(null) }} entrepriseParDefaut={besoin.entreprise_id} besoinParDefaut={besoin.id} />
    </Fenetre>
  )
}
