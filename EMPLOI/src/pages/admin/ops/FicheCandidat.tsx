// Fiche complète d'un candidat : profil, parcours et historique, documents, clients, entretiens, messages, tâches.
import { useCallback, useEffect, useState } from 'react'
import { ArrowRightLeft, CalendarClock, Check, Download, FileText, FolderOpen, MessageCircle, Phone, Plus, Send, Star, X } from 'lucide-react'
import { Pastille } from '../../../components/ui'
import { useApp } from '../../../lib/contexte'
import { BUCKET_CV, messageErreur, supabase } from '../../../lib/supabase'
import { PAYS, dateCourte } from '../../../lib/donnees'
import { MODES_ENTRETIEN, STATUTS_ENTRETIEN, STATUTS_PIECE, STATUTS_PRESENTATION, dateHeure, enRetard, joursDepuis, lienWhatsApp, useOps } from './donnees'
import { FenetreAction, useDossiersPdf, type TypeAction } from './Actions'
import { Ligne, PuceEtape, Section, Tiroir } from './ui'
import { FormTache, LigneTache } from './Taches'

type Evenement = { id: string; type: string; ancien: string | null; nouveau: string | null; action: string; commentaire: string | null; par: string | null; auto: boolean; le: string }
type Message = { id: string; canal: string; sujet: string | null; texte: string; le: string; lu_le: string | null }

export const ouvrirFichier = async (bucket: string, chemin: string, toast: (t: string, ty?: 'ok' | 'erreur') => void) => {
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(chemin, 300)
  if (error) return toast(messageErreur(error), 'erreur')
  window.open(data.signedUrl, '_blank', 'noopener')
}

export default function FicheCandidat() {
  const ops = useOps()
  const { ouvertCandidat, ouvrirCandidat, candidat } = ops
  const c = candidat(ouvertCandidat)
  const [onglet, setOnglet] = useState<'apercu' | 'parcours' | 'documents' | 'clients' | 'entretiens' | 'messages' | 'taches'>('apercu')
  const [action, setAction] = useState<TypeAction | null>(null)
  const dossiersPdf = useDossiersPdf()
  useEffect(() => { setOnglet('apercu') }, [ouvertCandidat])
  if (!c) return <Tiroir ouvert={false} onFermer={() => ouvrirCandidat(null)} titre="">{null}</Tiroir>
  const wa = lienWhatsApp(c.telephone, `Bonjour ${c.nom.split(' ')[0]}, c’est Agence Elite. `, c.pays)
  const e = ops.etape(c.etape)
  const pieces = ops.pieces.filter((p) => p.candidat_id === c.id)
  const pres = ops.presentations.filter((p) => p.candidat_id === c.id)
  const entr = ops.entretiens.filter((x) => x.candidat_id === c.id)
  const taches = ops.taches.filter((t) => t.candidat_id === c.id && t.statut === 'a_faire')
  const onglets: [typeof onglet, string, number?][] = [
    ['apercu', 'Profil'], ['parcours', 'Parcours'], ['documents', 'Documents', pieces.filter((p) => p.statut !== 'verifiee').length],
    ['clients', 'Clients', pres.length], ['entretiens', 'Entretiens', entr.filter((x) => x.statut === 'prevu').length], ['messages', 'Messages'], ['taches', 'Tâches', taches.length],
  ]
  return (
    <Tiroir ouvert onFermer={() => ouvrirCandidat(null)} titre={c.nom}
      sousTitre={<div className="flex flex-wrap items-center gap-2"><PuceEtape code={c.etape} /><span>depuis le {dateCourte(c.etape_le)}</span>{enRetard(c, e) && <Pastille couleur="rose">bloqué depuis {joursDepuis(c.etape_le)} jours</Pastille>}</div>}
      actions={<>
        <button className="btn-primaire py-1.5" onClick={() => setAction('etape')}><ArrowRightLeft size={15} />Étape</button>
        {c.etape !== 'preselectionne' && <button className="btn-clair py-1.5" onClick={() => ops.rpc('emploi_changer_etape', { p_candidats: [c.id], p_etape: 'preselectionne' }, 'Candidat présélectionné.')}><Star size={15} />Présélectionner</button>}
        <button className="btn-clair py-1.5" onClick={() => setAction('entretiens')}><CalendarClock size={15} />Entretien</button>
        <button className="btn-clair py-1.5" onClick={() => setAction('presenter')}><Send size={15} />Présenter</button>
        <button className="btn-clair py-1.5" onClick={() => setAction('documents')}><FolderOpen size={15} />Documents</button>
        <button className="btn-clair py-1.5" onClick={() => setAction('message')}><MessageCircle size={15} />Message</button>
        {wa && <a className="btn-clair py-1.5" href={wa} target="_blank" rel="noreferrer noopener"><Phone size={15} />WhatsApp</a>}
        <button className="btn-clair py-1.5" onClick={() => dossiersPdf([c.id])}><FileText size={15} />Dossier PDF</button>
      </>}>
      <div className="mb-4 flex gap-1 overflow-x-auto rounded-2xl bg-slate-100 p-1">
        {onglets.map(([k, l, n]) => <button key={k} onClick={() => setOnglet(k)} className={`onglet inline-flex items-center gap-1.5 ${onglet === k ? 'onglet-actif' : 'onglet-inactif'}`}>{l}{!!n && <span className="rounded-full bg-rouge-600 px-1.5 text-[11px] text-white">{n}</span>}</button>)}
      </div>
      {onglet === 'apercu' && <Apercu />}
      {onglet === 'parcours' && <Parcours />}
      {onglet === 'documents' && <Documents />}
      {onglet === 'clients' && <Clients />}
      {onglet === 'entretiens' && <Entretiens />}
      {onglet === 'messages' && <Messages />}
      {onglet === 'taches' && <div className="space-y-3"><FormTache candidat={c.id} />{taches.length === 0 ? <p className="text-sm text-slate-500">Aucune tâche ouverte.</p> : <div className="carte divide-y divide-slate-100">{taches.map((t) => <LigneTache key={t.id} t={t} />)}</div>}</div>}
      <FenetreAction action={action} ids={[c.id]} onFermer={() => setAction(null)} />
    </Tiroir>
  )
}

