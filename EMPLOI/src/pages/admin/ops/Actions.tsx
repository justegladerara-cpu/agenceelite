// Fenêtres d'action sur un ou plusieurs candidats (étape, message, documents, entretiens, présentation, campagne, responsable).
import { useMemo, useState } from 'react'
import { ExternalLink, Mail, MessageCircle, Send } from 'lucide-react'
import { Fenetre } from '../../../components/ui'
import { useApp } from '../../../lib/contexte'
import { supabase, messageErreur } from '../../../lib/supabase'
import { MODES_ENTRETIEN, lienWhatsApp, useOps } from './donnees'
import { echapper as h, entete, imprimer } from './impression'
import { OptionsEtapes } from './ui'

export type TypeAction = 'etape' | 'message' | 'documents' | 'entretiens' | 'presenter' | 'campagne' | 'responsable'

export function FenetreAction({ action, ids, onFermer, entrepriseParDefaut, besoinParDefaut }: {
  action: TypeAction | null; ids: string[]; onFermer: () => void; entrepriseParDefaut?: string; besoinParDefaut?: string
}) {
  if (!action || ids.length === 0) return null
  const props = { ids, onFermer }
  return (
    <>
      {action === 'etape' && <ChangerEtape {...props} />}
      {action === 'message' && <EnvoyerMessage {...props} />}
      {action === 'documents' && <DemanderDocuments {...props} />}
      {action === 'entretiens' && <ProgrammerEntretiens {...props} entreprise={entrepriseParDefaut} besoin={besoinParDefaut} />}
      {action === 'presenter' && <Presenter {...props} entreprise={entrepriseParDefaut} besoin={besoinParDefaut} />}
      {action === 'campagne' && <AjouterCampagne {...props} />}
      {action === 'responsable' && <ChoisirResponsable {...props} />}
    </>
  )
}

const qui = (n: number) => (n > 1 ? `${n} candidats` : '1 candidat')

function ChangerEtape({ ids, onFermer }: { ids: string[]; onFermer: () => void }) {
  const { rpc, candidat } = useOps()
  const [etape, setEtape] = useState(ids.length === 1 ? candidat(ids[0])?.etape ?? '' : '')
  const [commentaire, setCommentaire] = useState('')
  const [encours, setEncours] = useState(false)
  const valider = async () => {
    if (!etape) return
    setEncours(true)
    const n = await rpc<number>('emploi_changer_etape', { p_candidats: ids, p_etape: etape, p_commentaire: commentaire.trim() || null })
    setEncours(false)
    if (n != null) { onFermer() }
  }
  return (
    <Fenetre ouverte onFermer={onFermer} titre={`Changer l’étape (${qui(ids.length)})`}
      pied={<><button className="btn-clair" onClick={onFermer}>Annuler</button><button className="btn-primaire" disabled={!etape || encours} onClick={valider}>Enregistrer</button></>}>
      <div className="space-y-4">
        <div><label className="etiquette">Nouvelle étape</label>
          <select className="champ" value={etape} onChange={(e) => setEtape(e.target.value)}><option value="">Choisir…</option><OptionsEtapes /></select></div>
        <div><label className="etiquette">Commentaire (gardé dans l’historique)</label>
          <textarea className="champ min-h-[80px]" value={commentaire} onChange={(e) => setCommentaire(e.target.value)} placeholder="Ex. : très bon entretien, à proposer à la Société ABC." /></div>
        <p className="text-xs text-slate-500">Chaque changement est noté : ancienne étape, nouvelle étape, date, heure, qui l’a fait et le commentaire.</p>
      </div>
    </Fenetre>
  )
}

