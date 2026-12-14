// Centre de travail : tout ce qui attend une action, avec le bouton pour la faire tout de suite.
import { useEffect, useState, type ReactNode } from 'react'
import { AlertTriangle, ArrowRight, Briefcase, Building2, CalendarClock, CheckCircle2, ClipboardCheck, FileCheck2, FolderOpen, Hourglass, Inbox, Send, Star, UserPlus, Users } from 'lucide-react'
import { Compteur, Pastille } from '../../../components/ui'
import { supabase } from '../../../lib/supabase'
import { STATUTS_DOSSIER, STATUTS_PRESENTATION, dateHeure, enRetard, joursDepuis, useOps, type CandidatOps } from './donnees'
import type { FiltresCandidats } from './Candidats'
import { LigneTache } from './Taches'
import { PuceEtape } from './ui'

export type Aller = (vue: string, filtres?: FiltresCandidats) => void

export default function Centre({ aller }: { aller: Aller }) {
  const ops = useOps()
  const { candidats, etape, presentations, dossiers, pieces, entretiens, taches, besoins, ouvrirCandidat, entreprise, candidat } = ops
  const [aValider, setAValider] = useState({ candidatures: 0, offres: 0, entreprises: 0 })
  useEffect(() => {
    const n = async (t: string, col: string, v: string) => (await supabase.from(t).select('id', { count: 'exact', head: true }).eq(col, v)).count ?? 0
    Promise.all([n('emploi_candidatures', 'statut', 'nouvelle'), n('emploi_offres', 'statut', 'en_attente'), n('emploi_entreprises', 'statut', 'en_attente')])
      .then(([candidatures, offres, entreprises]) => setAValider({ candidatures, offres, entreprises }))
  }, [])

  const a = (code: string) => candidats.filter((c) => c.etape === code)
  const nouveaux = [...a('inscription_recue'), ...a('profil_a_completer')]
  const aTraiter = a('verification')
  const testsFinis = a('tests_termines').sort((x, y) => (y.moyenne_tests ?? 0) - (x.moyenne_tests ?? 0))
  const preselect = a('preselectionne')
  const aProgrammer = [...preselect, ...a('entretien_a_programmer')].filter((c) => !c.prochain_entretien)
  const retards = candidats.filter((c) => enRetard(c, etape(c.etape))).sort((x, y) => x.etape_le.localeCompare(y.etape_le))
  const piecesAVerifier = pieces.filter((p) => p.statut === 'deposee')
  const piecesManquantes = candidats.filter((c) => c.pieces_manquantes > 0)
  const envoyees = presentations.filter((p) => ['envoyee', 'consultee'].includes(p.statut))
  const reponsesAttendues = presentations.filter((p) => ['attente', 'entretien_demande'].includes(p.statut) || (['envoyee', 'consultee'].includes(p.statut) && joursDepuis(p.envoyee_le) >= 5))
  const aFinaliser = dossiers.filter((d) => !['actif', 'clos', 'integre', 'essai'].includes(d.statut))
  const dans48h = entretiens.filter((e) => e.statut === 'prevu' && new Date(e.debut).getTime() > Date.now() - 3600000 && new Date(e.debut).getTime() < Date.now() + 2 * 86400000)
  const tachesDuJour = taches.filter((t) => t.statut === 'a_faire' && (!t.echeance || new Date(t.echeance).getTime() < Date.now() + 86400000)).slice(0, 8)
  const postes = besoins.filter((b) => ['ouvert', 'en_cours'].includes(b.statut))

  return (
    <div className="space-y-6">
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <Tuile icone={<UserPlus />} valeur={nouveaux.length} texte="Nouvelles inscriptions" onClick={() => aller('candidats', { phase: 'inscription' })} />
        <Tuile icone={<ClipboardCheck />} valeur={testsFinis.length} texte="Tests terminés à examiner" alerte={testsFinis.length > 0} onClick={() => aller('candidats', { etape: 'tests_termines' })} />
        <Tuile icone={<FolderOpen />} valeur={piecesAVerifier.length} texte="Documents à vérifier" alerte={piecesAVerifier.length > 0} onClick={() => aller('dossiers')} />
        <Tuile icone={<AlertTriangle />} valeur={retards.length} texte="Dossiers en retard" alerte={retards.length > 0} rouge onClick={() => aller('candidats', { retard: true })} />
      </div>

      {(aValider.candidatures + aValider.offres + aValider.entreprises) > 0 && (
        <div className="flex flex-wrap gap-2">
          {aValider.candidatures > 0 && <button onClick={() => aller('candidatures')} className="btn-clair"><Inbox size={16} />{aValider.candidatures} candidature(s) aux offres à trier</button>}
          {aValider.offres > 0 && <button onClick={() => aller('offres')} className="btn-clair"><Briefcase size={16} />{aValider.offres} offre(s) à valider</button>}
          {aValider.entreprises > 0 && <button onClick={() => aller('entreprises')} className="btn-clair"><Building2 size={16} />{aValider.entreprises} entreprise(s) à valider</button>}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Bloc titre="À faire aujourd’hui" icone={<CheckCircle2 size={18} />} n={tachesDuJour.length} voir={() => aller('taches')}>
          {tachesDuJour.length === 0 ? <Rien texte="Aucune tâche pour aujourd’hui." /> : <div className="divide-y divide-slate-100 -mx-1">{tachesDuJour.map((t) => <LigneTache key={t.id} t={t} avecLien />)}</div>}
        </Bloc>
        <Bloc titre="Entretiens des 48 prochaines heures" icone={<CalendarClock size={18} />} n={dans48h.length} voir={() => aller('entretiens')}>
          {dans48h.length === 0 ? <Rien texte="Aucun entretien prévu." /> : dans48h.map((e) => (
            <Element key={e.id} onClick={() => ouvrirCandidat(e.candidat_id)} titre={candidat(e.candidat_id)?.nom ?? 'Candidat'} detail={`${dateHeure(e.debut)}${e.lieu ? ` · ${e.lieu}` : ''}${e.entreprise_id ? ` · ${entreprise(e.entreprise_id)?.nom}` : ''}`} />
          ))}
        </Bloc>

        <BlocCandidats titre="Tests terminés à examiner" icone={<ClipboardCheck size={18} />} liste={testsFinis} voir={() => aller('candidats', { etape: 'tests_termines' })}
          action={(c) => <button className="btn-primaire py-1 text-xs" onClick={() => ops.rpc('emploi_changer_etape', { p_candidats: [c.id], p_etape: 'preselectionne' }, `${c.nom} présélectionné.`)}><Star size={13} />Présélectionner</button>} />
        <BlocCandidats titre="Candidats à traiter (profil rempli)" icone={<Users size={18} />} liste={aTraiter} voir={() => aller('candidats', { etape: 'verification' })} />
        <BlocCandidats titre="Entretiens à programmer" icone={<CalendarClock size={18} />} liste={aProgrammer} voir={() => aller('candidats', { etape: 'entretien_a_programmer' })} />
        <BlocCandidats titre="Présélectionnés" icone={<Star size={18} />} liste={preselect} voir={() => aller('candidats', { etape: 'preselectionne' })} />

        <Bloc titre="Documents en attente" icone={<FileCheck2 size={18} />} n={piecesManquantes.length + piecesAVerifier.length} voir={() => aller('dossiers')}>
          {piecesManquantes.length + piecesAVerifier.length === 0 ? <Rien texte="Aucun document en attente." /> : <>
            {[...new Set(piecesAVerifier.map((p) => p.candidat_id))].slice(0, 4).map((id) => <Element key={'v' + id} onClick={() => ouvrirCandidat(id)} titre={candidat(id)?.nom ?? ''} detail="Documents déposés : à vérifier" badge={<Pastille couleur="sky">À vérifier</Pastille>} />)}
            {piecesManquantes.slice(0, 4).map((c) => <Element key={'m' + c.id} onClick={() => ouvrirCandidat(c.id)} titre={c.nom} detail={`${c.pieces_manquantes} document(s) pas encore envoyé(s)`} badge={<Pastille couleur="amber">Manquant</Pastille>} />)}
          </>}
        </Bloc>
        <Bloc titre="Propositions envoyées aux clients" icone={<Send size={18} />} n={envoyees.length} voir={() => aller('presentations')}>
          {envoyees.length === 0 ? <Rien texte="Aucune proposition en cours." /> : envoyees.slice(0, 6).map((p) => (
            <Element key={p.id} onClick={() => ouvrirCandidat(p.candidat_id)} titre={`${candidat(p.candidat_id)?.nom} → ${entreprise(p.entreprise_id)?.nom}`} detail={`envoyée il y a ${joursDepuis(p.envoyee_le)} jour(s)`} badge={<Pastille couleur={STATUTS_PRESENTATION[p.statut].couleur}>{STATUTS_PRESENTATION[p.statut].label}</Pastille>} />
          ))}
        </Bloc>
        <Bloc titre="Réponses des clients en attente" icone={<Hourglass size={18} />} n={reponsesAttendues.length} voir={() => aller('presentations')}>
          {reponsesAttendues.length === 0 ? <Rien texte="Aucune réponse en retard." /> : reponsesAttendues.slice(0, 6).map((p) => (
            <Element key={p.id} onClick={() => ops.ouvrirEntreprise(p.entreprise_id)} titre={entreprise(p.entreprise_id)?.nom ?? ''} detail={`${candidat(p.candidat_id)?.nom} · ${STATUTS_PRESENTATION[p.statut].label.toLowerCase()} · ${joursDepuis(p.envoyee_le)} j`} />
          ))}
        </Bloc>
        <Bloc titre="Recrutements à finaliser" icone={<FolderOpen size={18} />} n={aFinaliser.length} voir={() => aller('dossiers')}>
          {aFinaliser.length === 0 ? <Rien texte="Aucun dossier en cours." /> : aFinaliser.slice(0, 6).map((d) => (
            <Element key={d.id} onClick={() => aller('dossiers')} titre={`${candidat(d.candidat_id)?.nom} · ${d.poste ?? 'poste ?'}`} detail={entreprise(d.entreprise_id)?.nom ?? ''} badge={<Pastille couleur={STATUTS_DOSSIER[d.statut].couleur}>{STATUTS_DOSSIER[d.statut].label}</Pastille>} />
          ))}
        </Bloc>
        <BlocCandidats titre="Dossiers en retard" icone={<AlertTriangle size={18} />} liste={retards} voir={() => aller('candidats', { retard: true })} retard />
        <Bloc titre="Postes à pourvoir chez les clients" icone={<Briefcase size={18} />} n={postes.reduce((s, b) => s + b.nombre, 0)} voir={() => aller('besoins')}>
          {postes.length === 0 ? <Rien texte="Aucune demande ouverte." /> : postes.slice(0, 6).map((b) => (
            <Element key={b.id} onClick={() => aller('besoins')} titre={`${b.nombre} × ${b.poste}`} detail={entreprise(b.entreprise_id)?.nom ?? ''} badge={b.priorite === 'haute' ? <Pastille couleur="rose">Urgent</Pastille> : undefined} />
          ))}
        </Bloc>
      </div>
    </div>
  )
}

function Tuile({ icone, valeur, texte, onClick, alerte, rouge }: { icone: ReactNode; valeur: number; texte: string; onClick: () => void; alerte?: boolean; rouge?: boolean }) {
  return (
    <button onClick={onClick} className={`carte p-4 md:p-5 text-left transition hover:-translate-y-0.5 hover:border-rouge-300 ${alerte ? (rouge ? 'ring-2 ring-rouge-300' : 'ring-2 ring-amber-300') : ''}`}>
      <div className={`mb-2 ${rouge && valeur > 0 ? 'text-rouge-600' : 'text-slate-400'}`}>{icone}</div>
      <div className="text-3xl font-extrabold text-encre-900"><Compteur valeur={valeur} /></div>
      <div className="text-sm text-slate-500">{texte}</div>
    </button>
  )
}

function Bloc({ titre, icone, n, voir, children }: { titre: string; icone: ReactNode; n: number; voir: () => void; children: ReactNode }) {
  return (
    <section className="carte p-4">
      <div className="mb-2 flex items-center gap-2">
        <span className="text-rouge-600">{icone}</span><h3 className="font-bold text-encre-800">{titre}</h3>
        <span className="rounded-full bg-slate-100 px-2 text-xs font-bold text-slate-600">{n}</span>
        <button onClick={voir} className="ml-auto inline-flex items-center gap-1 text-sm font-semibold text-rouge-600 hover:underline">Tout voir<ArrowRight size={14} /></button>
      </div>
      {children}
    </section>
  )
}

function BlocCandidats({ titre, icone, liste, voir, action, retard }: { titre: string; icone: ReactNode; liste: CandidatOps[]; voir: () => void; action?: (c: CandidatOps) => ReactNode; retard?: boolean }) {
  const { ouvrirCandidat } = useOps()
  return (
    <Bloc titre={titre} icone={icone} n={liste.length} voir={voir}>
      {liste.length === 0 ? <Rien texte="Personne pour l’instant." /> : liste.slice(0, 6).map((c) => (
        <Element key={c.id} onClick={() => ouvrirCandidat(c.id)} titre={c.nom}
          detail={`${c.titre ?? c.metier ?? 'poste ?'}${c.moyenne_tests != null ? ` · tests ${c.moyenne_tests} %` : ''}${retard ? ` · ${joursDepuis(c.etape_le)} j sans mouvement` : ''}`}
          badge={retard ? <PuceEtape code={c.etape} /> : undefined} action={action?.(c)} />
      ))}
    </Bloc>
  )
}

function Element({ titre, detail, onClick, badge, action }: { titre: string; detail?: string; onClick: () => void; badge?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center gap-2 rounded-xl px-2 py-2 hover:bg-slate-50">
      <button onClick={onClick} className="min-w-0 flex-1 text-left"><div className="truncate font-semibold text-encre-800">{titre}</div>{detail && <div className="truncate text-xs text-slate-500">{detail}</div>}</button>
      {badge}{action}
    </div>
  )
}

const Rien = ({ texte }: { texte: string }) => <p className="px-2 py-3 text-sm text-slate-400">{texte}</p>
