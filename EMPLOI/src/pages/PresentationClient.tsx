// Profil présenté à une entreprise cliente (lien privé) : seulement les informations autorisées, et la réponse du client.
import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { CalendarClock, CheckCircle2, Printer, ShieldCheck, XCircle } from 'lucide-react'
import { Chargement, Pastille } from '../components/ui'
import { useApp } from '../lib/contexte'
import { messageErreur, supabase } from '../lib/supabase'
import { PAYS, dateCourte, type Pays } from '../lib/donnees'

export type ProfilPresente = {
  id: string; statut: string; envoyee_le: string | null; avis: string | null; reponse_commentaire: string | null; entreprise: string; poste: string | null
  nom: string; telephone: string | null; email: string | null; ville: string | null; pays: Pays | null; titre: string | null; metier: string | null
  resume: string | null; experience_annees: number | null; competences: string[]; langues: string[]; niveau_etudes: string | null; formations: string | null
  disponible: boolean; disponible_le: string | null; cv: boolean; cv_chemin?: string | null; tests: { titre: string; pourcentage: number; reussi: boolean }[]
}

const REPONDU: Record<string, { texte: string; couleur: string }> = {
  acceptee: { texte: 'Vous avez accepté ce candidat. Agence Elite prépare la suite avec vous.', couleur: 'emerald' },
  refusee: { texte: 'Vous n’avez pas retenu ce candidat. Merci pour votre réponse.', couleur: 'rose' },
  entretien_demande: { texte: 'Vous avez demandé un entretien. Agence Elite vous contacte pour fixer la date.', couleur: 'violet' },
}

export default function PresentationClient() {
  const { jeton } = useParams()
  const [p, setP] = useState<ProfilPresente | null>(null)
  const [erreur, setErreur] = useState('')
  useEffect(() => {
    supabase.rpc('emploi_presentation_publique', { p_jeton: jeton }).then(({ data, error }) => { if (error) setErreur(messageErreur(error)); else setP(data as ProfilPresente) })
  }, [jeton])
  if (erreur) return <div className="conteneur py-20 max-w-lg text-center"><h1 className="text-2xl font-extrabold text-encre-900">Lien non valable</h1><p className="mt-2 text-slate-600">{erreur} Contactez Agence Elite au +242 05 522 29 68.</p></div>
  if (!p) return <Chargement texte="Ouverture du profil…" />
  return <div className="conteneur py-8 md:py-12 max-w-3xl"><CarteProfil p={p} jeton={jeton!} onReponse={(s) => setP({ ...p, statut: s })} /></div>
}