const MODELES: { titre: string; sujet: string; texte: string }[] = [
  { titre: 'Bonne nouvelle', sujet: 'Votre candidature', texte: 'Bonjour {prenom}, bonne nouvelle : votre profil a retenu notre attention. Nous vous contactons très bientôt pour la suite. Agence Elite.' },
  { titre: 'Passer les tests', sujet: 'Tests à passer', texte: 'Bonjour {prenom}, pour avancer votre dossier, merci de passer les tests de compétences sur Elite Emploi (rubrique Tests). Cela prend environ 10 minutes. Agence Elite.' },
  { titre: 'Compléter le profil', sujet: 'Profil à compléter', texte: 'Bonjour {prenom}, il manque quelques informations dans votre profil Elite Emploi (CV, ville ou poste recherché). Merci de le compléter pour que nous puissions vous proposer aux entreprises. Agence Elite.' },
  { titre: 'Documents', sujet: 'Documents à envoyer', texte: 'Bonjour {prenom}, merci d’envoyer les documents demandés dans votre espace Elite Emploi, rubrique « Mes documents ». Agence Elite.' },
  { titre: 'Pas retenu', sujet: 'Votre candidature', texte: 'Bonjour {prenom}, merci pour votre candidature. Votre profil n’a pas été retenu pour ce poste, mais nous le gardons pour les prochaines offres. Agence Elite.' },
]

