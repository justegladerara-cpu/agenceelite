// Après l'inscription : 3 petites questions, chacune enregistrée tout de suite. On peut passer et revenir plus tard.
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ArrowRight, Check, FileUp } from 'lucide-react'
import { Chargement } from '../../components/ui'
import { useApp } from '../../lib/contexte'
import { BUCKET_CV, messageErreur, supabase } from '../../lib/supabase'
import { METIERS, NIVEAUX, VILLES } from '../../lib/donnees'

const EXPERIENCES: [string, number][] = [['Pas encore', 0], ['1 à 2 ans', 1], ['3 à 5 ans', 3], ['6 à 10 ans', 6], ['Plus de 10 ans', 11]]

export default function Bienvenue() {
  const { profil, rechargerProfil, toast } = useApp()
  const [params] = useSearchParams()
  const nav = useNavigate()
  const retour = params.get('retour')
  const [etape, setEtape] = useState(0)
  const [f, setF] = useState({ titre: '', metier: '', ville: '', experience: null as number | null, niveau: '', telephone: '' })
  const [cv, setCv] = useState<string | null>(null)
  const [pret, setPret] = useState(false)
  const [envoi, setEnvoi] = useState(false)
  useEffect(() => { window.scrollTo({ top: 0 }) }, [etape])

  // Préremplissage : ce que l'on sait déjà, et l'offre à laquelle la personne veut postuler.
  useEffect(() => {
    if (!profil) return
    ;(async () => {
      const { data: c } = await supabase.from('emploi_candidats').select('titre, metier, experience_annees, niveau_etudes, cv_nom').eq('user_id', profil.id).maybeSingle()
      let offre: { titre: string; metier: string; ville: string } | null = null
      const m = retour?.match(/^\/offres\/([0-9a-f-]{36})/)
      if (m) offre = (await supabase.from('emploi_offres').select('titre, metier, ville').eq('id', m[1]).maybeSingle()).data
      setF({
        titre: c?.titre ?? offre?.titre ?? '', metier: c?.metier ?? offre?.metier ?? '', ville: profil.ville ?? offre?.ville ?? '',
        experience: c?.experience_annees ?? null, niveau: c?.niveau_etudes ?? '', telephone: profil.telephone ?? '',
      })
      setCv(c?.cv_nom ?? null)
      setPret(true)
    })()
  }, [profil, retour])

  if (!profil || !pret) return <Chargement texte="Préparation de votre profil…" />
  const fin = () => nav(retour && retour.startsWith('/') && !retour.startsWith('//') ? retour : '/espace', { replace: true })

  const enregistrer = async (suivante: number) => {
    setEnvoi(true)
    let err = null
    if (etape === 0) err = (await supabase.from('emploi_candidats').update({ titre: f.titre.trim() || null, metier: f.metier || null, maj_le: new Date().toISOString() }).eq('user_id', profil.id)).error
    if (etape === 1) {
      err = (await supabase.from('emploi_profils').update({ ville: f.ville.trim() || null, telephone: f.telephone.trim() || null }).eq('id', profil.id)).error
        ?? (await supabase.from('emploi_candidats').update({ experience_annees: f.experience, niveau_etudes: f.niveau || null, maj_le: new Date().toISOString() }).eq('user_id', profil.id)).error
      await rechargerProfil()
    }
    setEnvoi(false)
    if (err) return toast(messageErreur(err), 'erreur')
    if (suivante > 2) return fin()
    setEtape(suivante)
  }

  const envoyerCv = async (fichier: File) => {
    if (fichier.size > 5 * 1024 * 1024) return toast('Le fichier dépasse 5 Mo.', 'erreur')
    setEnvoi(true)
    const ext = fichier.name.split('.').pop()?.toLowerCase() ?? 'pdf'
    const chemin = `${profil.id}/cv-${Date.now()}.${ext}`
    const { error } = await supabase.storage.from(BUCKET_CV).upload(chemin, fichier, { contentType: fichier.type })
    if (error) { setEnvoi(false); return toast(messageErreur(error), 'erreur') }
    const r = await supabase.from('emploi_candidats').update({ cv_chemin: chemin, cv_nom: fichier.name, maj_le: new Date().toISOString() }).eq('user_id', profil.id)
    setEnvoi(false)
    if (r.error) return toast(messageErreur(r.error), 'erreur')
    setCv(fichier.name)
    toast('CV enregistré.')
  }

  const titres = ['Quel travail cherchez-vous ?', 'Où êtes-vous, et quelle expérience avez-vous ?', 'Ajoutez votre CV']
  return (
    <div className="conteneur py-10 md:py-16 max-w-xl">
      <div className="mb-2 flex items-center justify-between text-sm text-slate-500"><span>Étape {etape + 2} sur 4 · votre profil</span><button className="font-semibold hover:text-encre-800" onClick={fin}>Finir plus tard</button></div>
      <div className="mb-8 h-2 rounded-full bg-slate-100 overflow-hidden"><motion.div className="h-full bg-rouge-500" animate={{ width: `${((etape + 2) / 4) * 100}%` }} /></div>
      <motion.div key={etape} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }}>
        <h1 className="text-2xl md:text-3xl font-extrabold text-encre-900">{titres[etape]}</h1>
        <p className="mt-1 text-slate-500">{etape === 2 ? 'Les recruteurs regardent d’abord les profils avec un CV.' : 'Une réponse rapide suffit. Vous pourrez la changer quand vous voulez.'}</p>
        <div className="carte mt-6 p-5 md:p-6 space-y-5">
          {etape === 0 && <>
            <div><label className="etiquette" htmlFor="titre">Le poste que vous cherchez</label><input id="titre" className="champ" autoFocus placeholder="Ex. : chauffeur, comptable, vendeuse…" value={f.titre} onChange={(e) => setF({ ...f, titre: e.target.value })} /></div>
            <div><span className="etiquette">Le domaine</span>
              <div className="flex flex-wrap gap-2">{METIERS.map((m) => <button key={m} type="button" onClick={() => setF({ ...f, metier: f.metier === m ? '' : m })} className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${f.metier === m ? 'border-rouge-600 bg-rouge-50 text-rouge-700' : 'border-slate-200 text-slate-600'}`}>{m}</button>)}</div></div>
          </>}
          {etape === 1 && <>
            <div><label className="etiquette" htmlFor="ville">Votre ville</label><input id="ville" className="champ" list="villes-bienvenue" autoComplete="address-level2" value={f.ville} onChange={(e) => setF({ ...f, ville: e.target.value })} /><datalist id="villes-bienvenue">{VILLES[profil.pays ?? 'CG'].map((v) => <option key={v} value={v} />)}</datalist></div>
            {!profil.telephone && <div><label className="etiquette" htmlFor="tel">Votre numéro WhatsApp</label><input id="tel" type="tel" inputMode="tel" autoComplete="tel" className="champ" placeholder="+242 06 …" value={f.telephone} onChange={(e) => setF({ ...f, telephone: e.target.value })} /></div>}
            <div><span className="etiquette">Votre expérience dans ce travail</span>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">{EXPERIENCES.map(([l, v]) => <button key={l} type="button" onClick={() => setF({ ...f, experience: v })} className={`rounded-xl border-2 px-3 py-2.5 text-sm font-semibold ${f.experience === v ? 'border-rouge-600 bg-rouge-50 text-rouge-700' : 'border-slate-200 text-slate-600'}`}>{l}</button>)}</div></div>
            <div><label className="etiquette" htmlFor="niveau">Votre plus haut diplôme</label><select id="niveau" className="champ" value={f.niveau} onChange={(e) => setF({ ...f, niveau: e.target.value })}><option value="">Choisir…</option>{NIVEAUX.map((n) => <option key={n}>{n}</option>)}</select></div>
          </>}
          {etape === 2 && <>
            {cv && <p className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 font-semibold text-emerald-800"><Check size={18} />{cv}</p>}
            <label className={`flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 p-8 text-center hover:border-rouge-400 ${envoi ? 'opacity-50 pointer-events-none' : ''}`}>
              <FileUp size={32} className="text-rouge-600" />
              <span className="font-bold text-encre-800">{envoi ? 'Envoi…' : cv ? 'Remplacer mon CV' : 'Choisir mon CV'}</span>
              <span className="text-sm text-slate-500">PDF ou Word, 5 Mo au plus. Une photo de votre CV papier en PDF marche aussi.</span>
              <input type="file" className="hidden" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(e) => { const x = e.target.files?.[0]; if (x) envoyerCv(x); e.target.value = '' }} />
            </label>
            <p className="text-xs text-slate-500">Pas de CV ? Ce n’est pas grave : Agence Elite peut vous aider à en faire un. Cliquez sur « Terminer ».</p>
          </>}
          <div className="flex items-center justify-between gap-2 pt-1">
            {etape > 0 ? <button className="btn-clair" onClick={() => setEtape(etape - 1)}>Retour</button> : <span />}
            <div className="flex gap-2">
              <button className="text-sm font-semibold text-slate-500 hover:text-encre-800 px-2" onClick={() => (etape === 2 ? fin() : setEtape(etape + 1))}>Passer</button>
              <button className="btn-primaire" disabled={envoi} onClick={() => (etape === 2 ? fin() : enregistrer(etape + 1))}>{etape === 2 ? <>Terminer<Check size={16} /></> : <>Continuer<ArrowRight size={16} /></>}</button>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  )
}
