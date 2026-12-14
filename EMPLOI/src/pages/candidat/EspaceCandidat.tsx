import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, ChevronDown, ClipboardCheck, FileText, Mail, Send, Trash2, Upload, UserRound } from 'lucide-react'
import { Chargement, DetailScore, EnTete, Pastille, PastilleScore, Vide, type Score } from '../../components/ui'
import { useApp } from '../../lib/contexte'
import { BUCKET_CV, messageErreur, supabase } from '../../lib/supabase'
import { METIERS, NIVEAUX, STATUTS_CANDIDATURE, VILLES, dateCourte, type Pays } from '../../lib/donnees'

type Candidat = {
  user_id: string; titre: string | null; resume: string | null; metier: string | null; competences: string[]; langues: string[]
  experience_annees: number | null; niveau_etudes: string | null; disponible: boolean; cv_chemin: string | null; cv_nom: string | null
  formations: string | null; disponible_le: string | null; visible_recruteurs: boolean
}
type MaCandidature = { id: string; cree_le: string; statut: string; offre: { id: string; titre: string; ville: string } | null }
type MonResultat = { id: string; pourcentage: number | null; reussi: boolean | null; termine_le: string; test: { titre: string; slug: string } | null }

type OngletCandidat = 'suivi' | 'profil' | 'documents' | 'messages' | 'candidatures' | 'tests'

export default function EspaceCandidat() {
  const [params, setParams] = useSearchParams()
  const onglet = (params.get('onglet') as OngletCandidat) || 'suivi'
  const setOnglet = (o: OngletCandidat) => setParams(o === 'suivi' ? {} : { onglet: o })
  const { profil } = useApp()
  const [badges, setBadges] = useState({ documents: 0, messages: 0 })
  const compter = useCallback(async () => {
    if (!profil) return
    const [d, m] = await Promise.all([
      supabase.from('emploi_pieces').select('id', { count: 'exact', head: true }).in('statut', ['demandee', 'refusee']),
      supabase.from('emploi_messages').select('id', { count: 'exact', head: true }).is('lu_le', null),
    ])
    setBadges({ documents: d.count ?? 0, messages: m.count ?? 0 })
  }, [profil])
  useEffect(() => { compter() }, [compter, onglet])
  const onglets: [OngletCandidat, string, number?][] = [['suivi', 'Mon suivi'], ['profil', 'Mon profil et CV'], ['documents', 'Mes documents', badges.documents], ['messages', 'Messages', badges.messages], ['candidatures', 'Mes candidatures'], ['tests', 'Mes tests']]
  return (
    <div className="conteneur py-8">
      <EnTete titre={`Bonjour ${profil?.nom?.split(' ')[0] ?? ''}`} sousTitre="Votre espace candidat" icone={<UserRound />} couleur="indigo" />
      <div className="flex gap-1 overflow-x-auto rounded-2xl bg-slate-100 p-1 mb-6">
        {onglets.map(([k, l, n]) => (
          <button key={k} onClick={() => setOnglet(k)} className={`onglet inline-flex items-center gap-1.5 ${onglet === k ? 'onglet-actif' : 'onglet-inactif'}`}>{l}{!!n && <span className="rounded-full bg-rouge-600 px-1.5 text-[11px] leading-5 text-white">{n}</span>}</button>
        ))}
      </div>
      {onglet === 'suivi' && <MonSuivi aller={setOnglet} badges={badges} />}
      {onglet === 'documents' && <MesDocuments onChange={compter} />}
      {onglet === 'messages' && <MesMessages onLu={compter} />}
      {onglet === 'profil' && <MonProfil />}
      {onglet === 'candidatures' && <MesCandidatures />}
      {onglet === 'tests' && <MesTests />}
    </div>
  )
}