function EnvoyerMessage({ ids, onFermer }: { ids: string[]; onFermer: () => void }) {
  const { rpc, candidat } = useOps()
  const [canal, setCanal] = useState<'whatsapp' | 'espace' | 'email'>('whatsapp')
  const [sujet, setSujet] = useState('')
  const [texte, setTexte] = useState('')
  const [file, setFile] = useState<{ id: string; nom: string; lien: string | null; fait: boolean }[] | null>(null)
  const cands = ids.map((i) => candidat(i)).filter(Boolean)
  const perso = (t: string, nom: string) => t.replace(/\{prenom\}/g, nom.split(' ')[0] || '')
  const envoyer = async () => {
    if (!texte.trim()) return
    const n = await rpc<number>('emploi_envoyer_message', { p_candidats: ids, p_canal: canal, p_sujet: sujet, p_texte: texte.replace(/\{prenom\}/g, '') .replace(/\s+,/g, ',') }, canal === 'espace' ? 'Message déposé dans l’espace des candidats.' : undefined)
    if (n == null) return
    if (canal === 'whatsapp') setFile(cands.map((c) => ({ id: c!.id, nom: c!.nom, lien: lienWhatsApp(c!.telephone, perso(texte, c!.nom), c!.pays), fait: false })))
    else if (canal === 'email') {
      const emails = cands.map((c) => c!.email).join(',')
      window.location.href = `mailto:?bcc=${encodeURIComponent(emails)}&subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(texte.replace(/\{prenom\}/g, ''))}`
      onFermer()
    } else onFermer()
  }
  if (file) return (
    <Fenetre ouverte onFermer={onFermer} titre="Envoyer sur WhatsApp" pied={<button className="btn-primaire" onClick={onFermer}>Terminé</button>}>
      <p className="mb-3 text-sm text-slate-600">Le message est enregistré dans le dossier de chaque candidat. Cliquez sur chaque nom pour ouvrir WhatsApp avec le message déjà écrit.</p>
      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
        {file.map((f) => (
          <div key={f.id} className="flex items-center justify-between gap-2 p-3">
            <span className={`font-semibold ${f.fait ? 'text-slate-400 line-through' : 'text-encre-800'}`}>{f.nom}</span>
            {f.lien ? <a href={f.lien} target="_blank" rel="noreferrer noopener" onClick={() => setFile(file.map((x) => (x.id === f.id ? { ...x, fait: true } : x)))} className="btn-primaire py-1.5"><MessageCircle size={15} />Ouvrir WhatsApp</a>
              : <span className="text-xs text-amber-700">Pas de numéro</span>}
          </div>
        ))}
      </div>
    </Fenetre>
  )
  return (
    <Fenetre ouverte onFermer={onFermer} titre={`Message à ${qui(ids.length)}`} large
      pied={<><button className="btn-clair" onClick={onFermer}>Annuler</button><button className="btn-primaire" disabled={!texte.trim()} onClick={envoyer}><Send size={15} />Envoyer</button></>}>
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-2">
          {([['whatsapp', 'WhatsApp', MessageCircle], ['espace', 'Espace candidat', Send], ['email', 'E-mail', Mail]] as const).map(([k, l, I]) => (
            <button key={k} type="button" onClick={() => setCanal(k)} className={`flex flex-col items-center gap-1 rounded-xl border-2 p-3 text-sm font-semibold ${canal === k ? 'border-rouge-600 bg-rouge-50 text-rouge-700' : 'border-slate-200 text-slate-600'}`}><I size={20} />{l}</button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5">{MODELES.map((m) => <button key={m.titre} type="button" className="btn-clair py-1 text-xs" onClick={() => { setSujet(m.sujet); setTexte(m.texte) }}>{m.titre}</button>)}</div>
        <div><label className="etiquette">Sujet</label><input className="champ" value={sujet} onChange={(e) => setSujet(e.target.value)} /></div>
        <div><label className="etiquette">Message</label><textarea className="champ min-h-[130px]" value={texte} onChange={(e) => setTexte(e.target.value)} />
          <p className="mt-1 text-xs text-slate-500">{'{prenom}'} est remplacé par le prénom de chaque candidat sur WhatsApp. Le message est aussi visible dans l’espace du candidat.</p></div>
      </div>
    </Fenetre>
  )
}

function DemanderDocuments({ ids, onFermer }: { ids: string[]; onFermer: () => void }) {
  const { rpc, typesDocuments } = useOps()
  const actifs = typesDocuments.filter((t) => t.actif)
  const [choix, setChoix] = useState<string[]>(actifs.filter((t) => t.obligatoire).map((t) => t.code))
  const valider = async () => {
    const n = await rpc<number>('emploi_demander_documents', { p_candidats: ids, p_types: choix }, 'Documents demandés. Les candidats les voient dans leur espace.')
    if (n != null) onFermer()
  }
  return (
    <Fenetre ouverte onFermer={onFermer} titre={`Demander des documents (${qui(ids.length)})`}
      pied={<><button className="btn-clair" onClick={onFermer}>Annuler</button><button className="btn-primaire" disabled={choix.length === 0} onClick={valider}>Demander</button></>}>
      <div className="grid gap-2 sm:grid-cols-2">
        {actifs.map((t) => (
          <label key={t.code} className="flex items-start gap-2 rounded-xl border border-slate-200 p-3 text-sm">
            <input type="checkbox" className="mt-0.5 accent-rouge-600" checked={choix.includes(t.code)} onChange={(e) => setChoix(e.target.checked ? [...choix, t.code] : choix.filter((x) => x !== t.code))} />
            <span><b className="text-encre-800">{t.libelle}</b>{t.obligatoire && <span className="text-rouge-600"> *</span>}{t.aide && <span className="block text-xs text-slate-500">{t.aide}</span>}</span>
          </label>
        ))}
      </div>
      <p className="mt-3 text-xs text-slate-500">Les documents déjà envoyés ne sont pas redemandés. Un message et une tâche de relance sont créés.</p>
    </Fenetre>
  )
}

function ProgrammerEntretiens({ ids, onFermer, entreprise, besoin }: { ids: string[]; onFermer: () => void; entreprise?: string; besoin?: string }) {
  const { rpc, entreprises } = useOps()
  const demain = new Date(Date.now() + 86400000)
  demain.setHours(9, 0, 0, 0)
  const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
  const [f, setF] = useState({ debut: local(demain), ecart: 30, duree: 30, mode: 'presentiel', lieu: 'Bureau Agence Elite, Pointe-Noire', entreprise: entreprise ?? '' })
  const valider = async () => {
    const n = await rpc<number>('emploi_programmer_entretiens', {
      p_candidats: ids, p_debut: new Date(f.debut).toISOString(), p_ecart_minutes: f.ecart, p_duree: f.duree, p_mode: f.mode, p_lieu: f.lieu || null,
      p_entreprise: f.entreprise || null, p_besoin: besoin ?? null,
    }, `${ids.length} entretien(s) programmé(s). Les candidats sont prévenus dans leur espace.`)
    if (n != null) onFermer()
  }
  return (
    <Fenetre ouverte onFermer={onFermer} titre={`Programmer ${ids.length > 1 ? 'des entretiens' : 'un entretien'}`}
      pied={<><button className="btn-clair" onClick={onFermer}>Annuler</button><button className="btn-primaire" onClick={valider}>Programmer</button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><label className="etiquette">Premier entretien</label><input type="datetime-local" className="champ" value={f.debut} onChange={(e) => setF({ ...f, debut: e.target.value })} /></div>
        {ids.length > 1 && <div><label className="etiquette">Minutes entre deux candidats</label><input type="number" min={0} className="champ" value={f.ecart} onChange={(e) => setF({ ...f, ecart: Number(e.target.value) })} /></div>}
        <div><label className="etiquette">Durée (minutes)</label><input type="number" min={5} className="champ" value={f.duree} onChange={(e) => setF({ ...f, duree: Number(e.target.value) })} /></div>
        <div><label className="etiquette">Comment</label><select className="champ" value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })}>{Object.entries(MODES_ENTRETIEN).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div><label className="etiquette">Lieu ou lien</label><input className="champ" value={f.lieu} onChange={(e) => setF({ ...f, lieu: e.target.value })} /></div>
        <div className="sm:col-span-2"><label className="etiquette">Avec une entreprise (facultatif)</label>
          <select className="champ" value={f.entreprise} onChange={(e) => setF({ ...f, entreprise: e.target.value })}><option value="">Agence Elite seulement</option>{entreprises.map((e) => <option key={e.id} value={e.id}>{e.nom}</option>)}</select></div>
      </div>
      {ids.length > 1 && <p className="mt-3 text-xs text-slate-500">Les entretiens se suivent : le 2e candidat passe {f.ecart} minutes après le 1er, et ainsi de suite. Un rappel est créé la veille.</p>}
    </Fenetre>
  )
}

const CHAMPS: [string, string][] = [['identite', 'Nom complet'], ['coordonnees', 'Téléphone et e-mail'], ['cv', 'CV'], ['tests', 'Résultats des tests'], ['experience', 'Expérience et présentation'], ['formation', 'Formation']]

function Presenter({ ids, onFermer, entreprise, besoin }: { ids: string[]; onFermer: () => void; entreprise?: string; besoin?: string }) {
  const { rpc, entreprises, besoins, candidat } = useOps()
  const { toast } = useApp()
  const [ent, setEnt] = useState(entreprise ?? '')
  const [bes, setBes] = useState(besoin ?? '')
  const [champs, setChamps] = useState<Record<string, boolean>>({ identite: true, coordonnees: false, cv: true, tests: true, experience: true, formation: true })
  const [avis, setAvis] = useState('')
  const [envoyer, setEnvoyer] = useState(true)
  const sansAccord = ids.map((i) => candidat(i)).filter((c) => c && (!c.consentement || !c.visible_recruteurs))
  const besoinsEnt = useMemo(() => besoins.filter((b) => b.entreprise_id === ent && !['pourvu', 'annule'].includes(b.statut)), [besoins, ent])
  const valider = async () => {
    if (!ent) return toast('Choisissez l’entreprise.', 'erreur')
    const r = await rpc<{ crees: number; sans_accord: string[]; deja_presentes: string[] }>('emploi_presenter', {
      p_candidats: ids, p_entreprise: ent, p_besoin: bes || null, p_champs: champs, p_avis: avis.trim() || null, p_envoyer: envoyer,
    })
    if (!r) return
    const notes = [`${r.crees} présentation(s) ${envoyer ? 'envoyée(s)' : 'préparée(s)'}`]
    if (r.deja_presentes.length) notes.push(`déjà présenté(s) : ${r.deja_presentes.join(', ')}`)
    if (r.sans_accord.length) notes.push(`sans accord du candidat : ${r.sans_accord.join(', ')}`)
    toast(notes.join(' · '), r.crees ? 'ok' : 'erreur')
    onFermer()
  }
  return (
    <Fenetre ouverte onFermer={onFermer} titre={`Présenter à une entreprise (${qui(ids.length)})`} large
      pied={<><button className="btn-clair" onClick={onFermer}>Annuler</button><button className="btn-primaire" onClick={valider}><Send size={15} />{envoyer ? 'Présenter maintenant' : 'Préparer'}</button></>}>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="etiquette">Entreprise</label><select className="champ" value={ent} onChange={(e) => { setEnt(e.target.value); setBes('') }}><option value="">Choisir…</option>{entreprises.map((e) => <option key={e.id} value={e.id}>{e.nom}</option>)}</select></div>
          <div><label className="etiquette">Pour quel besoin (facultatif)</label><select className="champ" value={bes} onChange={(e) => setBes(e.target.value)} disabled={!ent}><option value="">Aucun en particulier</option>{besoinsEnt.map((b) => <option key={b.id} value={b.id}>{b.poste} ({b.nombre})</option>)}</select></div>
        </div>
        <div>
          <label className="etiquette">Ce que le client peut voir</label>
          <div className="grid gap-2 sm:grid-cols-3">
            {CHAMPS.map(([k, l]) => (
              <label key={k} className="flex items-center gap-2 rounded-xl border border-slate-200 p-2.5 text-sm"><input type="checkbox" className="accent-rouge-600" checked={!!champs[k]} onChange={(e) => setChamps({ ...champs, [k]: e.target.checked })} />{l}</label>
            ))}
          </div>
          <p className="mt-1 text-xs text-slate-500">Conseil : cachez le téléphone et l’e-mail tant que le client n’a pas accepté. Agence Elite reste l’intermédiaire.</p>
        </div>
        <div><label className="etiquette">L’avis d’Agence Elite (visible par le client)</label><textarea className="champ min-h-[80px]" value={avis} onChange={(e) => setAvis(e.target.value)} placeholder="Ex. : sérieux, ponctuel, très bon niveau en Excel." /></div>
        <label className="flex items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" className="accent-rouge-600" checked={envoyer} onChange={(e) => setEnvoyer(e.target.checked)} />Envoyer tout de suite (sinon : en préparation)</label>
        {sansAccord.length > 0 && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{sansAccord.map((c) => c!.nom).join(', ')} n’a pas donné son accord pour être présenté : il sera ignoré.</p>}
      </div>
    </Fenetre>
  )
}

function AjouterCampagne({ ids, onFermer }: { ids: string[]; onFermer: () => void }) {
  const { rpc, campagnes } = useOps()
  const { toast } = useApp()
  const [choix, setChoix] = useState(campagnes.find((c) => c.statut === 'active')?.id ?? '')
  const [nouvelle, setNouvelle] = useState('')
  const valider = async () => {
    let id = choix
    if (nouvelle.trim()) {
      const { data, error } = await supabase.from('emploi_campagnes').insert({ nom: nouvelle.trim() }).select('id').single()
      if (error) return toast(messageErreur(error), 'erreur')
      id = data.id
    }
    if (!id) return toast('Choisissez ou créez une campagne.', 'erreur')
    const n = await rpc<number>('emploi_attribuer', { p_candidats: ids, p_campagne: id }, 'Candidats ajoutés à la campagne.')
    if (n != null) onFermer()
  }
  return (
    <Fenetre ouverte onFermer={onFermer} titre={`Ajouter à une campagne (${qui(ids.length)})`}
      pied={<><button className="btn-clair" onClick={onFermer}>Annuler</button><button className="btn-primaire" onClick={valider}>Ajouter</button></>}>
      <div className="space-y-4">
        <div><label className="etiquette">Campagne existante</label><select className="champ" value={choix} onChange={(e) => setChoix(e.target.value)} disabled={!!nouvelle.trim()}><option value="">Choisir…</option>{campagnes.map((c) => <option key={c.id} value={c.id}>{c.nom}{c.statut === 'terminee' ? ' (terminée)' : ''}</option>)}</select></div>
        <div><label className="etiquette">Ou nouvelle campagne</label><input className="champ" value={nouvelle} onChange={(e) => setNouvelle(e.target.value)} placeholder="Ex. : Chauffeurs Société ABC, janvier" /></div>
      </div>
    </Fenetre>
  )
}

function ChoisirResponsable({ ids, onFermer }: { ids: string[]; onFermer: () => void }) {
  const { rpc, responsables } = useOps()
  const [choix, setChoix] = useState(responsables[0]?.id ?? '')
  const valider = async () => {
    const n = await rpc<number>('emploi_attribuer', { p_candidats: ids, p_responsable: choix }, 'Responsable enregistré.')
    if (n != null) onFermer()
  }
  return (
    <Fenetre ouverte onFermer={onFermer} titre={`Confier le suivi (${qui(ids.length)})`}
      pied={<><button className="btn-clair" onClick={onFermer}>Annuler</button><button className="btn-primaire" disabled={!choix} onClick={valider}>Enregistrer</button></>}>
      <label className="etiquette">Responsable</label>
      <select className="champ" value={choix} onChange={(e) => setChoix(e.target.value)}>{responsables.map((r) => <option key={r.id} value={r.id}>{r.nom}</option>)}</select>
      <p className="mt-2 text-xs text-slate-500">Les responsables sont les comptes administrateurs d’Elite Emploi.</p>
    </Fenetre>
  )
}

/** Dossier de présentation imprimable (un candidat par page) : identité, profil, compétences, tests, avis. */
export function useDossiersPdf() {
  const { candidat, etape, responsable } = useOps()
  return (ids: string[]) => {
    const corps = (async () => {
      const { data } = await supabase.from('emploi_candidats').select('user_id, resume').in('user_id', ids)
      const resumes = Object.fromEntries(((data ?? []) as { user_id: string; resume: string | null }[]).map((x) => [x.user_id, x.resume]))
      return ids.map((id) => candidat(id)).filter(Boolean).map((c) => `<section class="page">${entete('DOSSIER CANDIDAT', `Elite Emploi · ${new Date().toLocaleDateString('fr-FR')}`)}
        <h1>${h(c!.nom)}</h1><p style="margin:0 0 6px;color:#555">${h(c!.titre ?? c!.metier ?? '')}</p>
        <h2>Identité et contact</h2><table>
          <tr><th>Téléphone</th><td>${h(c!.telephone)}</td></tr><tr><th>E-mail</th><td>${h(c!.email)}</td></tr>
          <tr><th>Ville</th><td>${h([c!.ville, c!.pays === 'FR' ? 'France' : c!.pays === 'CG' ? 'Congo' : ''].filter(Boolean).join(', '))}</td></tr>
          <tr><th>Disponibilité</th><td>${c!.disponible ? (c!.disponible_le ? 'À partir du ' + new Date(c!.disponible_le).toLocaleDateString('fr-FR') : 'Immédiate') : 'Non disponible'}</td></tr></table>
        <h2>Profil professionnel</h2><table>
          <tr><th>Métier</th><td>${h(c!.metier)}</td></tr><tr><th>Expérience</th><td>${c!.experience_annees != null ? c!.experience_annees + ' an(s)' : ''}</td></tr>
          <tr><th>Niveau d’études</th><td>${h(c!.niveau_etudes)}</td></tr><tr><th>Formation</th><td>${h(c!.formations)}</td></tr><tr><th>Langues</th><td>${h(c!.langues.join(', '))}</td></tr></table>
        ${c!.competences.length ? `<h2>Compétences</h2><div class="pastilles">${c!.competences.map((x) => `<span>${h(x)}</span>`).join('')}</div>` : ''}
        ${resumes[c!.id] ? `<h2>Présentation</h2><p>${h(resumes[c!.id]).replace(/\n/g, '<br>')}</p>` : ''}
        ${c!.tests.length ? `<h2>Résultats d’évaluation</h2><table>${c!.tests.map((t) => `<tr><th>${h(t.titre)}</th><td><div class="barre"><i style="width:${t.pourcentage}%"></i></div>${t.pourcentage} % ${t.reussi ? '· réussi' : ''}</td></tr>`).join('')}</table><p>Moyenne : <b>${c!.moyenne_tests} %</b></p>` : ''}
        <h2>Suivi Agence Elite</h2><table><tr><th>Étape</th><td>${h(etape(c!.etape)?.libelle)}</td></tr><tr><th>Responsable</th><td>${h(responsable(c!.responsable_id)?.nom ?? '')}</td></tr><tr><th>CV</th><td>${c!.cv_chemin ? 'Joint au dossier (fichier séparé)' : 'Pas de CV'}</td></tr></table>
      </section>`).join('')
    })()
    imprimer(ids.length > 1 ? `Dossiers candidats (${ids.length})` : `Dossier · ${candidat(ids[0])?.nom ?? ''}`, corps)
  }
}

export function LienExterne({ href, children }: { href: string; children: string }) {
  return <a href={href} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-rouge-600 underline">{children}<ExternalLink size={13} /></a>
}
