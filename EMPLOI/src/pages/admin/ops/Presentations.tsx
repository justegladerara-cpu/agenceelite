// Présentations aux clients (suivi de chaque proposition) et liste des entretiens.
import { useState } from 'react'
import { Copy, Download, MessageCircle, Send } from 'lucide-react'
import { Pastille, Vide } from '../../../components/ui'
import { useApp } from '../../../lib/contexte'
import { dateCourte } from '../../../lib/donnees'
import { STATUTS_ENTRETIEN, STATUTS_PRESENTATION, exporterCsv, joursDepuis, lienPresentation, lienWhatsApp, useOps } from './donnees'
import { CarteEntretien } from './FicheCandidat'

export default function Presentations() {
  const { presentations, candidat, entreprise, besoin, fiches, rpc, ouvrirCandidat, ouvrirEntreprise } = useOps()
  const { toast } = useApp()
  const [statut, setStatut] = useState('')
  const [ent, setEnt] = useState('')
  const liste = presentations.filter((p) => (!statut || p.statut === statut) && (!ent || p.entreprise_id === ent))
  const entreprisesAvec = [...new Set(presentations.map((p) => p.entreprise_id))]
  const copier = async (jeton: string) => {
    try { await navigator.clipboard.writeText(lienPresentation(jeton)); toast('Lien copié : envoyez-le au client.') } catch { toast(lienPresentation(jeton)) }
  }
  const exporter = () => exporterCsv('presentations', liste.map((p) => ({ Candidat: candidat(p.candidat_id)?.nom, Entreprise: entreprise(p.entreprise_id)?.nom, Poste: besoin(p.besoin_id)?.poste, Statut: STATUTS_PRESENTATION[p.statut].label, 'Envoyée le': dateCourte(p.envoyee_le), 'Vue le': dateCourte(p.consultee_le), 'Réponse le': dateCourte(p.reponse_le), 'Réponse du client': p.reponse_commentaire })))
  return (
    <div>
      <div className="carte p-3 mb-4 flex flex-wrap gap-2">
        <select className="champ w-auto" value={statut} onChange={(e) => setStatut(e.target.value)} aria-label="Statut"><option value="">Tous les statuts ({presentations.length})</option>{Object.entries(STATUTS_PRESENTATION).map(([k, v]) => <option key={k} value={k}>{v.label} ({presentations.filter((p) => p.statut === k).length})</option>)}</select>
        <select className="champ w-auto" value={ent} onChange={(e) => setEnt(e.target.value)} aria-label="Entreprise"><option value="">Toutes les entreprises</option>{entreprisesAvec.map((id) => <option key={id} value={id}>{entreprise(id)?.nom}</option>)}</select>
        <button className="btn-clair ml-auto" onClick={exporter}><Download size={15} />Excel</button>
      </div>
      {liste.length === 0 ? <Vide texte="Aucune présentation. Choisissez des candidats puis « Présenter à un client »." /> : (
        <div className="carte divide-y divide-slate-100">
          {liste.map((p) => {
            const c = candidat(p.candidat_id)
            const e = entreprise(p.entreprise_id)
            const wa = lienWhatsApp(fiches[p.entreprise_id]?.telephone, `Bonjour, voici le profil de ${p.champs.identite ? c?.nom : 'un candidat'} proposé par Agence Elite : ${lienPresentation(p.jeton)}`, e?.pays)
            return (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <div className="font-semibold text-encre-800"><button className="hover:underline" onClick={() => ouvrirCandidat(p.candidat_id)}>{c?.nom}</button> → <button className="hover:underline" onClick={() => ouvrirEntreprise(p.entreprise_id)}>{e?.nom}</button></div>
                  <div className="text-xs text-slate-500">{besoin(p.besoin_id)?.poste ?? 'Sans besoin précis'} · {p.envoyee_le ? `envoyée il y a ${joursDepuis(p.envoyee_le)} j` : 'pas encore envoyée'}{p.consultee_le && ` · vue le ${dateCourte(p.consultee_le)}`}{p.reponse_commentaire && ` · « ${p.reponse_commentaire} »`}</div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Pastille couleur={STATUTS_PRESENTATION[p.statut].couleur}>{STATUTS_PRESENTATION[p.statut].label}</Pastille>
                  {p.statut === 'preparation' && <button className="btn-primaire py-1.5" onClick={() => rpc('emploi_presentation_statut', { p_presentation: p.id, p_statut: 'envoyee' }, 'Présentation envoyée.')}><Send size={14} />Envoyer</button>}
                  {p.statut !== 'preparation' && <button className="btn-clair py-1.5" onClick={() => copier(p.jeton)}><Copy size={14} />Lien client</button>}
                  {p.statut !== 'preparation' && wa && <a className="btn-clair py-1.5" href={wa} target="_blank" rel="noreferrer noopener"><MessageCircle size={14} />WhatsApp</a>}
                  <select className="champ w-auto py-1.5 text-sm" value={p.statut} onChange={(x) => rpc('emploi_presentation_statut', { p_presentation: p.id, p_statut: x.target.value })} aria-label="Changer le statut">
                    {Object.entries(STATUTS_PRESENTATION).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                  </select>
                </div>
              </div>
            )
          })}
        </div>
      )}
      <p className="mt-3 text-xs text-slate-500">Le lien client montre seulement les informations que vous avez autorisées. Quand le client l’ouvre, la présentation passe à « Vue par le client ». Il peut répondre directement : accepter, refuser ou demander un entretien.</p>
    </div>
  )
}

export function ListeEntretiens() {
  const { entretiens, candidat, entreprise } = useOps()
  const [statut, setStatut] = useState('prevu')
  const liste = entretiens.filter((e) => !statut || e.statut === statut).sort((a, b) => (statut === 'prevu' ? a.debut.localeCompare(b.debut) : b.debut.localeCompare(a.debut)))
  return (
    <div>
      <div className="mb-4 flex gap-1 overflow-x-auto rounded-2xl bg-slate-100 p-1 w-fit">
        {[['prevu', 'À venir'], ['fait', 'Faits'], ['absent', 'Absents'], ['annule', 'Annulés'], ['', 'Tous']].map(([k, l]) => <button key={k} onClick={() => setStatut(k)} className={`onglet ${statut === k ? 'onglet-actif' : 'onglet-inactif'}`}>{l} ({entretiens.filter((e) => !k || e.statut === k).length})</button>)}
      </div>
      {liste.length === 0 ? <Vide texte={statut === 'prevu' ? 'Aucun entretien prévu.' : 'Aucun entretien.'} /> : (
        <div className="grid gap-3 lg:grid-cols-2">
          {liste.map((e) => <CarteEntretien key={e.id} e={e} titre={`${candidat(e.candidat_id)?.nom ?? 'Candidat'}${e.entreprise_id ? ` · ${entreprise(e.entreprise_id)?.nom}` : ''}`} />)}
        </div>
      )}
      <p className="mt-3 text-xs text-slate-500">Légende : {Object.values(STATUTS_ENTRETIEN).map((s) => s.label).join(', ')}.</p>
    </div>
  )
}