function MonProfil() {
  const { profil, rechargerProfil, toast } = useApp()
  const [c, setC] = useState<Candidat | null>(null)
  const [p, setP] = useState({ nom: '', telephone: '', pays: 'CG' as Pays, ville: '' })
  const [competences, setCompetences] = useState('')
  const [langues, setLangues] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const [upload, setUpload] = useState(false)

  useEffect(() => {
    if (!profil) return
    setP({ nom: profil.nom, telephone: profil.telephone ?? '', pays: profil.pays ?? 'CG', ville: profil.ville ?? '' })
    supabase.from('emploi_candidats').select('*').eq('user_id', profil.id).maybeSingle().then(({ data }) => {
      const d = (data as Candidat) ?? { user_id: profil.id, titre: '', resume: '', metier: '', competences: [], langues: [], experience_annees: null, niveau_etudes: '', disponible: true, cv_chemin: null, cv_nom: null, formations: '', disponible_le: null, visible_recruteurs: true }
      setC(d); setCompetences(d.competences.join(', ')); setLangues(d.langues.join(', '))
    })
  }, [profil])

  if (!c || !profil) return <Chargement />
  const liste = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 30)

  const enregistrer = async () => {
    setEnvoi(true)
    const r1 = await supabase.from('emploi_profils').update({ nom: p.nom.trim(), telephone: p.telephone.trim() || null, pays: p.pays, ville: p.ville || null }).eq('id', profil.id)
    const r2 = await supabase.from('emploi_candidats').upsert({
      user_id: profil.id, titre: c.titre || null, resume: c.resume || null, metier: c.metier || null, competences: liste(competences), langues: liste(langues),
      experience_annees: c.experience_annees, niveau_etudes: c.niveau_etudes || null, disponible: c.disponible, maj_le: new Date().toISOString(),
      formations: c.formations || null, disponible_le: c.disponible ? null : c.disponible_le, visible_recruteurs: c.visible_recruteurs,
    })
    setEnvoi(false)
    const e = r1.error ?? r2.error
    if (e) return toast(messageErreur(e), 'erreur')
    await rechargerProfil()
    toast('Profil enregistré.')
  }

  const envoyerCv = async (f: File) => {
    if (f.size > 5 * 1024 * 1024) return toast('Le fichier dépasse 5 Mo.', 'erreur')
    setUpload(true)
    const ext = f.name.split('.').pop()?.toLowerCase() ?? 'pdf'
    const chemin = `${profil.id}/cv-${Date.now()}.${ext}`
    const { error } = await supabase.storage.from(BUCKET_CV).upload(chemin, f, { contentType: f.type })
    if (error) { setUpload(false); return toast(messageErreur(error), 'erreur') }
    if (c.cv_chemin) await supabase.storage.from(BUCKET_CV).remove([c.cv_chemin])
    const r = await supabase.from('emploi_candidats').upsert({ user_id: profil.id, cv_chemin: chemin, cv_nom: f.name })
    setUpload(false)
    if (r.error) return toast(messageErreur(r.error), 'erreur')
    setC({ ...c, cv_chemin: chemin, cv_nom: f.name })
    toast('CV enregistré.')
  }

  const voirCv = async () => {
    if (!c.cv_chemin) return
    const { data, error } = await supabase.storage.from(BUCKET_CV).createSignedUrl(c.cv_chemin, 120)
    if (error) return toast(messageErreur(error), 'erreur')
    window.open(data.signedUrl, '_blank', 'noopener')
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="carte p-6 space-y-5">
        <h2 className="text-lg font-bold text-encre-800">Mes informations</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="etiquette">Prénom et nom</label><input className="champ" value={p.nom} onChange={(e) => setP({ ...p, nom: e.target.value })} /></div>
          <div><label className="etiquette">Téléphone / WhatsApp</label><input className="champ" value={p.telephone} onChange={(e) => setP({ ...p, telephone: e.target.value })} /></div>
          <div><label className="etiquette">Pays</label><select className="champ" value={p.pays} onChange={(e) => setP({ ...p, pays: e.target.value as Pays, ville: '' })}><option value="CG">🇨🇬 Congo</option><option value="FR">🇫🇷 France</option></select></div>
          <div><label className="etiquette">Ville</label><input className="champ" list="villes" value={p.ville} onChange={(e) => setP({ ...p, ville: e.target.value })} /><datalist id="villes">{VILLES[p.pays].map((v) => <option key={v} value={v} />)}</datalist></div>
        </div>
        <hr className="border-slate-100" />
        <h2 className="text-lg font-bold text-encre-800">Mon profil professionnel</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><label className="etiquette">Poste recherché</label><input className="champ" placeholder="Ex. : Assistante de direction" value={c.titre ?? ''} onChange={(e) => setC({ ...c, titre: e.target.value })} /></div>
          <div><label className="etiquette">Métier</label><select className="champ" value={c.metier ?? ''} onChange={(e) => setC({ ...c, metier: e.target.value })}><option value="">Choisir…</option>{METIERS.map((m) => <option key={m}>{m}</option>)}</select></div>
          <div><label className="etiquette">Années d’expérience</label><input type="number" min={0} max={60} className="champ" value={c.experience_annees ?? ''} onChange={(e) => setC({ ...c, experience_annees: e.target.value === '' ? null : Math.max(0, Math.min(60, Number(e.target.value))) })} /></div>
          <div><label className="etiquette">Niveau d’études</label><select className="champ" value={c.niveau_etudes ?? ''} onChange={(e) => setC({ ...c, niveau_etudes: e.target.value })}><option value="">Choisir…</option>{NIVEAUX.map((n) => <option key={n}>{n}</option>)}</select></div>
          <div><label className="etiquette">Langues (séparées par des virgules)</label><input className="champ" placeholder="Français, Anglais, Lingala" value={langues} onChange={(e) => setLangues(e.target.value)} /></div>
          <div className="sm:col-span-2"><label className="etiquette">Compétences (séparées par des virgules)</label><input className="champ" placeholder="Excel, Accueil, Permis B…" value={competences} onChange={(e) => setCompetences(e.target.value)} /></div>
          <div className="sm:col-span-2"><label className="etiquette">Présentation</label><textarea className="champ min-h-[110px]" maxLength={2000} value={c.resume ?? ''} onChange={(e) => setC({ ...c, resume: e.target.value })} placeholder="Votre parcours en quelques lignes…" /></div>
          <div className="sm:col-span-2"><label className="etiquette">Formations et diplômes (facultatif)</label><textarea className="champ min-h-[70px]" maxLength={1500} value={c.formations ?? ''} onChange={(e) => setC({ ...c, formations: e.target.value })} placeholder="Ex. : BTS comptabilité, Lycée Victor Augagneur, 2019" /></div>
          <label className="flex items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" checked={c.disponible} onChange={(e) => setC({ ...c, disponible: e.target.checked })} />Disponible maintenant</label>
          {!c.disponible && <div><label className="etiquette">Disponible à partir du</label><input type="date" className="champ" value={c.disponible_le ?? ''} onChange={(e) => setC({ ...c, disponible_le: e.target.value || null })} /></div>}
          <label className="sm:col-span-2 flex items-start gap-2 text-sm text-slate-700"><input type="checkbox" className="mt-1" checked={c.visible_recruteurs} onChange={(e) => setC({ ...c, visible_recruteurs: e.target.checked })} /><span><b>J’accepte qu’Agence Elite présente mon profil aux entreprises.</b> Si vous décochez, votre profil reste privé et ne sera proposé à personne.</span></label>
        </div>
        <button className="btn-primaire" disabled={envoi} onClick={enregistrer}>{envoi ? 'Enregistrement…' : 'Enregistrer mon profil'}</button>
      </div>

      <div className="space-y-4">
        <div className="carte p-6">
          <h2 className="text-lg font-bold text-encre-800 flex items-center gap-2"><FileText size={20} />Mon CV</h2>
          {c.cv_chemin ? (
            <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-emerald-50 p-3">
              <button onClick={voirCv} className="truncate text-sm font-semibold text-emerald-800 underline">{c.cv_nom ?? 'Mon CV'}</button>
            </div>
          ) : <p className="mt-2 text-sm text-amber-700">Pas encore de CV : ajoutez-le pour que les recruteurs vous voient.</p>}
          <label className={`btn-noir mt-4 w-full cursor-pointer ${upload ? 'opacity-50 pointer-events-none' : ''}`}>
            <Upload size={16} />{upload ? 'Envoi…' : c.cv_chemin ? 'Remplacer mon CV' : 'Ajouter mon CV'}
            <input type="file" className="hidden" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) envoyerCv(f); e.target.value = '' }} />
          </label>
          <p className="mt-2 text-xs text-slate-400">PDF ou Word, 5 Mo au plus.</p>
        </div>
        <div className="carte p-6">
          <h2 className="font-bold text-encre-800 flex items-center gap-2"><ClipboardCheck size={18} className="text-rouge-600" />Démarquez-vous</h2>
          <p className="mt-1 text-sm text-slate-600">Les candidats qui ont réussi des tests sont présentés en premier aux entreprises.</p>
          <Link to="/tests" className="btn-clair mt-3 w-full">Passer un test</Link>
        </div>
      </div>
    </div>
  )
}