function useCandidatOuvert() {
  const ops = useOps()
  return ops.candidat(ops.ouvertCandidat)!
}

function Apercu() {
  const c = useCandidatOuvert()
  const { toast } = useApp()
  const { responsable, campagnes, rpc } = useOps()
  return (
    <div className="space-y-4">
      <Section titre="Coordonnées">
        <div className="space-y-1.5">
          <Ligne label="Téléphone">{c.telephone && <a className="underline" href={`tel:${c.telephone}`}>{c.telephone}</a>}</Ligne>
          <Ligne label="E-mail"><a className="underline" href={`mailto:${c.email}`}>{c.email}</a></Ligne>
          <Ligne label="Lieu">{[c.ville, c.pays ? PAYS[c.pays].nom : null].filter(Boolean).join(', ')}</Ligne>
          <Ligne label="Inscrit le">{dateCourte(c.inscrit_le)}</Ligne>
          <Ligne label="Responsable">{responsable(c.responsable_id)?.nom ?? 'Personne'}</Ligne>
          <Ligne label="Campagnes">{c.campagnes.map((id) => campagnes.find((x) => x.id === id)?.nom).filter(Boolean).join(', ')}</Ligne>
          <Ligne label="Accord">{c.consentement && c.visible_recruteurs ? 'Accepte d’être présenté aux entreprises' : <span className="text-rose-700">N’accepte pas d’être présenté</span>}</Ligne>
        </div>
      </Section>
      <Section titre={`Profil professionnel · rempli à ${c.completion} %`}>
        <div className="mb-3 h-2 rounded-full bg-slate-100 overflow-hidden"><div className="h-full bg-rouge-500" style={{ width: `${c.completion}%` }} /></div>
        <div className="space-y-1.5">
          <Ligne label="Poste recherché">{c.titre}</Ligne>
          <Ligne label="Métier">{c.metier}</Ligne>
          <Ligne label="Expérience">{c.experience_annees != null ? `${c.experience_annees} an(s)` : null}</Ligne>
          <Ligne label="Niveau d’études">{c.niveau_etudes}</Ligne>
          <Ligne label="Formation">{c.formations}</Ligne>
          <Ligne label="Langues">{c.langues.join(', ')}</Ligne>
          <Ligne label="Disponible">{c.disponible ? (c.disponible_le ? `à partir du ${dateCourte(c.disponible_le)}` : 'Oui, tout de suite') : 'Non'}</Ligne>
        </div>
        {c.competences.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{c.competences.map((x) => <Pastille key={x}>{x}</Pastille>)}</div>}
        <div className="mt-4 flex flex-wrap gap-2">
          {c.cv_chemin ? <button className="btn-noir py-1.5" onClick={() => ouvrirFichier(BUCKET_CV, c.cv_chemin!, toast)}><Download size={15} />Ouvrir le CV</button> : <Pastille couleur="amber">Pas de CV</Pastille>}
          {c.completion < 80 && <button className="btn-clair py-1.5" onClick={() => rpc('emploi_envoyer_message', { p_candidats: [c.id], p_canal: 'espace', p_sujet: 'Profil à compléter', p_texte: 'Bonjour, il manque quelques informations dans votre profil (CV, ville ou poste recherché). Merci de le compléter.' }, 'Rappel envoyé dans son espace.')}>Rappeler de compléter</button>}
        </div>
      </Section>
      <Section titre="Résultats des tests">
        {c.tests.length === 0 ? <p className="text-sm text-slate-500">Aucun test passé.</p> : (
          <div className="space-y-2">
            {c.tests.map((t) => (
              <div key={t.test_id}>
                <div className="flex justify-between text-sm"><span>{t.titre}</span><b className={t.reussi ? 'text-emerald-700' : 'text-amber-700'}>{t.pourcentage} %</b></div>
                <div className="mt-1 h-1.5 rounded-full bg-slate-100"><div className={`h-full rounded-full ${t.reussi ? 'bg-emerald-500' : 'bg-amber-500'}`} style={{ width: `${t.pourcentage}%` }} /></div>
              </div>
            ))}
            <p className="pt-1 text-sm text-slate-600">Moyenne : <b>{c.moyenne_tests} %</b></p>
          </div>
        )}
      </Section>
    </div>
  )
}