export function CarteProfil({ p, jeton, onReponse, compact }: { p: ProfilPresente; jeton: string; onReponse: (statut: string) => void; compact?: boolean }) {
  const { toast } = useApp()
  const [commentaire, setCommentaire] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const repondre = async (r: string) => {
    setEnvoi(true)
    const { error } = await supabase.rpc('emploi_repondre_presentation', { p_jeton: jeton, p_reponse: r, p_commentaire: commentaire.trim() || null })
    setEnvoi(false)
    if (error) return toast(messageErreur(error), 'erreur')
    toast('Merci, votre réponse est envoyée à Agence Elite.')
    onReponse(r)
  }
  const repondu = REPONDU[p.statut]
  return (
    <article className="carte overflow-hidden">
      <div className="bg-encre-900 px-5 md:px-8 py-6 text-white">
        {!compact && <div className="mb-3 flex items-center gap-2 text-xs uppercase tracking-wider text-white/60"><ShieldCheck size={14} />Profil proposé par Agence Elite à {p.entreprise}</div>}
        <h1 className="text-2xl md:text-3xl font-extrabold">{p.nom}</h1>
        <p className="mt-1 text-white/80">{p.titre ?? p.metier ?? ''}{p.poste && p.poste !== p.titre ? ` · pour le poste : ${p.poste}` : ''}</p>
        <div className="mt-3 flex flex-wrap gap-2 text-sm text-white/80">
          {p.ville && <span>{p.ville}{p.pays ? `, ${PAYS[p.pays].nom}` : ''}</span>}
          {p.experience_annees != null && <span>· {p.experience_annees} an(s) d’expérience</span>}
          <span>· {p.disponible ? (p.disponible_le ? `disponible le ${dateCourte(p.disponible_le)}` : 'disponible tout de suite') : 'pas disponible pour l’instant'}</span>
        </div>
      </div>
      <div className="space-y-5 px-5 md:px-8 py-6">
        {p.avis && <div className="rounded-xl border-l-4 border-rouge-500 bg-rouge-50 p-4"><div className="text-xs font-bold uppercase text-rouge-700">L’avis d’Agence Elite</div><p className="mt-1 text-encre-800 texte-libre">{p.avis}</p></div>}
        {(p.telephone || p.email) && <div className="text-sm"><b>Contact :</b> {[p.telephone, p.email].filter(Boolean).join(' · ')}</div>}
        {p.resume && <section><h2 className="font-bold text-encre-800 trait">Présentation et expérience</h2><p className="mt-3 text-slate-700 texte-libre">{p.resume}</p></section>}
        {p.competences.length > 0 && <section><h2 className="font-bold text-encre-800 trait">Compétences</h2><div className="mt-3 flex flex-wrap gap-1.5">{p.competences.map((c) => <Pastille key={c}>{c}</Pastille>)}</div></section>}
        {(p.niveau_etudes || p.formations || p.langues.length > 0) && <section><h2 className="font-bold text-encre-800 trait">Formation et langues</h2>
          <div className="mt-3 space-y-1 text-sm text-slate-700">{p.niveau_etudes && <p>Niveau : {p.niveau_etudes}</p>}{p.formations && <p className="texte-libre">{p.formations}</p>}{p.langues.length > 0 && <p>Langues : {p.langues.join(', ')}</p>}</div></section>}
        {p.tests.length > 0 && <section><h2 className="font-bold text-encre-800 trait">Résultats aux tests d’Agence Elite</h2>
          <div className="mt-3 space-y-2">{p.tests.map((t) => (
            <div key={t.titre}><div className="flex justify-between text-sm"><span>{t.titre}</span><b>{t.pourcentage} %</b></div><div className="mt-1 h-2 rounded-full bg-slate-100"><div className={`h-full rounded-full ${t.reussi ? 'bg-emerald-500' : 'bg-amber-500'}`} style={{ width: `${t.pourcentage}%` }} /></div></div>
          ))}</div></section>}
        {p.cv && <p className="text-sm text-slate-500">Le CV complet est disponible auprès d’Agence Elite{compact ? '' : ' ou dans votre espace entreprise'}.</p>}

        <section className="rounded-2xl bg-slate-50 p-4 md:p-5">
          {repondu ? <p className={`font-semibold ${repondu.couleur === 'emerald' ? 'text-emerald-700' : repondu.couleur === 'rose' ? 'text-rose-700' : 'text-violet-700'}`}>{repondu.texte}</p> : <>
            <h2 className="font-bold text-encre-800">Votre réponse</h2>
            <textarea className="champ mt-3 min-h-[70px]" placeholder="Un mot pour Agence Elite (facultatif)" value={commentaire} onChange={(e) => setCommentaire(e.target.value)} />
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              <button className="btn-primaire" disabled={envoi} onClick={() => repondre('acceptee')}><CheckCircle2 size={16} />Je le prends</button>
              <button className="btn-noir" disabled={envoi} onClick={() => repondre('entretien_demande')}><CalendarClock size={16} />Je veux un entretien</button>
              <button className="btn-clair" disabled={envoi} onClick={() => repondre('refusee')}><XCircle size={16} />Pas retenu</button>
            </div>
          </>}
        </section>
        {!compact && <button className="btn-clair print:hidden" onClick={() => window.print()}><Printer size={15} />Imprimer ou enregistrer en PDF</button>}
      </div>
    </article>
  )
}