function MesCandidatures() {
  const { toast } = useApp()
  const [liste, setListe] = useState<MaCandidature[] | null>(null)
  const [scores, setScores] = useState<Record<string, Score>>({})
  const [ouvert, setOuvert] = useState<string | null>(null)
  const charger = () => {
    supabase.from('emploi_candidatures').select('id, cree_le, statut, offre:emploi_offres(id, titre, ville)').order('cree_le', { ascending: false })
      .then(({ data }) => setListe((data as unknown as MaCandidature[]) ?? []))
    supabase.rpc('emploi_scores').then(({ data }) => setScores(Object.fromEntries(((data as Score[]) ?? []).map((x) => [x.candidature_id, x]))))
  }
  useEffect(() => { charger() }, [])
  const retirer = async (id: string) => {
    if (!confirm('Retirer cette candidature ?')) return
    const { error } = await supabase.from('emploi_candidatures').delete().eq('id', id)
    if (error) return toast(messageErreur(error), 'erreur')
    toast('Candidature retirée.'); charger()
  }
  if (!liste) return <Chargement />
  if (liste.length === 0) return <Vide texte="Vous n’avez pas encore postulé." action={<Link to="/offres" className="btn-primaire"><Send size={16} />Voir les offres</Link>} />
  return (
    <div className="carte divide-y divide-slate-100">
      {liste.map((c) => {
        const s = STATUTS_CANDIDATURE[c.statut] ?? STATUTS_CANDIDATURE.nouvelle
        return (
          <div key={c.id} className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              {c.offre ? <Link to={`/offres/${c.offre.id}`} className="font-semibold text-encre-800 hover:underline">{c.offre.titre}</Link> : <span className="font-semibold text-slate-400">Offre retirée</span>}
              <p className="text-sm text-slate-500">{c.offre?.ville} · envoyée le {dateCourte(c.cree_le)}</p>
            </div>
            <div className="flex items-center gap-2">
              <Pastille couleur={s.couleur}>{s.pourCandidat}</Pastille>
              {scores[c.id] && <button onClick={() => setOuvert(ouvert === c.id ? null : c.id)} className="inline-flex items-center gap-1" aria-label="Voir mon score"><PastilleScore s={scores[c.id]} /><ChevronDown size={15} className={`text-slate-400 transition-transform ${ouvert === c.id ? 'rotate-180' : ''}`} /></button>}
              {c.statut === 'nouvelle' && <button onClick={() => retirer(c.id)} className="p-2 text-slate-400 hover:text-rose-600" aria-label="Retirer"><Trash2 size={16} /></button>}
            </div>
          </div>
          {ouvert === c.id && scores[c.id] && <ConseilsScore s={scores[c.id]} />}
          </div>
        )
      })}
    </div>
  )
}