function Parcours() {
  const c = useCandidatOuvert()
  const { responsable, etape, rpc } = useOps()
  const { toast } = useApp()
  const [liste, setListe] = useState<Evenement[] | null>(null)
  const [note, setNote] = useState('')
  const charger = useCallback(() => {
    supabase.from('emploi_historique').select('*').eq('candidat_id', c.id).order('le', { ascending: false }).limit(300).then(({ data }) => setListe((data as Evenement[]) ?? []))
  }, [c.id])
  useEffect(() => { charger() }, [charger, c.etape])
  const ajouterNote = async () => {
    if (!note.trim()) return
    const { error } = await supabase.from('emploi_historique').insert({ candidat_id: c.id, type: 'note', action: 'Note', commentaire: note.trim(), par: (await supabase.auth.getUser()).data.user?.id })
    if (error) return toast(messageErreur(error), 'erreur')
    setNote(''); charger()
  }
  const ICONES: Record<string, string> = { etape: '➜', action: '•', message: '✉', document: '📄', presentation: '🤝', entretien: '🗓', note: '✎', dossier: '📁', tache: '✓' }
  return (
    <div className="space-y-4">
      <Section titre="Ajouter une note">
        <div className="flex gap-2"><input className="champ" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex. : appelé, rappeler lundi." onKeyDown={(e) => e.key === 'Enter' && ajouterNote()} /><button className="btn-noir" onClick={ajouterNote}><Plus size={15} /></button></div>
      </Section>
      <Section titre="Historique complet" action={<button className="text-sm text-rouge-600" onClick={() => rpc('emploi_changer_etape', { p_candidats: [c.id], p_etape: 'cloture', p_commentaire: 'Candidature clôturée' }, 'Candidature clôturée.')}>Clôturer</button>}>
        {!liste ? <p className="text-sm text-slate-500">Chargement…</p> : liste.length === 0 ? <p className="text-sm text-slate-500">Rien pour l’instant.</p> : (
          <ol className="relative border-l-2 border-slate-200 ml-2 space-y-4">
            {liste.map((h) => (
              <li key={h.id} className="ml-4">
                <span className="absolute -left-[9px] mt-1 grid h-4 w-4 place-items-center rounded-full bg-white text-[10px] ring-2 ring-slate-200">{ICONES[h.type] ?? '•'}</span>
                <div className="text-sm">
                  {h.type === 'etape' && h.ancien ? <span><span className="text-slate-500">{etape(h.ancien)?.libelle ?? h.ancien}</span> → <b className="text-encre-800">{etape(h.nouveau ?? '')?.libelle ?? h.nouveau}</b></span>
                    : <b className="text-encre-800">{h.action}</b>}
                </div>
                <div className="text-xs text-slate-500">{dateHeure(h.le)} · {h.auto ? 'automatique' : responsable(h.par)?.nom ?? (h.par ? 'le candidat ou le client' : 'système')}</div>
                {h.commentaire && <p className="mt-1 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700 texte-libre">{h.commentaire}</p>}
              </li>
            ))}
          </ol>
        )}
      </Section>
    </div>
  )
}

