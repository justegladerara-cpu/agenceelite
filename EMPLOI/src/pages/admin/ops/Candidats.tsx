// Liste des candidats : filtres, sélection, actions en masse, vue en colonnes par phase.
import { useMemo, useState } from 'react'
import { AlertTriangle, ArrowRightLeft, CalendarClock, Columns3, Download, FileStack, FileText, FolderOpen, List, MessageCircle, Search, Send, SlidersHorizontal, Star, UserCheck, Users } from 'lucide-react'
import { Pastille, Vide } from '../../../components/ui'
import { METIERS, PAYS, dateCourte } from '../../../lib/donnees'
import { PHASES, enRetard, exporterCsv, joursDepuis, useOps, type CandidatOps } from './donnees'
import { FenetreAction, useDossiersPdf, type TypeAction } from './Actions'
import { BarreSelection, BoutonBarre, Case, OptionsEtapes, PuceEtape } from './ui'

export type FiltresCandidats = { texte?: string; etape?: string; phase?: string; retard?: boolean; testsMin?: number; campagne?: string; responsable?: string; metier?: string; ville?: string; sansCv?: boolean; doublon?: boolean }

export default function Candidats({ filtresInitiaux = {} }: { filtresInitiaux?: FiltresCandidats }) {
  const ops = useOps()
  const { candidats, etape, campagnes, responsables, ouvrirCandidat } = ops
  const [f, setF] = useState<FiltresCandidats>(filtresInitiaux)
  const [vue, setVue] = useState<'liste' | 'colonnes'>('liste')
  const [choix, setChoix] = useState<Set<string>>(new Set())
  const [action, setAction] = useState<TypeAction | null>(null)
  const [tri, setTri] = useState<'recent' | 'tests' | 'attente' | 'nom'>('recent')
  const dossiersPdf = useDossiersPdf()

  const liste = useMemo(() => {
    const t = (f.texte ?? '').toLowerCase().trim()
    const r = candidats.filter((c) => {
      const e = etape(c.etape)
      if (t && !`${c.nom} ${c.email} ${c.telephone ?? ''} ${c.titre ?? ''} ${c.metier ?? ''} ${c.ville ?? ''} ${c.competences.join(' ')}`.toLowerCase().includes(t)) return false
      if (f.etape && c.etape !== f.etape) return false
      if (f.phase && e?.phase !== f.phase) return false
      if (f.retard && !enRetard(c, e)) return false
      if (f.testsMin && (c.moyenne_tests ?? -1) < f.testsMin) return false
      if (f.campagne && !c.campagnes.includes(f.campagne)) return false
      if (f.responsable && (f.responsable === 'aucun' ? c.responsable_id : c.responsable_id !== f.responsable)) return false
      if (f.metier && c.metier !== f.metier) return false
      if (f.ville && (c.ville ?? '').toLowerCase() !== f.ville.toLowerCase()) return false
      if (f.sansCv && c.cv_chemin) return false
      if (f.doublon && !c.doublon) return false
      return true
    })
    const cle: Record<typeof tri, (a: CandidatOps, b: CandidatOps) => number> = {
      recent: (a, b) => b.inscrit_le.localeCompare(a.inscrit_le),
      tests: (a, b) => (b.moyenne_tests ?? -1) - (a.moyenne_tests ?? -1),
      attente: (a, b) => a.etape_le.localeCompare(b.etape_le),
      nom: (a, b) => a.nom.localeCompare(b.nom),
    }
    return r.sort(cle[tri])
  }, [candidats, f, tri, etape])

  const ids = [...choix]
  const tousCoches = liste.length > 0 && liste.every((c) => choix.has(c.id))
  const basculer = (id: string, v: boolean) => { const s = new Set(choix); if (v) s.add(id); else s.delete(id); setChoix(s) }
  const villes = useMemo(() => [...new Set(candidats.map((c) => c.ville).filter(Boolean) as string[])].sort(), [candidats])
  const nbFiltres = Object.values(f).filter((v) => v !== undefined && v !== '' && v !== false).length

  const exporter = () => exporterCsv('candidats', (choix.size ? liste.filter((c) => choix.has(c.id)) : liste).map((c) => ({
    Nom: c.nom, 'E-mail': c.email, Téléphone: c.telephone, Ville: c.ville, Pays: c.pays ? PAYS[c.pays].nom : '', 'Poste recherché': c.titre, Métier: c.metier,
    Expérience: c.experience_annees, 'Niveau d’études': c.niveau_etudes, Compétences: c.competences, Étape: etape(c.etape)?.libelle, 'Depuis le': dateCourte(c.etape_le),
    'Moyenne tests': c.moyenne_tests, 'Profil rempli (%)': c.completion, CV: c.cv_chemin ? 'oui' : 'non', Responsable: ops.responsable(c.responsable_id)?.nom, 'Inscrit le': dateCourte(c.inscrit_le),
  })))

  const [filtresOuverts, setFiltresOuverts] = useState(false)
  return (
    <div>
      <div className="carte p-3 mb-3 space-y-2">
        <div className="grid gap-2 md:grid-cols-[1fr_auto_auto]">
          <label className="flex items-center gap-2 rounded-xl bg-slate-50 px-3"><Search size={17} className="text-slate-400" />
            <input className="w-full bg-transparent py-2.5 outline-none" placeholder="Nom, téléphone, poste, compétence, ville…" value={f.texte ?? ''} onChange={(e) => setF({ ...f, texte: e.target.value })} /></label>
          <select className="champ w-auto" value={tri} onChange={(e) => setTri(e.target.value as typeof tri)} aria-label="Trier">
            <option value="recent">Inscrits récemment</option><option value="tests">Meilleurs tests</option><option value="attente">Qui attendent le plus</option><option value="nom">Par nom</option>
          </select>
          <div className="flex rounded-xl bg-slate-100 p-1">
            <button onClick={() => setVue('liste')} className={`rounded-lg px-3 py-1.5 ${vue === 'liste' ? 'bg-white shadow-sm' : ''}`} aria-label="Vue en liste"><List size={17} /></button>
            <button onClick={() => setVue('colonnes')} className={`rounded-lg px-3 py-1.5 ${vue === 'colonnes' ? 'bg-white shadow-sm' : ''}`} aria-label="Vue en colonnes"><Columns3 size={17} /></button>
          </div>
        </div>
        <button onClick={() => setFiltresOuverts(!filtresOuverts)} className="btn-clair w-full py-1.5 text-sm md:hidden"><SlidersHorizontal size={14} />{filtresOuverts ? 'Cacher les filtres' : `Filtres${nbFiltres ? ` (${nbFiltres})` : ''}`}</button>
        <div className={`${filtresOuverts ? 'flex' : 'hidden'} flex-wrap gap-2 md:flex`}>
          <select className="champ w-auto py-1.5 text-sm" value={f.etape ?? ''} onChange={(e) => setF({ ...f, etape: e.target.value || undefined, phase: undefined })} aria-label="Étape"><option value="">Toutes les étapes</option><OptionsEtapes /></select>
          <select className="champ w-auto py-1.5 text-sm" value={f.campagne ?? ''} onChange={(e) => setF({ ...f, campagne: e.target.value || undefined })} aria-label="Campagne"><option value="">Toutes les campagnes</option>{campagnes.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}</select>
          <select className="champ w-auto py-1.5 text-sm" value={f.metier ?? ''} onChange={(e) => setF({ ...f, metier: e.target.value || undefined })} aria-label="Métier"><option value="">Tous les métiers</option>{METIERS.map((m) => <option key={m}>{m}</option>)}</select>
          <select className="champ w-auto py-1.5 text-sm" value={f.ville ?? ''} onChange={(e) => setF({ ...f, ville: e.target.value || undefined })} aria-label="Ville"><option value="">Toutes les villes</option>{villes.map((v) => <option key={v}>{v}</option>)}</select>
          <select className="champ w-auto py-1.5 text-sm" value={f.responsable ?? ''} onChange={(e) => setF({ ...f, responsable: e.target.value || undefined })} aria-label="Responsable"><option value="">Tous les responsables</option><option value="aucun">Sans responsable</option>{responsables.map((r) => <option key={r.id} value={r.id}>{r.nom}</option>)}</select>
          <select className="champ w-auto py-1.5 text-sm" value={f.testsMin ?? ''} onChange={(e) => setF({ ...f, testsMin: e.target.value ? Number(e.target.value) : undefined })} aria-label="Tests"><option value="">Tous les scores</option><option value="50">Tests ≥ 50 %</option><option value="70">Tests ≥ 70 %</option><option value="85">Tests ≥ 85 %</option></select>
          <button onClick={() => setF({ ...f, retard: !f.retard || undefined })} className={`btn py-1.5 border ${f.retard ? 'border-rouge-600 bg-rouge-50 text-rouge-700' : 'border-slate-200 bg-white text-slate-600'}`}><AlertTriangle size={14} />En retard</button>
          <button onClick={() => setF({ ...f, sansCv: !f.sansCv || undefined })} className={`btn py-1.5 border ${f.sansCv ? 'border-rouge-600 bg-rouge-50 text-rouge-700' : 'border-slate-200 bg-white text-slate-600'}`}>Sans CV</button>
          <button onClick={() => setF({ ...f, doublon: !f.doublon || undefined })} className={`btn py-1.5 border ${f.doublon ? 'border-rouge-600 bg-rouge-50 text-rouge-700' : 'border-slate-200 bg-white text-slate-600'}`}>Doublons possibles</button>
          {nbFiltres > 0 && <button onClick={() => setF({})} className="btn py-1.5 text-slate-500">Effacer les filtres</button>}
          <button onClick={exporter} className="btn-clair py-1.5 ml-auto"><Download size={14} />Excel (CSV)</button>
        </div>
      </div>

      <div className="mb-2 flex items-center gap-3 px-1 text-sm text-slate-500">
        <Case coche={tousCoches} onChange={(v) => setChoix(v ? new Set([...choix, ...liste.map((c) => c.id)]) : new Set([...choix].filter((x) => !liste.some((c) => c.id === x))))} label="Tout cocher" />
        <span>{liste.length} candidat{liste.length > 1 ? 's' : ''}{f.phase && ` · ${PHASES.find((p) => p.code === f.phase)?.libelle}`}</span>
      </div>

      {liste.length === 0 ? <Vide texte="Aucun candidat ne correspond." /> : vue === 'liste' ? (
        <div className="carte divide-y divide-slate-100 overflow-hidden">
          {liste.slice(0, 500).map((c) => <LigneCandidat key={c.id} c={c} coche={choix.has(c.id)} onCocher={(v) => basculer(c.id, v)} onOuvrir={() => ouvrirCandidat(c.id)} />)}
          {liste.length > 500 && <p className="p-3 text-center text-sm text-slate-500">500 premiers affichés : utilisez les filtres.</p>}
        </div>
      ) : (
        <div className="flex gap-3 overflow-x-auto pb-4">
          {PHASES.map((p) => {
            const col = liste.filter((c) => etape(c.etape)?.phase === p.code)
            return (
              <div key={p.code} className="w-72 shrink-0 rounded-2xl bg-slate-100 p-2">
                <div className="flex items-center justify-between px-2 py-1.5 text-sm font-bold text-encre-800">{p.libelle}<span className="text-slate-500">{col.length}</span></div>
                <div className="space-y-2 max-h-[65vh] overflow-y-auto">
                  {col.slice(0, 80).map((c) => (
                    <div key={c.id} className={`rounded-xl bg-white p-3 shadow-sm ${choix.has(c.id) ? 'ring-2 ring-rouge-500' : ''}`}>
                      <div className="flex items-start gap-2">
                        <Case coche={choix.has(c.id)} onChange={(v) => basculer(c.id, v)} label={`Choisir ${c.nom}`} />
                        <button className="min-w-0 text-left" onClick={() => ouvrirCandidat(c.id)}>
                          <div className="font-semibold text-encre-800 truncate">{c.nom}</div>
                          <div className="text-xs text-slate-500 truncate">{c.titre ?? c.metier ?? '—'}</div>
                        </button>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1"><PuceEtape code={c.etape} />{enRetard(c, etape(c.etape)) && <Pastille couleur="rose">{joursDepuis(c.etape_le)} j</Pastille>}</div>
                    </div>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      )}

      <BarreSelection nombre={choix.size} onVider={() => setChoix(new Set())}>
        <BoutonBarre icone={<Star size={15} />} onClick={() => ops.rpc('emploi_changer_etape', { p_candidats: ids, p_etape: 'preselectionne', p_commentaire: 'Présélection groupée' }, `${ids.length} candidat(s) présélectionné(s).`)}>Présélectionner</BoutonBarre>
        <BoutonBarre icone={<ArrowRightLeft size={15} />} onClick={() => setAction('etape')}>Changer d’étape</BoutonBarre>
        <BoutonBarre icone={<MessageCircle size={15} />} onClick={() => setAction('message')}>Message</BoutonBarre>
        <BoutonBarre icone={<FolderOpen size={15} />} onClick={() => setAction('documents')}>Demander documents</BoutonBarre>
        <BoutonBarre icone={<CalendarClock size={15} />} onClick={() => setAction('entretiens')}>Entretiens</BoutonBarre>
        <BoutonBarre icone={<Send size={15} />} onClick={() => setAction('presenter')}>Présenter à un client</BoutonBarre>
        <BoutonBarre icone={<FileText size={15} />} onClick={() => dossiersPdf(ids)}>Dossiers PDF</BoutonBarre>
        <BoutonBarre icone={<FileStack size={15} />} onClick={() => setAction('campagne')}>Campagne</BoutonBarre>
        <BoutonBarre icone={<UserCheck size={15} />} onClick={() => setAction('responsable')}>Responsable</BoutonBarre>
        <BoutonBarre icone={<Download size={15} />} onClick={exporter}>Excel</BoutonBarre>
      </BarreSelection>
      <FenetreAction action={action} ids={ids} onFermer={() => setAction(null)} />
    </div>
  )
}

function LigneCandidat({ c, coche, onCocher, onOuvrir }: { c: CandidatOps; coche: boolean; onCocher: (v: boolean) => void; onOuvrir: () => void }) {
  const { etape, responsable } = useOps()
  const e = etape(c.etape)
  const retard = enRetard(c, e)
  return (
    <div className={`flex items-start gap-3 p-3 md:p-4 ${coche ? 'bg-rouge-50/60' : 'hover:bg-slate-50'}`}>
      <div className="pt-1"><Case coche={coche} onChange={onCocher} label={`Choisir ${c.nom}`} /></div>
      <button onClick={onOuvrir} className="min-w-0 flex-1 text-left">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold text-encre-800">{c.nom}</span>
          <span className="text-sm text-slate-500">{c.titre ?? c.metier ?? 'Poste non précisé'}</span>
          {c.doublon && <Pastille couleur="orange">Doublon possible</Pastille>}
        </div>
        <div className="mt-0.5 text-xs text-slate-500">
          {[c.ville, c.experience_annees != null ? `${c.experience_annees} an(s) d’expérience` : null, c.niveau_etudes, `inscrit le ${dateCourte(c.inscrit_le)}`, responsable(c.responsable_id)?.nom].filter(Boolean).join(' · ')}
        </div>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          <PuceEtape code={c.etape} />
          {retard && <Pastille couleur="rose">Bloqué depuis {joursDepuis(c.etape_le)} j</Pastille>}
          {c.moyenne_tests != null && <Pastille couleur={c.moyenne_tests >= 70 ? 'emerald' : c.moyenne_tests >= 50 ? 'amber' : 'rose'}>Tests {c.moyenne_tests} %</Pastille>}
          {!c.cv_chemin && <Pastille couleur="slate">Sans CV</Pastille>}
          {c.completion < 80 && <Pastille couleur="slate">Profil {c.completion} %</Pastille>}
          {c.pieces_manquantes > 0 && <Pastille couleur="amber">{c.pieces_manquantes} document(s) manquant(s)</Pastille>}
          {c.pieces_a_verifier > 0 && <Pastille couleur="sky">{c.pieces_a_verifier} à vérifier</Pastille>}
          {c.presentations_actives > 0 && <Pastille couleur="indigo">Chez {c.presentations_actives} client(s)</Pastille>}
          {c.prochain_entretien && <Pastille couleur="violet">Entretien {new Date(c.prochain_entretien).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</Pastille>}
          {c.taches_ouvertes > 0 && <Pastille couleur="slate">{c.taches_ouvertes} tâche(s)</Pastille>}
        </div>
      </button>
    </div>
  )
}

export function CompteurCandidats() {
  const { candidats } = useOps()
  return <span className="inline-flex items-center gap-1"><Users size={14} />{candidats.length}</span>
}