function MesTests() {
  const [liste, setListe] = useState<MonResultat[] | null>(null)
  useEffect(() => {
    supabase.from('emploi_resultats').select('id, pourcentage, reussi, termine_le, test:emploi_tests(titre, slug)').not('termine_le', 'is', null).order('termine_le', { ascending: false })
      .then(({ data }) => setListe((data as unknown as MonResultat[]) ?? []))
  }, [])
  if (!liste) return <Chargement />
  if (liste.length === 0) return <Vide texte="Vous n’avez pas encore passé de test." action={<Link to="/tests" className="btn-primaire">Voir les tests</Link>} />
  return (
    <div className="carte divide-y divide-slate-100">
      {liste.map((r) => (
        <div key={r.id} className="flex items-center justify-between gap-3 p-4">
          <div><div className="font-semibold text-encre-800">{r.test?.titre}</div><p className="text-sm text-slate-500">Passé le {dateCourte(r.termine_le)}</p></div>
          <Pastille couleur={r.reussi ? 'emerald' : 'amber'}>{r.pourcentage} % · {r.reussi ? 'Réussi' : 'Non réussi'}</Pastille>
        </div>
      ))}
    </div>
  )
}

function ConseilsScore({ s }: { s: Score }) {
  const conseils: string[] = []
  if (s.detail.tests < 70) conseils.push(s.detail.tests_requis > 0 ? 'Passez tous les tests demandés par l’offre : un test non passé compte 0.' : 'Passez des tests de compétences pour montrer votre niveau.')
  if (s.detail.profil < 20) conseils.push('Complétez votre profil : CV, téléphone, ville et pays.')
  if (s.detail.message < 10) conseils.push('Un message de motivation d’au moins 50 caractères rapporte 10 points.')
  return (
    <div className="mt-4 rounded-xl bg-slate-50 p-4 animate-[fadeIn_.3s_ease]">
      <DetailScore s={s} />
      {conseils.length > 0 && <ul className="mt-4 space-y-1 text-sm text-slate-600">{conseils.map((x) => <li key={x}>• {x}</li>)}</ul>}
      <p className="mt-3 text-xs text-slate-500">Le score aide Agence Elite à trier les candidatures. La décision finale se fait toujours après un échange avec vous. <Link to="/reglement-tests" className="underline">Comment le score est calculé</Link></p>
    </div>
  )
}

