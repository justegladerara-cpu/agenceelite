// Dossiers administratifs et intégration : pièces, vérification, contrat, prise de poste, suivi après l'arrivée.
import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, Check, FileText, FolderOpen, Plus, Printer, X } from 'lucide-react'
import { Fenetre, Pastille, Vide } from '../../../components/ui'
import { useApp } from '../../../lib/contexte'
import { BUCKET_CV, messageErreur, supabase } from '../../../lib/supabase'
import { CONTRATS, argent, dateCourte } from '../../../lib/donnees'
import { SIGNATURES, STATUTS_DOSSIER, STATUTS_PIECE, dateHeure, useOps, type Dossier } from './donnees'
import { ouvrirFichier } from './FicheCandidat'
import { Section } from './ui'
import { imprimer, entete, echapper as h } from './impression'

const ORDRE = ['preparation', 'attente_documents', 'verification', 'valide', 'contrat_preparation', 'contrat_envoye', 'contrat_signe', 'integre', 'essai', 'actif']

export default function Dossiers() {
  const { dossiers, pieces, candidat, entreprise, typesDocuments, rpc, ouvrirCandidat } = useOps()
  const { toast } = useApp()
  const [filtre, setFiltre] = useState('en_cours')
  const [ouvert, setOuvert] = useState<string | null>(null)
  const [nouveau, setNouveau] = useState(false)
  const aVerifier = pieces.filter((p) => p.statut === 'deposee')
  const liste = dossiers.filter((d) => filtre === 'en_cours' ? !['actif', 'clos'].includes(d.statut) : !filtre || d.statut === filtre)
  const libelle = (code: string) => typesDocuments.find((t) => t.code === code)?.libelle ?? code
  return (
    <div className="space-y-5">
      {aVerifier.length > 0 && (
        <Section titre={`Documents déposés à vérifier (${aVerifier.length})`}>
          <div className="divide-y divide-slate-100">
            {aVerifier.map((p) => {
              const c = candidat(p.candidat_id)
              return (
                <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <button className="text-left" onClick={() => ouvrirCandidat(p.candidat_id)}><b className="text-encre-800">{c?.nom}</b> <span className="text-sm text-slate-500">· {libelle(p.type_code)} · {dateCourte(p.deposee_le)}</span></button>
                  <div className="flex gap-1.5">
                    {p.chemin && <button className="btn-clair py-1" onClick={() => ouvrirFichier(p.chemin === c?.cv_chemin ? BUCKET_CV : 'emploi-pieces', p.chemin!, toast)}>Voir</button>}
                    <button className="btn-primaire py-1" onClick={() => rpc('emploi_verifier_piece', { p_piece: p.id, p_ok: true })}><Check size={14} />Bon</button>
                    <button className="btn-danger py-1" onClick={() => { const m = prompt('Pourquoi ce document est refusé ? (le candidat le verra)') ; if (m !== null) rpc('emploi_verifier_piece', { p_piece: p.id, p_ok: false, p_commentaire: m || null }, 'Le candidat est prévenu.') }}><X size={14} />Refuser</button>
                  </div>
                </div>
              )
            })}
          </div>
        </Section>
      )}
      <div className="flex flex-wrap gap-2">
        <select className="champ w-auto" value={filtre} onChange={(e) => setFiltre(e.target.value)} aria-label="Statut"><option value="en_cours">En cours ({dossiers.filter((d) => !['actif', 'clos'].includes(d.statut)).length})</option><option value="">Tous ({dossiers.length})</option>{Object.entries(STATUTS_DOSSIER).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
        <button className="btn-primaire ml-auto" onClick={() => setNouveau(true)}><Plus size={16} />Ouvrir un dossier</button>
      </div>
      {liste.length === 0 ? <Vide texte="Aucun dossier. Un dossier s’ouvre tout seul quand un client accepte un candidat." /> : (
        <div className="carte divide-y divide-slate-100">
          {liste.map((d) => {
            const manquantes = pieces.filter((p) => p.candidat_id === d.candidat_id && ['demandee', 'refusee'].includes(p.statut))
            return (
              <button key={d.id} onClick={() => setOuvert(d.id)} className="flex w-full flex-wrap items-center justify-between gap-2 p-4 text-left hover:bg-slate-50">
                <div className="min-w-0">
                  <div className="font-semibold text-encre-800">{candidat(d.candidat_id)?.nom} · {d.poste ?? 'poste ?'}</div>
                  <div className="text-xs text-slate-500">{entreprise(d.entreprise_id)?.nom ?? '—'}{d.date_prise_fonction && ` · prise de poste le ${dateCourte(d.date_prise_fonction)}`} · {SIGNATURES[d.signature]}</div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {manquantes.length > 0 && <Pastille couleur="amber"><AlertTriangle size={12} className="mr-1" />{manquantes.length} document(s) manquant(s)</Pastille>}
                  <Pastille couleur={STATUTS_DOSSIER[d.statut].couleur}>{STATUTS_DOSSIER[d.statut].label}</Pastille>
                </div>
              </button>
            )
          })}
        </div>
      )}
      {ouvert && <FenetreDossier id={ouvert} onFermer={() => setOuvert(null)} />}
      {nouveau && <NouveauDossier onFini={(id) => { setNouveau(false); if (id) setOuvert(id) }} />}
    </div>
  )
}

function NouveauDossier({ onFini }: { onFini: (id?: string) => void }) {
  const { candidats, entreprises, recharger } = useOps()
  const { toast } = useApp()
  const [f, setF] = useState({ candidat_id: '', entreprise_id: '', poste: '' })
  const creer = async () => {
    if (!f.candidat_id) return toast('Choisissez le candidat.', 'erreur')
    const { data, error } = await supabase.from('emploi_dossiers').insert({ candidat_id: f.candidat_id, entreprise_id: f.entreprise_id || null, poste: f.poste || null }).select('id').single()
    if (error) return toast(messageErreur(error), 'erreur')
    await supabase.rpc('emploi_changer_etape', { p_candidats: [f.candidat_id], p_etape: 'dossier_preparation', p_commentaire: 'Dossier administratif ouvert' })
    await recharger(); onFini(data.id)
  }
  return (
    <Fenetre ouverte onFermer={() => onFini()} titre="Ouvrir un dossier administratif" pied={<><button className="btn-clair" onClick={() => onFini()}>Annuler</button><button className="btn-primaire" onClick={creer}>Ouvrir</button></>}>
      <div className="space-y-4">
        <div><label className="etiquette">Candidat</label><select className="champ" value={f.candidat_id} onChange={(e) => setF({ ...f, candidat_id: e.target.value })}><option value="">Choisir…</option>{[...candidats].sort((a, b) => a.nom.localeCompare(b.nom)).map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}</select></div>
        <div><label className="etiquette">Entreprise d’affectation</label><select className="champ" value={f.entreprise_id} onChange={(e) => setF({ ...f, entreprise_id: e.target.value })}><option value="">Pas encore connue</option>{entreprises.map((e) => <option key={e.id} value={e.id}>{e.nom}</option>)}</select></div>
        <div><label className="etiquette">Poste</label><input className="champ" value={f.poste} onChange={(e) => setF({ ...f, poste: e.target.value })} /></div>
        <p className="text-xs text-slate-500">Les documents obligatoires sont demandés tout de suite au candidat (si l’automatisation est active).</p>
      </div>
    </Fenetre>
  )
}

type Suivi = { id: string; type: string; resume: string; satisfaction: number | null; le: string }

function FenetreDossier({ id, onFermer }: { id: string; onFermer: () => void }) {
  const { dossiers, pieces, candidat, entreprise, typesDocuments, responsables, recharger, rpc } = useOps()
  const { toast } = useApp()
  const d = dossiers.find((x) => x.id === id)
  const [f, setF] = useState<Partial<Dossier>>(d ?? {})
  const [suivis, setSuivis] = useState<Suivi[]>([])
  const [ns, setNs] = useState({ type: 'appel', resume: '', satisfaction: '' })
  const chargerSuivis = useCallback(() => { supabase.from('emploi_suivis').select('*').eq('dossier_id', id).order('le', { ascending: false }).then(({ data }) => setSuivis((data as Suivi[]) ?? [])) }, [id])
  useEffect(() => { chargerSuivis() }, [chargerSuivis])
  if (!d) return null
  const c = candidat(d.candidat_id)
  const e = entreprise(d.entreprise_id)
  const pcs = pieces.filter((p) => p.candidat_id === d.candidat_id)
  const obligatoires = typesDocuments.filter((t) => t.obligatoire && t.actif)
  const manquants = obligatoires.filter((t) => !pcs.some((p) => p.type_code === t.code && p.statut === 'verifiee'))
  const enregistrer = async (extra: Partial<Dossier> = {}) => {
    const v = { ...f, ...extra }
    const { error } = await supabase.from('emploi_dossiers').update({
      poste: v.poste || null, contrat: v.contrat || null, salaire: v.salaire === undefined || v.salaire === null || (v.salaire as unknown) === '' ? null : Number(v.salaire), devise: v.devise,
      date_prise_fonction: v.date_prise_fonction || null, fin_essai: v.fin_essai || null, statut: v.statut, signature: v.signature, responsable_id: v.responsable_id || null, notes: v.notes || null,
      valide_le: v.statut === 'valide' && d.statut !== 'valide' ? new Date().toISOString() : undefined,
    }).eq('id', d.id)
    if (error) return toast(messageErreur(error), 'erreur')
    toast('Dossier enregistré.'); setF(v); recharger()
  }
  const champ = (k: keyof Dossier) => ({ value: (f[k] as string | number | null) ?? '', onChange: (x: { target: { value: string } }) => setF({ ...f, [k]: x.target.value }) })
  const etapeSuivante = ORDRE[ORDRE.indexOf(d.statut) + 1]
  const ajouterSuivi = async () => {
    if (!ns.resume.trim()) return
    const { error } = await supabase.from('emploi_suivis').insert({ dossier_id: d.id, type: ns.type, resume: ns.resume.trim(), satisfaction: ns.satisfaction ? Number(ns.satisfaction) : null })
    if (error) return toast(messageErreur(error), 'erreur')
    setNs({ type: 'appel', resume: '', satisfaction: '' }); chargerSuivis()
  }
  const docAffectation = () => imprimer(`Lettre d’affectation · ${c?.nom ?? ''}`, `${entete('LETTRE D’AFFECTATION')}
    <p>Pointe-Noire, le ${new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
    <p>Agence Elite confirme l’affectation de <b>${h(c?.nom)}</b> au poste de <b>${h(f.poste)}</b> au sein de l’entreprise <b>${h(e?.nom)}</b>.</p>
    <table><tr><th>Type de contrat</th><td>${f.contrat ? CONTRATS[f.contrat as keyof typeof CONTRATS] : 'À préciser'}</td></tr>
    <tr><th>Date de prise de fonction</th><td>${f.date_prise_fonction ? dateCourte(f.date_prise_fonction) : 'À préciser'}</td></tr>
    <tr><th>Fin de la période d’essai</th><td>${f.fin_essai ? dateCourte(f.fin_essai) : '—'}</td></tr>
    <tr><th>Rémunération</th><td>${f.salaire ? argent(Number(f.salaire), f.devise ?? 'XAF') + ' par mois' : 'Selon contrat'}</td></tr>
    <tr><th>Suivi par</th><td>${h(responsables.find((r) => r.id === f.responsable_id)?.nom ?? 'Agence Elite')}</td></tr></table>
    <p>Le candidat s’engage à se présenter à la date indiquée muni de ses pièces d’identité.</p>
    <div class="signatures"><div>Pour Agence Elite</div><div>Le candidat</div><div>Pour l’entreprise</div></div>`)
  const docRecap = () => imprimer(`Dossier administratif · ${c?.nom}`, `${entete('DOSSIER ADMINISTRATIF')}
    <table><tr><th>Candidat</th><td>${h(c?.nom)}</td></tr><tr><th>Téléphone</th><td>${h(c?.telephone)}</td></tr><tr><th>Entreprise</th><td>${h(e?.nom)}</td></tr>
    <tr><th>Poste</th><td>${h(f.poste)}</td></tr><tr><th>Statut</th><td>${STATUTS_DOSSIER[d.statut].label}</td></tr><tr><th>Signature</th><td>${SIGNATURES[d.signature]}</td></tr></table>
    <h2>Pièces</h2><table>${pcs.map((p) => `<tr><th>${typesDocuments.find((t) => t.code === p.type_code)?.libelle ?? p.type_code}</th><td>${STATUTS_PIECE[p.statut].label}</td></tr>`).join('')}</table>
    ${manquants.length ? `<p class="alerte">Documents obligatoires encore à obtenir : ${manquants.map((t) => t.libelle).join(', ')}.</p>` : '<p>Toutes les pièces obligatoires sont vérifiées.</p>'}`)
  return (
    <Fenetre ouverte onFermer={onFermer} titre={`${c?.nom} · ${e?.nom ?? 'dossier'}`} large
      pied={<><button className="btn-clair" onClick={docRecap}><Printer size={15} />Récapitulatif PDF</button><button className="btn-clair" onClick={docAffectation}><FileText size={15} />Lettre d’affectation</button><button className="btn-primaire" onClick={() => enregistrer()}>Enregistrer</button></>}>
      <div className="space-y-4">
        <div className="flex gap-1 overflow-x-auto pb-1">
          {ORDRE.map((s, i) => <div key={s} className={`whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold ${s === d.statut ? 'bg-encre-800 text-white' : i < ORDRE.indexOf(d.statut) ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>{STATUTS_DOSSIER[s].label}</div>)}
        </div>
        {etapeSuivante && <button className="btn-primaire" onClick={() => enregistrer({ statut: etapeSuivante })}>Passer à : {STATUTS_DOSSIER[etapeSuivante].label}</button>}
        {etapeSuivante === 'valide' && manquants.length > 0 && <p className="text-sm text-amber-700">Attention : {manquants.length} document(s) obligatoire(s) pas encore vérifié(s).</p>}
        <Section titre={`Pièces du dossier${manquants.length ? ` · ${manquants.length} manquante(s)` : ' · complet'}`} action={<button className="btn-clair py-1.5" onClick={() => rpc('emploi_demander_documents', { p_candidats: [d.candidat_id], p_types: null }, 'Pièces manquantes demandées.')}><FolderOpen size={14} />Demander les manquantes</button>}>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {typesDocuments.filter((t) => t.actif).map((t) => {
              const p = pcs.find((x) => x.type_code === t.code)
              return (
                <div key={t.code} className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm ${!p && t.obligatoire ? 'bg-amber-50' : 'bg-slate-50'}`}>
                  <span>{t.libelle}{t.obligatoire && <span className="text-rouge-600"> *</span>}</span>
                  {p ? <Pastille couleur={STATUTS_PIECE[p.statut].couleur}>{STATUTS_PIECE[p.statut].label}</Pastille> : <span className="text-xs text-slate-400">{t.obligatoire ? 'non demandée' : '—'}</span>}
                </div>
              )
            })}
          </div>
          <p className="mt-2 text-xs text-slate-500">Pour vérifier une pièce : ouvrez la fiche du candidat, onglet Documents, ou la liste « Documents déposés » plus haut.</p>
        </Section>
        <Section titre="Affectation et contrat">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2"><label className="etiquette">Poste occupé</label><input className="champ" {...champ('poste')} /></div>
            <div><label className="etiquette">Contrat</label><select className="champ" {...champ('contrat')}><option value="">—</option>{Object.entries(CONTRATS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
            <div><label className="etiquette">Salaire mensuel</label><input type="number" min={0} className="champ" {...champ('salaire')} /></div>
            <div><label className="etiquette">Devise</label><select className="champ" {...champ('devise')}><option value="XAF">FCFA</option><option value="EUR">Euro</option></select></div>
            <div><label className="etiquette">Signature du contrat</label><select className="champ" {...champ('signature')}>{Object.entries(SIGNATURES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
            <div><label className="etiquette">Date de prise de fonction</label><input type="date" className="champ" {...champ('date_prise_fonction')} /></div>
            <div><label className="etiquette">Fin de la période d’essai</label><input type="date" className="champ" {...champ('fin_essai')} /></div>
            <div><label className="etiquette">Responsable du suivi</label><select className="champ" {...champ('responsable_id')}><option value="">Personne</option>{responsables.map((r) => <option key={r.id} value={r.id}>{r.nom}</option>)}</select></div>
            <div><label className="etiquette">Statut</label><select className="champ" {...champ('statut')}>{Object.entries(STATUTS_DOSSIER).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
            <div className="sm:col-span-3"><label className="etiquette">Notes</label><textarea className="champ min-h-[70px]" {...champ('notes')} /></div>
          </div>
          <p className="mt-2 text-xs text-slate-500">La signature électronique n’est pas encore branchée : indiquez ici où en est la signature du contrat papier.</p>
        </Section>
        <Section titre="Suivi après l’intégration">
          <div className="grid gap-2 sm:grid-cols-[140px_1fr_120px_auto]">
            <select className="champ" value={ns.type} onChange={(x) => setNs({ ...ns, type: x.target.value })} aria-label="Type"><option value="appel">Appel</option><option value="visite">Visite</option><option value="bilan">Bilan</option><option value="note">Note</option></select>
            <input className="champ" placeholder="Comment ça se passe ?" value={ns.resume} onChange={(x) => setNs({ ...ns, resume: x.target.value })} />
            <select className="champ" value={ns.satisfaction} onChange={(x) => setNs({ ...ns, satisfaction: x.target.value })} aria-label="Satisfaction"><option value="">Note…</option>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{'★'.repeat(n)}</option>)}</select>
            <button className="btn-noir" onClick={ajouterSuivi}><Plus size={15} /></button>
          </div>
          <div className="mt-3 space-y-2">{suivis.map((s) => <div key={s.id} className="rounded-lg bg-slate-50 p-2.5 text-sm"><span className="text-xs text-slate-500">{s.type} · {dateHeure(s.le)}{s.satisfaction && ` · ${'★'.repeat(s.satisfaction)}`}</span><p>{s.resume}</p></div>)}</div>
        </Section>
      </div>
    </Fenetre>
  )
}
