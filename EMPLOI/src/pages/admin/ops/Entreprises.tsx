// Entreprises clientes : liste, validation des comptes, fiche CRM (coordonnées, contacts, besoins, candidats, échanges).
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Building2, CheckCircle2, Download, Phone, Plus, Search, Trash2, XCircle } from 'lucide-react'
import { Fenetre, Pastille, Vide } from '../../../components/ui'
import { useApp } from '../../../lib/contexte'
import { messageErreur, supabase } from '../../../lib/supabase'
import { METIERS, PAYS, dateCourte, type Pays } from '../../../lib/donnees'
import { RELATIONS, STATUTS_BESOIN, STATUTS_PRESENTATION, TYPES_ECHANGE, dateHeure, exporterCsv, lienWhatsApp, useOps, type Entreprise } from './donnees'
import { Ligne, Section, Tiroir } from './ui'
import { FormBesoin } from './Besoins'
import { FormTache, LigneTache } from './Taches'

export default function Entreprises() {
  const { entreprises, fiches, besoins, presentations, dossiers, ouvrirEntreprise } = useOps()
  const [texte, setTexte] = useState('')
  const [filtre, setFiltre] = useState('')
  const [nouvelle, setNouvelle] = useState(false)
  const liste = useMemo(() => entreprises.filter((e) => {
    if (texte && !`${e.nom} ${e.secteur ?? ''} ${e.ville ?? ''}`.toLowerCase().includes(texte.toLowerCase())) return false
    if (filtre === 'a_valider') return e.statut === 'en_attente'
    if (filtre) return (fiches[e.id]?.relation ?? (e.proprietaire_id ? 'client' : 'client')) === filtre
    return true
  }), [entreprises, fiches, texte, filtre])
  const stats = (id: string) => ({
    besoins: besoins.filter((b) => b.entreprise_id === id && ['ouvert', 'en_cours'].includes(b.statut)).reduce((s, b) => s + b.nombre, 0),
    presentes: presentations.filter((p) => p.entreprise_id === id && p.statut !== 'preparation').length,
    recrutes: dossiers.filter((d) => d.entreprise_id === id && ['contrat_signe', 'integre', 'essai', 'actif'].includes(d.statut)).length,
  })
  const exporter = () => exporterCsv('entreprises', liste.map((e) => ({ Nom: e.nom, Secteur: e.secteur, Ville: e.ville, Téléphone: fiches[e.id]?.telephone, 'E-mail': fiches[e.id]?.email, Relation: RELATIONS[fiches[e.id]?.relation ?? 'client'], 'Postes ouverts': stats(e.id).besoins, 'Candidats présentés': stats(e.id).presentes, Recrutés: stats(e.id).recrutes })))
  return (
    <div>
      <div className="carte p-3 mb-4 flex flex-wrap gap-2">
        <label className="flex flex-1 min-w-[200px] items-center gap-2 rounded-xl bg-slate-50 px-3"><Search size={17} className="text-slate-400" /><input className="w-full bg-transparent py-2.5 outline-none" placeholder="Nom, secteur, ville…" value={texte} onChange={(e) => setTexte(e.target.value)} /></label>
        <select className="champ w-auto" value={filtre} onChange={(e) => setFiltre(e.target.value)} aria-label="Filtre">
          <option value="">Toutes ({entreprises.length})</option><option value="a_valider">Comptes à valider ({entreprises.filter((e) => e.statut === 'en_attente').length})</option>
          {Object.entries(RELATIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button className="btn-clair" onClick={exporter}><Download size={15} />Excel</button>
        <button className="btn-primaire" onClick={() => setNouvelle(true)}><Plus size={16} />Nouvelle entreprise</button>
      </div>
      {liste.length === 0 ? <Vide texte="Aucune entreprise." /> : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {liste.map((e) => {
            const s = stats(e.id)
            return (
              <button key={e.id} onClick={() => ouvrirEntreprise(e.id)} className="carte p-4 text-left hover:border-rouge-300">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0"><div className="font-bold text-encre-800 truncate">{e.nom}</div><div className="text-sm text-slate-500 truncate">{[e.secteur, e.ville].filter(Boolean).join(' · ') || '—'}</div></div>
                  {e.statut === 'en_attente' ? <Pastille couleur="amber">Compte à valider</Pastille> : e.statut === 'refusee' ? <Pastille couleur="rose">Refusée</Pastille> : <Pastille couleur={fiches[e.id]?.relation === 'prospect' ? 'sky' : 'emerald'}>{RELATIONS[fiches[e.id]?.relation ?? 'client']}</Pastille>}
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-slate-50 py-1.5"><div className="font-extrabold text-encre-800">{s.besoins}</div><div className="text-[11px] text-slate-500">postes ouverts</div></div>
                  <div className="rounded-lg bg-slate-50 py-1.5"><div className="font-extrabold text-encre-800">{s.presentes}</div><div className="text-[11px] text-slate-500">présentés</div></div>
                  <div className="rounded-lg bg-slate-50 py-1.5"><div className="font-extrabold text-encre-800">{s.recrutes}</div><div className="text-[11px] text-slate-500">recrutés</div></div>
                </div>
              </button>
            )
          })}
        </div>
      )}
      {nouvelle && <NouvelleEntreprise onFini={(id) => { setNouvelle(false); if (id) ouvrirEntreprise(id) }} />}
    </div>
  )
}

function NouvelleEntreprise({ onFini }: { onFini: (id?: string) => void }) {
  const { recharger } = useOps()
  const { toast } = useApp()
  const [f, setF] = useState({ nom: '', secteur: '', ville: 'Pointe-Noire', pays: 'CG' as Pays, telephone: '', email: '', relation: 'client' })
  const creer = async () => {
    if (!f.nom.trim()) return toast('Indiquez le nom.', 'erreur')
    const { data, error } = await supabase.from('emploi_entreprises').insert({ nom: f.nom.trim(), secteur: f.secteur || null, ville: f.ville || null, pays: f.pays, statut: 'validee' }).select('id').single()
    if (error) return toast(messageErreur(error), 'erreur')
    await supabase.from('emploi_clients_fiches').insert({ entreprise_id: data.id, telephone: f.telephone || null, email: f.email || null, relation: f.relation })
    toast('Entreprise créée.'); await recharger(); onFini(data.id)
  }
  return (
    <Fenetre ouverte onFermer={() => onFini()} titre="Nouvelle entreprise cliente" pied={<><button className="btn-clair" onClick={() => onFini()}>Annuler</button><button className="btn-primaire" onClick={creer}>Créer</button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><label className="etiquette">Raison sociale</label><input className="champ" autoFocus value={f.nom} onChange={(e) => setF({ ...f, nom: e.target.value })} /></div>
        <div><label className="etiquette">Secteur</label><input className="champ" list="secteurs" value={f.secteur} onChange={(e) => setF({ ...f, secteur: e.target.value })} /><datalist id="secteurs">{METIERS.map((m) => <option key={m} value={m} />)}</datalist></div>
        <div><label className="etiquette">Relation</label><select className="champ" value={f.relation} onChange={(e) => setF({ ...f, relation: e.target.value })}>{Object.entries(RELATIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div><label className="etiquette">Téléphone</label><input className="champ" type="tel" value={f.telephone} onChange={(e) => setF({ ...f, telephone: e.target.value })} /></div>
        <div><label className="etiquette">E-mail</label><input className="champ" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
        <div><label className="etiquette">Ville</label><input className="champ" value={f.ville} onChange={(e) => setF({ ...f, ville: e.target.value })} /></div>
        <div><label className="etiquette">Pays</label><select className="champ" value={f.pays} onChange={(e) => setF({ ...f, pays: e.target.value as Pays })}><option value="CG">Congo</option><option value="FR">France</option></select></div>
      </div>
      <p className="mt-3 text-xs text-slate-500">Une entreprise créée ici n’a pas besoin de compte sur le site et n’est pas visible du public.</p>
    </Fenetre>
  )
}

type Contact = { id: string; nom: string; fonction: string | null; telephone: string | null; email: string | null; principal: boolean }
type Echange = { id: string; type: string; sujet: string | null; resume: string; le: string; par: string | null }

export function FicheEntreprise() {
  const ops = useOps()
  const { ouverteEntreprise, ouvrirEntreprise, entreprise } = ops
  const e = entreprise(ouverteEntreprise)
  const [onglet, setOnglet] = useState<'infos' | 'besoins' | 'candidats' | 'echanges' | 'taches'>('infos')
  useEffect(() => { setOnglet('infos') }, [ouverteEntreprise])
  if (!e) return <Tiroir ouvert={false} onFermer={() => ouvrirEntreprise(null)} titre="">{null}</Tiroir>
  const fiche = ops.fiches[e.id]
  const wa = lienWhatsApp(fiche?.telephone, 'Bonjour, c’est Agence Elite. ', e.pays)
  const taches = ops.taches.filter((t) => t.entreprise_id === e.id && t.statut === 'a_faire')
  return (
    <Tiroir ouvert onFermer={() => ouvrirEntreprise(null)} titre={<span className="inline-flex items-center gap-2"><Building2 size={20} />{e.nom}</span>}
      sousTitre={[e.secteur, e.ville, e.proprietaire_id ? 'a un compte sur le site' : 'gérée par Agence Elite'].filter(Boolean).join(' · ')}
      actions={<>
        {e.statut !== 'validee' && <button className="btn-primaire py-1.5" onClick={() => statut(e.id, 'validee')}><CheckCircle2 size={15} />Valider le compte</button>}
        {e.statut === 'en_attente' && <button className="btn-danger py-1.5" onClick={() => statut(e.id, 'refusee')}><XCircle size={15} />Refuser</button>}
        {fiche?.telephone && <a className="btn-clair py-1.5" href={`tel:${fiche.telephone}`}><Phone size={15} />Appeler</a>}
        {wa && <a className="btn-clair py-1.5" href={wa} target="_blank" rel="noreferrer noopener">WhatsApp</a>}
      </>}>
      <div className="mb-4 flex gap-1 overflow-x-auto rounded-2xl bg-slate-100 p-1">
        {([['infos', 'Fiche et contacts'], ['besoins', 'Besoins'], ['candidats', 'Candidats'], ['echanges', 'Échanges'], ['taches', `Tâches${taches.length ? ` (${taches.length})` : ''}`]] as const).map(([k, l]) => <button key={k} onClick={() => setOnglet(k)} className={`onglet ${onglet === k ? 'onglet-actif' : 'onglet-inactif'}`}>{l}</button>)}
      </div>
      {onglet === 'infos' && <Infos e={e} />}
      {onglet === 'besoins' && <BesoinsEntreprise e={e} />}
      {onglet === 'candidats' && <CandidatsEntreprise e={e} />}
      {onglet === 'echanges' && <Echanges e={e} />}
      {onglet === 'taches' && <div className="space-y-3"><FormTache entreprise={e.id} />{taches.length > 0 && <div className="carte divide-y divide-slate-100">{taches.map((t) => <LigneTache key={t.id} t={t} avecLien />)}</div>}</div>}
    </Tiroir>
  )
  async function statut(id: string, s: string) {
    const { error } = await supabase.from('emploi_entreprises').update({ statut: s }).eq('id', id)
    if (error) return
    ops.recharger()
  }
}

function Infos({ e }: { e: Entreprise }) {
  const { fiches, recharger, responsables } = useOps()
  const { toast } = useApp()
  const fi = fiches[e.id]
  const [f, setF] = useState({ nom: e.nom, secteur: e.secteur ?? '', ville: e.ville ?? '', site_web: e.site_web ?? '', description: e.description ?? '',
    raison_sociale: fi?.raison_sociale ?? '', telephone: fi?.telephone ?? '', email: fi?.email ?? '', adresse: fi?.adresse ?? '', rccm: fi?.rccm ?? '', niu: fi?.niu ?? '',
    relation: fi?.relation ?? 'client', responsable_id: fi?.responsable_id ?? '', notes: fi?.notes ?? '' })
  const [contacts, setContacts] = useState<Contact[]>([])
  const [nc, setNc] = useState({ nom: '', fonction: '', telephone: '', email: '' })
  const chargerContacts = useCallback(() => { supabase.from('emploi_contacts').select('*').eq('entreprise_id', e.id).order('principal', { ascending: false }).then(({ data }) => setContacts((data as Contact[]) ?? [])) }, [e.id])
  useEffect(() => { chargerContacts() }, [chargerContacts])
  const enregistrer = async () => {
    const r1 = await supabase.from('emploi_entreprises').update({ nom: f.nom.trim() || e.nom, secteur: f.secteur || null, ville: f.ville || null, site_web: f.site_web || null, description: f.description || null }).eq('id', e.id)
    const r2 = await supabase.from('emploi_clients_fiches').upsert({ entreprise_id: e.id, raison_sociale: f.raison_sociale || null, telephone: f.telephone || null, email: f.email || null, adresse: f.adresse || null,
      rccm: f.rccm || null, niu: f.niu || null, relation: f.relation, responsable_id: f.responsable_id || null, notes: f.notes || null })
    const err = r1.error ?? r2.error
    if (err) return toast(messageErreur(err), 'erreur')
    toast('Fiche enregistrée.'); recharger()
  }
  const ajouterContact = async () => {
    if (!nc.nom.trim()) return
    const { error } = await supabase.from('emploi_contacts').insert({ entreprise_id: e.id, nom: nc.nom.trim(), fonction: nc.fonction || null, telephone: nc.telephone || null, email: nc.email || null, principal: contacts.length === 0 })
    if (error) return toast(messageErreur(error), 'erreur')
    setNc({ nom: '', fonction: '', telephone: '', email: '' }); chargerContacts()
  }
  const champ = (k: keyof typeof f) => ({ value: f[k], onChange: (x: { target: { value: string } }) => setF({ ...f, [k]: x.target.value }) })
  return (
    <div className="space-y-4">
      <Section titre="Fiche de l’entreprise" action={<button className="btn-primaire py-1.5" onClick={enregistrer}>Enregistrer</button>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="etiquette">Nom</label><input className="champ" {...champ('nom')} /></div>
          <div><label className="etiquette">Raison sociale complète</label><input className="champ" {...champ('raison_sociale')} /></div>
          <div><label className="etiquette">Secteur</label><input className="champ" {...champ('secteur')} /></div>
          <div><label className="etiquette">Relation</label><select className="champ" {...champ('relation')}>{Object.entries(RELATIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div><label className="etiquette">Téléphone</label><input className="champ" type="tel" {...champ('telephone')} /></div>
          <div><label className="etiquette">E-mail</label><input className="champ" type="email" {...champ('email')} /></div>
          <div className="sm:col-span-2"><label className="etiquette">Adresse</label><input className="champ" {...champ('adresse')} /></div>
          <div><label className="etiquette">Ville</label><input className="champ" {...champ('ville')} /></div>
          <div><label className="etiquette">Site internet</label><input className="champ" {...champ('site_web')} /></div>
          <div><label className="etiquette">RCCM</label><input className="champ" {...champ('rccm')} /></div>
          <div><label className="etiquette">NIU</label><input className="champ" {...champ('niu')} /></div>
          <div><label className="etiquette">Responsable chez Agence Elite</label><select className="champ" {...champ('responsable_id')}><option value="">Personne</option>{responsables.map((r) => <option key={r.id} value={r.id}>{r.nom}</option>)}</select></div>
          <div className="sm:col-span-2"><label className="etiquette">Notes internes</label><textarea className="champ min-h-[80px]" {...champ('notes')} /></div>
        </div>
      </Section>
      <Section titre="Contacts">
        {contacts.length > 0 && <div className="mb-3 divide-y divide-slate-100">{contacts.map((c) => (
          <div key={c.id} className="flex items-center justify-between gap-2 py-2">
            <div className="text-sm"><b className="text-encre-800">{c.nom}</b>{c.principal && <Pastille couleur="emerald">principal</Pastille>}<div className="text-slate-500">{[c.fonction, c.telephone, c.email].filter(Boolean).join(' · ')}</div></div>
            <button className="p-2 text-slate-400 hover:text-rose-600" aria-label="Supprimer le contact" onClick={async () => { if (confirm(`Supprimer ${c.nom} ?`)) { await supabase.from('emploi_contacts').delete().eq('id', c.id); chargerContacts() } }}><Trash2 size={15} /></button>
          </div>
        ))}</div>}
        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_1fr_auto]">
          <input className="champ" placeholder="Nom" value={nc.nom} onChange={(x) => setNc({ ...nc, nom: x.target.value })} />
          <input className="champ" placeholder="Fonction" value={nc.fonction} onChange={(x) => setNc({ ...nc, fonction: x.target.value })} />
          <input className="champ" placeholder="Téléphone" type="tel" value={nc.telephone} onChange={(x) => setNc({ ...nc, telephone: x.target.value })} />
          <input className="champ" placeholder="E-mail" type="email" value={nc.email} onChange={(x) => setNc({ ...nc, email: x.target.value })} />
          <button className="btn-noir" onClick={ajouterContact}><Plus size={15} /></button>
        </div>
      </Section>
      {e.description && <Section titre="Présentation (donnée par l’entreprise)"><p className="text-sm text-slate-600 texte-libre">{e.description}</p></Section>}
      <Section titre="Repères"><Ligne label="Créée le">{dateCourte(e.cree_le)}</Ligne><Ligne label="Pays">{e.pays ? PAYS[e.pays].nom : ''}</Ligne></Section>
    </div>
  )
}

function BesoinsEntreprise({ e }: { e: Entreprise }) {
  const { besoins } = useOps()
  const [ajout, setAjout] = useState(false)
  const liste = besoins.filter((b) => b.entreprise_id === e.id)
  return (
    <div className="space-y-3">
      <button className="btn-primaire" onClick={() => setAjout(true)}><Plus size={16} />Nouveau besoin</button>
      {liste.length === 0 ? <p className="text-sm text-slate-500">Aucune demande de personnel pour l’instant.</p> : (
        <div className="carte divide-y divide-slate-100">{liste.map((b) => (
          <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
            <div><b className="text-encre-800">{b.nombre} × {b.poste}</b><div className="text-xs text-slate-500">{[b.ville, b.contrat?.toUpperCase(), b.date_souhaitee && `pour le ${dateCourte(b.date_souhaitee)}`].filter(Boolean).join(' · ')}</div></div>
            <Pastille couleur={STATUTS_BESOIN[b.statut].couleur}>{STATUTS_BESOIN[b.statut].label}</Pastille>
          </div>
        ))}</div>
      )}
      {ajout && <FormBesoin entreprise={e.id} onFini={() => setAjout(false)} />}
    </div>
  )
}

function CandidatsEntreprise({ e }: { e: Entreprise }) {
  const { presentations, dossiers, candidat, besoin, ouvrirCandidat } = useOps()
  const pres = presentations.filter((p) => p.entreprise_id === e.id)
  const groupes: [string, typeof pres][] = [
    ['Acceptés', pres.filter((p) => p.statut === 'acceptee')], ['En attente de réponse', pres.filter((p) => ['envoyee', 'consultee', 'attente', 'entretien_demande'].includes(p.statut))],
    ['En préparation', pres.filter((p) => p.statut === 'preparation')], ['Refusés', pres.filter((p) => p.statut === 'refusee')],
  ]
  const recrutes = dossiers.filter((d) => d.entreprise_id === e.id)
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
        {[['Présentés', pres.filter((p) => p.statut !== 'preparation').length], ['Acceptés', groupes[0][1].length], ['Refusés', groupes[3][1].length], ['Recrutements', recrutes.length]].map(([l, n]) => (
          <div key={l as string} className="carte py-3"><div className="text-2xl font-extrabold text-encre-900">{n}</div><div className="text-xs text-slate-500">{l}</div></div>
        ))}
      </div>
      {groupes.filter(([, l]) => l.length).map(([t, l]) => (
        <Section key={t} titre={`${t} (${l.length})`}>
          {l.map((p) => (
            <button key={p.id} onClick={() => ouvrirCandidat(p.candidat_id)} className="flex w-full items-center justify-between gap-2 rounded-lg px-1 py-2 text-left hover:bg-slate-50">
              <span><b className="text-encre-800">{candidat(p.candidat_id)?.nom}</b><span className="text-sm text-slate-500"> · {besoin(p.besoin_id)?.poste ?? 'sans besoin précis'}{p.envoyee_le && ` · ${dateCourte(p.envoyee_le)}`}</span></span>
              <Pastille couleur={STATUTS_PRESENTATION[p.statut].couleur}>{STATUTS_PRESENTATION[p.statut].label}</Pastille>
            </button>
          ))}
        </Section>
      ))}
      {pres.length === 0 && <p className="text-sm text-slate-500">Aucun candidat présenté à cette entreprise.</p>}
    </div>
  )
}

function Echanges({ e }: { e: Entreprise }) {
  const { responsable } = useOps()
  const { toast, profil } = useApp()
  const [liste, setListe] = useState<Echange[]>([])
  const [n, setN] = useState({ type: 'appel', sujet: '', resume: '' })
  const charger = useCallback(() => { supabase.from('emploi_echanges').select('*').eq('entreprise_id', e.id).order('le', { ascending: false }).then(({ data }) => setListe((data as Echange[]) ?? [])) }, [e.id])
  useEffect(() => { charger() }, [charger])
  const ajouter = async () => {
    if (!n.resume.trim()) return
    const { error } = await supabase.from('emploi_echanges').insert({ entreprise_id: e.id, type: n.type, sujet: n.sujet || null, resume: n.resume.trim(), par: profil?.id })
    if (error) return toast(messageErreur(error), 'erreur')
    setN({ type: 'appel', sujet: '', resume: '' }); charger()
  }
  return (
    <div className="space-y-4">
      <Section titre="Noter un échange">
        <div className="grid gap-2 sm:grid-cols-[160px_1fr]">
          <select className="champ" value={n.type} onChange={(x) => setN({ ...n, type: x.target.value })} aria-label="Type">{Object.entries(TYPES_ECHANGE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <input className="champ" placeholder="Sujet" value={n.sujet} onChange={(x) => setN({ ...n, sujet: x.target.value })} />
          <textarea className="champ min-h-[70px] sm:col-span-2" placeholder="Ce qui a été dit ou décidé" value={n.resume} onChange={(x) => setN({ ...n, resume: x.target.value })} />
        </div>
        <button className="btn-noir mt-2" onClick={ajouter}><Plus size={15} />Ajouter</button>
      </Section>
      {liste.length === 0 ? <p className="text-sm text-slate-500">Aucun échange noté.</p> : liste.map((x) => (
        <div key={x.id} className="carte p-3">
          <div className="text-xs text-slate-500">{TYPES_ECHANGE[x.type]} · {dateHeure(x.le)}{x.par && ` · ${responsable(x.par)?.nom ?? ''}`}</div>
          {x.sujet && <div className="font-semibold text-encre-800">{x.sujet}</div>}
          <p className="text-sm text-slate-700 texte-libre">{x.resume}</p>
        </div>
      ))}
    </div>
  )
}