function Documents() {
  const c = useCandidatOuvert()
  const { pieces, typesDocuments, rpc } = useOps()
  const { toast } = useApp()
  const liste = pieces.filter((p) => p.candidat_id === c.id)
  const [refus, setRefus] = useState<{ id: string; motif: string } | null>(null)
  const libelle = (code: string) => typesDocuments.find((t) => t.code === code)?.libelle ?? code
  const deposerPourLui = async (pieceId: string, f: File) => {
    const chemin = `${c.id}/${Date.now()}-${f.name.replace(/[^\w.-]/g, '_')}`
    const { error } = await supabase.storage.from('emploi-pieces').upload(chemin, f, { contentType: f.type })
    if (error) return toast(messageErreur(error), 'erreur')
    await rpc('emploi_deposer_piece', { p_piece: pieceId, p_chemin: chemin, p_nom: f.name }, 'Document ajouté.')
  }
  if (liste.length === 0) return <p className="text-sm text-slate-500">Aucun document demandé. Utilisez le bouton « Documents » en haut pour en demander.</p>
  const manquants = liste.filter((p) => ['demandee', 'refusee'].includes(p.statut))
  return (
    <div className="space-y-3">
      {manquants.length > 0 && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800"><b>{manquants.length} document(s) manquant(s) :</b> {manquants.map((p) => libelle(p.type_code)).join(', ')}.</p>}
      <div className="carte divide-y divide-slate-100">
        {liste.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
            <div className="min-w-0">
              <div className="font-semibold text-encre-800">{libelle(p.type_code)}</div>
              <div className="text-xs text-slate-500">{p.deposee_le ? `déposé le ${dateCourte(p.deposee_le)}` : `demandé le ${dateCourte(p.demandee_le)}`}{p.commentaire && ` · ${p.commentaire}`}</div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Pastille couleur={STATUTS_PIECE[p.statut]?.couleur}>{STATUTS_PIECE[p.statut]?.label}</Pastille>
              {p.chemin && <button className="btn-clair py-1" onClick={() => ouvrirFichier(p.chemin === c.cv_chemin ? BUCKET_CV : 'emploi-pieces', p.chemin!, toast)}>Voir</button>}
              {p.statut === 'deposee' && <>
                <button className="btn-primaire py-1" onClick={() => rpc('emploi_verifier_piece', { p_piece: p.id, p_ok: true })}><Check size={14} />Bon</button>
                <button className="btn-danger py-1" onClick={() => setRefus({ id: p.id, motif: '' })}><X size={14} />Refuser</button>
              </>}
              {p.statut !== 'verifiee' && <label className="btn-clair py-1 cursor-pointer">Ajouter le fichier<input type="file" className="hidden" accept=".pdf,image/*,.doc,.docx" onChange={(e) => { const f = e.target.files?.[0]; if (f) deposerPourLui(p.id, f); e.target.value = '' }} /></label>}
            </div>
            {refus?.id === p.id && (
              <div className="flex w-full gap-2">
                <input className="champ" autoFocus placeholder="Pourquoi ? (ex. : photo floue)" value={refus.motif} onChange={(e) => setRefus({ ...refus, motif: e.target.value })} />
                <button className="btn-danger" onClick={async () => { await rpc('emploi_verifier_piece', { p_piece: p.id, p_ok: false, p_commentaire: refus.motif || null }, 'Le candidat est prévenu.'); setRefus(null) }}>Refuser</button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

function Clients() {
  const c = useCandidatOuvert()
  const { presentations, entreprise, besoin, dossiers, rpc, ouvrirEntreprise } = useOps()
  const [candidatures, setCandidatures] = useState<{ id: string; statut: string; cree_le: string; offre: { titre: string } | null }[]>([])
  useEffect(() => {
    supabase.from('emploi_candidatures').select('id, statut, cree_le, offre:emploi_offres(titre)').eq('candidat_id', c.id).order('cree_le', { ascending: false })
      .then(({ data }) => setCandidatures((data as never) ?? []))
  }, [c.id])
  const pres = presentations.filter((p) => p.candidat_id === c.id)
  const dos = dossiers.filter((d) => d.candidat_id === c.id)
  return (
    <div className="space-y-4">
      <Section titre="Présentations aux entreprises">
        {pres.length === 0 ? <p className="text-sm text-slate-500">Jamais présenté à une entreprise.</p> : (
          <div className="divide-y divide-slate-100">
            {pres.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <button className="text-left" onClick={() => ouvrirEntreprise(p.entreprise_id)}>
                  <div className="font-semibold text-encre-800 hover:underline">{entreprise(p.entreprise_id)?.nom}</div>
                  <div className="text-xs text-slate-500">{besoin(p.besoin_id)?.poste ?? 'Sans besoin précis'} · {p.envoyee_le ? `envoyée le ${dateCourte(p.envoyee_le)}` : 'pas encore envoyée'}{p.reponse_commentaire && ` · « ${p.reponse_commentaire} »`}</div>
                </button>
                <select className="champ w-auto py-1 text-sm" value={p.statut} onChange={(e) => rpc('emploi_presentation_statut', { p_presentation: p.id, p_statut: e.target.value })} aria-label="Statut de la présentation">
                  {Object.entries(STATUTS_PRESENTATION).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
              </div>
            ))}
          </div>
        )}
      </Section>
      {dos.length > 0 && <Section titre="Dossiers administratifs">{dos.map((d) => <p key={d.id} className="text-sm">{entreprise(d.entreprise_id)?.nom ?? '—'} · {d.poste ?? 'poste ?'} · {d.statut.replace(/_/g, ' ')}{d.date_prise_fonction && ` · prise de poste le ${dateCourte(d.date_prise_fonction)}`}</p>)}</Section>}
      <Section titre="Candidatures aux offres du site">
        {candidatures.length === 0 ? <p className="text-sm text-slate-500">Aucune.</p> : candidatures.map((x) => <p key={x.id} className="text-sm">{x.offre?.titre} · {dateCourte(x.cree_le)} · {x.statut.replace('_', ' ')}</p>)}
      </Section>
    </div>
  )
}

function Entretiens() {
  const c = useCandidatOuvert()
  const { entretiens, entreprise } = useOps()
  const liste = entretiens.filter((x) => x.candidat_id === c.id).sort((a, b) => b.debut.localeCompare(a.debut))
  if (liste.length === 0) return <p className="text-sm text-slate-500">Aucun entretien.</p>
  return <div className="space-y-3">{liste.map((x) => <CarteEntretien key={x.id} e={x} titre={entreprise(x.entreprise_id)?.nom ?? 'Agence Elite'} />)}</div>
}

export function CarteEntretien({ e, titre }: { e: import('./donnees').Entretien; titre: string }) {
  const { recharger } = useOps()
  const { toast } = useApp()
  const [cr, setCr] = useState(e.compte_rendu ?? '')
  const [avis, setAvis] = useState(e.avis ?? '')
  const maj = async (valeurs: Record<string, unknown>, msg?: string) => {
    const { error } = await supabase.from('emploi_entretiens').update(valeurs).eq('id', e.id)
    if (error) return toast(messageErreur(error), 'erreur')
    if (msg) toast(msg)
    await recharger()
  }
  return (
    <div className="carte p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><div className="font-semibold text-encre-800">{dateHeure(e.debut)} · {titre}</div><div className="text-xs text-slate-500">{MODES_ENTRETIEN[e.mode]} {e.lieu && `· ${e.lieu}`} · {e.duree_minutes} min</div></div>
        <Pastille couleur={STATUTS_ENTRETIEN[e.statut]?.couleur}>{STATUTS_ENTRETIEN[e.statut]?.label}</Pastille>
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_180px]">
        <textarea className="champ min-h-[70px]" placeholder="Compte rendu de l’entretien" value={cr} onChange={(x) => setCr(x.target.value)} />
        <select className="champ" value={avis} onChange={(x) => setAvis(x.target.value)} aria-label="Avis"><option value="">Avis…</option><option value="favorable">Favorable</option><option value="reserve">Réservé</option><option value="defavorable">Défavorable</option></select>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {e.statut === 'prevu' && <button className="btn-primaire py-1.5" onClick={() => maj({ statut: 'fait', compte_rendu: cr || null, avis: avis || null }, 'Entretien enregistré.')}><Check size={15} />Fait</button>}
        {e.statut === 'prevu' && <button className="btn-clair py-1.5" onClick={() => maj({ statut: 'absent', compte_rendu: cr || null })}>Absent</button>}
        {e.statut === 'prevu' && <button className="btn-clair py-1.5" onClick={() => maj({ statut: 'annule' })}>Annuler</button>}
        {e.statut !== 'prevu' && <button className="btn-clair py-1.5" onClick={() => maj({ compte_rendu: cr || null, avis: avis || null }, 'Enregistré.')}>Enregistrer</button>}
      </div>
    </div>
  )
}

function Messages() {
  const c = useCandidatOuvert()
  const [liste, setListe] = useState<Message[] | null>(null)
  useEffect(() => { supabase.from('emploi_messages').select('*').eq('candidat_id', c.id).order('le', { ascending: false }).then(({ data }) => setListe((data as Message[]) ?? [])) }, [c.id])
  if (!liste) return <p className="text-sm text-slate-500">Chargement…</p>
  if (liste.length === 0) return <p className="text-sm text-slate-500">Aucun message.</p>
  return (
    <div className="space-y-2">
      {liste.map((m) => (
        <div key={m.id} className="carte p-3">
          <div className="flex justify-between gap-2 text-xs text-slate-500"><span>{m.canal === 'espace' ? 'Espace candidat' : m.canal} · {dateHeure(m.le)}</span><span>{m.lu_le ? 'lu' : 'pas encore lu'}</span></div>
          {m.sujet && <div className="mt-1 font-semibold text-encre-800">{m.sujet}</div>}
          <p className="mt-1 text-sm text-slate-700 texte-libre">{m.texte}</p>
        </div>
      ))}
    </div>
  )
}