type Parcours = { etape: string; libelle: string; phase: string; depuis: string; completion: number; historique: { libelle: string; le: string }[] }
const PHASES_CANDIDAT: [string, string][] = [['inscription', 'Inscription'], ['evaluation', 'Évaluation'], ['dossier', 'Dossier'], ['client', 'Entreprise'], ['recrutement', 'Recrutement'], ['integration', 'En poste']]

/** Où en est ma candidature, et ce que je dois faire maintenant. */
function MonSuivi({ aller, badges }: { aller: (o: OngletCandidat) => void; badges: { documents: number; messages: number } }) {
  const [p, setP] = useState<Parcours | null | undefined>(undefined)
  useEffect(() => { supabase.rpc('emploi_mon_parcours').then(({ data }) => setP(((data as Parcours[]) ?? [])[0] ?? null)) }, [])
  if (p === undefined) return <Chargement />
  if (p === null) return <Vide texte="Votre suivi sera bientôt disponible." />
  const idx = PHASES_CANDIDAT.findIndex(([k]) => k === p.phase)
  const aFaire: { texte: string; bouton: string; action: () => void; urgent?: boolean }[] = []
  if (badges.documents) aFaire.push({ texte: `${badges.documents} document(s) à envoyer`, bouton: 'Envoyer mes documents', action: () => aller('documents'), urgent: true })
  if (badges.messages) aFaire.push({ texte: `${badges.messages} message(s) d’Agence Elite pas encore lu(s)`, bouton: 'Lire', action: () => aller('messages'), urgent: true })
  if (p.completion < 100) aFaire.push({ texte: `Votre profil est rempli à ${p.completion} %`, bouton: 'Compléter', action: () => aller('profil') })
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-6">
        <div className="carte p-6">
          <div className="text-sm text-slate-500">Où en est votre dossier</div>
          <div className="mt-1 text-2xl font-extrabold text-encre-900">{p.libelle}</div>
          <div className="text-sm text-slate-500">depuis le {dateCourte(p.depuis)}</div>
          {p.phase !== 'clos' && (
            <ol className="mt-6 grid grid-cols-6 gap-1">
              {PHASES_CANDIDAT.map(([k, l], i) => (
                <li key={k} className="text-center">
                  <div className={`h-2 rounded-full ${i <= idx ? 'bg-rouge-500' : 'bg-slate-200'}`} />
                  <div className={`mt-1.5 hidden text-[11px] leading-tight sm:block ${i === idx ? 'font-bold text-encre-900' : 'text-slate-500'}`}>{l}</div>
                </li>
              ))}
            </ol>
          )}
          {p.phase !== 'clos' && idx >= 0 && <p className="mt-2 text-xs text-slate-500 sm:hidden">Partie {idx + 1} sur {PHASES_CANDIDAT.length} : <b className="text-encre-900">{PHASES_CANDIDAT[idx][1]}</b></p>}
        </div>
        <div className="carte p-6">
          <h2 className="font-bold text-encre-800 mb-3">À faire maintenant</h2>
          {aFaire.length === 0 ? <p className="flex items-center gap-2 text-emerald-700"><CheckCircle2 size={18} />Rien à faire pour l’instant. Agence Elite étudie votre dossier.</p> : (
            <div className="space-y-2">
              {aFaire.map((x) => (
                <div key={x.texte} className={`flex flex-wrap items-center justify-between gap-2 rounded-xl p-3 ${x.urgent ? 'bg-amber-50' : 'bg-slate-50'}`}>
                  <span className="flex items-center gap-2 text-sm font-semibold text-encre-800">{x.urgent && <AlertTriangle size={16} className="text-amber-600" />}{x.texte}</span>
                  <button className="btn-primaire py-1.5" onClick={x.action}>{x.bouton}</button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="carte p-6">
        <h2 className="font-bold text-encre-800 mb-3">Votre parcours</h2>
        <ol className="relative border-l-2 border-slate-200 ml-1 space-y-4">
          {p.historique.slice(0, 12).map((h, i) => (
            <li key={i} className="ml-4"><span className={`absolute -left-[7px] mt-1.5 h-3 w-3 rounded-full ${i === 0 ? 'bg-rouge-500' : 'bg-slate-300'}`} /><div className="text-sm font-semibold text-encre-800">{h.libelle}</div><div className="text-xs text-slate-500">{dateCourte(h.le)}</div></li>
          ))}
        </ol>
      </div>
    </div>
  )
}

type MaPiece = { id: string; type_code: string; statut: string; nom_fichier: string | null; commentaire: string | null; demandee_le: string }

function MesDocuments({ onChange }: { onChange: () => void }) {
  const { profil, toast } = useApp()
  const [liste, setListe] = useState<MaPiece[] | null>(null)
  const [types, setTypes] = useState<Record<string, { libelle: string; aide: string | null }>>({})
  const [envoi, setEnvoi] = useState<string | null>(null)
  const charger = useCallback(() => {
    supabase.from('emploi_pieces').select('id, type_code, statut, nom_fichier, commentaire, demandee_le').order('demandee_le').then(({ data }) => setListe((data as MaPiece[]) ?? []))
    onChange()
  }, [onChange])
  useEffect(() => {
    charger()
    supabase.from('emploi_types_documents').select('code, libelle, aide').then(({ data }) => setTypes(Object.fromEntries(((data ?? []) as { code: string; libelle: string; aide: string | null }[]).map((t) => [t.code, t]))))
  }, [charger])
  const deposer = async (p: MaPiece, f: File) => {
    if (!profil) return
    if (f.size > 10 * 1024 * 1024) return toast('Le fichier dépasse 10 Mo.', 'erreur')
    setEnvoi(p.id)
    const chemin = `${profil.id}/${Date.now()}-${f.name.replace(/[^\w.-]/g, '_')}`
    const { error } = await supabase.storage.from('emploi-pieces').upload(chemin, f, { contentType: f.type })
    if (error) { setEnvoi(null); return toast(messageErreur(error), 'erreur') }
    const r = await supabase.rpc('emploi_deposer_piece', { p_piece: p.id, p_chemin: chemin, p_nom: f.name })
    setEnvoi(null)
    if (r.error) return toast(messageErreur(r.error), 'erreur')
    toast('Document envoyé. Merci !'); charger()
  }
  if (!liste) return <Chargement />
  if (liste.length === 0) return <Vide texte="Aucun document demandé pour l’instant. Agence Elite vous préviendra quand il en faudra." />
  const STATUT: Record<string, [string, string]> = { demandee: ['À envoyer', 'amber'], refusee: ['À renvoyer', 'rose'], deposee: ['Reçu, en vérification', 'sky'], verifiee: ['Validé', 'emerald'] }
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">Prenez une photo bien nette ou envoyez un PDF. 10 Mo au plus par document.</p>
      <div className="carte divide-y divide-slate-100">
        {liste.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="min-w-0">
              <div className="font-semibold text-encre-800">{types[p.type_code]?.libelle ?? p.type_code}</div>
              {types[p.type_code]?.aide && <div className="text-xs text-slate-500">{types[p.type_code].aide}</div>}
              {p.statut === 'refusee' && p.commentaire && <div className="text-xs text-rose-700">Refusé : {p.commentaire}</div>}
              {p.nom_fichier && p.statut !== 'refusee' && <div className="text-xs text-slate-500">{p.nom_fichier}</div>}
            </div>
            <div className="flex items-center gap-2">
              <Pastille couleur={STATUT[p.statut]?.[1]}>{STATUT[p.statut]?.[0]}</Pastille>
              {p.statut !== 'verifiee' && (
                <label className={`btn-primaire py-1.5 cursor-pointer ${envoi === p.id ? 'opacity-50 pointer-events-none' : ''}`}>
                  <Upload size={15} />{envoi === p.id ? 'Envoi…' : p.statut === 'deposee' ? 'Remplacer' : 'Envoyer'}
                  <input type="file" className="hidden" accept="image/*,.pdf,.doc,.docx" onChange={(e) => { const f = e.target.files?.[0]; if (f) deposer(p, f); e.target.value = '' }} />
                </label>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

type MonMessage = { id: string; sujet: string | null; texte: string; le: string; lu_le: string | null }

function MesMessages({ onLu }: { onLu: () => void }) {
  const [liste, setListe] = useState<MonMessage[] | null>(null)
  useEffect(() => {
    supabase.from('emploi_messages').select('id, sujet, texte, le, lu_le').order('le', { ascending: false }).then(async ({ data }) => {
      const l = (data as MonMessage[]) ?? []
      setListe(l)
      const nonLus = l.filter((m) => !m.lu_le)
      if (nonLus.length) { await Promise.all(nonLus.map((m) => supabase.rpc('emploi_message_lu', { p_message: m.id }))); onLu() }
    })
  }, [onLu])
  if (!liste) return <Chargement />
  if (liste.length === 0) return <Vide texte="Aucun message pour l’instant." />
  return (
    <div className="space-y-3">
      {liste.map((m) => (
        <div key={m.id} className={`carte p-4 ${m.lu_le ? '' : 'ring-2 ring-rouge-200'}`}>
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500"><span className="inline-flex items-center gap-1"><Mail size={13} />Agence Elite</span><span>{dateCourte(m.le)}</span></div>
          {m.sujet && <div className="mt-1 font-bold text-encre-800">{m.sujet}</div>}
          <p className="mt-1 text-slate-700 texte-libre">{m.texte}</p>
        </div>
      ))}
    </div>
  )
}
